#[cfg(not(target_os = "android"))]
mod desktop_pty {
    use portable_pty::{native_pty_system, Child, CommandBuilder, MasterPty, PtySize};
    use serde::Serialize;
    use std::collections::HashMap;
    use std::io::{Read, Write};
    use std::sync::{Arc, Mutex};
    use tauri::{AppHandle, Emitter, State};

    struct PtySession {
        master: Box<dyn MasterPty + Send>,
        writer: Box<dyn Write + Send>,
        child: Box<dyn Child + Send + Sync>,
    }

    pub struct PtyState {
        sessions: Arc<Mutex<HashMap<String, PtySession>>>,
    }

    impl PtyState {
        pub fn new() -> Self {
            Self {
                sessions: Arc::new(Mutex::new(HashMap::new())),
            }
        }
    }

    #[derive(Clone, Serialize)]
    #[serde(rename_all = "camelCase")]
    struct PtyOutputPayload {
        id: String,
        data: String,
    }

    #[derive(Clone, Serialize)]
    #[serde(rename_all = "camelCase")]
    struct PtyExitPayload {
        id: String,
    }

    fn resolve_shell(shell_override: Option<String>) -> (String, Vec<&'static str>) {
        if let Some(custom) = shell_override {
            let trimmed = custom.trim();
            if !trimmed.is_empty() && trimmed != "auto" {
                let lower = trimmed.to_lowercase();
                let args = if lower.ends_with("powershell.exe")
                    || lower == "powershell"
                    || lower.ends_with("pwsh.exe")
                    || lower == "pwsh"
                {
                    vec!["-NoLogo"]
                } else if lower.ends_with("bash") || lower.ends_with("zsh") {
                    vec!["-l"]
                } else {
                    vec![]
                };
                return (trimmed.to_string(), args);
            }
        }

        if cfg!(windows) {
            ("powershell.exe".to_string(), vec!["-NoLogo"])
        } else {
            let shell = std::env::var("SHELL").unwrap_or_else(|_| "/bin/bash".to_string());
            (shell, vec!["-l"])
        }
    }

    fn flush_valid_utf8(pending: &mut Vec<u8>) -> String {
        match std::str::from_utf8(pending) {
            Ok(valid) => {
                let out = valid.to_string();
                pending.clear();
                out
            }
            Err(err) => {
                let valid_up_to = err.valid_up_to();
                let valid_str = String::from_utf8_lossy(&pending[..valid_up_to]).into_owned();
                if let Some(error_len) = err.error_len() {
                    let mut out = valid_str;
                    out.push('\u{FFFD}');
                    pending.drain(..valid_up_to + error_len);
                    out.push_str(&flush_valid_utf8(pending));
                    out
                } else {
                    pending.drain(..valid_up_to);
                    valid_str
                }
            }
        }
    }

    #[tauri::command]
    pub fn pty_spawn(
        app: AppHandle,
        state: State<'_, PtyState>,
        id: String,
        cwd: Option<String>,
        cols: u16,
        rows: u16,
        shell_override: Option<String>,
    ) -> Result<(), String> {
        let pty_system = native_pty_system();
        let pair = pty_system
            .openpty(PtySize {
                rows: rows.max(4),
                cols: cols.max(10),
                pixel_width: 0,
                pixel_height: 0,
            })
            .map_err(|e| format!("Failed to open PTY: {e}"))?;

        let (shell, args) = resolve_shell(shell_override);
        let mut cmd = CommandBuilder::new(shell);
        for arg in args {
            cmd.arg(arg);
        }
        cmd.env("TERM", "xterm-256color");
        if let Some(dir) = cwd {
            if !dir.trim().is_empty() && std::path::Path::new(&dir).exists() {
                cmd.cwd(dir);
            }
        }

        let child = pair
            .slave
            .spawn_command(cmd)
            .map_err(|e| format!("Failed to spawn shell: {e}"))?;
        drop(pair.slave);

        let mut reader = pair
            .master
            .try_clone_reader()
            .map_err(|e| format!("Failed to clone PTY reader: {e}"))?;
        let writer = pair
            .master
            .take_writer()
            .map_err(|e| format!("Failed to acquire PTY writer: {e}"))?;

        {
            let mut sessions = state
                .sessions
                .lock()
                .map_err(|_| "Terminal state lock poisoned".to_string())?;
            if let Some(mut old) = sessions.remove(&id) {
                let _ = old.child.kill();
            }
            sessions.insert(
                id.clone(),
                PtySession {
                    master: pair.master,
                    writer,
                    child,
                },
            );
        }

        let sessions_ref = Arc::clone(&state.sessions);
        std::thread::spawn(move || {
            let mut buf = [0u8; 4096];
            let mut pending = Vec::new();
            loop {
                match reader.read(&mut buf) {
                    Ok(0) => break,
                    Ok(n) => {
                        pending.extend_from_slice(&buf[..n]);
                        let text = flush_valid_utf8(&mut pending);
                        if !text.is_empty() {
                            let _ = app.emit(
                                "pty-output",
                                PtyOutputPayload {
                                    id: id.clone(),
                                    data: text,
                                },
                            );
                        }
                    }
                    Err(_) => break,
                }
            }
            if !pending.is_empty() {
                let text = String::from_utf8_lossy(&pending).into_owned();
                let _ = app.emit(
                    "pty-output",
                    PtyOutputPayload {
                        id: id.clone(),
                        data: text,
                    },
                );
            }
            if let Ok(mut sessions) = sessions_ref.lock() {
                sessions.remove(&id);
            }
            let _ = app.emit("pty-exit", PtyExitPayload { id });
        });

        Ok(())
    }

