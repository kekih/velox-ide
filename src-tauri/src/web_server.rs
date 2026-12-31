#[cfg(feature = "desktop")]
use futures_util::{SinkExt, StreamExt};
use serde::Serialize;
use serde_json::{json, Value};
use std::net::UdpSocket;
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::{Arc, RwLock};
use std::time::{SystemTime, UNIX_EPOCH};
use crate::rt::{AppHandle, Listener, Manager, State};
#[cfg(feature = "desktop")]
use tokio::io::{AsyncReadExt, AsyncWriteExt};
#[cfg(feature = "desktop")]
use tokio::net::{TcpListener, TcpStream};
use tokio::sync::{broadcast, watch};
#[cfg(feature = "desktop")]
use tokio_tungstenite::{
    accept_async_with_config,
    tungstenite::{protocol::WebSocketConfig, Message},
};

use crate::{
    ai, android, collab, extensions, fs_ops, git, github, java, knowledge, linux, lsp, mcp, proxy,
    python, settings, terminal, updater,
};

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WebServerStatus {
    pub supported: bool,
    pub running: bool,
    pub port: u16,
    pub bind_all: bool,
    pub password: String,
    pub local_url: String,
    pub lan_url: Option<String>,
    pub active_clients: usize,
}

struct WebServerInner {
    running: bool,
    port: u16,
    bind_all: bool,
    password: String,
    local_url: String,
    lan_url: Option<String>,
    stop_tx: Option<watch::Sender<bool>>,
}

pub struct WebServerState {
    inner: RwLock<WebServerInner>,
    active_clients: Arc<AtomicUsize>,
    event_tx: broadcast::Sender<String>,
    listeners_attached: AtomicBool,
}

impl WebServerState {
    pub fn new() -> Self {
        let (tx, _) = broadcast::channel(512);
        Self {
            inner: RwLock::new(WebServerInner {
                running: false,
                port: 8484,
                bind_all: false,
                password: generate_token(),
                local_url: String::new(),
                lan_url: None,
                stop_tx: None,
            }),
            active_clients: Arc::new(AtomicUsize::new(0)),
            event_tx: tx,
            listeners_attached: AtomicBool::new(false),
        }
    }

    fn snapshot(&self) -> WebServerStatus {
        let g = self.inner.read().ok();
        let clients = self.active_clients.load(Ordering::Relaxed);
        if let Some(guard) = g {
            WebServerStatus {
                supported: cfg!(target_os = "android"),
                running: guard.running,
                port: guard.port,
                bind_all: guard.bind_all,
                password: guard.password.clone(),
                local_url: guard.local_url.clone(),
                lan_url: guard.lan_url.clone(),
                active_clients: clients,
            }
        } else {
            WebServerStatus {
                supported: cfg!(target_os = "android"),
                running: false,
                port: 8484,
                bind_all: false,
                password: String::new(),
                local_url: String::new(),
                lan_url: None,
                active_clients: clients,
            }
        }
    }
}

fn generate_token() -> String {
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(123456789);
    let mut x = nanos ^ 0x5f3759df9a2c4b11u128;
    const CHARS: &[u8] = b"abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
    let mut out = String::with_capacity(14);
    for _ in 0..14 {
        x = x.wrapping_mul(6364136223846793005).wrapping_add(1442695040888963407);
        let idx = ((x >> 32) as usize) % CHARS.len();
        out.push(CHARS[idx] as char);
    }
    out
}

fn detect_lan_ip() -> Option<String> {
    let sock = UdpSocket::bind("0.0.0.0:0").ok()?;
    sock.connect("8.8.8.8:80").ok()?;
    let addr = sock.local_addr().ok()?;
    let ip = addr.ip().to_string();
    if ip == "127.0.0.1" || ip == "0.0.0.0" {
        None
    } else {
        Some(ip)
    }
}

#[cfg(feature = "desktop")]
fn ws_config() -> WebSocketConfig {
    let mut cfg = WebSocketConfig::default();
    cfg.max_message_size = Some(16 * 1024 * 1024);
    cfg.max_frame_size = Some(4 * 1024 * 1024);
    cfg
}

