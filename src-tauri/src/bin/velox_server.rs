use futures_util::{SinkExt, StreamExt};
use serde_json::{json, Value};
use std::env;
use std::net::SocketAddr;
use std::path::PathBuf;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Arc;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};
use tokio::sync::broadcast;
use tokio_tungstenite::{
    accept_async_with_config,
    tungstenite::{protocol::WebSocketConfig, Message},
};

use velox_ide_lib::rt::AppHandle;
use velox_ide_lib::server_security::{
    authenticate_request, build_oidc_authorize_url, check_peer_network_access,
    complete_oidc_callback, detect_bind_ips, extract_header, extract_query_param, hash_password,
    random_token, verify_proxy_sso, verify_tailscale_sso, ClientAccessInfo, ServerSecurity,
};
use velox_ide_lib::web_server::{attach_event_forwarders, dispatch_rpc};

include!(concat!(env!("OUT_DIR"), "/embedded_dist.rs"));

fn ws_config() -> WebSocketConfig {
    let mut cfg = WebSocketConfig::default();
    cfg.max_message_size = Some(16 * 1024 * 1024);
    cfg.max_frame_size = Some(4 * 1024 * 1024);
    cfg
}

fn default_home_dir() -> PathBuf {
    env::var_os("HOME")
        .map(PathBuf::from)
        .unwrap_or_else(|| env::current_dir().unwrap_or_else(|_| PathBuf::from(".")))
}

fn resolve_default_paths() -> (PathBuf, PathBuf, PathBuf) {
    let home = default_home_dir();
    let etc_cfg = PathBuf::from("/etc/velox-ide/server.json");
    let user_cfg = home.join(".velox-ide").join("server.json");
    let cfg_path = if let Ok(v) = env::var("VELOX_CONFIG") {
        PathBuf::from(v)
    } else if etc_cfg.exists() || (cfg!(unix) && env::var("USER").as_deref() == Ok("root")) {
        etc_cfg
    } else {
        user_cfg
    };

    let data_dir = env::var("VELOX_DATA_DIR")
        .map(PathBuf::from)
        .unwrap_or_else(|_| home.join(".velox-ide").join("server-data"));
    let workspace = env::var("VELOX_WORKSPACE")
        .map(PathBuf::from)
        .unwrap_or_else(|_| home.clone());

    (cfg_path, data_dir, workspace)
}

fn print_help() {
    println!(
        r#"Velox IDE Headless Server v{} (VPS / VDS / Self-Hosted Browser Edition)
Network Policy: STRICT LOCAL NETWORK (LAN/Loopback) & TAILSCALE ONLY

USAGE:
  velox-ide-server [OPTIONS]

OPTIONS:
  --port <PORT>                 HTTP/WS listen port (env: VELOX_PORT, default: 8484)
  --bind <MODE>                 Bind mode: auto | tailscale | local | 0.0.0.0
                                  auto (default): binds 127.0.0.1 + LAN + Tailscale IPs (no public WAN bind)
                                  0.0.0.0: binds all interfaces, STILL rejecting public IPs (403)
  --workspace <DIR>             Default workspace folder opened in browser (env: VELOX_WORKSPACE)
  --data-dir <DIR>              Persistent state directory (env: VELOX_DATA_DIR)
  --config <PATH>               Server security & SSO JSON config path (env: VELOX_CONFIG)
  --password <SECRET>           Set/override admin password (env: VELOX_PASSWORD)
  --allow-lan <true|false>      Allow RFC1918 private LAN connections (default: true)
  --allow-tailscale <bool>      Allow Tailscale 100.64.0.0/10 & fd7a:115c:a1e0::/48 (default: true)

SSO OPTIONS:
  --tailscale-sso <true|false>  Enable Tailscale Whois / Tailscale Serve SSO (default: true)
  --tailscale-allowed <CSV>     Comma-separated allowed Tailscale logins/emails
  --oidc-issuer <URL>           OIDC Issuer URL (auto-discovers .well-known/openid-configuration)
  --oidc-provider <NAME>        Display name for OIDC SSO button (e.g. Authentik, Keycloak, GitHub)
  --oidc-client-id <ID>         OIDC / OAuth2 Client ID
  --oidc-client-secret <SEC>    OIDC / OAuth2 Client Secret
  --oidc-allowed-emails <CSV>   Comma-separated allowlist of SSO emails
  --proxy-sso <true|false>      Enable Trusted Reverse-Proxy Forward-Auth SSO (Authelia/Authentik)
  --proxy-sso-header <HEADER>   Header name carrying username (default: Remote-User)

ADMINISTRATION:
  --init-config                 Create/initialize config file and exit cleanly
  --show-config                 Print effective non-secret configuration and exit
  -h, --help                    Show this help
  -v, --version                 Show version
"#,
        env!("CARGO_PKG_VERSION")
    );
}