    #[tauri::command]
    pub fn pty_write(state: State<'_, PtyState>, id: String, data: String) -> Result<(), String> {
        let mut sessions = state
            .sessions
            .lock()
            .map_err(|_| "Terminal state lock poisoned".to_string())?;
        let session = sessions
            .get_mut(&id)
            .ok_or_else(|| format!("Terminal session not found: {id}"))?;
        session
            .writer
            .write_all(data.as_bytes())
            .map_err(|e| format!("Failed to write to PTY: {e}"))?;
        session
            .writer
            .flush()
            .map_err(|e| format!("Failed to flush PTY: {e}"))?;
        Ok(())
    }

    #[tauri::command]
    pub fn pty_resize(
        state: State<'_, PtyState>,
        id: String,
        cols: u16,
        rows: u16,
    ) -> Result<(), String> {
        let sessions = state
            .sessions
            .lock()
            .map_err(|_| "Terminal state lock poisoned".to_string())?;
        if let Some(session) = sessions.get(&id) {
            session
                .master
                .resize(PtySize {
                    rows: rows.max(2),
                    cols: cols.max(5),
                    pixel_width: 0,
                    pixel_height: 0,
                })
                .map_err(|e| format!("Failed to resize PTY: {e}"))?;
        }
        Ok(())
    }

    #[tauri::command]
    pub fn pty_kill(state: State<'_, PtyState>, id: String) -> Result<(), String> {
        let mut sessions = state
            .sessions
            .lock()
            .map_err(|_| "Terminal state lock poisoned".to_string())?;
        if let Some(mut session) = sessions.remove(&id) {
            let _ = session.child.kill();
        }
        Ok(())
    }
}

#[cfg(target_os = "android")]
mod android_shell {
    use serde::Serialize;
    use std::collections::HashMap;
    use std::fs;
    use std::path::{Path, PathBuf};
    use std::process::Command;
    use std::sync::{Arc, Mutex};
    use tauri::{AppHandle, Emitter, Manager, State};

    struct AndroidSession {
        cwd: PathBuf,
        line_buf: String,
        app: AppHandle,
        linux_mode: bool,
    }

    pub struct PtyState {
        sessions: Arc<Mutex<HashMap<String, AndroidSession>>>,
    }

    impl PtyState {
        pub fn new() -> Self {
            Self {
                sessions: Arc::new(Mutex::new(HashMap::new())),
            }
        }
    }

    #[derive(Clone, Serialize)]
    #[serde(rename_all = "camelCase")]
    struct PtyOutputPayload {
        id: String,
        data: String,
    }

    #[derive(Clone, Serialize)]
    #[serde(rename_all = "camelCase")]
    struct PtyExitPayload {
        id: String,
    }

    fn emit_out(app: &AppHandle, id: &str, data: String) {
        let _ = app.emit(
            "pty-output",
            PtyOutputPayload {
                id: id.to_string(),
                data,
            },
        );
    }

    fn prompt_str(session: &AndroidSession) -> String {
        let name = session
            .cwd
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("velox");
        if session.linux_mode {
            format!("\r\n\x1b[32mlinux\x1b[0m:\x1b[33m{name}\x1b[0m# ")
        } else {
            format!("\r\n\x1b[36mvelox\x1b[0m:\x1b[33m{name}\x1b[0m$ ")
        }
    }