pub fn attach_event_forwarders(app: &AppHandle, event_tx: &broadcast::Sender<String>) {
    let events = [
        "ai-stream",
        "pty-output",
        "pty-exit",
        "java-run-output",
        "java-run-exit",
        "python-run-output",
        "python-run-exit",
        "android-run-output",
        "android-run-exit",
        "android-logcat-line",
        "collab-state",
        "collab-file-loaded",
        "collab-doc-update",
        "collab-chat-message",
        "collab-presence",
        "collab-error",
        "lsp-notification",
        "updater-progress",
    ];
    for ev_name in events {
        let tx = event_tx.clone();
        let name_owned = ev_name.to_string();
        app.listen(ev_name, move |ev| {
            let payload_val: Value =
                serde_json::from_str(ev.payload()).unwrap_or_else(|_| json!(ev.payload()));
            let frame = json!({
                "event": name_owned,
                "payload": payload_val,
            })
            .to_string();
            let _ = tx.send(frame);
        });
    }
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub fn web_server_is_supported() -> bool {
    cfg!(target_os = "android")
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub fn web_server_status(state: State<'_, WebServerState>) -> Result<WebServerStatus, String> {
    Ok(state.snapshot())
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub fn web_server_stop(state: State<'_, WebServerState>) -> Result<WebServerStatus, String> {
    if let Ok(mut g) = state.inner.write() {
        if let Some(tx) = g.stop_tx.take() {
            let _ = tx.send(true);
        }
        g.running = false;
        g.local_url.clear();
        g.lan_url = None;
    }
    Ok(state.snapshot())
}

#[cfg(feature = "desktop")]
#[cfg_attr(feature = "desktop", tauri::command)]
pub async fn web_server_start(
    app: AppHandle,
    state: State<'_, WebServerState>,
    port: u16,
    bind_all: bool,
    password: Option<String>,
) -> Result<WebServerStatus, String> {
    if !cfg!(target_os = "android") {
        return Err(
            "Velox Web (code-server) работает эксклюзивно только на телефонах (Android 15+)."
                .to_string(),
        );
    }

    // Stop any previous instance cleanly
    if let Ok(mut g) = state.inner.write() {
        if let Some(tx) = g.stop_tx.take() {
            let _ = tx.send(true);
        }
        g.running = false;
    }

    if !state.listeners_attached.swap(true, Ordering::SeqCst) {
        attach_event_forwarders(&app, &state.event_tx);
    }

    let chosen_port = if port == 0 { 8484 } else { port };
    let pass = password
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| {
            state
                .inner
                .read()
                .map(|g| g.password.clone())
                .unwrap_or_else(|_| generate_token())
        });

    let bind_ip = if bind_all { "0.0.0.0" } else { "127.0.0.1" };
    let listener = TcpListener::bind(format!("{bind_ip}:{chosen_port}"))
        .await
        .map_err(|e| format!("Failed starting Velox Web on port {chosen_port}: {e}"))?;

    let local_url = format!("http://127.0.0.1:{chosen_port}/?token={pass}");
    let lan_url = if bind_all {
        detect_lan_ip().map(|ip| format!("http://{ip}:{chosen_port}/?token={pass}"))
    } else {
        None
    };

    let (stop_tx, stop_rx) = watch::channel(false);
    if let Ok(mut g) = state.inner.write() {
        g.running = true;
        g.port = chosen_port;
        g.bind_all = bind_all;
        g.password = pass.clone();
        g.local_url = local_url;
        g.lan_url = lan_url;
        g.stop_tx = Some(stop_tx);
    }

    let app_srv = app.clone();
    let expected_token = Arc::new(pass);
    let event_tx = state.event_tx.clone();
    let clients_counter = Arc::clone(&state.active_clients);

    crate::rt::async_runtime::spawn(async move {
        let mut stop = stop_rx;
        loop {
            tokio::select! {
                _ = stop.changed() => {
                    if *stop.borrow() {
                        break;
                    }
                }
                accept_res = listener.accept() => {
                    let Ok((stream, _peer)) = accept_res else {
                        continue;
                    };
                    let _ = stream.set_nodelay(true);
                    let app_c = app_srv.clone();
                    let tok_c = Arc::clone(&expected_token);
                    let ev_tx = event_tx.clone();
                    let counter = Arc::clone(&clients_counter);
                    crate::rt::async_runtime::spawn(async move {
                        handle_connection(stream, app_c, tok_c, ev_tx, counter).await;
                    });
                }
            }
        }
    });

    Ok(state.snapshot())
}

fn extract_query_param(path_and_query: &str, key: &str) -> Option<String> {
    let (_, query) = path_and_query.split_once('?')?;
    for pair in query.split('&') {
        if let Some((k, v)) = pair.split_once('=') {
            if k == key {
                return Some(url_decode(v));
            }
        }
    }
    None
}

fn url_decode(raw: &str) -> String {
    let bytes = raw.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let Ok(hex) = std::str::from_utf8(&bytes[i + 1..i + 3]) {
                if let Ok(val) = u8::from_str_radix(hex, 16) {
                    out.push(val);
                    i += 3;
                    continue;
                }
            }
        } else if bytes[i] == b'+' {
            out.push(b' ');
            i += 1;
            continue;
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

fn extract_cookie_token(headers_raw: &str) -> Option<String> {
    for line in headers_raw.lines() {
        let lower = line.to_ascii_lowercase();
        if lower.starts_with("cookie:") {
            let val = line[7..].trim();
            for part in val.split(';') {
                if let Some((k, v)) = part.trim().split_once('=') {
                    if k.trim() == "velox_web_token" {
                        return Some(v.trim().to_string());
                    }
                }
            }
        }
    }
    None
}

fn extract_bearer_token(headers_raw: &str) -> Option<String> {
    for line in headers_raw.lines() {
        let lower = line.to_ascii_lowercase();
        if lower.starts_with("authorization:") {
            let val = line[14..].trim();
            if let Some(tok) = val.strip_prefix("Bearer ").or_else(|| val.strip_prefix("bearer ")) {
                return Some(tok.trim().to_string());
            }
        }
    }
    None
}

fn is_authorized(path_and_query: &str, headers_raw: &str, expected: &str) -> bool {
    if let Some(t) = extract_query_param(path_and_query, "token") {
        if t == expected {
            return true;
        }
    }
    if let Some(t) = extract_bearer_token(headers_raw) {
        if t == expected {
            return true;
        }
    }
    if let Some(t) = extract_cookie_token(headers_raw) {
        if t == expected {
            return true;
        }
    }
    false
}

#[cfg(feature = "desktop")]
async fn write_http_response(
    stream: &mut TcpStream,
    status: &str,
    content_type: &str,
    extra_headers: Option<&str>,
    body: &[u8],
) {
    let mut head = format!(
        "HTTP/1.1 {status}\r\nContent-Type: {content_type}\r\nContent-Length: {}\r\nConnection: close\r\nCache-Control: no-cache\r\n",
        body.len()
    );
    if let Some(extra) = extra_headers {
        head.push_str(extra);
    }
    head.push_str("\r\n");
    let _ = stream.write_all(head.as_bytes()).await;
    let _ = stream.write_all(body).await;
    let _ = stream.flush().await;
}

#[cfg(feature = "desktop")]
async fn handle_connection(
    mut stream: TcpStream,
    app: AppHandle,
    expected_token: Arc<String>,
    event_tx: broadcast::Sender<String>,
    clients_counter: Arc<AtomicUsize>,
) {
    // Peek first to see if this is a WebSocket upgrade (keeping bytes intact for accept_async_with_config)
    let mut peek_buf = vec![0u8; 4096];
    let Ok(n_peek) = stream.peek(&mut peek_buf).await else {
        return;
    };
    if n_peek == 0 {
        return;
    }
    let peek_str = String::from_utf8_lossy(&peek_buf[..n_peek]).to_string();
    let first_line = peek_str.lines().next().unwrap_or("");
    let first_parts: Vec<&str> = first_line.split_whitespace().collect();
    let peek_method = first_parts.first().copied().unwrap_or("");
    let peek_path = first_parts.get(1).copied().unwrap_or("/");

    if peek_method == "GET" && peek_str.to_ascii_lowercase().contains("upgrade: websocket") {
        if !is_authorized(peek_path, &peek_str, &expected_token) {
            write_http_response(
                &mut stream,
                "401 Unauthorized",
                "text/plain",
                None,
                b"Unauthorized",
            )
            .await;
            return;
        }
        let Ok(ws_stream) = accept_async_with_config(stream, Some(ws_config())).await else {
            return;
        };
        clients_counter.fetch_add(1, Ordering::Relaxed);
        let (mut ws_write, mut ws_read) = ws_stream.split();
        let mut rx = event_tx.subscribe();

        let send_task = tokio::spawn(async move {
            while let Ok(msg) = rx.recv().await {
                if ws_write.send(Message::Text(msg.into())).await.is_err() {
                    break;
                }
            }
        });

        while let Some(Ok(msg)) = ws_read.next().await {
            if matches!(msg, Message::Close(_)) {
                break;
            }
        }
        send_task.abort();
        clients_counter.fetch_sub(1, Ordering::Relaxed);
        return;
    }

    // Consume standard HTTP request headers + body
    let mut buf = Vec::with_capacity(8192);
    let mut tmp = [0u8; 4096];
    let header_end;
    loop {
        let Ok(n) = stream.read(&mut tmp).await else {
            return;
        };
        if n == 0 {
            return;
        }
        buf.extend_from_slice(&tmp[..n]);
        if let Some(pos) = buf.windows(4).position(|w| w == b"\r\n\r\n") {
            header_end = pos + 4;
            break;
        }
        if buf.len() > 128 * 1024 {
            return;
        }
    }

    let headers_str = String::from_utf8_lossy(&buf[..header_end]).to_string();
    let mut lines = headers_str.lines();
    let req_line = lines.next().unwrap_or("");
    let req_parts: Vec<&str> = req_line.split_whitespace().collect();
    let method = req_parts.first().copied().unwrap_or("GET");
    let raw_target = req_parts.get(1).copied().unwrap_or("/");
    let path_only = raw_target.split('?').next().unwrap_or("/");

    let mut content_len: usize = 0;
    for line in lines {
        if line.to_ascii_lowercase().starts_with("content-length:") {
            if let Ok(len) = line[15..].trim().parse::<usize>() {
                content_len = len;
            }
        }
    }
    while buf.len() < header_end + content_len {
        let Ok(n) = stream.read(&mut tmp).await else {
            break;
        };
        if n == 0 {
            break;
        }
        buf.extend_from_slice(&tmp[..n]);
    }
    let body_bytes = &buf[header_end..(header_end + content_len).min(buf.len())];

    if method == "OPTIONS" {
        write_http_response(
            &mut stream,
            "204 No Content",
            "text/plain",
            Some("Access-Control-Allow-Origin: *\r\nAccess-Control-Allow-Headers: Content-Type, Authorization\r\n"),
            b"",
        )
        .await;
        return;
    }

    if path_only == "/api/velox/ping" {
        let authed = is_authorized(raw_target, &headers_str, &expected_token);
        let payload = json!({
            "ok": true,
            "mode": "velox-web",
            "version": env!("CARGO_PKG_VERSION"),
            "authorized": authed,
        })
        .to_string();
        write_http_response(
            &mut stream,
            "200 OK",
            "application/json; charset=utf-8",
            None,
            payload.as_bytes(),
        )
        .await;
        return;
    }

    if path_only == "/api/velox/auth" && method == "POST" {
        let parsed: Value = serde_json::from_slice(body_bytes).unwrap_or(json!({}));
        let candidate = parsed
            .get("password")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim();
        if candidate == expected_token.as_str() {
            let cookie = format!(
                "Set-Cookie: velox_web_token={}; Path=/; SameSite=Lax\r\n",
                expected_token.as_str()
            );
            let res = json!({ "ok": true, "token": expected_token.as_str() }).to_string();
            write_http_response(
                &mut stream,
                "200 OK",
                "application/json; charset=utf-8",
                Some(&cookie),
                res.as_bytes(),
            )
            .await;
        } else {
            let res = json!({ "ok": false, "error": "Invalid password / token" }).to_string();
            write_http_response(
                &mut stream,
                "401 Unauthorized",
                "application/json; charset=utf-8",
                None,
                res.as_bytes(),
            )
            .await;
        }
        return;
    }

    if path_only == "/api/velox/rpc" && method == "POST" {
        if !is_authorized(raw_target, &headers_str, &expected_token) {
            let res = json!({ "ok": false, "error": "Unauthorized" }).to_string();
            write_http_response(
                &mut stream,
                "401 Unauthorized",
                "application/json; charset=utf-8",
                None,
                res.as_bytes(),
            )
            .await;
            return;
        }
        let parsed: Value = serde_json::from_slice(body_bytes).unwrap_or(json!({}));
        let cmd = parsed.get("cmd").and_then(|v| v.as_str()).unwrap_or("");
        let args = parsed.get("args").cloned().unwrap_or_else(|| json!({}));
        match dispatch_rpc(&app, cmd, args).await {
            Ok(data) => {
                let res = json!({ "ok": true, "data": data }).to_string();
                write_http_response(
                    &mut stream,
                    "200 OK",
                    "application/json; charset=utf-8",
                    None,
                    res.as_bytes(),
                )
                .await;
            }
            Err(err) => {
                let res = json!({ "ok": false, "error": err }).to_string();
                write_http_response(
                    &mut stream,
                    "400 Bad Request",
                    "application/json; charset=utf-8",
                    None,
                    res.as_bytes(),
                )
                .await;
            }
        }
        return;
    }

    // Static asset serving from Tauri AssetResolver (the full Velox IDE React bundle)
    let clean_rel = path_only.trim_start_matches('/');
    let lookup_path = if clean_rel.is_empty() || !clean_rel.contains('.') {
        "index.html"
    } else {
        clean_rel
    };

    let resolver = app.asset_resolver();
    let asset_opt = resolver
        .get(lookup_path.to_string())
        .or_else(|| resolver.get(format!("/{lookup_path}")))
        .or_else(|| {
            if lookup_path != "index.html" {
                None
            } else {
                resolver.get("/index.html".to_string())
            }
        });

    if let Some(asset) = asset_opt {
        let mut extra = None;
        let cookie_hdr;
        if let Some(qtok) = extract_query_param(raw_target, "token") {
            if qtok == expected_token.as_str() {
                cookie_hdr = format!(
                    "Set-Cookie: velox_web_token={}; Path=/; SameSite=Lax\r\n",
                    expected_token.as_str()
                );
                extra = Some(cookie_hdr.as_str());
            }
        }
        write_http_response(&mut stream, "200 OK", &asset.mime_type, extra, &asset.bytes).await;
    } else {
        write_http_response(
            &mut stream,
            "404 Not Found",
            "text/plain",
            None,
            b"Asset not found",
        )
        .await;
    }
}

fn s_req(args: &Value, key: &str) -> Result<String, String> {
    args.get(key)
        .and_then(|v| v.as_str())
        .map(|s| s.to_string())
        .ok_or_else(|| format!("Missing parameter '{key}'"))
}

fn s_opt(args: &Value, key: &str) -> Option<String> {
    args.get(key).and_then(|v| v.as_str()).map(|s| s.to_string())
}

fn b_opt(args: &Value, key: &str, default: bool) -> bool {
    args.get(key).and_then(|v| v.as_bool()).unwrap_or(default)
}

fn from_json<T: serde::de::DeserializeOwned>(v: Value) -> Result<T, String> {
    serde_json::from_value(v).map_err(|e| format!("Invalid argument structure: {e}"))
}

fn to_json<T: Serialize>(res: Result<T, String>) -> Result<Value, String> {
    res.and_then(|v| serde_json::to_value(v).map_err(|e| format!("Serialize error: {e}")))
}

pub async fn dispatch_rpc(app: &AppHandle, cmd: &str, args: Value) -> Result<Value, String> {
    match cmd {
        // FS operations
        "list_directory" => to_json(fs_ops::list_directory(s_req(&args, "dirPath")?)),
        "read_file_content" => to_json(fs_ops::read_file_content(s_req(&args, "filePath")?)),
        "write_file_content" => to_json(fs_ops::write_file_content(
            s_req(&args, "filePath")?,
            s_req(&args, "content")?,
        )),
        "create_file" => to_json(fs_ops::create_file(s_req(&args, "filePath")?)),
        "create_directory" => to_json(fs_ops::create_directory(s_req(&args, "dirPath")?)),
        "rename_entry" => to_json(fs_ops::rename_entry(
            s_req(&args, "oldPath")?,
            s_req(&args, "newPath")?,
        )),
        "move_entry" => to_json(fs_ops::move_entry(
            s_req(&args, "sourcePath")?,
            s_req(&args, "targetDir")?,
        )),
        "delete_entry" => to_json(fs_ops::delete_entry(s_req(&args, "targetPath")?)),
        "list_workspace_files" => to_json(fs_ops::list_workspace_files(
            s_req(&args, "rootPath")?,
            args.get("limit").and_then(|v| v.as_u64()).map(|n| n as usize),
        )),
        "list_workspace_dirs" => to_json(fs_ops::list_workspace_dirs(
            s_req(&args, "rootPath")?,
            args.get("limit").and_then(|v| v.as_u64()).map(|n| n as usize),
        )),
        "validate_directory_path" => to_json(fs_ops::validate_directory_path(
            s_req(&args, "dirPath")?,
            args.get("createIfMissing").and_then(|v| v.as_bool()),
        )),
        "search_in_workspace" => to_json(fs_ops::search_in_workspace(
            s_req(&args, "rootPath")?,
            s_req(&args, "query")?,
            b_opt(&args, "caseSensitive", false),
            args.get("maxResults").and_then(|v| v.as_u64()).map(|n| n as usize),
        )),
        "read_image_data_url" => to_json(fs_ops::read_image_data_url(s_req(&args, "filePath")?)),
        "is_mobile_platform" => Ok(json!(fs_ops::is_mobile_platform())),
        "get_mobile_projects_root" => to_json(fs_ops::get_mobile_projects_root(app.clone())),
        "list_mobile_projects" => to_json(fs_ops::list_mobile_projects(app.clone())),
        "create_mobile_project" => to_json(fs_ops::create_mobile_project(
            app.clone(),
            s_req(&args, "name")?,
        )),

        // Settings
        "get_settings_path" => to_json(settings::get_settings_path(app.clone())),
        "load_settings_json" => to_json(settings::load_settings_json(app.clone())),
        "save_settings_json" => to_json(settings::save_settings_json(
            app.clone(),
            s_req(&args, "json")?,
        )),

        // Terminal
        "pty_spawn" => to_json(terminal::pty_spawn(
            app.clone(),
            app.state::<terminal::PtyState>(),
            s_req(&args, "id")?,
            s_opt(&args, "cwd"),
            args.get("cols").and_then(|v| v.as_u64()).unwrap_or(80) as u16,
            args.get("rows").and_then(|v| v.as_u64()).unwrap_or(24) as u16,
            s_opt(&args, "shellOverride"),
        )),
        "pty_write" => to_json(terminal::pty_write(
            app.state::<terminal::PtyState>(),
            s_req(&args, "id")?,
            s_req(&args, "data")?,
        )),
        "pty_resize" => to_json(terminal::pty_resize(
            app.state::<terminal::PtyState>(),
            s_req(&args, "id")?,
            args.get("cols").and_then(|v| v.as_u64()).unwrap_or(80) as u16,
            args.get("rows").and_then(|v| v.as_u64()).unwrap_or(24) as u16,
        )),
        "pty_kill" => to_json(terminal::pty_kill(
            app.state::<terminal::PtyState>(),
            s_req(&args, "id")?,
        )),

        // AI Agent & Autocomplete
        "ai_chat_stream" => {
            let req: ai::AiChatRequest = from_json(
                args.get("req").cloned().ok_or("Missing 'req'")?,
            )?;
            to_json(
                ai::ai_chat_stream(
                    app.clone(),
                    app.state::<ai::AiState>(),
                    app.state::<proxy::ProxyState>(),
                    req,
                )
                .await,
            )
        }
        "ai_chat_cancel" => to_json(ai::ai_chat_cancel(
            app.state::<ai::AiState>(),
            s_req(&args, "requestId")?,
        )),
        "ai_complete_fim" => {
            let req: ai::FimRequest = from_json(
                args.get("req").cloned().ok_or("Missing 'req'")?,
            )?;
            to_json(
                ai::ai_complete_fim(app.state::<proxy::ProxyState>(), req).await,
            )
        }
        "ai_list_models" => to_json(
            ai::ai_list_models(
                app.state::<proxy::ProxyState>(),
                s_req(&args, "provider")?,
                s_opt(&args, "baseUrl").unwrap_or_default(),
                s_opt(&args, "apiKey").unwrap_or_default(),
            )
            .await,
        ),
        "ai_web_search" => to_json(
            ai::ai_web_search(
                app.state::<proxy::ProxyState>(),
                s_req(&args, "query")?,
                args.get("maxResults").and_then(|v| v.as_u64()).map(|n| n as usize),
            )
            .await,
        ),
        "ai_fetch_webpage" => to_json(
            ai::ai_fetch_webpage(
                app.state::<proxy::ProxyState>(),
                s_req(&args, "url")?,
                args.get("maxChars").and_then(|v| v.as_u64()).map(|n| n as usize),
            )
            .await,
        ),
        "ai_run_command" => to_json(
            ai::ai_run_command(s_opt(&args, "cwd"), s_req(&args, "command")?).await,
        ),

        // Git
        "git_status" => to_json(git::git_status(app.clone(), s_req(&args, "rootPath")?)),
        "git_diff" => to_json(git::git_diff(
            app.clone(),
            s_req(&args, "rootPath")?,
            s_req(&args, "filePath")?,
            b_opt(&args, "staged", false),
        )),
        "git_stage" => to_json(git::git_stage(
            app.clone(),
            s_req(&args, "rootPath")?,
            s_req(&args, "filePath")?,
        )),
        "git_unstage" => to_json(git::git_unstage(
            app.clone(),
            s_req(&args, "rootPath")?,
            s_req(&args, "filePath")?,
        )),
        "git_stage_all" => to_json(git::git_stage_all(app.clone(), s_req(&args, "rootPath")?)),
        "git_discard" => to_json(git::git_discard(
            app.clone(),
            s_req(&args, "rootPath")?,
            s_req(&args, "filePath")?,
            b_opt(&args, "untracked", false),
        )),
        "git_commit" => to_json(git::git_commit(
            app.clone(),
            app.state::<github::GithubState>(),
            s_req(&args, "rootPath")?,
            s_req(&args, "message")?,
            args.get("stageAll").and_then(|v| v.as_bool()),
        )),
        "git_init" => to_json(git::git_init(app.clone(), s_req(&args, "rootPath")?)),
        "git_pull" => to_json(git::git_pull(
            app.clone(),
            app.state::<github::GithubState>(),
            s_req(&args, "rootPath")?,
        )),
        "git_push" => to_json(git::git_push(
            app.clone(),
            app.state::<github::GithubState>(),
            s_req(&args, "rootPath")?,
        )),

        // GitHub Account & Repo Manager
        "github_auth_status" => Ok(serde_json::to_value(github::github_auth_status(
            app.clone(),
            app.state::<github::GithubState>(),
        ))
        .unwrap_or(json!({}))),
        "github_login_pat" => to_json(
            github::github_login_pat(
                app.clone(),
                app.state::<github::GithubState>(),
                app.state::<proxy::ProxyState>(),
                s_req(&args, "token")?,
            )
            .await,
        ),
        "github_logout" => to_json(github::github_logout(
            app.clone(),
            app.state::<github::GithubState>(),
        )),
        "github_list_repos" => to_json(
            github::github_list_repos(
                app.clone(),
                app.state::<github::GithubState>(),
                app.state::<proxy::ProxyState>(),
                s_opt(&args, "query"),
            )
            .await,
        ),
        "github_create_repo" => to_json(
            github::github_create_repo(
                app.clone(),
                app.state::<github::GithubState>(),
                app.state::<proxy::ProxyState>(),
                s_req(&args, "name")?,
                s_opt(&args, "description"),
                b_opt(&args, "private", false),
                b_opt(&args, "autoInit", true),
            )
            .await,
        ),
        "github_delete_repo" => to_json(
            github::github_delete_repo(
                app.clone(),
                app.state::<github::GithubState>(),
                app.state::<proxy::ProxyState>(),
                s_req(&args, "fullName")?,
            )
            .await,
        ),
        "github_clone_repo" => to_json(
            github::github_clone_repo(
                app.clone(),
                app.state::<github::GithubState>(),
                app.state::<proxy::ProxyState>(),
                s_req(&args, "repoOrUrl")?,
                s_req(&args, "targetParentDir")?,
                s_opt(&args, "folderName"),
            )
            .await,
        ),
        "github_pull_repo" => to_json(
            github::github_pull_repo(
                app.clone(),
                app.state::<github::GithubState>(),
                app.state::<proxy::ProxyState>(),
                s_req(&args, "repoPath")?,
            )
            .await,
        ),
        "github_push_repo" => to_json(
            github::github_push_repo(
                app.clone(),
                app.state::<github::GithubState>(),
                app.state::<proxy::ProxyState>(),
                s_req(&args, "repoPath")?,
                s_opt(&args, "commitMessage"),
                b_opt(&args, "stageAll", true),
                s_opt(&args, "remote"),
                s_opt(&args, "branch"),
            )
            .await,
        ),
        "github_publish_workspace" => to_json(
            github::github_publish_workspace(
                app.clone(),
                app.state::<github::GithubState>(),
                app.state::<proxy::ProxyState>(),
                s_req(&args, "workspacePath")?,
                s_req(&args, "repoName")?,
                s_opt(&args, "description"),
                b_opt(&args, "private", false),
            )
            .await,
        ),
        "github_create_issue" => to_json(
            github::github_create_issue(
                app.clone(),
                app.state::<github::GithubState>(),
                app.state::<proxy::ProxyState>(),
                s_req(&args, "fullName")?,
                s_req(&args, "title")?,
                s_opt(&args, "body"),
            )
            .await,
        ),
        "github_create_pull_request" => to_json(
            github::github_create_pull_request(
                app.clone(),
                app.state::<github::GithubState>(),
                app.state::<proxy::ProxyState>(),
                s_req(&args, "fullName")?,
                s_req(&args, "title")?,
                s_req(&args, "head")?,
                s_req(&args, "base")?,
                s_opt(&args, "body"),
            )
            .await,
        ),
        "github_read_remote_file" => to_json(
            github::github_read_remote_file(
                app.clone(),
                app.state::<github::GithubState>(),
                app.state::<proxy::ProxyState>(),
                s_req(&args, "fullName")?,
                s_req(&args, "filePath")?,
                s_opt(&args, "gitRef"),
            )
            .await,
        ),
        "github_write_remote_file" => to_json(
            github::github_write_remote_file(
                app.clone(),
                app.state::<github::GithubState>(),
                app.state::<proxy::ProxyState>(),
                s_req(&args, "fullName")?,
                s_req(&args, "filePath")?,
                s_req(&args, "content")?,
                s_req(&args, "commitMessage")?,
                s_opt(&args, "branch"),
            )
            .await,
        ),

        // Proxy & MCP & Browser Fetch
        "proxy_apply_config" => {
            let cfg: proxy::ProxyConfig =
                from_json(args.get("config").cloned().ok_or("Missing 'config'")?)?;
            to_json(proxy::proxy_apply_config(app.state::<proxy::ProxyState>(), cfg))
        }
        "proxy_test_connection" => {
            let cfg: proxy::ProxyConfig =
                from_json(args.get("config").cloned().ok_or("Missing 'config'")?)?;
            to_json(proxy::proxy_test_connection(cfg, s_opt(&args, "testUrl")).await)
        }
        "mcp_list_servers" => to_json(mcp::mcp_list_servers(app.state::<mcp::McpState>())),
        "mcp_connect" => {
            let connect_args: mcp::McpConnectArgs =
                from_json(args.get("args").cloned().ok_or("Missing 'args'")?)?;
            to_json(
                mcp::mcp_connect(
                    app.state::<mcp::McpState>(),
                    app.state::<proxy::ProxyState>(),
                    connect_args,
                )
                .await,
            )
        }
        "mcp_disconnect" => to_json(mcp::mcp_disconnect(
            app.state::<mcp::McpState>(),
            s_req(&args, "serverId")?,
        )),
        "mcp_call_tool" => to_json(
            mcp::mcp_call_tool(
                app.state::<mcp::McpState>(),
                app.state::<proxy::ProxyState>(),
                s_req(&args, "serverId")?,
                s_req(&args, "toolName")?,
                args.get("arguments").cloned().unwrap_or(json!({})),
            )
            .await,
        ),
        "mcp_read_resource" => to_json(
            mcp::mcp_read_resource(
                app.state::<mcp::McpState>(),
                app.state::<proxy::ProxyState>(),
                s_req(&args, "serverId")?,
                s_req(&args, "uri")?,
            )
            .await,
        ),
        "browser_fetch_preview" => to_json(
            collab::browser_fetch_preview(app.state::<proxy::ProxyState>(), s_req(&args, "url")?)
                .await,
        ),

        // LSP Language Servers
        "lsp_start" => to_json(lsp::lsp_start(
            app.clone(),
            app.state::<lsp::LspState>(),
            s_req(&args, "serverKey")?,
            s_req(&args, "rootPath")?,
            s_req(&args, "rootUri")?,
            s_req(&args, "command")?,
            from_json(args.get("args").cloned().unwrap_or(json!([])))?,
        )),
        "lsp_stop" => to_json(lsp::lsp_stop(
            app.state::<lsp::LspState>(),
            s_req(&args, "serverKey")?,
        )),
        "lsp_status" => to_json(lsp::lsp_status(app.state::<lsp::LspState>())),
        "lsp_notify" => to_json(lsp::lsp_notify(
            app.state::<lsp::LspState>(),
            s_req(&args, "serverKey")?,
            s_req(&args, "method")?,
            args.get("params").cloned().unwrap_or(json!({})),
        )),
        "lsp_request" => to_json(
            lsp::lsp_request(
                app.state::<lsp::LspState>(),
                s_req(&args, "serverKey")?,
                s_req(&args, "method")?,
                args.get("params").cloned().unwrap_or(json!({})),
                args.get("timeoutMs").and_then(|v| v.as_u64()),
            )
            .await,
        ),

        // Antigravity
        "agy_get_status" => to_json(
            crate::antigravity::agy_get_status(
                app.state::<proxy::ProxyState>(),
                args.get("includeUsage").and_then(|v| v.as_bool()),
            )
            .await,
        ),
        "agy_login" => to_json(crate::antigravity::agy_login(app.state::<proxy::ProxyState>()).await),
        "agy_logout" => {
            to_json(crate::antigravity::agy_logout(app.state::<proxy::ProxyState>()).await)
        }
        "agy_list_models" => to_json(
            crate::antigravity::agy_list_models(app.state::<proxy::ProxyState>()).await,
        ),

        // Extra GitHub flows
        "github_import_gh_cli" => to_json(
            github::github_import_gh_cli(
                app.clone(),
                app.state::<github::GithubState>(),
                app.state::<proxy::ProxyState>(),
            )
            .await,
        ),
        "github_auto_connect" => to_json(
            github::github_auto_connect(
                app.clone(),
                app.state::<github::GithubState>(),
                app.state::<proxy::ProxyState>(),
                b_opt(&args, "allowInteractive", true),
            )
            .await,
        ),
        "github_device_start" => to_json(
            github::github_device_start(
                app.state::<proxy::ProxyState>(),
                s_req(&args, "clientId")?,
            )
            .await,
        ),
        "github_device_poll" => to_json(
            github::github_device_poll(
                app.clone(),
                app.state::<github::GithubState>(),
                app.state::<proxy::ProxyState>(),
                s_req(&args, "clientId")?,
                s_req(&args, "deviceCode")?,
            )
            .await,
        ),

        // Java / Python / Android inspectors & runners
        "java_decompile_supported" => to_json(Ok(java::java_decompile_supported())),
        "java_inspect_project" => to_json(Ok(java::java_inspect_project(
            s_opt(&args, "workspacePath"),
            s_opt(&args, "javaHomeOverride"),
        ))),
        "java_create_project" => to_json(java::java_create_project(
            s_req(&args, "parentDir")?,
            s_req(&args, "projectName")?,
            s_req(&args, "groupId")?,
            s_req(&args, "template")?,
            from_json(args.get("minecraft").cloned().unwrap_or(json!(null)))?,
        )),
        "java_run_action" => to_json(java::java_run_action(
            app.clone(),
            app.state::<java::JavaRunState>(),
            s_req(&args, "runId")?,
            s_req(&args, "workspacePath")?,
            s_req(&args, "actionKind")?,
            s_opt(&args, "target"),
            s_opt(&args, "extraArgs"),
            s_opt(&args, "javaHomeOverride"),
        )),
        "java_stop_run" => to_json(java::java_stop_run(
            app.state::<java::JavaRunState>(),
            s_req(&args, "runId")?,
        )),
        "python_inspect_project" => to_json(Ok(python::python_inspect_project(
            s_opt(&args, "workspacePath"),
            s_opt(&args, "pythonPathOverride"),
        ))),
        "python_create_project" => to_json(python::python_create_project(
            s_req(&args, "parentDir")?,
            s_req(&args, "projectName")?,
            s_req(&args, "template")?,
            b_opt(&args, "createVenv", false),
            s_opt(&args, "pythonPathOverride"),
        )),
        "python_run_action" => to_json(python::python_run_action(
            app.clone(),
            app.state::<python::PythonRunState>(),
            s_req(&args, "runId")?,
            s_req(&args, "workspacePath")?,
            s_req(&args, "actionKind")?,
            s_opt(&args, "target"),
            s_opt(&args, "extraArgs"),
            s_opt(&args, "pythonPathOverride"),
        )),
        "python_stop_run" => to_json(python::python_stop_run(
            app.state::<python::PythonRunState>(),
            s_req(&args, "runId")?,
        )),
        "android_inspect_project" => to_json(
            android::android_inspect_project(
                s_opt(&args, "workspacePath"),
                s_opt(&args, "androidSdkOverride"),
            )
            .await,
        ),
        "android_create_project" => to_json(
            android::android_create_project(
                s_req(&args, "parentDir")?,
                s_req(&args, "projectName")?,
                s_req(&args, "packageName")?,
                s_req(&args, "template")?,
                args.get("minSdk").and_then(|v| v.as_u64()).unwrap_or(24) as u32,
            )
            .await,
        ),
        "android_run_action" => to_json(
            android::android_run_action(
                app.clone(),
                app.state::<android::AndroidRunState>(),
                s_req(&args, "runId")?,
                s_opt(&args, "workspacePath"),
                s_req(&args, "actionKind")?,
                s_opt(&args, "target"),
                s_opt(&args, "deviceSerial"),
                s_opt(&args, "extraArgs"),
                s_opt(&args, "androidSdkOverride"),
            )
            .await,
        ),
        "android_stop_run" => to_json(
            android::android_stop_run(
                app.state::<android::AndroidRunState>(),
                s_req(&args, "runId")?,
            )
            .await,
        ),

        // Collaboration
        "collab_status" => to_json(collab::collab_status(app.state::<collab::CollabState>()).await),
        "collab_stop" => {
            collab::collab_stop(app.clone(), app.state::<collab::CollabState>()).await;
            Ok(json!(null))
        }
        "collab_host_start" => to_json(
            collab::collab_host_start(
                app.clone(),
                app.state::<collab::CollabState>(),
                s_req(&args, "workspacePath")?,
                s_req(&args, "displayName")?,
                args.get("port").and_then(|v| v.as_u64()).unwrap_or(0) as u16,
                s_req(&args, "token")?,
                s_req(&args, "accessMode")?,
                from_json(args.get("allowedPaths").cloned().unwrap_or(json!([])))?,
            )
            .await,
        ),
        "collab_host_update_acl" => to_json(
            collab::collab_host_update_acl(
                app.clone(),
                app.state::<collab::CollabState>(),
                s_req(&args, "accessMode")?,
                from_json(args.get("allowedPaths").cloned().unwrap_or(json!([])))?,
                from_json(args.get("memberOverrides").cloned().unwrap_or(json!([])))?,
            )
            .await,
        ),
        "collab_join" => to_json(
            collab::collab_join(
                app.clone(),
                app.state::<collab::CollabState>(),
                s_req(&args, "url")?,
                s_req(&args, "displayName")?,
                s_req(&args, "token")?,
            )
            .await,
        ),
        "collab_request_file" => to_json(
            collab::collab_request_file(
                app.state::<collab::CollabState>(),
                s_req(&args, "relPath")?,
            )
            .await,
        ),
        "collab_send_chat" => to_json(
            collab::collab_send_chat(
                app.clone(),
                app.state::<collab::CollabState>(),
                s_req(&args, "text")?,
                from_json(args.get("mentions").cloned().unwrap_or(json!([])))?,
                from_json(args.get("fileTags").cloned().unwrap_or(json!([])))?,
            )
            .await,
        ),
        "collab_send_doc_update" => to_json(
            collab::collab_send_doc_update(
                app.state::<collab::CollabState>(),
                s_req(&args, "relPath")?,
                s_req(&args, "content")?,
                b_opt(&args, "save", false),
            )
            .await,
        ),
        "collab_send_presence" => to_json(
            collab::collab_send_presence(
                app.state::<collab::CollabState>(),
                from_json(args.get("payload").cloned().ok_or("Missing 'payload'")?)?,
            )
            .await,
        ),
        "collab_create_file" => to_json(
            collab::collab_create_file(
                app.clone(),
                app.state::<collab::CollabState>(),
                s_req(&args, "relPath")?,
            )
            .await,
        ),
        "collab_create_dir" => to_json(
            collab::collab_create_dir(
                app.clone(),
                app.state::<collab::CollabState>(),
                s_req(&args, "relPath")?,
            )
            .await,
        ),
        "collab_rename_entry" => to_json(
            collab::collab_rename_entry(
                app.clone(),
                app.state::<collab::CollabState>(),
                s_req(&args, "oldRelPath")?,
                s_req(&args, "newRelPath")?,
            )
            .await,
        ),
        "collab_move_entry" => to_json(
            collab::collab_move_entry(
                app.clone(),
                app.state::<collab::CollabState>(),
                s_req(&args, "sourceRelPath")?,
                s_req(&args, "targetRelDir")?,
            )
            .await,
        ),
        "collab_delete_entry" => to_json(
            collab::collab_delete_entry(
                app.clone(),
                app.state::<collab::CollabState>(),
                s_req(&args, "relPath")?,
            )
            .await,
        ),
        "collab_refresh_workspace" => to_json(
            collab::collab_refresh_workspace(
                app.clone(),
                app.state::<collab::CollabState>(),
            )
            .await,
        ),

        // Updater & Web Server info
        "updater_current_version" => Ok(json!(updater::updater_current_version())),
        "updater_check_github" => to_json(
            updater::updater_check_github(app.state::<proxy::ProxyState>()).await,
        ),
        "web_server_is_supported" => Ok(json!(web_server_is_supported())),
        "web_server_status" => to_json(web_server_status(app.state::<WebServerState>())),

        // Android Linux Container (Ubuntu / Debian)
        "linux_is_supported" => Ok(json!(linux::linux_is_supported())),
        "linux_status" => to_json(linux::linux_status(
            app.clone(),
            app.state::<linux::LinuxState>(),
        )),
        "linux_install" => to_json(
            linux::linux_install(
                app.clone(),
                app.state::<linux::LinuxState>(),
                app.state::<proxy::ProxyState>(),
                s_req(&args, "distro")?,
                s_opt(&args, "customUrl"),
            )
            .await,
        ),
        "linux_remove" => to_json(linux::linux_remove(
            app.clone(),
            app.state::<linux::LinuxState>(),
            s_req(&args, "distro")?,
        )),
        "linux_save_config" => {
            let cfg: linux::LinuxConfig = from_json(
                args.get("config").cloned().ok_or("Missing 'config'")?,
            )?;
            to_json(
                linux::linux_save_config(
                    app.clone(),
                    app.state::<linux::LinuxState>(),
                    app.state::<proxy::ProxyState>(),
                    cfg,
                )
                .await,
            )
        }
        "linux_exec" => to_json(
            linux::linux_exec(
                app.clone(),
                app.state::<linux::LinuxState>(),
                app.state::<proxy::ProxyState>(),
                s_req(&args, "command")?,
                s_opt(&args, "cwd"),
                s_opt(&args, "distro"),
                s_opt(&args, "workspacePath"),
                args.get("background").and_then(|v| v.as_bool()),
                args.get("timeoutSecs").and_then(|v| v.as_u64()),
            )
            .await,
        ),
        "linux_stop_exec" => to_json(linux::linux_stop_exec(
            app.state::<linux::LinuxState>(),
            s_req(&args, "runId")?,
        )),
        "linux_list_running" => to_json(linux::linux_list_running(
            app.state::<linux::LinuxState>(),
        )),
        "linux_diagnostics" => to_json(
            linux::linux_diagnostics(
                app.clone(),
                app.state::<linux::LinuxState>(),
                app.state::<proxy::ProxyState>(),
                s_opt(&args, "distro"),
            )
            .await,
        ),
        "linux_bootstrap_dev" => to_json(
            linux::linux_bootstrap_dev(
                app.clone(),
                app.state::<linux::LinuxState>(),
                app.state::<proxy::ProxyState>(),
                s_opt(&args, "distro"),
                s_req(&args, "stack")?,
            )
            .await,
        ),
        "linux_apt_clean" => to_json(
            linux::linux_apt_clean(
                app.clone(),
                app.state::<linux::LinuxState>(),
                app.state::<proxy::ProxyState>(),
                s_opt(&args, "distro"),
            )
            .await,
        ),
        "linux_list_fs" => to_json(linux::linux_list_fs(
            app.clone(),
            app.state::<linux::LinuxState>(),
            s_opt(&args, "distro"),
            s_opt(&args, "subPath"),
        )),
        "linux_create_entry" => to_json(linux::linux_create_entry(
            app.clone(),
            app.state::<linux::LinuxState>(),
            s_opt(&args, "distro"),
            s_req(&args, "subPath")?,
            b_opt(&args, "isDir", false),
        )),
        "linux_delete_entry" => to_json(linux::linux_delete_entry(
            app.clone(),
            app.state::<linux::LinuxState>(),
            s_opt(&args, "distro"),
            s_req(&args, "subPath")?,
        )),

        // Extensions
        "ext_list" => to_json(extensions::ext_list(app.clone())),
        "ext_install_bundle" => to_json(extensions::ext_install_bundle(
            app.clone(),
            s_req(&args, "manifestJson")?,
            s_req(&args, "code")?,
            s_opt(&args, "readme"),
        )),
        "ext_create_template" => to_json(extensions::ext_create_template(
            app.clone(),
            s_req(&args, "id")?,
            s_req(&args, "name")?,
            s_req(&args, "description")?,
            s_opt(&args, "publisher"),
        )),
        "ext_import_package" => to_json(extensions::ext_import_package(
            app.clone(),
            s_req(&args, "sourcePath")?,
        )),
        "ext_set_enabled" => to_json(extensions::ext_set_enabled(
            app.clone(),
            s_req(&args, "id")?,
            args.get("enabled").and_then(|v| v.as_bool()).unwrap_or(true),
        )),
        "ext_uninstall" => to_json(extensions::ext_uninstall(
            app.clone(),
            s_req(&args, "id")?,
        )),

        // Knowledge Base
        "kb_list" => to_json(knowledge::kb_list(
            app.clone(),
            s_opt(&args, "workspacePath"),
        )),
        "kb_upsert" => to_json(knowledge::kb_upsert(
            app.clone(),
            s_opt(&args, "workspacePath"),
            from_json(args.get("entry").cloned().unwrap_or(json!({})))?,
        )),
        "kb_delete" => to_json(knowledge::kb_delete(
            app.clone(),
            s_opt(&args, "workspacePath"),
            s_req(&args, "id")?,
            s_req(&args, "scope")?,
        )),
        "kb_search" => to_json(knowledge::kb_search(
            app.clone(),
            s_opt(&args, "workspacePath"),
            s_req(&args, "query")?,
            args.get("limit").and_then(|v| v.as_u64()).map(|n| n as usize),
        )),
        "kb_import_file" => to_json(knowledge::kb_import_file(
            app.clone(),
            s_opt(&args, "workspacePath"),
            s_req(&args, "filePath")?,
            s_opt(&args, "scope"),
            s_opt(&args, "category"),
            args.get("tags")
                .and_then(|v| serde_json::from_value(v.clone()).ok()),
        )),

        other => Err(format!("Command '{other}' is not exposed over Velox Web")),
    }
}
