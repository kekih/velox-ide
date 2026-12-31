use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::io::{Read, Write};
use std::sync::mpsc::{self, Receiver, Sender};
use std::sync::{Arc, Mutex};
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use crate::rt::State;

#[cfg(not(target_os = "android"))]
#[derive(Clone)]
struct DesiredPresence {
    enabled: bool,
    client_id: String,
    details: String,
    state_text: String,
    large_image: String,
    large_text: String,
    show_elapsed: bool,
    revision: u64,
}

#[derive(Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiscordRpcPayload {
    pub enabled: bool,
    pub client_id: String,
    pub details: String,
    pub state_text: String,
    pub large_image: String,
    pub large_text: String,
    pub show_elapsed: bool,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiscordRpcStatus {
    pub supported: bool,
    pub enabled: bool,
    pub discord_detected: bool,
    pub connected: bool,
    pub needs_client_id: bool,
    pub username: Option<String>,
    pub active_details: String,
    pub active_state: String,
    pub started_at_sec: i64,
    pub last_error: Option<String>,
}

pub struct DiscordRpcState {
    #[cfg(not(target_os = "android"))]
    desired: Arc<Mutex<DesiredPresence>>,
    status: Arc<Mutex<DiscordRpcStatus>>,
    wake_tx: Option<Sender<()>>,
}

fn unix_now_sec() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}

#[cfg(not(target_os = "android"))]
fn clamp_discord_str(s: &str, fallback: &str) -> String {
    let trimmed = s.trim();
    if trimmed.is_empty() {
        return fallback.to_string();
    }
    let collected: String = trimmed.chars().take(120).collect();
    if collected.chars().count() < 2 {
        format!("{collected} ")
    } else {
        collected
    }
}

#[cfg(windows)]
fn find_and_open_discord_pipe() -> Option<std::fs::File> {
    use std::fs::OpenOptions;
    for i in 0..=9 {
        let pipe_path = format!(r"\\.\pipe\discord-ipc-{i}");
        if let Ok(f) = OpenOptions::new().read(true).write(true).open(&pipe_path) {
            return Some(f);
        }
    }
    None
}

#[cfg(windows)]
fn is_discord_pipe_present() -> bool {
    for i in 0..=9 {
        let pipe_path = format!(r"\\.\pipe\discord-ipc-{i}");
        if std::fs::metadata(&pipe_path).is_ok() {
            return true;
        }
    }
    false
}

#[cfg(all(unix, not(target_os = "android")))]
fn candidate_unix_sockets() -> Vec<std::path::PathBuf> {
    let mut dirs: Vec<std::path::PathBuf> = Vec::new();
    for env_key in ["XDG_RUNTIME_DIR", "TMPDIR", "TMP", "TEMP"] {
        if let Ok(val) = std::env::var(env_key) {
            let trimmed = val.trim();
            if !trimmed.is_empty() {
                dirs.push(std::path::PathBuf::from(trimmed));
                dirs.push(std::path::PathBuf::from(trimmed).join("app/com.discordapp.Discord"));
                dirs.push(std::path::PathBuf::from(trimmed).join("snap.discord"));
            }
        }
    }
    dirs.push(std::path::PathBuf::from("/tmp"));
    let mut out = Vec::new();
    for d in dirs {
        for i in 0..=9 {
            out.push(d.join(format!("discord-ipc-{i}")));
        }
    }
    out
}

#[cfg(all(unix, not(target_os = "android")))]
fn find_and_open_discord_pipe() -> Option<std::os::unix::net::UnixStream> {
    use std::os::unix::net::UnixStream;
    for p in candidate_unix_sockets() {
        if p.exists() {
            if let Ok(stream) = UnixStream::connect(&p) {
                let _ = stream.set_read_timeout(Some(Duration::from_secs(3)));
                let _ = stream.set_write_timeout(Some(Duration::from_secs(3)));
                return Some(stream);
            }
        }
    }
    None
}