    fn run_in_linux(session: &AndroidSession, id: &str, command: &str) {
        let linux_state = session.app.state::<crate::linux::LinuxState>();
        let proxy_state = session.app.state::<crate::proxy::ProxyState>();
        match crate::linux::exec_in_container_sync(
            &session.app,
            &linux_state,
            &proxy_state,
            command,
            None,
            Some(session.cwd.to_string_lossy().to_string()),
        ) {
            Ok(res) => {
                let s_out = res.stdout.replace('\n', "\r\n");
                let s_err = res.stderr.replace('\n', "\r\n");
                if !s_out.is_empty() {
                    emit_out(&session.app, id, format!("\r\n{s_out}"));
                }
                if !s_err.is_empty() {
                    emit_out(&session.app, id, format!("\r\n\x1b[31m{s_err}\x1b[0m"));
                }
            }
            Err(e) => {
                emit_out(&session.app, id, format!("\r\n\x1b[31mLinux container error: {e}\x1b[0m\r\n"));
            }
        }
    }

    fn run_android_command(session: &mut AndroidSession, id: &str, raw_cmd: &str) {
        let trimmed = raw_cmd.trim();
        if trimmed.is_empty() {
            return;
        }
        if session.linux_mode {
            if trimmed == "exit" || trimmed == "logout" {
                session.linux_mode = false;
                emit_out(&session.app, id, "\r\nExited Linux container shell.\r\n".to_string());
                return;
            }
            run_in_linux(session, id, trimmed);
            return;
        }
        if trimmed == "linux" || trimmed == "ubuntu" || trimmed == "debian" {
            session.linux_mode = true;
            emit_out(
                &session.app,
                id,
                "\r\nEntered Linux container shell (type 'exit' to leave).\r\n".to_string(),
            );
            return;
        }
        if let Some(rest) = trimmed.strip_prefix("linux ") {
            run_in_linux(session, id, rest);
            return;
        }
        let mut parts = trimmed.split_whitespace();
        let cmd = parts.next().unwrap_or("");
        let args: Vec<&str> = parts.collect();

        match cmd {
            "help" => {
                emit_out(
                    &session.app,
                    id,
                    "\r\nVelox Android 15 Shell (+ Debian/Ubuntu Linux Container)\r\nBuilt-ins: help, pwd, cd, ls, cat, mkdir, touch, rm, echo, clear, uname\r\nLinux: type 'linux' to enter Debian/Ubuntu shell or 'linux <cmd>' to run a command inside Linux.\r\n".to_string(),
                );
            }
            "clear" => {
                emit_out(&session.app, id, "\x1b[2J\x1b[H".to_string());
            }
            "pwd" => {
                emit_out(
                    &session.app,
                    id,
                    format!("\r\n{}\r\n", session.cwd.to_string_lossy()),
                );
            }
            "uname" => {
                emit_out(&session.app, id, "\r\nAndroid 15+ (aarch64 Velox Sandbox)\r\n".to_string());
            }
            "echo" => {
                emit_out(&session.app, id, format!("\r\n{}\r\n", args.join(" ")));
            }
            "cd" => {
                let target = args.first().copied().unwrap_or(".");
                let next = if target == ".." {
                    session.cwd.parent().map(Path::to_path_buf).unwrap_or_else(|| session.cwd.clone())
                } else if Path::new(target).is_absolute() {
                    PathBuf::from(target)
                } else {
                    session.cwd.join(target)
                };
                if next.is_dir() {
                    session.cwd = next;
                } else {
                    emit_out(
                        &session.app,
                        id,
                        format!("\r\ncd: {}: No such directory\r\n", next.to_string_lossy()),
                    );
                }
            }
            "ls" => {
                let dir = args
                    .first()
                    .map(|p| session.cwd.join(p))
                    .unwrap_or_else(|| session.cwd.clone());
                match fs::read_dir(&dir) {
                    Ok(rd) => {
                        let mut names: Vec<String> = rd
                            .flatten()
                            .map(|e| {
                                let n = e.file_name().to_string_lossy().to_string();
                                if e.path().is_dir() {
                                    format!("\x1b[34m{n}/\x1b[0m")
                                } else {
                                    n
                                }
                            })
                            .collect();
                        names.sort();
                        emit_out(&session.app, id, format!("\r\n{}\r\n", names.join("  ")));
                    }
                    Err(e) => emit_out(&session.app, id, format!("\r\nls: {e}\r\n")),
                }
            }
            "mkdir" => {
                for a in args {
                    if let Err(e) = fs::create_dir_all(session.cwd.join(a)) {
                        emit_out(&session.app, id, format!("\r\nmkdir: {e}\r\n"));
                    }
                }
            }
            "touch" => {
                for a in args {
                    if let Err(e) = fs::write(session.cwd.join(a), b"") {
                        emit_out(&session.app, id, format!("\r\ntouch: {e}\r\n"));
                    }
                }
            }
            "cat" => {
                if let Some(a) = args.first() {
                    match fs::read_to_string(session.cwd.join(a)) {
                        Ok(txt) => emit_out(
                            &session.app,
                            id,
                            format!("\r\n{}\r\n", txt.replace('\n', "\r\n")),
                        ),
                        Err(e) => emit_out(&session.app, id, format!("\r\ncat: {e}\r\n")),
                    }
                }
            }
            "rm" => {
                for a in args {
                    let p = session.cwd.join(a);
                    let res = if p.is_dir() {
                        fs::remove_dir_all(&p)
                    } else {
                        fs::remove_file(&p)
                    };
                    if let Err(e) = res {
                        emit_out(&session.app, id, format!("\r\nrm: {e}\r\n"));
                    }
                }
            }
            _ => {
                match Command::new("/system/bin/sh")
                    .args(["-c", trimmed])
                    .current_dir(&session.cwd)
                    .output()
                {
                    Ok(out) => {
                        let s_out = String::from_utf8_lossy(&out.stdout).replace('\n', "\r\n");
                        let s_err = String::from_utf8_lossy(&out.stderr).replace('\n', "\r\n");
                        if !s_out.is_empty() {
                            emit_out(&session.app, id, format!("\r\n{s_out}"));
                        }
                        if !s_err.is_empty() {
                            emit_out(&session.app, id, format!("\r\n\x1b[31m{s_err}\x1b[0m"));
                        }
                    }
                    Err(e) => {
                        emit_out(
                            &session.app,
                            id,
                            format!("\r\nCommand error ({e}). Type 'help' for built-ins.\r\n"),
                        );
                    }
                }
            }
        }
    }