#[tokio::main]
async fn main() {
    let args: Vec<String> = env::args().collect();
    let (mut cfg_path, mut data_dir, mut workspace_cli) = resolve_default_paths();

    let mut i = 1;
    while i < args.len() {
        match args[i].as_str() {
            "-h" | "--help" => {
                print_help();
                return;
            }
            "-v" | "--version" => {
                println!("velox-ide-server {}", env!("CARGO_PKG_VERSION"));
                return;
            }
            "--config" if i + 1 < args.len() => {
                cfg_path = PathBuf::from(&args[i + 1]);
                i += 1;
            }
            "--data-dir" if i + 1 < args.len() => {
                data_dir = PathBuf::from(&args[i + 1]);
                i += 1;
            }
            "--workspace" if i + 1 < args.len() => {
                workspace_cli = PathBuf::from(&args[i + 1]);
                i += 1;
            }
            _ => {}
        }
        i += 1;
    }

    let (security, mut generated_pw) = ServerSecurity::load_or_init(
        cfg_path.clone(),
        &workspace_cli.to_string_lossy(),
    )
    .unwrap_or_else(|e| {
        eprintln!("FATAL: Failed initializing security config: {e}");
        std::process::exit(1);
    });

    let mut cfg = security.snapshot();
    let mut init_only = false;
    let mut show_only = false;

    if let Ok(port_env) = env::var("VELOX_PORT") {
        if let Ok(p) = port_env.parse::<u16>() {
            cfg.port = p;
        }
    }
    if let Ok(bind_env) = env::var("VELOX_BIND") {
        if !bind_env.trim().is_empty() {
            cfg.bind_mode = bind_env.trim().to_string();
        }
    }
    if let Ok(ws_env) = env::var("VELOX_WORKSPACE") {
        if !ws_env.trim().is_empty() {
            cfg.workspace = ws_env;
        }
    }
    if let Ok(pw_env) = env::var("VELOX_PASSWORD") {
        if !pw_env.trim().is_empty() {
            let salt = random_token(24);
            cfg.password_enabled = true;
            cfg.password_salt = salt.clone();
            cfg.password_hash = hash_password(&salt, pw_env.trim());
            generated_pw = None;
        }
    }

    let mut config_dirty = false;
    i = 1;
    while i < args.len() {
        let next = args.get(i + 1).map(|s| s.as_str());
        match args[i].as_str() {
            "--init-config" => init_only = true,
            "--show-config" => show_only = true,
            "--port" => {
                if let Some(v) = next {
                    if let Ok(p) = v.parse::<u16>() {
                        cfg.port = p;
                    }
                    i += 1;
                }
            }
            "--bind" => {
                if let Some(v) = next {
                    cfg.bind_mode = v.to_string();
                    i += 1;
                }
            }
            "--workspace" => {
                if let Some(v) = next {
                    cfg.workspace = v.to_string();
                    i += 1;
                }
            }
            "--allow-lan" => {
                if let Some(v) = next {
                    cfg.allow_lan = v == "true" || v == "1";
                    config_dirty = true;
                    i += 1;
                }
            }
            "--allow-tailscale" => {
                if let Some(v) = next {
                    cfg.allow_tailscale = v == "true" || v == "1";
                    config_dirty = true;
                    i += 1;
                }
            }
            "--password" | "--set-password" => {
                if let Some(v) = next {
                    if v.trim().len() < 4 {
                        eprintln!("Password must be at least 4 characters.");
                        std::process::exit(1);
                    }
                    let salt = random_token(24);
                    cfg.password_enabled = true;
                    cfg.password_salt = salt.clone();
                    cfg.password_hash = hash_password(&salt, v.trim());
                    generated_pw = None;
                    config_dirty = true;
                    i += 1;
                }
            }
            "--tailscale-sso" => {
                if let Some(v) = next {
                    cfg.sso.tailscale.enabled = v == "true" || v == "1";
                    config_dirty = true;
                    i += 1;
                }
            }
            "--tailscale-allowed" => {
                if let Some(v) = next {
                    cfg.sso.tailscale.allowed_logins = v
                        .split(',')
                        .map(|s| s.trim().to_string())
                        .filter(|s| !s.is_empty())
                        .collect();
                    config_dirty = true;
                    i += 1;
                }
            }
            "--oidc-issuer" => {
                if let Some(v) = next {
                    cfg.sso.oidc.issuer_url = v.trim().to_string();
                    cfg.sso.oidc.enabled = !cfg.sso.oidc.issuer_url.is_empty();
                    config_dirty = true;
                    i += 1;
                }
            }
            "--oidc-provider" => {
                if let Some(v) = next {
                    cfg.sso.oidc.provider_name = v.trim().to_string();
                    config_dirty = true;
                    i += 1;
                }
            }
            "--oidc-client-id" => {
                if let Some(v) = next {
                    cfg.sso.oidc.client_id = v.trim().to_string();
                    cfg.sso.oidc.enabled = true;
                    config_dirty = true;
                    i += 1;
                }
            }
            "--oidc-client-secret" => {
                if let Some(v) = next {
                    cfg.sso.oidc.client_secret = v.trim().to_string();
                    config_dirty = true;
                    i += 1;
                }
            }
            "--oidc-allowed-emails" => {
                if let Some(v) = next {
                    cfg.sso.oidc.allowed_emails = v
                        .split(',')
                        .map(|s| s.trim().to_string())
                        .filter(|s| !s.is_empty())
                        .collect();
                    config_dirty = true;
                    i += 1;
                }
            }
            "--proxy-sso" => {
                if let Some(v) = next {
                    cfg.sso.proxy.enabled = v == "true" || v == "1";
                    config_dirty = true;
                    i += 1;
                }
            }
            "--proxy-sso-header" => {
                if let Some(v) = next {
                    cfg.sso.proxy.user_header = v.trim().to_string();
                    cfg.sso.proxy.enabled = true;
                    config_dirty = true;
                    i += 1;
                }
            }
            _ => {}
        }
        i += 1;
    }

    if config_dirty {
        if let Err(e) = security.save_config(&cfg) {
            eprintln!("ERROR saving config {}: {e}", cfg_path.display());
            std::process::exit(1);
        }
    } else if let Ok(mut guard) = security.config.write() {
        *guard = cfg.clone();
    }

    if show_only {
        println!(
            "{}",
            serde_json::to_string_pretty(&json!({
                "configPath": cfg_path,
                "dataDir": data_dir,
                "port": cfg.port,
                "bindMode": cfg.bind_mode,
                "workspace": cfg.workspace,
                "allowLan": cfg.allow_lan,
                "allowTailscale": cfg.allow_tailscale,
                "passwordEnabled": cfg.password_enabled,
                "sso": {
                    "oidcEnabled": cfg.sso.oidc.enabled,
                    "oidcProviderName": cfg.sso.oidc.provider_name,
                    "oidcIssuerUrl": cfg.sso.oidc.issuer_url,
                    "tailscaleSsoEnabled": cfg.sso.tailscale.enabled,
                    "tailscaleAllowedLogins": cfg.sso.tailscale.allowed_logins,
                    "proxySsoEnabled": cfg.sso.proxy.enabled,
                    "proxyUserHeader": cfg.sso.proxy.user_header,
                }
            }))
            .unwrap_or_default()
        );
        return;
    }

    if init_only {
        println!("Initialized config at {}", cfg_path.display());
        if let Some(pw) = generated_pw {
            println!("Initial Admin Password: {pw}");
        }
        return;
    }

    let ws_path = PathBuf::from(&cfg.workspace);
    let _ = std::fs::create_dir_all(&data_dir);
    env::set_var("VELOX_DATA_DIR", &data_dir);

    let app = velox_ide_lib::init_headless_app(data_dir.clone(), Some(ws_path));
    let (event_tx, _) = broadcast::channel::<String>(512);
    attach_event_forwarders(&app, &event_tx);

    let security_arc = Arc::new(security);
    let clients_counter = Arc::new(AtomicUsize::new(0));

    let bind_ips = detect_bind_ips(&cfg.bind_mode, cfg.allow_lan, cfg.allow_tailscale);
    let mut listeners = Vec::new();
    let mut bound_addrs = Vec::new();

    for ip in bind_ips {
        let addr = SocketAddr::new(ip, cfg.port);
        match TcpListener::bind(addr).await {
            Ok(l) => {
                bound_addrs.push(addr);
                listeners.push(l);
            }
            Err(err) => {
                eprintln!("Warning: could not bind {addr}: {err}");
            }
        }
    }

    if listeners.is_empty() {
        eprintln!("FATAL: No listeners bound on port {}.", cfg.port);
        std::process::exit(1);
    }

    println!("==================================================================");
    println!(
        "  Velox IDE Server v{} (Headless Browser Edition)",
        env!("CARGO_PKG_VERSION")
    );
    println!("  Access Policy : STRICT LOCAL NETWORK + TAILSCALE ONLY (WAN blocked)");
    println!("  Config File   : {}", cfg_path.display());
    println!("  Data Dir      : {}", data_dir.display());
    println!("  Workspace     : {}", cfg.workspace);
    println!(
        "  SSO Methods   : Tailscale={} | OIDC={} | Proxy={}",
        cfg.sso.tailscale.enabled, cfg.sso.oidc.enabled, cfg.sso.proxy.enabled
    );
    if let Some(pw) = &generated_pw {
        println!("  Admin Password: {pw}  (save this or change via --set-password)");
    } else if cfg.password_enabled {
        println!("  Admin Password: <configured in server.json>");
    }
    println!("  Listening URLs:");
    for addr in &bound_addrs {
        if addr.ip().is_unspecified() {
            println!("    http://<LAN-or-Tailscale-IP>:{}  (0.0.0.0 w/ Peer IP Firewall)", addr.port());
        } else {
            println!("    http://{}/", addr);
        }
    }
    println!("==================================================================");

    let mut handles = Vec::new();
    for listener in listeners {
        let app_c = app.clone();
        let sec_c = Arc::clone(&security_arc);
        let ev_c = event_tx.clone();
        let cnt_c = Arc::clone(&clients_counter);

        handles.push(tokio::spawn(async move {
            loop {
                match listener.accept().await {
                    Ok((stream, peer)) => {
                        let _ = stream.set_nodelay(true);
                        let app_h = app_c.clone();
                        let sec_h = Arc::clone(&sec_c);
                        let ev_h = ev_c.clone();
                        let cnt_h = Arc::clone(&cnt_c);
                        tokio::spawn(async move {
                            handle_server_connection(stream, peer, app_h, sec_h, ev_h, cnt_h)
                                .await;
                        });
                    }
                    Err(e) => {
                        eprintln!("Accept error: {e}");
                        tokio::time::sleep(std::time::Duration::from_millis(80)).await;
                    }
                }
            }
        }));
    }

    for h in handles {
        let _ = h.await;
    }
}