#[cfg(all(unix, not(target_os = "android")))]
fn is_discord_pipe_present() -> bool {
    candidate_unix_sockets().into_iter().any(|p| p.exists())
}

#[cfg(not(target_os = "android"))]
trait IpcRw: Read + Write + Send {}

#[cfg(not(target_os = "android"))]
impl<T: Read + Write + Send> IpcRw for T {}

#[cfg(not(target_os = "android"))]
fn write_ipc_frame(stream: &mut dyn IpcRw, opcode: u32, payload: &Value) -> Result<(), String> {
    let json_bytes = serde_json::to_vec(payload).map_err(|e| e.to_string())?;
    let len = json_bytes.len() as u32;
    let mut packet = Vec::with_capacity(8 + json_bytes.len());
    packet.extend_from_slice(&opcode.to_le_bytes());
    packet.extend_from_slice(&len.to_le_bytes());
    packet.extend_from_slice(&json_bytes);
    stream
        .write_all(&packet)
        .map_err(|e| format!("IPC write failed: {e}"))?;
    stream.flush().map_err(|e| format!("IPC flush failed: {e}"))?;
    Ok(())
}

#[cfg(not(target_os = "android"))]
fn read_ipc_frame(stream: &mut dyn IpcRw) -> Result<(u32, Value), String> {
    let mut header = [0u8; 8];
    stream
        .read_exact(&mut header)
        .map_err(|e| format!("IPC read header failed: {e}"))?;
    let opcode = u32::from_le_bytes([header[0], header[1], header[2], header[3]]);
    let len = u32::from_le_bytes([header[4], header[5], header[6], header[7]]) as usize;
    if len > 1_048_576 {
        return Err(format!("IPC frame too large: {len}"));
    }
    let mut body = vec![0u8; len];
    stream
        .read_exact(&mut body)
        .map_err(|e| format!("IPC read body failed: {e}"))?;
    let parsed: Value = serde_json::from_slice(&body).unwrap_or(Value::Null);
    Ok((opcode, parsed))
}

#[cfg(not(target_os = "android"))]
fn send_clear_activity(stream: &mut dyn IpcRw, nonce: u64) -> Result<(), String> {
    let payload = json!({
        "cmd": "SET_ACTIVITY",
        "args": {
            "pid": std::process::id(),
            "activity": null
        },
        "nonce": nonce.to_string()
    });
    write_ipc_frame(stream, 1, &payload)?;
    let _ = read_ipc_frame(stream);
    Ok(())
}

#[cfg(not(target_os = "android"))]
fn send_set_activity(
    stream: &mut dyn IpcRw,
    d: &DesiredPresence,
    started_at_sec: i64,
    nonce: u64,
) -> Result<(), String> {
    let details = clamp_discord_str(&d.details, "Velox IDE");
    let state_text = clamp_discord_str(&d.state_text, "Idle");
    let large_text = clamp_discord_str(&d.large_text, &details);

    let mut activity = json!({
        "details": details,
        "state": state_text,
    });

    if d.show_elapsed {
        activity["timestamps"] = json!({
            "start": started_at_sec
        });
    }

    let img = d.large_image.trim();
    if !img.is_empty() {
        activity["assets"] = json!({
            "large_image": img,
            "large_text": large_text
        });
    }

    let payload = json!({
        "cmd": "SET_ACTIVITY",
        "args": {
            "pid": std::process::id(),
            "activity": activity
        },
        "nonce": nonce.to_string()
    });

    write_ipc_frame(stream, 1, &payload)?;
    let (op, resp) = read_ipc_frame(stream)?;
    if op == 2 {
        let msg = resp
            .get("message")
            .and_then(|v| v.as_str())
            .unwrap_or("Discord closed connection");
        return Err(msg.to_string());
    }
    if resp.get("evt").and_then(|v| v.as_str()) == Some("ERROR") {
        let msg = resp
            .get("data")
            .and_then(|d| d.get("message"))
            .and_then(|v| v.as_str())
            .unwrap_or("Discord RPC activity error");
        return Err(msg.to_string());
    }
    Ok(())
}

