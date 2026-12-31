use reqwest::Client;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::io::{BufRead, BufReader, Write};
use std::path::PathBuf;
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{mpsc, Arc, Mutex};
use std::time::Duration;
use crate::rt::State;

use crate::proxy::{ProxyScope, ProxyState};

#[cfg(windows)]
use std::os::windows::process::CommandExt;

enum McpTransport {
    Stdio {
        stdin: Arc<Mutex<ChildStdin>>,
        pending: Arc<Mutex<HashMap<u64, mpsc::Sender<Value>>>>,
        child: Mutex<Child>,
    },
    Http {
        url: String,
        headers: HashMap<String, String>,
    },
}

struct McpConnection {
    id: String,
    transport: McpTransport,
    next_id: AtomicU64,
    tools: Vec<Value>,
    resources: Vec<Value>,
}

pub struct McpState {
    servers: Mutex<HashMap<String, Arc<McpConnection>>>,
}

impl McpState {
    pub fn new() -> Self {
        Self {
            servers: Mutex::new(HashMap::new()),
        }
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct McpConnectArgs {
    pub server_id: String,
    pub transport: String,
    pub command: Option<String>,
    pub args: Option<Vec<String>>,
    pub env: Option<HashMap<String, String>>,
    pub url: Option<String>,
    pub headers: Option<HashMap<String, String>>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct McpServerSnapshot {
    pub id: String,
    pub transport: String,
    pub tools: Vec<Value>,
    pub resources: Vec<Value>,
}

fn resolve_executable(command: &str) -> PathBuf {
    let p = std::path::Path::new(command);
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

fn write_stdio_json(stdin: &Arc<Mutex<ChildStdin>>, msg: &Value) -> Result<(), String> {
    let mut line =
        serde_json::to_string(msg).map_err(|e| format!("Failed to serialize MCP JSON: {e}"))?;
    line.push('\n');
    let mut guard = stdin
        .lock()
        .map_err(|_| "MCP stdin lock poisoned".to_string())?;
    guard
        .write_all(line.as_bytes())
        .map_err(|e| format!("Failed to write to MCP server: {e}"))?;
    guard
        .flush()
        .map_err(|e| format!("Failed to flush MCP server: {e}"))?;
    Ok(())
}

async fn send_mcp_request(
    client: &Client,
    conn: &Arc<McpConnection>,
    method: &str,
    params: Value,
) -> Result<Value, String> {
    let id = conn.next_id.fetch_add(1, Ordering::SeqCst);
    let payload = json!({
        "jsonrpc": "2.0",
        "id": id,
        "method": method,
        "params": params,
    });

    match &conn.transport {
        McpTransport::Stdio { stdin, pending, .. } => {
            let (tx, rx) = mpsc::channel();
            {
                let mut map = pending
                    .lock()
                    .map_err(|_| "MCP pending lock poisoned".to_string())?;
                map.insert(id, tx);
            }
            if let Err(err) = write_stdio_json(stdin, &payload) {
                if let Ok(mut map) = pending.lock() {
                    map.remove(&id);
                }
                return Err(err);
            }

            let pending_clone = Arc::clone(pending);
            let method_owned = method.to_string();
            crate::rt::async_runtime::spawn_blocking(move || {
                match rx.recv_timeout(Duration::from_secs(20)) {
                    Ok(resp) => {
                        if let Some(err) = resp.get("error") {
                            Err(format!("MCP error: {err}"))
                        } else {
                            Ok(resp.get("result").cloned().unwrap_or(Value::Null))
                        }
                    }
                    Err(_) => {
                        if let Ok(mut map) = pending_clone.lock() {
                            map.remove(&id);
                        }
                        Err(format!("MCP request '{method_owned}' timed out"))
                    }
                }
            })
            .await
            .map_err(|e| format!("MCP task error: {e}"))?
        }
        McpTransport::Http { url, headers } => {
            let mut builder = client
                .post(url)
                .header("Accept", "application/json, text/event-stream")
                .json(&payload);
            for (k, v) in headers {
                builder = builder.header(k, v);
            }
            let resp = builder
                .send()
                .await
                .map_err(|e| format!("MCP HTTP error: {e}"))?;
            if !resp.status().is_success() {
                let status = resp.status();
                let body = resp.text().await.unwrap_or_default();
                return Err(format!("MCP HTTP {status}: {body}"));
            }
            let body_text = resp
                .text()
                .await
                .map_err(|e| format!("Failed reading MCP HTTP body: {e}"))?;

            // Support both plain JSON and SSE-wrapped JSON-RPC responses
            let json_str = if body_text.trim_start().starts_with("data:")
                || body_text.contains("\ndata:")
            {
                body_text
                    .lines()
                    .find_map(|line| {
                        let t = line.trim();
                        if t.starts_with("data:") {
                            Some(t.trim_start_matches("data:").trim())
                        } else {
                            None
                        }
                    })
                    .unwrap_or(&body_text)
            } else {
                &body_text
            };

            let parsed: Value = serde_json::from_str(json_str)
                .map_err(|e| format!("Invalid MCP JSON response: {e}"))?;
            if let Some(err) = parsed.get("error") {
                return Err(format!("MCP error: {err}"));
            }
            Ok(parsed.get("result").cloned().unwrap_or(Value::Null))
        }
    }
}

async fn send_mcp_notification(
    client: &Client,
    conn: &Arc<McpConnection>,
    method: &str,
    params: Value,
) {
    let payload = json!({
        "jsonrpc": "2.0",
        "method": method,
        "params": params,
    });
    match &conn.transport {
        McpTransport::Stdio { stdin, .. } => {
            let _ = write_stdio_json(stdin, &payload);
        }
        McpTransport::Http { url, headers } => {
            let mut builder = client
                .post(url)
                .header("Accept", "application/json, text/event-stream")
                .json(&payload);
            for (k, v) in headers {
                builder = builder.header(k, v);
            }
            let _ = builder.send().await;
        }
    }
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub async fn mcp_connect(
    state: State<'_, McpState>,
    proxy_state: State<'_, ProxyState>,
    args: McpConnectArgs,
) -> Result<McpServerSnapshot, String> {
    let client = proxy_state.build_client(ProxyScope::Mcp, Duration::from_secs(30))?;

    // Disconnect previous instance with the same ID if present
    let prev = {
        let mut servers = state
            .servers
            .lock()
            .map_err(|_| "MCP state lock poisoned".to_string())?;
        servers.remove(&args.server_id)
    };
    if let Some(old) = prev {
        if let McpTransport::Stdio { child, .. } = &old.transport {
            if let Ok(mut c) = child.lock() {
                let _ = c.kill();
            }
        }
    }

    let transport = if args.transport == "http" {
        let url = args
            .url
            .filter(|u| !u.trim().is_empty())
            .ok_or_else(|| "MCP HTTP URL is required".to_string())?;
        McpTransport::Http {
            url,
            headers: args.headers.unwrap_or_default(),
        }
    } else {
        let command = args
            .command
            .filter(|c| !c.trim().is_empty())
            .ok_or_else(|| "MCP command is required".to_string())?;
        let resolved = resolve_executable(command.trim());
        let mut cmd = Command::new(&resolved);
        if let Some(cmd_args) = args.args {
            cmd.args(cmd_args);
        }
        if let Some(env_map) = args.env {
            for (k, v) in env_map {
                cmd.env(k, v);
            }
        }
        cmd.stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null());
        #[cfg(windows)]
        {
            const CREATE_NO_WINDOW: u32 = 0x08000000;
            cmd.creation_flags(CREATE_NO_WINDOW);
        }

        let mut child = cmd
            .spawn()
            .map_err(|e| format!("Failed to spawn MCP server '{command}': {e}"))?;
        let child_stdin = child
            .stdin
            .take()
            .ok_or_else(|| "Failed to capture MCP stdin".to_string())?;
        let child_stdout = child
            .stdout
            .take()
            .ok_or_else(|| "Failed to capture MCP stdout".to_string())?;

        let stdin_arc = Arc::new(Mutex::new(child_stdin));
        let pending_arc: Arc<Mutex<HashMap<u64, mpsc::Sender<Value>>>> =
            Arc::new(Mutex::new(HashMap::new()));
        let pending_reader = Arc::clone(&pending_arc);

        std::thread::spawn(move || {
            let mut reader = BufReader::new(child_stdout);
            let mut line = String::new();
            loop {
                line.clear();
                match reader.read_line(&mut line) {
                    Ok(0) | Err(_) => break,
                    Ok(_) => {
                        let trimmed = line.trim();
                        if trimmed.is_empty() {
                            continue;
                        }
                        if let Ok(msg) = serde_json::from_str::<Value>(trimmed) {
                            if let Some(id) = msg.get("id").and_then(|v| v.as_u64()) {
                                if let Ok(mut map) = pending_reader.lock() {
                                    if let Some(tx) = map.remove(&id) {
                                        let _ = tx.send(msg);
                                    }
                                }
                            }
                        }
                    }
                }
            }
        });

        McpTransport::Stdio {
            stdin: stdin_arc,
            pending: pending_arc,
            child: Mutex::new(child),
        }
    };

    let temp_conn = Arc::new(McpConnection {
        id: args.server_id.clone(),
        transport,
        next_id: AtomicU64::new(1),
        tools: Vec::new(),
        resources: Vec::new(),
    });

    send_mcp_request(
        &client,
        &temp_conn,
        "initialize",
        json!({
            "protocolVersion": "2024-11-05",
            "capabilities": {},
            "clientInfo": {
                "name": "velox-ide",
                "version": "0.3.0"
            }
        }),
    )
    .await?;

    send_mcp_notification(&client, &temp_conn, "notifications/initialized", json!({})).await;

    let tools_res = send_mcp_request(&client, &temp_conn, "tools/list", json!({})).await;
    let tools = tools_res
        .ok()
        .and_then(|v| v.get("tools").and_then(|t| t.as_array()).cloned())
        .unwrap_or_default();

    let res_res = send_mcp_request(&client, &temp_conn, "resources/list", json!({})).await;
    let resources = res_res
        .ok()
        .and_then(|v| v.get("resources").and_then(|r| r.as_array()).cloned())
        .unwrap_or_default();

    let transport_label = match &temp_conn.transport {
        McpTransport::Stdio { .. } => "stdio".to_string(),
        McpTransport::Http { .. } => "http".to_string(),
    };

    // Move transport into final immutable-metadata connection
    let final_conn = match Arc::try_unwrap(temp_conn) {
        Ok(mut inner) => {
            inner.tools = tools.clone();
            inner.resources = resources.clone();
            Arc::new(inner)
        }
        Err(arc) => arc,
    };

    {
        let mut servers = state
            .servers
            .lock()
            .map_err(|_| "MCP state lock poisoned".to_string())?;
        servers.insert(args.server_id.clone(), final_conn);
    }

    Ok(McpServerSnapshot {
        id: args.server_id,
        transport: transport_label,
        tools,
        resources,
    })
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub fn mcp_disconnect(state: State<'_, McpState>, server_id: String) -> Result<(), String> {
    let removed = {
        let mut servers = state
            .servers
            .lock()
            .map_err(|_| "MCP state lock poisoned".to_string())?;
        servers.remove(&server_id)
    };
    if let Some(conn) = removed {
        if let McpTransport::Stdio { child, .. } = &conn.transport {
            if let Ok(mut c) = child.lock() {
                let _ = c.kill();
            }
        }
    }
    Ok(())
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub fn mcp_list_servers(state: State<'_, McpState>) -> Result<Vec<McpServerSnapshot>, String> {
    let servers = state
        .servers
        .lock()
        .map_err(|_| "MCP state lock poisoned".to_string())?;
    Ok(servers
        .values()
        .map(|conn| McpServerSnapshot {
            id: conn.id.clone(),
            transport: match &conn.transport {
                McpTransport::Stdio { .. } => "stdio".to_string(),
                McpTransport::Http { .. } => "http".to_string(),
            },
            tools: conn.tools.clone(),
            resources: conn.resources.clone(),
        })
        .collect())
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub async fn mcp_call_tool(
    state: State<'_, McpState>,
    proxy_state: State<'_, ProxyState>,
    server_id: String,
    tool_name: String,
    arguments: Value,
) -> Result<Value, String> {
    let conn = {
        let servers = state
            .servers
            .lock()
            .map_err(|_| "MCP state lock poisoned".to_string())?;
        servers
            .get(&server_id)
            .cloned()
            .ok_or_else(|| format!("MCP server not connected: {server_id}"))?
    };
    let client = proxy_state.build_client(ProxyScope::Mcp, Duration::from_secs(30))?;
    send_mcp_request(
        &client,
        &conn,
        "tools/call",
        json!({
            "name": tool_name,
            "arguments": arguments
        }),
    )
    .await
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub async fn mcp_read_resource(
    state: State<'_, McpState>,
    proxy_state: State<'_, ProxyState>,
    server_id: String,
    uri: String,
) -> Result<Value, String> {
    let conn = {
        let servers = state
            .servers
            .lock()
            .map_err(|_| "MCP state lock poisoned".to_string())?;
        servers
            .get(&server_id)
            .cloned()
            .ok_or_else(|| format!("MCP server not connected: {server_id}"))?
    };
    let client = proxy_state.build_client(ProxyScope::Mcp, Duration::from_secs(30))?;
    send_mcp_request(&client, &conn, "resources/read", json!({ "uri": uri })).await
}
