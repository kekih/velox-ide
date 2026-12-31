use futures_util::{SinkExt, StreamExt};
use ignore::WalkBuilder;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::fs;
use std::net::UdpSocket;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use crate::rt::{AppHandle, Emitter, State};
use tokio::net::{TcpListener, TcpStream};
use tokio::sync::{mpsc, oneshot, Mutex, RwLock};
use tokio_tungstenite::{
    accept_async_with_config, client_async_with_config, connect_async_with_config,
    tungstenite::{protocol::WebSocketConfig, Message},
};

use crate::proxy::{ProxyScope, ProxyState};

const MEMBER_COLORS: &[&str] = &[
    "#3b82f6", "#22c55e", "#f97316", "#a855f7", "#ec4899", "#06b6d4", "#eab308",
];

fn ws_config() -> WebSocketConfig {
    let mut cfg = WebSocketConfig::default();
    cfg.max_message_size = Some(16 * 1024 * 1024);
    cfg.max_frame_size = Some(4 * 1024 * 1024);
    cfg
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn detect_lan_ip() -> String {
    if let Ok(sock) = UdpSocket::bind("0.0.0.0:0") {
        if sock.connect("8.8.8.8:80").is_ok() {
            if let Ok(addr) = sock.local_addr() {
                return addr.ip().to_string();
            }
        }
    }
    "127.0.0.1".to_string()
}

fn sanitize_rel_path(raw: &str) -> Option<String> {
    let clean = raw.replace('\\', "/").trim().trim_start_matches('/').to_string();
    if clean.is_empty() || clean.contains("..") {
        return None;
    }
    Some(clean)
}

fn list_project_rel_entries(workspace: &Path) -> (Vec<String>, Vec<String>) {
    let mut files = Vec::new();
    let mut dirs = Vec::new();
    let mut walker = WalkBuilder::new(workspace);
    walker
        .hidden(false)
        .git_ignore(true)
        .filter_entry(|e| {
            let name = e.file_name().to_string_lossy();
            !matches!(
                name.as_ref(),
                ".git" | "node_modules" | "target" | ".venv" | "venv" | "__pycache__" | "dist" | "build"
            )
        });
    for dent in walker.build().flatten() {
        let Ok(rel) = dent.path().strip_prefix(workspace) else {
            continue;
        };
        let s = rel.to_string_lossy().replace('\\', "/");
        if s.is_empty() {
            continue;
        }
        let is_file = dent.file_type().map(|t| t.is_file()).unwrap_or(false);
        let is_dir = dent.file_type().map(|t| t.is_dir()).unwrap_or(false);
        if is_file && files.len() < 1500 {
            files.push(s);
        } else if is_dir && dirs.len() < 800 {
            dirs.push(s);
        }
    }
    files.sort();
    dirs.sort();
    (files, dirs)
}

fn copy_dir_recursive_collab(src: &Path, dst: &Path) -> std::io::Result<()> {
    fs::create_dir_all(dst)?;
    for entry in fs::read_dir(src)? {
        let entry = entry?;
        let ty = entry.file_type()?;
        let dst_path = dst.join(entry.file_name());
        if ty.is_dir() {
            copy_dir_recursive_collab(&entry.path(), &dst_path)?;
        } else {
            fs::copy(entry.path(), dst_path)?;
        }
    }
    Ok(())
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CollabParticipant {
    pub id: String,
    pub name: String,
    pub color: String,
    pub role: String,
    pub custom_access_mode: Option<String>,
    pub custom_paths: Vec<String>,
    pub active_file: Option<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CollabChatMessage {
    pub id: String,
    pub sender_id: String,
    pub sender_name: String,
    pub sender_color: String,
    pub text: String,
    pub mentions: Vec<String>,
    pub file_tags: Vec<String>,
    pub timestamp: u64,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CollabSnapshot {
    pub active: bool,
    pub mode: String, // "off" | "host" | "guest"
    pub reconnecting: bool,
    pub self_id: String,
    pub self_name: String,
    pub project_name: String,
    pub join_url: String,
    pub token: String,
    pub access_mode: String,
    pub allowed_paths: Vec<String>,
    pub allowed_files: Vec<String>,
    #[serde(default)]
    pub allowed_dirs: Vec<String>,
    pub participants: Vec<CollabParticipant>,
    pub chat: Vec<CollabChatMessage>,
}

impl Default for CollabSnapshot {
    fn default() -> Self {
        Self {
            active: false,
            mode: "off".to_string(),
            reconnecting: false,
            self_id: String::new(),
            self_name: String::new(),
            project_name: String::new(),
            join_url: String::new(),
            token: String::new(),
            access_mode: "all".to_string(),
            allowed_paths: Vec::new(),
            allowed_files: Vec::new(),
            allowed_dirs: Vec::new(),
            participants: Vec::new(),
            chat: Vec::new(),
        }
    }
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CollabMemberAclOverride {
    pub member_id: String,
    pub role: String,
    pub custom_access_mode: Option<String>,
    pub custom_paths: Vec<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CollabPresencePayload {
    pub kind: String, // "editor_cursor" | "pointer_move" | "pointer_click" | "pointer_tap"
    pub rel_path: Option<String>,
    pub line: Option<usize>,
    pub col: Option<usize>,
    pub sel_end_line: Option<usize>,
    pub sel_end_col: Option<usize>,
    pub x: Option<f64>,
    pub y: Option<f64>,
    pub pointer_type: Option<String>, // "mouse" | "touch" | "pen"
}

struct RoomInner {
    workspace: PathBuf,
    project_name: String,
    token: String,
    access_mode: String,
    allowed_paths: Vec<String>,
    participants: Vec<CollabParticipant>,
    clients: HashMap<String, mpsc::UnboundedSender<Message>>,
    open_docs: HashMap<String, String>,
    doc_revs: HashMap<String, u64>,
    chat: Vec<CollabChatMessage>,
}

impl RoomInner {
    fn effective_acl_for(&self, member_id: &str) -> (&str, &[String], bool) {
        if member_id == "host" {
            return ("all", &[], true);
        }
        if let Some(p) = self.participants.iter().find(|p| p.id == member_id) {
            let can_edit = p.role == "editor" || p.role == "host";
            if let Some(mode) = p.custom_access_mode.as_deref() {
                return (mode, &p.custom_paths, can_edit);
            }
            return (&self.access_mode, &self.allowed_paths, can_edit);
        }
        (&self.access_mode, &self.allowed_paths, false)
    }

    fn is_path_allowed_for(&self, member_id: &str, rel_path: &str) -> bool {
        let Some(clean) = sanitize_rel_path(rel_path) else {
            return false;
        };
        let (mode, paths, _) = self.effective_acl_for(member_id);
        if mode == "all" {
            return true;
        }
        paths.iter().any(|entry| {
            let norm = entry.replace('\\', "/").trim_matches('/').to_string();
            if norm.is_empty() {
                return false;
            }
            clean == norm || clean.starts_with(&format!("{norm}/"))
        })
    }

    fn allowed_entries_for(&self, member_id: &str) -> (Vec<String>, Vec<String>) {
        let (all_files, all_dirs) = list_project_rel_entries(&self.workspace);
        if member_id == "host" {
            return (all_files, all_dirs);
        }
        let allowed_files: Vec<String> = all_files
            .into_iter()
            .filter(|rel| self.is_path_allowed_for(member_id, rel))
            .collect();
        let mut dir_set: std::collections::BTreeSet<String> = all_dirs
            .into_iter()
            .filter(|d| self.is_path_allowed_for(member_id, d))
            .collect();
        for f in &allowed_files {
            let mut cur = f.as_str();
            while let Some(idx) = cur.rfind('/') {
                let parent = &cur[..idx];
                if !parent.is_empty() {
                    dir_set.insert(parent.to_string());
                }
                cur = parent;
            }
        }
        (allowed_files, dir_set.into_iter().collect())
    }

    fn allowed_files_for(&self, member_id: &str) -> Vec<String> {
        self.allowed_entries_for(member_id).0
    }

    fn host_snapshot(&self, join_url: &str, host_name: &str) -> CollabSnapshot {
        let (allowed_files, allowed_dirs) = list_project_rel_entries(&self.workspace);
        CollabSnapshot {
            active: true,
            mode: "host".to_string(),
            reconnecting: false,
            self_id: "host".to_string(),
            self_name: host_name.to_string(),
            project_name: self.project_name.clone(),
            join_url: join_url.to_string(),
            token: self.token.clone(),
            access_mode: self.access_mode.clone(),
            allowed_paths: self.allowed_paths.clone(),
            allowed_files,
            allowed_dirs,
            participants: self.participants.clone(),
            chat: self.chat.clone(),
        }
    }

    fn push_state_to_clients(&self) {
        for (cid, tx) in &self.clients {
            let (allowed_files, allowed_dirs) = self.allowed_entries_for(cid);
            let (mode, paths, _) = self.effective_acl_for(cid);
            let payload = json!({
                "type": "state_sync",
                "accessMode": mode,
                "allowedPaths": paths,
                "participants": self.participants,
                "allowedFiles": allowed_files,
                "allowedDirs": allowed_dirs,
            })
            .to_string();
            let _ = tx.send(Message::Text(payload.into()));
        }
    }
}

fn execute_room_fs_op(
    room: &mut RoomInner,
    actor_id: &str,
    op_kind: &str,
    arg1: &str,
    arg2: &str,
) -> Result<Option<Value>, String> {
    let (_, _, can_edit) = room.effective_acl_for(actor_id);
    if !can_edit {
        return Err("Read-only permission: editing workspace files is disabled for you.".to_string());
    }

    match op_kind {
        "create_file" => {
            let rel = sanitize_rel_path(arg1).ok_or_else(|| "Invalid file path".to_string())?;
            if !room.is_path_allowed_for(actor_id, &rel) {
                return Err(format!("No permission to create file: {rel}"));
            }
            let target = room.workspace.join(&rel);
            if target.exists() {
                return Err(format!("File already exists: {rel}"));
            }
            if let Some(parent) = target.parent() {
                fs::create_dir_all(parent).map_err(|e| format!("Failed creating dirs: {e}"))?;
            }
            fs::File::create(&target).map_err(|e| format!("Failed creating file: {e}"))?;
            room.open_docs.insert(rel.clone(), String::new());
            room.push_state_to_clients();
            Ok(Some(json!({
                "type": "fs_event",
                "kind": "created",
                "relPath": rel,
                "isDir": false,
            })))
        }
        "create_dir" => {
            let rel = sanitize_rel_path(arg1).ok_or_else(|| "Invalid folder path".to_string())?;
            if !room.is_path_allowed_for(actor_id, &rel) {
                return Err(format!("No permission to create folder: {rel}"));
            }
            let target = room.workspace.join(&rel);
            if target.exists() {
                return Err(format!("Folder already exists: {rel}"));
            }
            fs::create_dir_all(&target).map_err(|e| format!("Failed creating folder: {e}"))?;
            room.push_state_to_clients();
            Ok(Some(json!({
                "type": "fs_event",
                "kind": "created",
                "relPath": rel,
                "isDir": true,
            })))
        }
        "rename" => {
            let old_rel = sanitize_rel_path(arg1).ok_or_else(|| "Invalid source path".to_string())?;
            let new_rel = sanitize_rel_path(arg2).ok_or_else(|| "Invalid target path".to_string())?;
            if !room.is_path_allowed_for(actor_id, &old_rel)
                || !room.is_path_allowed_for(actor_id, &new_rel)
            {
                return Err("No permission to rename this path.".to_string());
            }
            let from = room.workspace.join(&old_rel);
            let to = room.workspace.join(&new_rel);
            if !from.exists() {
                return Err(format!("Source path does not exist: {old_rel}"));
            }
            if to.exists() {
                return Err(format!("Destination already exists: {new_rel}"));
            }
            fs::rename(&from, &to).map_err(|e| format!("Failed renaming: {e}"))?;
            if let Some(doc) = room.open_docs.remove(&old_rel) {
                room.open_docs.insert(new_rel.clone(), doc);
            }
            if let Some(rev) = room.doc_revs.remove(&old_rel) {
                room.doc_revs.insert(new_rel.clone(), rev);
            }
            room.push_state_to_clients();
            Ok(Some(json!({
                "type": "fs_event",
                "kind": "renamed",
                "oldRelPath": old_rel,
                "newRelPath": new_rel,
            })))
        }
        "move" => {
            let src_rel = sanitize_rel_path(arg1).ok_or_else(|| "Invalid source path".to_string())?;
            let dst_dir_rel = arg2.replace('\\', "/").trim().trim_matches('/').to_string();
            if dst_dir_rel.contains("..") {
                return Err("Invalid target directory".to_string());
            }
            if !room.is_path_allowed_for(actor_id, &src_rel) {
                return Err("No permission to move this item.".to_string());
            }
            let from = room.workspace.join(&src_rel);
            if !from.exists() {
                return Err(format!("Source path does not exist: {src_rel}"));
            }
            let file_name = from
                .file_name()
                .map(|n| n.to_string_lossy().to_string())
                .ok_or_else(|| "Invalid source filename".to_string())?;
            let new_rel = if dst_dir_rel.is_empty() {
                file_name.clone()
            } else {
                format!("{dst_dir_rel}/{file_name}")
            };
            if !room.is_path_allowed_for(actor_id, &new_rel) {
                return Err("No permission to move to target folder.".to_string());
            }
            let dest_dir = if dst_dir_rel.is_empty() {
                room.workspace.clone()
            } else {
                room.workspace.join(&dst_dir_rel)
            };
            if !dest_dir.exists() {
                fs::create_dir_all(&dest_dir).map_err(|e| format!("Failed creating dest dir: {e}"))?;
            }
            let to = dest_dir.join(&file_name);
            if to.exists() {
                return Err(format!("Item already exists at destination: {new_rel}"));
            }
            if fs::rename(&from, &to).is_err() {
                if from.is_dir() {
                    copy_dir_recursive_collab(&from, &to)
                        .map_err(|e| format!("Failed copying folder: {e}"))?;
                    fs::remove_dir_all(&from)
                        .map_err(|e| format!("Failed removing source folder: {e}"))?;
                } else {
                    fs::copy(&from, &to).map_err(|e| format!("Failed copying file: {e}"))?;
                    fs::remove_file(&from)
                        .map_err(|e| format!("Failed removing source file: {e}"))?;
                }
            }
            if let Some(doc) = room.open_docs.remove(&src_rel) {
                room.open_docs.insert(new_rel.clone(), doc);
            }
            if let Some(rev) = room.doc_revs.remove(&src_rel) {
                room.doc_revs.insert(new_rel.clone(), rev);
            }
            room.push_state_to_clients();
            Ok(Some(json!({
                "type": "fs_event",
                "kind": "moved",
                "oldRelPath": src_rel,
                "newRelPath": new_rel,
            })))
        }
        "delete" => {
            let rel = sanitize_rel_path(arg1).ok_or_else(|| "Invalid path".to_string())?;
            if !room.is_path_allowed_for(actor_id, &rel) {
                return Err("No permission to delete this item.".to_string());
            }
            let target = room.workspace.join(&rel);
            if !target.exists() {
                return Err(format!("Path does not exist: {rel}"));
            }
            if target.is_dir() {
                fs::remove_dir_all(&target).map_err(|e| format!("Failed deleting folder: {e}"))?;
            } else {
                fs::remove_file(&target).map_err(|e| format!("Failed deleting file: {e}"))?;
            }
            room.open_docs.remove(&rel);
            room.doc_revs.remove(&rel);
            room.push_state_to_clients();
            Ok(Some(json!({
                "type": "fs_event",
                "kind": "deleted",
                "relPath": rel,
            })))
        }
        _ => Ok(None),
    }
}

enum CollabRuntime {
    Off,
    Host {
        room: Arc<RwLock<RoomInner>>,
        join_url: String,
        host_name: String,
        shutdown_tx: Option<oneshot::Sender<()>>,
    },
    Guest {
        out_tx: Arc<RwLock<Option<mpsc::UnboundedSender<Message>>>>,
        snapshot: Arc<RwLock<CollabSnapshot>>,
        stop_flag: Arc<AtomicBool>,
    },
}

pub struct CollabState {
    runtime: Arc<Mutex<CollabRuntime>>,
}

impl CollabState {
    pub fn new() -> Self {
        Self {
            runtime: Arc::new(Mutex::new(CollabRuntime::Off)),
        }
    }
}

async fn emit_host_snapshot(app: &AppHandle, room: &Arc<RwLock<RoomInner>>, join_url: &str, host_name: &str) {
    let snap = {
        let guard = room.read().await;
        guard.host_snapshot(join_url, host_name)
    };
    let _ = app.emit("collab-state", snap);
}

async fn stop_current_session(state: &Arc<Mutex<CollabRuntime>>, app: &AppHandle) {
    let mut guard = state.lock().await;
    match std::mem::replace(&mut *guard, CollabRuntime::Off) {
        CollabRuntime::Off => {}
        CollabRuntime::Host { mut shutdown_tx, .. } => {
            if let Some(tx) = shutdown_tx.take() {
                let _ = tx.send(());
            }
        }
        CollabRuntime::Guest { stop_flag, .. } => {
            stop_flag.store(true, Ordering::SeqCst);
        }
    }
    let _ = app.emit("collab-state", CollabSnapshot::default());
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub async fn collab_status(state: State<'_, CollabState>) -> Result<CollabSnapshot, String> {
    let guard = state.runtime.lock().await;
    match &*guard {
        CollabRuntime::Off => Ok(CollabSnapshot::default()),
        CollabRuntime::Host { room, join_url, host_name, .. } => {
            Ok(room.read().await.host_snapshot(join_url, host_name))
        }
        CollabRuntime::Guest { snapshot, .. } => Ok(snapshot.read().await.clone()),
    }
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub async fn collab_stop(
    app: AppHandle,
    state: State<'_, CollabState>,
) -> Result<(), String> {
    stop_current_session(&state.runtime, &app).await;
    Ok(())
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub async fn collab_host_start(
    app: AppHandle,
    state: State<'_, CollabState>,
    workspace_path: String,
    display_name: String,
    port: u16,
    token: String,
    access_mode: String,
    allowed_paths: Vec<String>,
) -> Result<CollabSnapshot, String> {
    let ws = PathBuf::from(workspace_path.trim());
    if !ws.is_dir() {
        return Err("Open a project folder before hosting a Collaboration session.".to_string());
    }

    stop_current_session(&state.runtime, &app).await;

    let bind_port = if port == 0 { 9475 } else { port };
    let listener = TcpListener::bind(("0.0.0.0", bind_port))
        .await
        .map_err(|e| format!("Failed binding Collab WebSocket on port {bind_port}: {e}"))?;

    let lan_ip = detect_lan_ip();
    let join_url = format!("ws://{lan_ip}:{bind_port}");
    let clean_name = if display_name.trim().is_empty() {
        "Host".to_string()
    } else {
        display_name.trim().to_string()
    };
    let clean_token = token.trim().to_string();
    let proj_name = ws
        .file_name()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_else(|| "Workspace".to_string());

    let host_participant = CollabParticipant {
        id: "host".to_string(),
        name: clean_name.clone(),
        color: MEMBER_COLORS[0].to_string(),
        role: "host".to_string(),
        custom_access_mode: Some("all".to_string()),
        custom_paths: Vec::new(),
        active_file: None,
    };

    let mode = if access_mode == "selected" {
        "selected".to_string()
    } else {
        "all".to_string()
    };

    let room = Arc::new(RwLock::new(RoomInner {
        workspace: ws,
        project_name: proj_name,
        token: clean_token,
        access_mode: mode,
        allowed_paths,
        participants: vec![host_participant],
        clients: HashMap::new(),
        open_docs: HashMap::new(),
        doc_revs: HashMap::new(),
        chat: Vec::new(),
    }));

    let (shutdown_tx, mut shutdown_rx) = oneshot::channel::<()>();
    let snap = room.read().await.host_snapshot(&join_url, &clean_name);

    {
        let mut guard = state.runtime.lock().await;
        *guard = CollabRuntime::Host {
            room: Arc::clone(&room),
            join_url: join_url.clone(),
            host_name: clean_name.clone(),
            shutdown_tx: Some(shutdown_tx),
        };
    }

    let _ = app.emit("collab-state", snap.clone());

    let room_srv = Arc::clone(&room);
    let app_srv = app.clone();
    let join_url_srv = join_url.clone();
    let host_name_srv = clean_name.clone();

    crate::rt::async_runtime::spawn(async move {
        let mut next_seq: usize = 1;
        loop {
            tokio::select! {
                _ = &mut shutdown_rx => {
                    break;
                }
                accept_res = listener.accept() => {
                    let Ok((stream, _peer)) = accept_res else {
                        continue;
                    };
                    let _ = stream.set_nodelay(true);
                    let seq = next_seq;
                    next_seq += 1;
                    let room_conn = Arc::clone(&room_srv);
                    let app_conn = app_srv.clone();
                    let jurl = join_url_srv.clone();
                    let hname = host_name_srv.clone();

                    crate::rt::async_runtime::spawn(async move {
                        let Ok(ws_stream) = accept_async_with_config(stream, Some(ws_config())).await else {
                            return;
                        };
                        let (mut ws_write, mut ws_read) = ws_stream.split();
                        let (out_tx, mut out_rx) = mpsc::unbounded_channel::<Message>();

                        let write_tx = out_tx.clone();
                        let write_task = crate::rt::async_runtime::spawn(async move {
                            while let Some(msg) = out_rx.recv().await {
                                if ws_write.send(msg).await.is_err() {
                                    break;
                                }
                            }
                        });

                        let ping_task = crate::rt::async_runtime::spawn(async move {
                            let mut interval = tokio::time::interval(Duration::from_secs(10));
                            loop {
                                interval.tick().await;
                                if write_tx.send(Message::Ping(vec![1].into())).is_err() {
                                    break;
                                }
                            }
                        });

                        let mut client_id: Option<String> = None;

                        while let Some(msg_res) = ws_read.next().await {
                            let Ok(msg) = msg_res else {
                                break;
                            };
                            match msg {
                                Message::Ping(p) => {
                                    let _ = out_tx.send(Message::Pong(p));
                                    continue;
                                }
                                Message::Pong(_) => continue,
                                Message::Close(_) => break,
                                Message::Text(raw) => {
                                    let Ok(val) = serde_json::from_str::<Value>(&raw) else {
                                        continue;
                                    };
                                    let msg_type = val.get("type").and_then(|v| v.as_str()).unwrap_or("");

                                    if msg_type == "hello" {
                                        let req_tok = val.get("token").and_then(|v| v.as_str()).unwrap_or("");
                                        let guest_name = val
                                            .get("name")
                                            .and_then(|v| v.as_str())
                                            .map(str::trim)
                                            .filter(|s| !s.is_empty())
                                            .unwrap_or("Guest")
                                            .to_string();

                                        let cid = format!("u-{}-{}", now_ms(), seq);
                                        let color = MEMBER_COLORS[seq % MEMBER_COLORS.len()].to_string();

                                        let welcome_payload = {
                                            let mut guard = room_conn.write().await;
                                            if !guard.token.is_empty() && guard.token != req_tok {
                                                let err = json!({ "type": "error", "message": "Неверный пароль / токен комнаты" }).to_string();
                                                let _ = out_tx.send(Message::Text(err.into()));
                                                None
                                            } else {
                                                let participant = CollabParticipant {
                                                    id: cid.clone(),
                                                    name: guest_name,
                                                    color,
                                                    role: "editor".to_string(),
                                                    custom_access_mode: None,
                                                    custom_paths: Vec::new(),
                                                    active_file: None,
                                                };
                                                guard.participants.push(participant);
                                                guard.clients.insert(cid.clone(), out_tx.clone());
                                                let (allowed_files, allowed_dirs) = guard.allowed_entries_for(&cid);
                                                let (eff_mode, eff_paths, _) = guard.effective_acl_for(&cid);
                                                let payload = json!({
                                                    "type": "welcome",
                                                    "selfId": cid,
                                                    "projectName": guard.project_name,
                                                    "accessMode": eff_mode,
                                                    "allowedPaths": eff_paths,
                                                    "participants": guard.participants,
                                                    "allowedFiles": allowed_files,
                                                    "allowedDirs": allowed_dirs,
                                                    "chatHistory": guard.chat,
                                                })
                                                .to_string();
                                                guard.push_state_to_clients();
                                                Some(payload)
                                            }
                                        };

                                        if let Some(wp) = welcome_payload {
                                            client_id = Some(cid);
                                            let _ = out_tx.send(Message::Text(wp.into()));
                                            emit_host_snapshot(&app_conn, &room_conn, &jurl, &hname).await;
                                        } else {
                                            break;
                                        }
                                    } else if let Some(ref cid) = client_id {
                                        if msg_type == "open_file" {
                                            let rel = val.get("relPath").and_then(|v| v.as_str()).unwrap_or("");
                                            let guard = room_conn.read().await;
                                            if let Some(clean_rel) = sanitize_rel_path(rel) {
                                                if guard.is_path_allowed_for(cid, &clean_rel) {
                                                    let (_, _, can_edit) = guard.effective_acl_for(cid);
                                                    let disk_path = guard.workspace.join(&clean_rel);
                                                    let content = guard
                                                        .open_docs
                                                        .get(&clean_rel)
                                                        .cloned()
                                                        .or_else(|| fs::read_to_string(&disk_path).ok());
                                                    let rev = guard.doc_revs.get(&clean_rel).copied().unwrap_or(0);
                                                    if let Some(text) = content {
                                                        let payload = json!({
                                                            "type": "file_content",
                                                            "relPath": clean_rel,
                                                            "content": text,
                                                            "readOnly": !can_edit,
                                                            "rev": rev,
                                                        })
                                                        .to_string();
                                                        let _ = out_tx.send(Message::Text(payload.into()));
                                                    } else {
                                                        let err = json!({ "type": "error", "message": format!("Файл не найден: {clean_rel}") }).to_string();
                                                        let _ = out_tx.send(Message::Text(err.into()));
                                                    }
                                                } else {
                                                    let err = json!({ "type": "error", "message": format!("Нет доступа к файлу: {clean_rel}") }).to_string();
                                                    let _ = out_tx.send(Message::Text(err.into()));
                                                }
                                            }
                                            drop(guard);
                                            let mut wguard = room_conn.write().await;
                                            if let Some(p) = wguard.participants.iter_mut().find(|x| &x.id == cid) {
                                                p.active_file = sanitize_rel_path(rel);
                                            }
                                            wguard.push_state_to_clients();
                                            drop(wguard);
                                            emit_host_snapshot(&app_conn, &room_conn, &jurl, &hname).await;
                                        } else if msg_type == "update_file" {
                                            let rel = val.get("relPath").and_then(|v| v.as_str()).unwrap_or("");
                                            let content = val.get("content").and_then(|v| v.as_str()).unwrap_or("").to_string();
                                            let save = val.get("save").and_then(|v| v.as_bool()).unwrap_or(false);
                                            if let Some(clean_rel) = sanitize_rel_path(rel) {
                                                let mut guard = room_conn.write().await;
                                                let (_, _, can_edit) = guard.effective_acl_for(cid);
                                                if can_edit && guard.is_path_allowed_for(cid, &clean_rel) {
                                                    let next_rev = guard.doc_revs.get(&clean_rel).copied().unwrap_or(0) + 1;
                                                    guard.doc_revs.insert(clean_rel.clone(), next_rev);
                                                    guard.open_docs.insert(clean_rel.clone(), content.clone());
                                                    if save {
                                                        let disk_path = guard.workspace.join(&clean_rel);
                                                        if let Some(parent) = disk_path.parent() {
                                                            let _ = fs::create_dir_all(parent);
                                                        }
                                                        let _ = fs::write(&disk_path, &content);
                                                    }
                                                    let author_name = guard
                                                        .participants
                                                        .iter()
                                                        .find(|p| &p.id == cid)
                                                        .map(|p| p.name.clone())
                                                        .unwrap_or_else(|| "Guest".to_string());
                                                    let bcast = json!({
                                                        "type": "doc_update",
                                                        "relPath": clean_rel,
                                                        "content": content,
                                                        "authorId": cid,
                                                        "authorName": author_name,
                                                        "saved": save,
                                                        "rev": next_rev,
                                                    });
                                                    let bcast_str = bcast.to_string();
                                                    for (other_id, tx) in &guard.clients {
                                                        if other_id != cid && guard.is_path_allowed_for(other_id, &clean_rel) {
                                                            let _ = tx.send(Message::Text(bcast_str.clone().into()));
                                                        }
                                                    }
                                                    let _ = app_conn.emit("collab-doc-update", bcast);
                                                }
                                            }
                                        } else if msg_type == "presence" {
                                            let guard = room_conn.read().await;
                                            if let Some(sender) = guard.participants.iter().find(|p| &p.id == cid) {
                                                let mut bcast = val.clone();
                                                if let Some(obj) = bcast.as_object_mut() {
                                                    obj.insert("senderId".to_string(), json!(sender.id));
                                                    obj.insert("senderName".to_string(), json!(sender.name));
                                                    obj.insert("senderColor".to_string(), json!(sender.color));
                                                    obj.insert("timestamp".to_string(), json!(now_ms()));
                                                }
                                                let s = bcast.to_string();
                                                for (other_id, tx) in &guard.clients {
                                                    if other_id != cid {
                                                        let _ = tx.send(Message::Text(s.clone().into()));
                                                    }
                                                }
                                                let _ = app_conn.emit("collab-presence", bcast);
                                            }
                                        } else if msg_type == "chat_send" {
                                            let text = val.get("text").and_then(|v| v.as_str()).unwrap_or("").trim().to_string();
                                            if text.is_empty() {
                                                continue;
                                            }
                                            let mentions: Vec<String> = val
                                                .get("mentions")
                                                .and_then(|v| v.as_array())
                                                .map(|arr| arr.iter().filter_map(|x| x.as_str().map(String::from)).collect())
                                                .unwrap_or_default();
                                            let file_tags: Vec<String> = val
                                                .get("fileTags")
                                                .and_then(|v| v.as_array())
                                                .map(|arr| arr.iter().filter_map(|x| x.as_str().map(String::from)).collect())
                                                .unwrap_or_default();

                                            let chat_msg = {
                                                let mut guard = room_conn.write().await;
                                                let (sname, scolor) = guard
                                                    .participants
                                                    .iter()
                                                    .find(|p| &p.id == cid)
                                                    .map(|p| (p.name.clone(), p.color.clone()))
                                                    .unwrap_or_else(|| ("Guest".to_string(), "#94a3b8".to_string()));
                                                let msg_obj = CollabChatMessage {
                                                    id: format!("c-{}-{}", now_ms(), guard.chat.len() + 1),
                                                    sender_id: cid.clone(),
                                                    sender_name: sname,
                                                    sender_color: scolor,
                                                    text,
                                                    mentions,
                                                    file_tags,
                                                    timestamp: now_ms(),
                                                };
                                                guard.chat.push(msg_obj.clone());
                                                if guard.chat.len() > 200 {
                                                    let excess = guard.chat.len() - 200;
                                                    guard.chat.drain(0..excess);
                                                }
                                                let frame = json!({ "type": "chat_message", "message": msg_obj }).to_string();
                                                for tx in guard.clients.values() {
                                                    let _ = tx.send(Message::Text(frame.clone().into()));
                                                }
                                                msg_obj
                                            };
                                            let _ = app_conn.emit("collab-chat-message", chat_msg);
                                            emit_host_snapshot(&app_conn, &room_conn, &jurl, &hname).await;
                                        } else if matches!(
                                            msg_type,
                                            "fs_create_file" | "fs_create_dir" | "fs_rename" | "fs_move" | "fs_delete"
                                        ) {
                                            let op_kind = msg_type.trim_start_matches("fs_");
                                            let a1 = val
                                                .get("relPath")
                                                .or_else(|| val.get("oldRelPath"))
                                                .or_else(|| val.get("sourceRelPath"))
                                                .and_then(|v| v.as_str())
                                                .unwrap_or("");
                                            let a2 = val
                                                .get("newRelPath")
                                                .or_else(|| val.get("targetRelDir"))
                                                .and_then(|v| v.as_str())
                                                .unwrap_or("");
                                            let op_res = {
                                                let mut guard = room_conn.write().await;
                                                let res = execute_room_fs_op(&mut guard, cid, op_kind, a1, a2);
                                                if let Ok(Some(ref ev)) = res {
                                                    let ev_s = ev.to_string();
                                                    for tx in guard.clients.values() {
                                                        let _ = tx.send(Message::Text(ev_s.clone().into()));
                                                    }
                                                }
                                                res
                                            };
                                            match op_res {
                                                Ok(Some(ev)) => {
                                                    let _ = app_conn.emit("collab-fs-event", ev);
                                                    emit_host_snapshot(&app_conn, &room_conn, &jurl, &hname).await;
                                                }
                                                Ok(None) => {}
                                                Err(err_msg) => {
                                                    let err = json!({ "type": "error", "message": err_msg }).to_string();
                                                    let _ = out_tx.send(Message::Text(err.into()));
                                                }
                                            }
                                        }
                                    }
                                }
                                _ => {}
                            }
                        }

                        if let Some(cid) = client_id {
                            {
                                let mut guard = room_conn.write().await;
                                guard.clients.remove(&cid);
                                guard.participants.retain(|p| p.id != cid);
                                guard.push_state_to_clients();
                            }
                            emit_host_snapshot(&app_conn, &room_conn, &jurl, &hname).await;
                        }
                        ping_task.abort();
                        write_task.abort();
                    });
                }
            }
        }
    });

    Ok(snap)
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub async fn collab_host_update_acl(
    app: AppHandle,
    state: State<'_, CollabState>,
    access_mode: String,
    allowed_paths: Vec<String>,
    member_overrides: Vec<CollabMemberAclOverride>,
) -> Result<(), String> {
    let (room, join_url, host_name) = {
        let guard = state.runtime.lock().await;
        match &*guard {
            CollabRuntime::Host { room, join_url, host_name, .. } => {
                (Arc::clone(room), join_url.clone(), host_name.clone())
            }
            _ => return Err("Only the Collab Host can change file access permissions.".to_string()),
        }
    };

    {
        let mut wguard = room.write().await;
        wguard.access_mode = if access_mode == "selected" {
            "selected".to_string()
        } else {
            "all".to_string()
        };
        wguard.allowed_paths = allowed_paths;
        for ov in member_overrides {
            if ov.member_id == "host" {
                continue;
            }
            if let Some(p) = wguard.participants.iter_mut().find(|p| p.id == ov.member_id) {
                p.role = if ov.role == "viewer" {
                    "viewer".to_string()
                } else {
                    "editor".to_string()
                };
                p.custom_access_mode = ov.custom_access_mode;
                p.custom_paths = ov.custom_paths;
            }
        }
        wguard.push_state_to_clients();
    }

    emit_host_snapshot(&app, &room, &join_url, &host_name).await;
    Ok(())
}

async fn connect_ws_nodelay(
    ws_url: &str,
) -> Result<tokio_tungstenite::WebSocketStream<tokio_tungstenite::MaybeTlsStream<TcpStream>>, String> {
    if let Some(host_port) = ws_url.strip_prefix("ws://") {
        let addr_part = host_port.split('/').next().unwrap_or(host_port);
        if let Ok(tcp) = TcpStream::connect(addr_part).await {
            let _ = tcp.set_nodelay(true);
            let maybe_tls = tokio_tungstenite::MaybeTlsStream::Plain(tcp);
            if let Ok((ws, _)) = client_async_with_config(ws_url, maybe_tls, Some(ws_config())).await {
                return Ok(ws);
            }
        }
    }
    let (ws, _) = connect_async_with_config(ws_url, Some(ws_config()), true)
        .await
        .map_err(|e| format!("Failed connecting to Collab host ({ws_url}): {e}"))?;
    Ok(ws)
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub async fn collab_join(
    app: AppHandle,
    state: State<'_, CollabState>,
    url: String,
    display_name: String,
    token: String,
) -> Result<(), String> {
    stop_current_session(&state.runtime, &app).await;

    let clean_url = url.trim().to_string();
    let ws_url = if clean_url.starts_with("ws://") || clean_url.starts_with("wss://") {
        clean_url
    } else {
        format!("ws://{clean_url}")
    };

    let first_ws = connect_ws_nodelay(&ws_url).await?;

    let stop_flag = Arc::new(AtomicBool::new(false));
    let out_tx_holder: Arc<RwLock<Option<mpsc::UnboundedSender<Message>>>> =
        Arc::new(RwLock::new(None));

    let clean_name = if display_name.trim().is_empty() {
        "Guest".to_string()
    } else {
        display_name.trim().to_string()
    };

    let snap = Arc::new(RwLock::new(CollabSnapshot {
        active: true,
        mode: "guest".to_string(),
        reconnecting: false,
        self_id: String::new(),
        self_name: clean_name.clone(),
        project_name: "Connecting...".to_string(),
        join_url: ws_url.clone(),
        token: token.trim().to_string(),
        access_mode: "selected".to_string(),
        allowed_paths: Vec::new(),
        allowed_files: Vec::new(),
        allowed_dirs: Vec::new(),
        participants: Vec::new(),
        chat: Vec::new(),
    }));

    {
        let mut guard = state.runtime.lock().await;
        *guard = CollabRuntime::Guest {
            out_tx: Arc::clone(&out_tx_holder),
            snapshot: Arc::clone(&snap),
            stop_flag: Arc::clone(&stop_flag),
        };
    }

    let snap_read = Arc::clone(&snap);
    let app_read = app.clone();
    let runtime_arc = Arc::clone(&state.runtime);
    let tok_owned = token.trim().to_string();

    crate::rt::async_runtime::spawn(async move {
        let mut next_ws = Some(first_ws);
        let mut attempts = 0usize;

        while !stop_flag.load(Ordering::SeqCst) {
            let ws_stream = match next_ws.take() {
                Some(ws) => ws,
                None => match connect_ws_nodelay(&ws_url).await {
                    Ok(ws) => {
                        attempts = 0;
                        ws
                    }
                    Err(_) => {
                        attempts += 1;
                        if attempts > 5 || stop_flag.load(Ordering::SeqCst) {
                            break;
                        }
                        {
                            let mut s = snap_read.write().await;
                            s.reconnecting = true;
                            let _ = app_read.emit("collab-state", s.clone());
                        }
                        tokio::time::sleep(Duration::from_secs((attempts as u64).min(5))).await;
                        continue;
                    }
                },
            };

            let (mut ws_write, mut ws_read) = ws_stream.split();
            let (out_tx, mut out_rx) = mpsc::unbounded_channel::<Message>();
            *out_tx_holder.write().await = Some(out_tx.clone());

            let writer = crate::rt::async_runtime::spawn(async move {
                while let Some(msg) = out_rx.recv().await {
                    if ws_write.send(msg).await.is_err() {
                        break;
                    }
                }
            });

            let ping_tx = out_tx.clone();
            let pinger = crate::rt::async_runtime::spawn(async move {
                let mut interval = tokio::time::interval(Duration::from_secs(10));
                loop {
                    interval.tick().await;
                    if ping_tx.send(Message::Ping(vec![1].into())).is_err() {
                        break;
                    }
                }
            });

            let hello = json!({
                "type": "hello",
                "name": clean_name,
                "token": tok_owned,
            })
            .to_string();
            let _ = out_tx.send(Message::Text(hello.into()));

            let mut auth_failed = false;

            while !stop_flag.load(Ordering::SeqCst) {
                let Some(msg_res) = ws_read.next().await else {
                    break;
                };
                let Ok(msg) = msg_res else {
                    break;
                };
                match msg {
                    Message::Ping(p) => {
                        let _ = out_tx.send(Message::Pong(p));
                    }
                    Message::Pong(_) => {}
                    Message::Close(_) => break,
                    Message::Text(raw) => {
                        let Ok(val) = serde_json::from_str::<Value>(&raw) else {
                            continue;
                        };
                        let mtype = val.get("type").and_then(|v| v.as_str()).unwrap_or("");
                        match mtype {
                            "welcome" => {
                                attempts = 0;
                                let mut s = snap_read.write().await;
                                s.active = true;
                                s.mode = "guest".to_string();
                                s.reconnecting = false;
                                s.self_id = val.get("selfId").and_then(|v| v.as_str()).unwrap_or("").to_string();
                                s.project_name = val.get("projectName").and_then(|v| v.as_str()).unwrap_or("Remote").to_string();
                                s.access_mode = val.get("accessMode").and_then(|v| v.as_str()).unwrap_or("selected").to_string();
                                s.allowed_paths = serde_json::from_value(val.get("allowedPaths").cloned().unwrap_or_else(|| json!([]))).unwrap_or_default();
                                s.participants = serde_json::from_value(val.get("participants").cloned().unwrap_or_else(|| json!([]))).unwrap_or_default();
                                s.allowed_files = serde_json::from_value(val.get("allowedFiles").cloned().unwrap_or_else(|| json!([]))).unwrap_or_default();
                                s.allowed_dirs = serde_json::from_value(val.get("allowedDirs").cloned().unwrap_or_else(|| json!([]))).unwrap_or_default();
                                s.chat = serde_json::from_value(val.get("chatHistory").cloned().unwrap_or_else(|| json!([]))).unwrap_or_default();
                                let _ = app_read.emit("collab-state", s.clone());
                            }
                            "state_sync" => {
                                let mut s = snap_read.write().await;
                                s.access_mode = val.get("accessMode").and_then(|v| v.as_str()).unwrap_or(&s.access_mode).to_string();
                                s.allowed_paths = serde_json::from_value(val.get("allowedPaths").cloned().unwrap_or_else(|| json!([]))).unwrap_or_default();
                                s.participants = serde_json::from_value(val.get("participants").cloned().unwrap_or_else(|| json!([]))).unwrap_or_default();
                                s.allowed_files = serde_json::from_value(val.get("allowedFiles").cloned().unwrap_or_else(|| json!([]))).unwrap_or_default();
                                s.allowed_dirs = serde_json::from_value(val.get("allowedDirs").cloned().unwrap_or_else(|| json!([]))).unwrap_or_default();
                                let _ = app_read.emit("collab-state", s.clone());
                            }
                            "fs_event" => {
                                let _ = app_read.emit("collab-fs-event", val);
                            }
                            "file_content" => {
                                let _ = app_read.emit("collab-file-loaded", val);
                            }
                            "doc_update" => {
                                let _ = app_read.emit("collab-doc-update", val);
                            }
                            "presence" => {
                                let _ = app_read.emit("collab-presence", val);
                            }
                            "chat_message" => {
                                if let Some(mval) = val.get("message") {
                                    if let Ok(chat_msg) = serde_json::from_value::<CollabChatMessage>(mval.clone()) {
                                        {
                                            let mut s = snap_read.write().await;
                                            s.chat.push(chat_msg.clone());
                                            let _ = app_read.emit("collab-state", s.clone());
                                        }
                                        let _ = app_read.emit("collab-chat-message", chat_msg);
                                    }
                                }
                            }
                            "error" => {
                                if let Some(m) = val.get("message").and_then(|v| v.as_str()) {
                                    if m.contains("пароль") || m.contains("токен") {
                                        auth_failed = true;
                                    }
                                }
                                let _ = app_read.emit("collab-error", val);
                            }
                            _ => {}
                        }
                    }
                    _ => {}
                }
            }

            pinger.abort();
            writer.abort();
            *out_tx_holder.write().await = None;

            if auth_failed || stop_flag.load(Ordering::SeqCst) {
                break;
            }
            {
                let mut s = snap_read.write().await;
                s.reconnecting = true;
                let _ = app_read.emit("collab-state", s.clone());
            }
            tokio::time::sleep(Duration::from_secs(1)).await;
        }

        let mut rguard = runtime_arc.lock().await;
        if matches!(&*rguard, CollabRuntime::Guest { .. }) {
            *rguard = CollabRuntime::Off;
            let _ = app_read.emit("collab-state", CollabSnapshot::default());
        }
    });

    Ok(())
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub async fn collab_request_file(
    state: State<'_, CollabState>,
    rel_path: String,
) -> Result<(), String> {
    let guard = state.runtime.lock().await;
    match &*guard {
        CollabRuntime::Guest { out_tx, .. } => {
            let tx_guard = out_tx.read().await;
            let tx = tx_guard
                .as_ref()
                .ok_or_else(|| "Reconnecting to host...".to_string())?;
            let payload = json!({ "type": "open_file", "relPath": rel_path }).to_string();
            tx.send(Message::Text(payload.into()))
                .map_err(|e| format!("Failed requesting file: {e}"))?;
            Ok(())
        }
        _ => Err("Only connected Collab guests need remote file requests.".to_string()),
    }
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub async fn collab_send_doc_update(
    state: State<'_, CollabState>,
    rel_path: String,
    content: String,
    save: bool,
) -> Result<(), String> {
    let Some(clean_rel) = sanitize_rel_path(&rel_path) else {
        return Err("Invalid relative file path.".to_string());
    };
    let guard = state.runtime.lock().await;
    match &*guard {
        CollabRuntime::Off => Ok(()),
        CollabRuntime::Guest { out_tx, .. } => {
            let tx_guard = out_tx.read().await;
            if let Some(tx) = tx_guard.as_ref() {
                let payload = json!({
                    "type": "update_file",
                    "relPath": clean_rel,
                    "content": content,
                    "save": save,
                })
                .to_string();
                let _ = tx.send(Message::Text(payload.into()));
            }
            Ok(())
        }
        CollabRuntime::Host { room, host_name, .. } => {
            let mut wguard = room.write().await;
            let next_rev = wguard.doc_revs.get(&clean_rel).copied().unwrap_or(0) + 1;
            wguard.doc_revs.insert(clean_rel.clone(), next_rev);
            wguard.open_docs.insert(clean_rel.clone(), content.clone());
            let frame = json!({
                "type": "doc_update",
                "relPath": clean_rel,
                "content": content,
                "authorId": "host",
                "authorName": host_name,
                "saved": save,
                "rev": next_rev,
            })
            .to_string();
            for (cid, tx) in &wguard.clients {
                if wguard.is_path_allowed_for(cid, &clean_rel) {
                    let _ = tx.send(Message::Text(frame.clone().into()));
                }
            }
            Ok(())
        }
    }
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub async fn collab_send_presence(
    state: State<'_, CollabState>,
    payload: CollabPresencePayload,
) -> Result<(), String> {
    let guard = state.runtime.lock().await;
    match &*guard {
        CollabRuntime::Off => Ok(()),
        CollabRuntime::Guest { out_tx, .. } => {
            let tx_guard = out_tx.read().await;
            if let Some(tx) = tx_guard.as_ref() {
                let frame = json!({
                    "type": "presence",
                    "kind": payload.kind,
                    "relPath": payload.rel_path,
                    "line": payload.line,
                    "col": payload.col,
                    "selEndLine": payload.sel_end_line,
                    "selEndCol": payload.sel_end_col,
                    "x": payload.x,
                    "y": payload.y,
                    "pointerType": payload.pointer_type,
                })
                .to_string();
                let _ = tx.send(Message::Text(frame.into()));
            }
            Ok(())
        }
        CollabRuntime::Host { room, host_name, .. } => {
            let wguard = room.read().await;
            let frame = json!({
                "type": "presence",
                "senderId": "host",
                "senderName": host_name,
                "senderColor": MEMBER_COLORS[0],
                "kind": payload.kind,
                "relPath": payload.rel_path,
                "line": payload.line,
                "col": payload.col,
                "selEndLine": payload.sel_end_line,
                "selEndCol": payload.sel_end_col,
                "x": payload.x,
                "y": payload.y,
                "pointerType": payload.pointer_type,
                "timestamp": now_ms(),
            })
            .to_string();
            for tx in wguard.clients.values() {
                let _ = tx.send(Message::Text(frame.clone().into()));
            }
            Ok(())
        }
    }
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub async fn collab_send_chat(
    app: AppHandle,
    state: State<'_, CollabState>,
    text: String,
    mentions: Vec<String>,
    file_tags: Vec<String>,
) -> Result<(), String> {
    let clean = text.trim().to_string();
    if clean.is_empty() {
        return Ok(());
    }
    let guard = state.runtime.lock().await;
    match &*guard {
        CollabRuntime::Off => Err("Start or join a Collaboration session first.".to_string()),
        CollabRuntime::Guest { out_tx, .. } => {
            let tx_guard = out_tx.read().await;
            let tx = tx_guard
                .as_ref()
                .ok_or_else(|| "Reconnecting to host...".to_string())?;
            let payload = json!({
                "type": "chat_send",
                "text": clean,
                "mentions": mentions,
                "fileTags": file_tags,
            })
            .to_string();
            tx.send(Message::Text(payload.into()))
                .map_err(|e| format!("Failed sending chat message: {e}"))?;
            Ok(())
        }
        CollabRuntime::Host { room, join_url, host_name, .. } => {
            let msg_obj = {
                let mut wguard = room.write().await;
                let msg = CollabChatMessage {
                    id: format!("c-{}-{}", now_ms(), wguard.chat.len() + 1),
                    sender_id: "host".to_string(),
                    sender_name: host_name.clone(),
                    sender_color: MEMBER_COLORS[0].to_string(),
                    text: clean,
                    mentions,
                    file_tags,
                    timestamp: now_ms(),
                };
                wguard.chat.push(msg.clone());
                if wguard.chat.len() > 200 {
                    let excess = wguard.chat.len() - 200;
                    wguard.chat.drain(0..excess);
                }
                let frame = json!({ "type": "chat_message", "message": msg }).to_string();
                for tx in wguard.clients.values() {
                    let _ = tx.send(Message::Text(frame.clone().into()));
                }
                msg
            };
            let _ = app.emit("collab-chat-message", msg_obj);
            emit_host_snapshot(&app, room, join_url, host_name).await;
            Ok(())
        }
    }
}

async fn dispatch_local_or_remote_fs(
    app: &AppHandle,
    state: &CollabState,
    ws_msg_type: &str,
    op_kind: &str,
    arg1: &str,
    arg2: &str,
    ws_payload: Value,
) -> Result<(), String> {
    let guard = state.runtime.lock().await;
    match &*guard {
        CollabRuntime::Off => Err("Not in an active collaboration session.".to_string()),
        CollabRuntime::Guest { out_tx, .. } => {
            let tx_guard = out_tx.read().await;
            let tx = tx_guard
                .as_ref()
                .ok_or_else(|| "Reconnecting to host...".to_string())?;
            let mut obj = ws_payload;
            if let Some(m) = obj.as_object_mut() {
                m.insert("type".to_string(), json!(ws_msg_type));
            }
            tx.send(Message::Text(obj.to_string().into()))
                .map_err(|e| format!("Failed sending workspace action: {e}"))?;
            Ok(())
        }
        CollabRuntime::Host { room, join_url, host_name, .. } => {
            let ev = {
                let mut wguard = room.write().await;
                let res = execute_room_fs_op(&mut wguard, "host", op_kind, arg1, arg2)?;
                if let Some(ref e) = res {
                    let s = e.to_string();
                    for tx in wguard.clients.values() {
                        let _ = tx.send(Message::Text(s.clone().into()));
                    }
                }
                res
            };
            if let Some(e) = ev {
                let _ = app.emit("collab-fs-event", e);
            }
            emit_host_snapshot(app, room, join_url, host_name).await;
            Ok(())
        }
    }
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub async fn collab_create_file(
    app: AppHandle,
    state: State<'_, CollabState>,
    rel_path: String,
) -> Result<(), String> {
    dispatch_local_or_remote_fs(
        &app,
        &state,
        "fs_create_file",
        "create_file",
        &rel_path,
        "",
        json!({ "relPath": rel_path }),
    )
    .await
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub async fn collab_create_dir(
    app: AppHandle,
    state: State<'_, CollabState>,
    rel_path: String,
) -> Result<(), String> {
    dispatch_local_or_remote_fs(
        &app,
        &state,
        "fs_create_dir",
        "create_dir",
        &rel_path,
        "",
        json!({ "relPath": rel_path }),
    )
    .await
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub async fn collab_rename_entry(
    app: AppHandle,
    state: State<'_, CollabState>,
    old_rel_path: String,
    new_rel_path: String,
) -> Result<(), String> {
    dispatch_local_or_remote_fs(
        &app,
        &state,
        "fs_rename",
        "rename",
        &old_rel_path,
        &new_rel_path,
        json!({ "oldRelPath": old_rel_path, "newRelPath": new_rel_path }),
    )
    .await
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub async fn collab_move_entry(
    app: AppHandle,
    state: State<'_, CollabState>,
    source_rel_path: String,
    target_rel_dir: String,
) -> Result<(), String> {
    dispatch_local_or_remote_fs(
        &app,
        &state,
        "fs_move",
        "move",
        &source_rel_path,
        &target_rel_dir,
        json!({ "sourceRelPath": source_rel_path, "targetRelDir": target_rel_dir }),
    )
    .await
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub async fn collab_delete_entry(
    app: AppHandle,
    state: State<'_, CollabState>,
    rel_path: String,
) -> Result<(), String> {
    dispatch_local_or_remote_fs(
        &app,
        &state,
        "fs_delete",
        "delete",
        &rel_path,
        "",
        json!({ "relPath": rel_path }),
    )
    .await
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub async fn collab_refresh_workspace(
    app: AppHandle,
    state: State<'_, CollabState>,
) -> Result<(), String> {
    let guard = state.runtime.lock().await;
    match &*guard {
        CollabRuntime::Host { room, join_url, host_name, .. } => {
            {
                let r = room.read().await;
                r.push_state_to_clients();
            }
            emit_host_snapshot(&app, room, join_url, host_name).await;
            Ok(())
        }
        _ => Ok(()),
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BrowserFetchResult {
    pub url: String,
    pub status: u16,
    pub content_type: String,
    pub html: String,
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub async fn browser_fetch_preview(
    proxy_state: State<'_, ProxyState>,
    url: String,
) -> Result<BrowserFetchResult, String> {
    let client = proxy_state.build_client(ProxyScope::Always, Duration::from_secs(20))?;
    let resp = client
        .get(url.trim())
        .header(
            "User-Agent",
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/125.0 Safari/537.36",
        )
        .send()
        .await
        .map_err(|e| format!("Failed loading URL: {e}"))?;

    let final_url = resp.url().to_string();
    let status = resp.status().as_u16();
    let content_type = resp
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("text/html")
        .to_string();
    let body = resp
        .text()
        .await
        .map_err(|e| format!("Failed reading response body: {e}"))?;

    Ok(BrowserFetchResult {
        url: final_url,
        status,
        content_type,
        html: body,
    })
}