async fn write_http_response(
    stream: &mut TcpStream,
    status: &str,
    content_type: &str,
    extra_headers: Option<&str>,
    body: &[u8],
) {
    let mut head = format!(
        "HTTP/1.1 {status}\r\nContent-Type: {content_type}\r\nContent-Length: {}\r\nConnection: close\r\nX-Frame-Options: SAMEORIGIN\r\nX-Content-Type-Options: nosniff\r\n",
        body.len()
    );
    let has_cache_ctrl = extra_headers
        .map(|h| h.to_ascii_lowercase().contains("cache-control:"))
        .unwrap_or(false);
    if !has_cache_ctrl {
        head.push_str("Cache-Control: no-cache\r\n");
    }
    if let Some(extra) = extra_headers {
        head.push_str(extra);
    }
    head.push_str("\r\n");
    let mut packet = Vec::with_capacity(head.len() + body.len());
    packet.extend_from_slice(head.as_bytes());
    packet.extend_from_slice(body);
    let _ = stream.write_all(&packet).await;
    let _ = stream.flush().await;
}

fn accepts_gzip(headers_raw: &str) -> bool {
    headers_raw
        .lines()
        .find(|line| line.to_ascii_lowercase().starts_with("accept-encoding:"))
        .map(|line| line.to_ascii_lowercase().contains("gzip"))
        .unwrap_or(false)
}

