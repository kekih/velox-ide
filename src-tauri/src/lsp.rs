use serde::Serialize;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::io::{BufRead, BufReader, Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{mpsc, Arc, Mutex};
use std::time::Duration;
use crate::rt::{AppHandle, Emitter, State};

#[cfg(windows)]
use std::os::windows::process::CommandExt;

pub struct LspClient {
    stdin: Arc<Mutex<ChildStdin>>,
    pending: Arc<Mutex<HashMap<u64, mpsc::Sender<Value>>>>,
    next_id: AtomicU64,
    child: Mutex<Child>,
    pub command: String,
}

pub struct LspState {
    clients: Arc<Mutex<HashMap<String, Arc<LspClient>>>>,
}

impl LspState {
    pub fn new() -> Self {
        Self {
            clients: Arc::new(Mutex::new(HashMap::new())),
        }
    }
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct LspNotificationPayload {
    server_key: String,
    method: String,
    params: Value,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LspServerInfo {
    pub server_key: String,
    pub command: String,
}

fn resolve_executable(command: &str) -> PathBuf {
    let p = Path::new(command);
    if p.components().count() > 1 || p.is_absolute() {
        return p.to_path_buf();
    }
    if let Some(path_var) = std::env::var_os("PATH") {
        let exts: &[&str] = if cfg!(windows) {
            &["", ".exe", ".cmd", ".bat"]
        } else {
            &[""]
        };
        for dir in std::env::split_paths(&path_var) {
            for ext in exts {
                let candidate = dir.join(format!("{command}{ext}"));
                if candidate.is_file() {
                    return candidate;
                }
            }
        }
    }
    PathBuf::from(command)
}

fn write_lsp_message(stdin: &Arc<Mutex<ChildStdin>>, payload: &Value) -> Result<(), String> {
    let body = serde_json::to_string(payload)
        .map_err(|e| format!("Failed to serialize LSP message: {e}"))?;
    let frame = format!("Content-Length: {}\r\n\r\n{}", body.len(), body);
    let mut guard = stdin
        .lock()
        .map_err(|_| "LSP stdin lock poisoned".to_string())?;
    guard
        .write_all(frame.as_bytes())
        .map_err(|e| format!("Failed to write to LSP server: {e}"))?;
    guard
        .flush()
        .map_err(|e| format!("Failed to flush LSP server: {e}"))?;
    Ok(())
}

impl LspClient {
    fn send_notification(&self, method: &str, params: Value) -> Result<(), String> {
        let msg = json!({
            "jsonrpc": "2.0",
            "method": method,
            "params": params
        });
        write_lsp_message(&self.stdin, &msg)
    }

    fn send_request(
        &self,
        method: &str,
        params: Value,
        timeout_ms: u64,
    ) -> Result<Value, String> {
        let id = self.next_id.fetch_add(1, Ordering::SeqCst);
        let (tx, rx) = mpsc::channel();
        {
            let mut pending = self
                .pending
                .lock()
                .map_err(|_| "LSP pending lock poisoned".to_string())?;
            pending.insert(id, tx);
        }

        let msg = json!({
            "jsonrpc": "2.0",
            "id": id,
            "method": method,
            "params": params
        });

        if let Err(err) = write_lsp_message(&self.stdin, &msg) {
            if let Ok(mut pending) = self.pending.lock() {
                pending.remove(&id);
            }
            return Err(err);
        }

        match rx.recv_timeout(Duration::from_millis(timeout_ms)) {
            Ok(resp) => {
                if let Some(error) = resp.get("error") {
                    Err(format!("LSP error: {error}"))
                } else {
                    Ok(resp.get("result").cloned().unwrap_or(Value::Null))
                }
            }
            Err(_) => {
                if let Ok(mut pending) = self.pending.lock() {
                    pending.remove(&id);
                }
                Err(format!("LSP request '{method}' timed out"))
            }
        }
    }
}

fn read_lsp_frame<R: BufRead + Read>(reader: &mut R) -> Option<Value> {
    let mut content_length: Option<usize> = None;
    let mut line = String::new();
    loop {
        line.clear();
        let bytes_read = reader.read_line(&mut line).ok()?;
        if bytes_read == 0 {
            return None;
        }
        let trimmed = line.trim();
        if trimmed.is_empty() {
            break;
        }
        if let Some((k, v)) = trimmed.split_once(':') {
            if k.trim().eq_ignore_ascii_case("Content-Length") {
                content_length = v.trim().parse::<usize>().ok();
            }
        }
    }

    let len = content_length?;
    let mut body = vec![0u8; len];
    reader.read_exact(&mut body).ok()?;
    serde_json::from_slice(&body).ok()
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub fn lsp_start(
    app: AppHandle,
    state: State<'_, LspState>,
    server_key: String,
    root_path: String,
    root_uri: String,
    command: String,
    args: Vec<String>,
) -> Result<Value, String> {
    {
        let clients = state
            .clients
            .lock()
            .map_err(|_| "LSP state lock poisoned".to_string())?;
        if clients.contains_key(&server_key) {
            return Ok(json!({ "alreadyRunning": true }));
        }
    }

    let resolved = resolve_executable(&command);
    let mut cmd = Command::new(&resolved);
    cmd.args(&args)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null());
    if Path::new(&root_path).exists() {
        cmd.current_dir(&root_path);
    }
    #[cfg(windows)]
    {
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }

    let mut child = cmd
        .spawn()
        .map_err(|e| format!("Failed to start LSP server '{command}': {e}"))?;

    let child_stdin = child
        .stdin
        .take()
        .ok_or_else(|| "Failed to capture LSP stdin".to_string())?;
    let child_stdout = child
        .stdout
        .take()
        .ok_or_else(|| "Failed to capture LSP stdout".to_string())?;

    let stdin_arc = Arc::new(Mutex::new(child_stdin));
    let pending_arc: Arc<Mutex<HashMap<u64, mpsc::Sender<Value>>>> =
        Arc::new(Mutex::new(HashMap::new()));

    let client = Arc::new(LspClient {
        stdin: Arc::clone(&stdin_arc),
        pending: Arc::clone(&pending_arc),
        next_id: AtomicU64::new(1),
        child: Mutex::new(child),
        command: command.clone(),
    });

    {
        let mut clients = state
            .clients
            .lock()
            .map_err(|_| "LSP state lock poisoned".to_string())?;
        clients.insert(server_key.clone(), Arc::clone(&client));
    }

    let clients_map_ref = Arc::clone(&state.clients);
    let key_for_thread = server_key.clone();
    std::thread::spawn(move || {
        let mut reader = BufReader::new(child_stdout);
        while let Some(msg) = read_lsp_frame(&mut reader) {
            let has_method = msg.get("method").and_then(|m| m.as_str());
            let id_num = msg.get("id").and_then(|v| v.as_u64());

            if let (Some(id), None) = (id_num, has_method) {
                if let Ok(mut pending) = pending_arc.lock() {
                    if let Some(tx) = pending.remove(&id) {
                        let _ = tx.send(msg);
                    }
                }
            } else if let (Some(req_id), Some(_method)) = (msg.get("id"), has_method) {
                // Reply to server-initiated request so the language server doesn't block
                let ack = json!({
                    "jsonrpc": "2.0",
                    "id": req_id,
                    "result": Value::Null
                });
                let _ = write_lsp_message(&stdin_arc, &ack);
            } else if let Some(method) = has_method {
                let params = msg.get("params").cloned().unwrap_or(Value::Null);
                let _ = app.emit(
                    "lsp-notification",
                    LspNotificationPayload {
                        server_key: key_for_thread.clone(),
                        method: method.to_string(),
                        params,
                    },
                );
            }
        }

        if let Ok(mut clients) = clients_map_ref.lock() {
            clients.remove(&key_for_thread);
        }
        let _ = app.emit(
            "lsp-notification",
            LspNotificationPayload {
                server_key: key_for_thread,
                method: "$/veloxExit".to_string(),
                params: Value::Null,
            },
        );
    });

    let init_params = json!({
        "processId": std::process::id(),
        "rootUri": root_uri,
        "capabilities": {
            "textDocument": {
                "synchronization": {
                    "dynamicRegistration": false,
                    "willSave": false,
                    "didSave": true
                },
                "completion": {
                    "completionItem": {
                        "snippetSupport": false,
                        "documentationFormat": ["markdown", "plaintext"]
                    }
                },
                "hover": {
                    "contentFormat": ["markdown", "plaintext"]
                },
                "definition": {
                    "linkSupport": true
                },
                "documentSymbol": {
                    "hierarchicalDocumentSymbolSupport": true
                },
                "publishDiagnostics": {
                    "relatedInformation": true
                }
            },
            "workspace": {
                "workspaceFolders": true
            }
        },
        "workspaceFolders": [
            {
                "uri": root_uri,
                "name": Path::new(&root_path)
                    .file_name()
                    .map(|n| n.to_string_lossy().to_string())
                    .unwrap_or_else(|| "workspace".to_string())
            }
        ]
    });

    match client.send_request("initialize", init_params, 10000) {
        Ok(result) => {
            let _ = client.send_notification("initialized", json!({}));
            Ok(result)
        }
        Err(err) => {
            if let Ok(mut clients) = state.clients.lock() {
                clients.remove(&server_key);
            }
            if let Ok(mut c) = client.child.lock() {
                let _ = c.kill();
            }
            Err(err)
        }
    }
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub fn lsp_stop(state: State<'_, LspState>, server_key: String) -> Result<(), String> {
    let client = {
        let mut clients = state
            .clients
            .lock()
            .map_err(|_| "LSP state lock poisoned".to_string())?;
        clients.remove(&server_key)
    };
    if let Some(c) = client {
        let _ = c.send_notification("exit", json!(null));
        if let Ok(mut child) = c.child.lock() {
            let _ = child.kill();
        }
    }
    Ok(())
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub fn lsp_status(state: State<'_, LspState>) -> Result<Vec<LspServerInfo>, String> {
    let clients = state
        .clients
        .lock()
        .map_err(|_| "LSP state lock poisoned".to_string())?;
    Ok(clients
        .iter()
        .map(|(k, v)| LspServerInfo {
            server_key: k.clone(),
            command: v.command.clone(),
        })
        .collect())
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub fn lsp_notify(
    state: State<'_, LspState>,
    server_key: String,
    method: String,
    params: Value,
) -> Result<(), String> {
    let client = {
        let clients = state
            .clients
            .lock()
            .map_err(|_| "LSP state lock poisoned".to_string())?;
        clients.get(&server_key).cloned()
    };
    let client = client.ok_or_else(|| format!("LSP server not running: {server_key}"))?;
    client.send_notification(&method, params)
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub async fn lsp_request(
    state: State<'_, LspState>,
    server_key: String,
    method: String,
    params: Value,
    timeout_ms: Option<u64>,
) -> Result<Value, String> {
    let client = {
        let clients = state
            .clients
            .lock()
            .map_err(|_| "LSP state lock poisoned".to_string())?;
        clients.get(&server_key).cloned()
    };
    let client = client.ok_or_else(|| format!("LSP server not running: {server_key}"))?;
    let timeout = timeout_ms.unwrap_or(5000);
    crate::rt::async_runtime::spawn_blocking(move || client.send_request(&method, params, timeout))
        .await
        .map_err(|e| format!("LSP task failed: {e}"))?
}