    #[tauri::command]
    pub fn pty_spawn(
        app: AppHandle,
        state: State<'_, PtyState>,
        id: String,
        cwd: Option<String>,
        _cols: u16,
        _rows: u16,
        shell_override: Option<String>,
    ) -> Result<(), String> {
        let resolved_cwd = cwd
            .map(PathBuf::from)
            .filter(|p| p.exists())
            .or_else(|| app.path().app_data_dir().ok())
            .unwrap_or_else(|| PathBuf::from("/"));

        let use_linux = shell_override
            .as_deref()
            .map(|s| s.trim().eq_ignore_ascii_case("linux"))
            .unwrap_or(false);

        let session = AndroidSession {
            cwd: resolved_cwd,
            line_buf: String::new(),
            app: app.clone(),
            linux_mode: use_linux,
        };

        let welcome = if use_linux {
            format!(
                "Velox Linux Container Shell (type 'exit' to return){}",
                prompt_str(&session)
            )
        } else {
            format!(
                "Velox Android 15 Shell (type 'help' or 'linux' for Debian/Ubuntu){}",
                prompt_str(&session)
            )
        };
        emit_out(&app, &id, welcome);

        let mut sessions = state
            .sessions
            .lock()
            .map_err(|_| "Terminal state lock poisoned".to_string())?;
        sessions.insert(id, session);
        Ok(())
    }

    #[tauri::command]
    pub fn pty_write(state: State<'_, PtyState>, id: String, data: String) -> Result<(), String> {
        let mut sessions = state
            .sessions
            .lock()
            .map_err(|_| "Terminal state lock poisoned".to_string())?;
        let session = sessions
            .get_mut(&id)
            .ok_or_else(|| format!("Terminal session not found: {id}"))?;

        for ch in data.chars() {
            match ch {
                '\r' | '\n' => {
                    let line = std::mem::take(&mut session.line_buf);
                    run_android_command(session, &id, &line);
                    let p = prompt_str(session);
                    emit_out(&session.app, &id, p);
                }
                '\x7f' | '\x08' => {
                    if session.line_buf.pop().is_some() {
                        emit_out(&session.app, &id, "\x08 \x08".to_string());
                    }
                }
                '\x03' => {
                    session.line_buf.clear();
                    let p = format!("^C{}", prompt_str(session));
                    emit_out(&session.app, &id, p);
                }
                c if !c.is_control() => {
                    session.line_buf.push(c);
                    emit_out(&session.app, &id, c.to_string());
                }
                _ => {}
            }
        }
        Ok(())
    }

    #[tauri::command]
    pub fn pty_resize(
        _state: State<'_, PtyState>,
        _id: String,
        _cols: u16,
        _rows: u16,
    ) -> Result<(), String> {
        Ok(())
    }

    #[tauri::command]
    pub fn pty_kill(state: State<'_, PtyState>, id: String) -> Result<(), String> {
        let mut sessions = state
            .sessions
            .lock()
            .map_err(|_| "Terminal state lock poisoned".to_string())?;
        if let Some(session) = sessions.remove(&id) {
            let _ = session.app.emit("pty-exit", PtyExitPayload { id });
        }
        Ok(())
    }
}

#[cfg(not(target_os = "android"))]
pub use desktop_pty::*;

#[cfg(target_os = "android")]
pub use android_shell::*;