#[cfg(not(target_os = "android"))]
fn run_worker_loop(
    rx: Receiver<()>,
    desired: Arc<Mutex<DesiredPresence>>,
    status: Arc<Mutex<DiscordRpcStatus>>,
    started_at_sec: i64,
) {
    let mut active_stream: Option<Box<dyn IpcRw>> = None;
    let mut active_client_id = String::new();
    let mut active_user: Option<String> = None;
    let mut last_sent_revision: u64 = 0;
    let mut nonce_counter: u64 = 1;

    loop {
        let snap = desired.lock().map(|g| g.clone()).unwrap_or(DesiredPresence {
            enabled: false,
            client_id: String::new(),
            details: String::new(),
            state_text: String::new(),
            large_image: String::new(),
            large_text: String::new(),
            show_elapsed: true,
            revision: 0,
        });

        let client_id = snap.client_id.trim().to_string();

        if !snap.enabled || client_id.is_empty() {
            if let Some(ref mut st) = active_stream {
                nonce_counter += 1;
                let _ = send_clear_activity(st.as_mut(), nonce_counter);
            }
            active_stream = None;
            active_client_id.clear();
            active_user = None;
            last_sent_revision = 0;

            let detected = is_discord_pipe_present();
            if let Ok(mut s) = status.lock() {
                s.enabled = snap.enabled;
                s.discord_detected = detected;
                s.connected = false;
                s.needs_client_id = snap.enabled && client_id.is_empty();
                s.username = None;
                s.active_details = snap.details.clone();
                s.active_state = snap.state_text.clone();
                s.last_error = None;
            }
        } else {
            // Reconnect if client_id changed or no active stream
            if active_stream.is_some() && active_client_id != client_id {
                active_stream = None;
                active_user = None;
                last_sent_revision = 0;
            }

            let mut conn_error: Option<String> = None;
            if active_stream.is_none() {
                if let Some(mut stream) = find_and_open_discord_pipe() {
                    let handshake = json!({
                        "v": 1,
                        "client_id": client_id
                    });
                    match write_ipc_frame(&mut stream, 0, &handshake)
                        .and_then(|_| read_ipc_frame(&mut stream))
                    {
                        Ok((op, resp)) => {
                            if op == 2
                                || resp.get("evt").and_then(|v| v.as_str()) == Some("ERROR")
                            {
                                let msg = resp
                                    .get("message")
                                    .or_else(|| resp.get("data").and_then(|d| d.get("message")))
                                    .and_then(|v| v.as_str())
                                    .unwrap_or("Invalid Discord Application Client ID");
                                conn_error = Some(msg.to_string());
                            } else {
                                let uname = resp
                                    .get("data")
                                    .and_then(|d| d.get("user"))
                                    .and_then(|u| {
                                        u.get("global_name")
                                            .or_else(|| u.get("username"))
                                            .and_then(|v| v.as_str())
                                    })
                                    .map(|s| s.to_string());
                                active_user = uname;
                                active_client_id = client_id.clone();
                                active_stream = Some(Box::new(stream));
                                last_sent_revision = 0;
                            }
                        }
                        Err(e) => {
                            conn_error = Some(e);
                        }
                    }
                }
            }

            let mut detected = active_stream.is_some() || is_discord_pipe_present();

            if let Some(ref mut stream) = active_stream {
                if snap.revision != last_sent_revision {
                    nonce_counter += 1;
                    match send_set_activity(stream.as_mut(), &snap, started_at_sec, nonce_counter) {
                        Ok(_) => {
                            last_sent_revision = snap.revision;
                            detected = true;
                        }
                        Err(e) => {
                            conn_error = Some(e);
                            active_stream = None;
                            active_user = None;
                            last_sent_revision = 0;
                            detected = is_discord_pipe_present();
                        }
                    }
                }
            }

            if let Ok(mut s) = status.lock() {
                s.enabled = true;
                s.discord_detected = detected;
                s.connected = active_stream.is_some();
                s.needs_client_id = false;
                s.username = active_user.clone();
                s.active_details = snap.details;
                s.active_state = snap.state_text;
                s.last_error = conn_error;
            }
        }

        let _ = rx.recv_timeout(Duration::from_secs(4));
    }
}