async fn write_redirect(stream: &mut TcpStream, location: &str, extra_headers: Option<&str>) {
    let mut head = format!(
        "HTTP/1.1 302 Found\r\nLocation: {location}\r\nContent-Length: 0\r\nConnection: close\r\nCache-Control: no-store\r\n"
    );
    if let Some(extra) = extra_headers {
        head.push_str(extra);
    }
    head.push_str("\r\n");
    let _ = stream.write_all(head.as_bytes()).await;
    let _ = stream.flush().await;
}

fn make_session_cookie(token: &str) -> String {
    format!("Set-Cookie: velox_session={token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=86400\r\n")
}

fn clear_session_cookies() -> &'static str {
    "Set-Cookie: velox_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0\r\nSet-Cookie: velox_web_token=; Path=/; SameSite=Lax; Max-Age=0\r\n"
}

fn sso_error_html(title: &str, message: &str) -> String {
    format!(
        r#"<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>{title}</title>
<style>body{{margin:0;min-height:100vh;display:grid;place-items:center;background:#0a0d14;color:#e2e8f0;font-family:system-ui,-apple-system,sans-serif;padding:24px}}
.card{{max-width:440px;width:100%;padding:24px;border-radius:16px;background:#101520;border:1px solid rgba(255,255,255,.1)}}
h1{{margin:0 0 10px;font-size:18px}}p{{margin:0 0 18px;font-size:14px;color:#94a3b8;line-height:1.5}}
a{{display:inline-block;padding:10px 16px;border-radius:10px;background:#3b82f6;color:#fff;text-decoration:none;font-weight:600;font-size:13px}}</style></head>
<body><div class="card"><h1>{title}</h1><p>{message}</p><a href="/">Вернуться / Back to Velox IDE</a></div></body></html>"#
    )
}

async fn handle_server_connection(
    mut stream: TcpStream,
    peer: SocketAddr,
    app: AppHandle,
    security: Arc<ServerSecurity>,
    event_tx: broadcast::Sender<String>,
    clients_counter: Arc<AtomicUsize>,
) {
    let cfg = security.snapshot();

    // First-gate check on socket peer before allocating request buffer
    if let Err(reason) = check_peer_network_access(peer, None, &cfg) {
        write_http_response(
            &mut stream,
            "403 Forbidden",
            "text/plain; charset=utf-8",
            None,
            reason.as_bytes(),
        )
        .await;
        return;
    }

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
        if let Err(reason) = check_peer_network_access(peer, Some(&peek_str), &cfg) {
            write_http_response(
                &mut stream,
                "403 Forbidden",
                "text/plain; charset=utf-8",
                None,
                reason.as_bytes(),
            )
            .await;
            return;
        }
        if authenticate_request(&security, peek_path, &peek_str).is_none() {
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
    let client_access: ClientAccessInfo =
        match check_peer_network_access(peer, Some(&headers_str), &cfg) {
            Ok(info) => info,
            Err(reason) => {
                write_http_response(
                    &mut stream,
                    "403 Forbidden",
                    "text/plain; charset=utf-8",
                    None,
                    reason.as_bytes(),
                )
                .await;
                return;
            }
        };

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
            Some("Access-Control-Allow-Origin: same-origin\r\nAccess-Control-Allow-Headers: Content-Type, Authorization\r\n"),
            b"",
        )
        .await;
        return;
    }

    if path_only == "/api/velox/health" {
        let payload = json!({
            "ok": true,
            "mode": "velox-server",
            "version": env!("CARGO_PKG_VERSION"),
            "networkPolicy": "local-tailscale-only",
            "clientNetwork": client_access.network_label,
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

    if path_only == "/api/velox/ping" {
        let user = authenticate_request(&security, raw_target, &headers_str);
        let payload = json!({
            "ok": true,
            "mode": "velox-server",
            "version": env!("CARGO_PKG_VERSION"),
            "authorized": user.is_some(),
            "user": user,
            "networkPolicy": "local-tailscale-only",
            "clientIp": client_access.ip.to_string(),
            "clientNetwork": client_access.network_label,
            "sso": {
                "passwordEnabled": cfg.password_enabled,
                "oidcEnabled": cfg.sso.oidc.enabled,
                "oidcProviderName": cfg.sso.oidc.provider_name,
                "tailscaleSsoEnabled": cfg.sso.tailscale.enabled,
                "tailscaleEligible": client_access.is_tailscale,
                "proxySsoEnabled": cfg.sso.proxy.enabled,
            }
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
        if security.verify_password(candidate) {
            match security.create_session_token("admin", "Server Admin", None, "password") {
                Ok(tok) => {
                    let cookie = make_session_cookie(&tok);
                    let res = json!({ "ok": true, "token": tok }).to_string();
                    write_http_response(
                        &mut stream,
                        "200 OK",
                        "application/json; charset=utf-8",
                        Some(&cookie),
                        res.as_bytes(),
                    )
                    .await;
                }
                Err(err) => {
                    let res = json!({ "ok": false, "error": err }).to_string();
                    write_http_response(
                        &mut stream,
                        "500 Internal Server Error",
                        "application/json; charset=utf-8",
                        None,
                        res.as_bytes(),
                    )
                    .await;
                }
            }
        } else {
            let res = json!({ "ok": false, "error": "Invalid password or token" }).to_string();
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

    if path_only == "/api/velox/logout" {
        let res = json!({ "ok": true }).to_string();
        write_http_response(
            &mut stream,
            "200 OK",
            "application/json; charset=utf-8",
            Some(clear_session_cookies()),
            res.as_bytes(),
        )
        .await;
        return;
    }

    if path_only == "/api/velox/sso/tailscale" {
        match verify_tailscale_sso(&client_access, &headers_str, &cfg.sso.tailscale) {
            Ok((login, display, email)) => {
                match security.create_session_token(&login, &display, email, "Tailscale SSO") {
                    Ok(tok) => {
                        let cookie = make_session_cookie(&tok);
                        if method == "GET" {
                            write_redirect(&mut stream, "/", Some(&cookie)).await;
                        } else {
                            let res = json!({ "ok": true, "token": tok }).to_string();
                            write_http_response(
                                &mut stream,
                                "200 OK",
                                "application/json; charset=utf-8",
                                Some(&cookie),
                                res.as_bytes(),
                            )
                            .await;
                        }
                    }
                    Err(e) => {
                        let res = json!({ "ok": false, "error": e }).to_string();
                        write_http_response(
                            &mut stream,
                            "500 Internal Server Error",
                            "application/json; charset=utf-8",
                            None,
                            res.as_bytes(),
                        )
                        .await;
                    }
                }
            }
            Err(err) => {
                let res = json!({ "ok": false, "error": err }).to_string();
                write_http_response(
                    &mut stream,
                    "401 Unauthorized",
                    "application/json; charset=utf-8",
                    None,
                    res.as_bytes(),
                )
                .await;
            }
        }
        return;
    }

    if path_only == "/api/velox/sso/proxy" {
        match verify_proxy_sso(peer, &headers_str, &cfg.sso.proxy) {
            Ok((login, display, email)) => {
                match security.create_session_token(&login, &display, email, "Proxy SSO") {
                    Ok(tok) => {
                        let cookie = make_session_cookie(&tok);
                        if method == "GET" {
                            write_redirect(&mut stream, "/", Some(&cookie)).await;
                        } else {
                            let res = json!({ "ok": true, "token": tok }).to_string();
                            write_http_response(
                                &mut stream,
                                "200 OK",
                                "application/json; charset=utf-8",
                                Some(&cookie),
                                res.as_bytes(),
                            )
                            .await;
                        }
                    }
                    Err(e) => {
                        let res = json!({ "ok": false, "error": e }).to_string();
                        write_http_response(
                            &mut stream,
                            "500 Internal Server Error",
                            "application/json; charset=utf-8",
                            None,
                            res.as_bytes(),
                        )
                        .await;
                    }
                }
            }
            Err(err) => {
                let res = json!({ "ok": false, "error": err }).to_string();
                write_http_response(
                    &mut stream,
                    "401 Unauthorized",
                    "application/json; charset=utf-8",
                    None,
                    res.as_bytes(),
                )
                .await;
            }
        }
        return;
    }

    if path_only == "/api/velox/sso/oidc/login" {
        let host = extract_header(&headers_str, "Host")
            .unwrap_or_else(|| format!("{}:{}", client_access.ip, cfg.port));
        let proto = extract_header(&headers_str, "X-Forwarded-Proto")
            .unwrap_or_else(|| "http".to_string());
        match build_oidc_authorize_url(&security, &host, &proto).await {
            Ok(auth_url) => write_redirect(&mut stream, &auth_url, None).await,
            Err(err) => {
                let html = sso_error_html("Ошибка настройки OIDC SSO", &err);
                write_http_response(
                    &mut stream,
                    "400 Bad Request",
                    "text/html; charset=utf-8",
                    None,
                    html.as_bytes(),
                )
                .await;
            }
        }
        return;
    }

    if path_only == "/api/velox/sso/callback" {
        if let Some(err_param) = extract_query_param(raw_target, "error") {
            let desc = extract_query_param(raw_target, "error_description")
                .unwrap_or(err_param);
            let html = sso_error_html("SSO Sign-In Declined", &desc);
            write_http_response(
                &mut stream,
                "401 Unauthorized",
                "text/html; charset=utf-8",
                None,
                html.as_bytes(),
            )
            .await;
            return;
        }
        let code = extract_query_param(raw_target, "code").unwrap_or_default();
        let state = extract_query_param(raw_target, "state").unwrap_or_default();
        if code.is_empty() || state.is_empty() {
            let html = sso_error_html("SSO Error", "Missing OAuth2 code or state parameter.");
            write_http_response(
                &mut stream,
                "400 Bad Request",
                "text/html; charset=utf-8",
                None,
                html.as_bytes(),
            )
            .await;
            return;
        }
        match complete_oidc_callback(&security, &code, &state).await {
            Ok(user) => {
                match security.create_session_token(&user.login, &user.name, user.email, &user.method) {
                    Ok(tok) => {
                        let cookie = make_session_cookie(&tok);
                        write_redirect(&mut stream, "/", Some(&cookie)).await;
                    }
                    Err(err) => {
                        let html = sso_error_html("Session Error", &err);
                        write_http_response(
                            &mut stream,
                            "500 Internal Server Error",
                            "text/html; charset=utf-8",
                            None,
                            html.as_bytes(),
                        )
                        .await;
                    }
                }
            }
            Err(err) => {
                let html = sso_error_html("SSO Authentication Failed", &err);
                write_http_response(
                    &mut stream,
                    "401 Unauthorized",
                    "text/html; charset=utf-8",
                    None,
                    html.as_bytes(),
                )
                .await;
            }
        }
        return;
    }

    if path_only == "/api/velox/rpc" && method == "POST" {
        if authenticate_request(&security, raw_target, &headers_str).is_none() {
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

    // Serve embedded Vite frontend bundle (restricted to LAN/Tailscale peers above)
    let clean_rel = path_only.trim_start_matches('/');
    let lookup_path = if clean_rel.is_empty() || !clean_rel.contains('.') {
        "index.html"
    } else {
        clean_rel
    };

    if let Some((mime, raw_bytes, gz_opt)) = get_embedded_asset(lookup_path).or_else(|| {
        if lookup_path != "index.html" {
            None
        } else {
            get_embedded_asset("index.html")
        }
    }) {
        let mut extra = String::new();
        if lookup_path.starts_with("assets/") {
            extra.push_str("Cache-Control: public, max-age=31536000, immutable\r\n");
        } else {
            extra.push_str("Cache-Control: no-cache\r\n");
        }
        let body = if accepts_gzip(&headers_str) {
            if let Some(gz) = gz_opt {
                extra.push_str("Content-Encoding: gzip\r\nVary: Accept-Encoding\r\n");
                gz
            } else {
                raw_bytes
            }
        } else {
            raw_bytes
        };
        write_http_response(&mut stream, "200 OK", mime, Some(&extra), body).await;
    } else {
        write_http_response(
            &mut stream,
            "404 Not Found",
            "text/plain",
            None,
            b"Embedded frontend asset not found. Rebuild with `npm run build` first.",
        )
        .await;
    }
}