impl DiscordRpcState {
    pub fn new() -> Self {
        let started_at_sec = unix_now_sec();
        let initial_status = DiscordRpcStatus {
            supported: !cfg!(target_os = "android"),
            enabled: false,
            discord_detected: false,
            connected: false,
            needs_client_id: false,
            username: None,
            active_details: String::new(),
            active_state: String::new(),
            started_at_sec,
            last_error: None,
        };
        let status = Arc::new(Mutex::new(initial_status));

        #[cfg(not(target_os = "android"))]
        {
            let desired = Arc::new(Mutex::new(DesiredPresence {
                enabled: false,
                client_id: String::new(),
                details: "Velox IDE".to_string(),
                state_text: "No folder open".to_string(),
                large_image: "velox_logo".to_string(),
                large_text: "Velox IDE".to_string(),
                show_elapsed: true,
                revision: 0,
            }));
            let (tx, rx) = mpsc::channel();
            let desired_bg = Arc::clone(&desired);
            let status_bg = Arc::clone(&status);
            let _ = std::thread::Builder::new()
                .name("velox-discord-rpc".to_string())
                .spawn(move || run_worker_loop(rx, desired_bg, status_bg, started_at_sec));

            return Self {
                desired,
                status,
                wake_tx: Some(tx),
            };
        }

        #[cfg(target_os = "android")]
        Self {
            status,
            wake_tx: None,
        }
    }
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub fn discord_rpc_update(
    state: State<'_, DiscordRpcState>,
    payload: DiscordRpcPayload,
) -> Result<DiscordRpcStatus, String> {
    #[cfg(not(target_os = "android"))]
    {
        if let Ok(mut d) = state.desired.lock() {
            d.enabled = payload.enabled;
            d.client_id = payload.client_id;
            d.details = payload.details;
            d.state_text = payload.state_text;
            d.large_image = payload.large_image;
            d.large_text = payload.large_text;
            d.show_elapsed = payload.show_elapsed;
            d.revision = d.revision.saturating_add(1);
        }
        if let Some(ref tx) = state.wake_tx {
            let _ = tx.send(());
        }
    }
    #[cfg(target_os = "android")]
    let _ = payload;

    let snap = state
        .status
        .lock()
        .map_err(|e| e.to_string())?
        .clone();
    Ok(snap)
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub fn discord_rpc_status(state: State<'_, DiscordRpcState>) -> Result<DiscordRpcStatus, String> {
    #[cfg(not(target_os = "android"))]
    {
        let mut snap = state.status.lock().map_err(|e| e.to_string())?.clone();
        if !snap.connected {
            snap.discord_detected = is_discord_pipe_present();
        }
        return Ok(snap);
    }
    #[cfg(target_os = "android")]
    {
        let snap = state.status.lock().map_err(|e| e.to_string())?.clone();
        Ok(snap)
    }
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub fn discord_rpc_reconnect(state: State<'_, DiscordRpcState>) -> Result<(), String> {
    #[cfg(not(target_os = "android"))]
    {
        if let Ok(mut d) = state.desired.lock() {
            d.revision = d.revision.saturating_add(1);
        }
        if let Some(ref tx) = state.wake_tx {
            let _ = tx.send(());
        }
    }
    #[cfg(target_os = "android")]
    let _ = state;
    Ok(())
}
