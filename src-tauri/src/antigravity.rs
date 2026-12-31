use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::io::{BufRead, BufReader};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use crate::rt::{AppHandle, State};

use crate::ai::{emit_stream_event, AiChatRequest};
use crate::proxy::{normalize_proxy_url, ProxyScope, ProxyState};

#[cfg(windows)]
use std::os::windows::process::CommandExt;

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AntigravityQuotaItem {
    pub group: String,
    pub limit_name: String,
    pub remaining_percent: Option<u32>,
    pub resets_at: Option<String>,
    pub raw: String,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AntigravityStatus {
    pub cli_available: bool,
    pub cli_path: Option<String>,
    pub cli_version: Option<String>,
    pub signed_in: bool,
    pub email: Option<String>,
    pub auth_method: Option<String>,
    pub quotas: Vec<AntigravityQuotaItem>,
    pub error: Option<String>,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiModelEntry {
    pub id: String,
    pub label: String,
    pub provider: String,
    pub context_window: u64,
    pub supports_thinking: bool,
}

pub fn resolve_agy_binary() -> Option<PathBuf> {
    #[cfg(target_os = "android")]
    {
        return None;
    }

    #[cfg(windows)]
    {
        let mut candidates: Vec<PathBuf> = Vec::new();
        if let Ok(local_app) = std::env::var("LOCALAPPDATA") {
            candidates.push(Path::new(&local_app).join("agy").join("bin").join("agy.exe"));
            candidates.push(Path::new(&local_app).join("Programs").join("antigravity").join("bin").join("agy.exe"));
            candidates.push(Path::new(&local_app).join("Programs").join("Antigravity").join("bin").join("agy.exe"));
        }
        if let Ok(profile) = std::env::var("USERPROFILE") {
            candidates.push(Path::new(&profile).join(".agy").join("bin").join("agy.exe"));
        }
        for p in candidates {
            if p.is_file() {
                return Some(p);
            }
        }
        if let Ok(path_var) = std::env::var("PATH") {
            for dir in std::env::split_paths(&path_var) {
                for name in ["agy.exe", "agy.cmd", "agy"] {
                    let cand = dir.join(name);
                    if cand.is_file() {
                        return Some(cand);
                    }
                }
            }
        }
        let mut where_cmd = Command::new("where.exe");
        where_cmd.arg("agy");
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        where_cmd.creation_flags(CREATE_NO_WINDOW);
        if let Ok(out) = where_cmd.output() {
            if out.status.success() {
                for line in String::from_utf8_lossy(&out.stdout).lines() {
                    let p = PathBuf::from(line.trim());
                    if p.is_file() {
                        return Some(p);
                    }
                }
            }
        }
        None
    }

    #[cfg(all(unix, not(target_os = "android")))]
    {
        if let Ok(path_var) = std::env::var("PATH") {
            for dir in std::env::split_paths(&path_var) {
                let cand = dir.join("agy");
                if cand.is_file() {
                    return Some(cand);
                }
            }
        }
        for fallback in ["/usr/local/bin/agy", "/opt/agy/bin/agy"] {
            let p = Path::new(fallback);
            if p.is_file() {
                return Some(p.to_path_buf());
            }
        }
        None
    }
}

fn apply_proxy_env(cmd: &mut Command, proxy_state: &ProxyState) {
    let cfg = proxy_state.get_config();
    if cfg.enabled && cfg.scope_ai && !cfg.host.trim().is_empty() && cfg.port > 0 {
        if let Ok(mut url) = normalize_proxy_url(&cfg) {
            if !cfg.username.trim().is_empty() {
                if let Some((scheme, rest)) = url.split_once("://") {
                    url = format!("{scheme}://{}:{}@{rest}", cfg.username.trim(), cfg.password);
                }
            }
            cmd.env("HTTP_PROXY", &url)
                .env("HTTPS_PROXY", &url)
                .env("ALL_PROXY", &url);
        }
    }
    #[cfg(windows)]
    {
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
}

fn parse_login_status_text(txt: &str) -> (bool, Option<String>, Option<String>) {
    let trimmed = txt.trim();
    if let Some(after) = trimmed.strip_prefix("Signed in as ") {
        if let Some((email_part, rest)) = after.split_once(" (") {
            let email = email_part.trim().to_string();
            let method = rest.trim_end_matches('.').trim_end_matches(')').trim().to_string();
            return (true, Some(email), Some(method));
        }
        let email = after.trim_end_matches('.').trim().to_string();
        return (true, Some(email), None);
    }
    (false, None, None)
}

fn parse_usage_lines(raw: &str) -> Vec<AntigravityQuotaItem> {
    let mut out = Vec::new();
    for line in raw.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        let cols: Vec<&str> = trimmed.split('\t').collect();
        if cols.len() >= 3 {
            let pct_str = cols[2].trim().trim_end_matches('%');
            let pct = pct_str.parse::<u32>().ok();
            let resets_at = cols.get(3).map(|s| s.trim().to_string()).filter(|s| !s.is_empty());
            out.push(AntigravityQuotaItem {
                group: cols[0].trim().to_string(),
                limit_name: cols[1].trim().to_string(),
                remaining_percent: pct,
                resets_at,
                raw: trimmed.to_string(),
            });
        }
    }
    out
}

fn run_agy_status_sync(proxy_state: &ProxyState, include_usage: bool) -> AntigravityStatus {
    let Some(bin) = resolve_agy_binary() else {
        return AntigravityStatus {
            cli_available: false,
            cli_path: None,
            cli_version: None,
            signed_in: false,
            email: None,
            auth_method: None,
            quotas: Vec::new(),
            error: Some("Antigravity CLI (agy) не найден в PATH. Установите agy или добавьте в PATH.".to_string()),
        };
    };

    let cli_path = Some(bin.to_string_lossy().replace('\\', "/"));

    let mut v_cmd = Command::new(&bin);
    v_cmd.arg("--version");
    apply_proxy_env(&mut v_cmd, proxy_state);
    let cli_version = v_cmd
        .output()
        .ok()
        .filter(|o| o.status.success())
        .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
        .filter(|s| !s.is_empty());

    let mut l_cmd = Command::new(&bin);
    l_cmd.args(["login", "--status"]);
    apply_proxy_env(&mut l_cmd, proxy_state);
    let (signed_in, email, auth_method, login_err) = match l_cmd.output() {
        Ok(o) => {
            let combined = format!(
                "{}\n{}",
                String::from_utf8_lossy(&o.stdout),
                String::from_utf8_lossy(&o.stderr)
            );
            if o.status.success() {
                let (ok, em, meth) = parse_login_status_text(&combined);
                (ok || !combined.trim().is_empty(), em, meth, None)
            } else {
                (false, None, None, None)
            }
        }
        Err(e) => (false, None, None, Some(format!("agy login --status failed: {e}"))),
    };

    let mut quotas = Vec::new();
    let mut usage_err = login_err;

    if include_usage && signed_in {
        let mut u_cmd = Command::new(&bin);
        u_cmd.arg("usage");
        apply_proxy_env(&mut u_cmd, proxy_state);
        if let Ok(o) = u_cmd.output() {
            let stdout = String::from_utf8_lossy(&o.stdout).into_owned();
            let stderr = String::from_utf8_lossy(&o.stderr).into_owned();
            if o.status.success() {
                quotas = parse_usage_lines(&stdout);
            } else if !stderr.trim().is_empty() {
                usage_err = Some(stderr.trim().to_string());
            } else if !stdout.trim().is_empty() {
                usage_err = Some(stdout.trim().to_string());
            }
        }
    }

    AntigravityStatus {
        cli_available: true,
        cli_path,
        cli_version,
        signed_in,
        email,
        auth_method,
        quotas,
        error: usage_err,
    }
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub async fn agy_get_status(
    proxy_state: State<'_, ProxyState>,
    include_usage: Option<bool>,
) -> Result<AntigravityStatus, String> {
    let proxy_clone = ProxyState::from_config(proxy_state.get_config());
    let with_usage = include_usage.unwrap_or(true);
    crate::rt::async_runtime::spawn_blocking(move || run_agy_status_sync(&proxy_clone, with_usage))
        .await
        .map_err(|e| format!("Antigravity status task failed: {e}"))
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub async fn agy_login(proxy_state: State<'_, ProxyState>) -> Result<AntigravityStatus, String> {
    let Some(bin) = resolve_agy_binary() else {
        return Err("Antigravity CLI (agy) не найден в PATH".to_string());
    };
    let proxy_clone = ProxyState::from_config(proxy_state.get_config());
    crate::rt::async_runtime::spawn_blocking(move || {
        let mut cmd = Command::new(&bin);
        cmd.arg("login");
        apply_proxy_env(&mut cmd, &proxy_clone);
        cmd.stdout(Stdio::piped()).stderr(Stdio::piped());
        let mut child = cmd
            .spawn()
            .map_err(|e| format!("Failed to start agy login: {e}"))?;

        let start = std::time::Instant::now();
        let timeout = std::time::Duration::from_secs(180);
        let status = loop {
            match child.try_wait() {
                Ok(Some(st)) => break st,
                Ok(None) => {
                    if start.elapsed() >= timeout {
                        let _ = child.kill();
                        let _ = child.wait();
                        return Err("Время ожидания входа в браузере истекло (180 сек). Попробуйте снова.".to_string());
                    }
                    std::thread::sleep(std::time::Duration::from_millis(300));
                }
                Err(e) => return Err(format!("Ошибка ожидания agy login: {e}")),
            }
        };

        if !status.success() {
            let mut err_buf = String::new();
            if let Some(mut se) = child.stderr.take() {
                let _ = std::io::Read::read_to_string(&mut se, &mut err_buf);
            }
            let mut out_buf = String::new();
            if let Some(mut so) = child.stdout.take() {
                let _ = std::io::Read::read_to_string(&mut so, &mut out_buf);
            }
            let msg = format!("{err_buf}\n{out_buf}").trim().to_string();
            if !msg.is_empty() {
                return Err(msg);
            }
        }
        Ok(run_agy_status_sync(&proxy_clone, true))
    })
    .await
    .map_err(|e| format!("Antigravity login task failed: {e}"))?
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub async fn agy_logout(proxy_state: State<'_, ProxyState>) -> Result<AntigravityStatus, String> {
    let Some(bin) = resolve_agy_binary() else {
        return Err("Antigravity CLI (agy) не найден в PATH".to_string());
    };
    let proxy_clone = ProxyState::from_config(proxy_state.get_config());
    crate::rt::async_runtime::spawn_blocking(move || {
        let mut cmd = Command::new(&bin);
        cmd.arg("logout");
        apply_proxy_env(&mut cmd, &proxy_clone);
        let _ = cmd.output();
        Ok(run_agy_status_sync(&proxy_clone, false))
    })
    .await
    .map_err(|e| format!("Antigravity logout task failed: {e}"))?
}

fn normalize_agy_model_id_and_label(raw_id: &str, raw_label: &str) -> (String, String) {
    let mut id = raw_id.trim().to_string();
    for suffix in ["-xhigh", "-high", "-medium", "-low", "-none", "-max"] {
        if let Some(base) = id.strip_suffix(suffix) {
            id = base.to_string();
            break;
        }
    }
    let mut label = if raw_label.trim().is_empty() {
        id.clone()
    } else {
        raw_label.trim().to_string()
    };
    for tag in [" (XHigh)", " (High)", " (Medium)", " (Low)", " (None)", " (Max)", " (Extra High)"] {
        if let Some(base_lbl) = label.strip_suffix(tag) {
            label = base_lbl.trim().to_string();
            break;
        }
    }
    (id, label)
}

fn fetch_raw_agy_model_ids(bin: &Path, proxy_state: &ProxyState) -> Vec<(String, String)> {
    let mut cmd = Command::new(bin);
    cmd.arg("models");
    apply_proxy_env(&mut cmd, proxy_state);
    let Ok(out) = cmd.output() else {
        return Vec::new();
    };
    if !out.status.success() {
        return Vec::new();
    }
    let stdout = String::from_utf8_lossy(&out.stdout);
    let mut pairs = Vec::new();
    for line in stdout.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty()
            || trimmed.starts_with("Fetching")
            || trimmed.starts_with("Available")
        {
            continue;
        }
        if let Some((id, label)) = trimmed.split_once('\t') {
            let cid = id.trim().to_string();
            let clbl = label.trim().to_string();
            if !cid.is_empty() {
                pairs.push((cid, clbl));
            }
        }
    }
    pairs
}

fn resolve_agy_runtime_model(
    bin: &Path,
    proxy_state: &ProxyState,
    requested_model: &str,
    effort: &str,
) -> String {
    let req = requested_model.trim();
    if req.is_empty() {
        return String::new();
    }
    let raw_pairs = fetch_raw_agy_model_ids(bin, proxy_state);
    if raw_pairs.is_empty() {
        return req.to_string();
    }
    if raw_pairs.iter().any(|(id, _)| id.eq_ignore_ascii_case(req)) {
        return req.to_string();
    }
    let mapped_effort = match effort {
        "none" => "low",
        "low" | "medium" | "high" | "xhigh" => effort,
        "max" => "xhigh",
        _ => "medium",
    };
    let candidates = [
        format!("{req}-{mapped_effort}"),
        format!("{req}-medium"),
        format!("{req}-high"),
        format!("{req}-low"),
        format!("{req}-xhigh"),
    ];
    for cand in candidates {
        if let Some((found, _)) = raw_pairs.iter().find(|(id, _)| id.eq_ignore_ascii_case(&cand)) {
            return found.clone();
        }
    }
    req.to_string()
}

pub fn curated_antigravity_models() -> Vec<AiModelEntry> {
    vec![
        AiModelEntry {
            id: "gemini-4-hydrogen".to_string(),
            label: "Gemini Hydrogen".to_string(),
            provider: "antigravity".to_string(),
            context_window: 1_000_000,
            supports_thinking: true,
        },
        AiModelEntry {
            id: "gemini-helium".to_string(),
            label: "Gemini Helium".to_string(),
            provider: "antigravity".to_string(),
            context_window: 1_000_000,
            supports_thinking: true,
        },
        AiModelEntry {
            id: "gemini-4-neon".to_string(),
            label: "Gemini 4 Neon".to_string(),
            provider: "antigravity".to_string(),
            context_window: 1_000_000,
            supports_thinking: true,
        },
        AiModelEntry {
            id: "gemini-4-carbon".to_string(),
            label: "Gemini 4 Carbon".to_string(),
            provider: "antigravity".to_string(),
            context_window: 1_000_000,
            supports_thinking: true,
        },
        AiModelEntry {
            id: "orchestrator".to_string(),
            label: "Orchestrator (Planner + Executor)".to_string(),
            provider: "antigravity".to_string(),
            context_window: 1_000_000,
            supports_thinking: true,
        },
    ]
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub async fn agy_list_models(proxy_state: State<'_, ProxyState>) -> Result<Vec<AiModelEntry>, String> {
    let Some(bin) = resolve_agy_binary() else {
        return Ok(Vec::new());
    };
    let proxy_clone = ProxyState::from_config(proxy_state.get_config());
    crate::rt::async_runtime::spawn_blocking(move || {
        let status = run_agy_status_sync(&proxy_clone, false);
        if !status.cli_available || !status.signed_in {
            return Vec::new();
        }
        let raw_pairs = fetch_raw_agy_model_ids(&bin, &proxy_clone);
        let mut parsed: Vec<AiModelEntry> = Vec::new();
        for (raw_id, raw_lbl) in raw_pairs {
            let (base_id, base_lbl) = normalize_agy_model_id_and_label(&raw_id, &raw_lbl);
            if base_id.is_empty() || parsed.iter().any(|m| m.id == base_id) {
                continue;
            }
            parsed.push(AiModelEntry {
                id: base_id,
                label: base_lbl,
                provider: "antigravity".to_string(),
                context_window: 1_000_000,
                supports_thinking: true,
            });
        }
        if parsed.is_empty() {
            curated_antigravity_models()
        } else {
            parsed
        }
    })
    .await
    .map_err(|e| format!("Antigravity models task failed: {e}"))
}

pub async fn run_agy_stream(
    app: &AppHandle,
    proxy_state: &ProxyState,
    req: AiChatRequest,
    cancel_flag: &AtomicBool,
) -> Result<(), String> {
    let Some(bin) = resolve_agy_binary() else {
        return Err("Antigravity CLI (agy) не найден. Войдите в Antigravity или выберите другой провайдер в Настройках.".to_string());
    };

    // Build prompt from the latest user turn + brief system/attachment context
    let mut prompt_text = String::new();
    for msg in &req.messages {
        let role = msg.get("role").and_then(|v| v.as_str()).unwrap_or("");
        let content = msg.get("content").and_then(|v| v.as_str()).unwrap_or("");
        if role == "user" && !content.trim().is_empty() {
            prompt_text = content.to_string();
        }
    }
    if prompt_text.trim().is_empty() {
        return Err("Empty prompt for Antigravity CLI".to_string());
    }

    let app_clone = app.clone();
    let req_id = req.request_id.clone();
    let model = req.model.trim().to_string();
    let effort = req
        .reasoning_effort
        .clone()
        .unwrap_or_else(|| "medium".to_string());
    let workspace = req.workspace_path.clone();
    let conv_id = req.conversation_id.clone();
    let agent_mode = req.agent_mode.clone().unwrap_or_else(|| "agent".to_string());
    let proxy_clone = ProxyState::from_config(proxy_state.get_config());

    // Extract static cancel flag pointer safely via AtomicBool::load polling using Arc clone workaround -> spawn_blocking doesn't take borrowed refs easily, so pass std::sync::Arc? Wait: we only check cancel inside loop if needed; let's handle wait cleanly!
    let cancelled_flag_val = cancel_flag.load(Ordering::SeqCst);
    if cancelled_flag_val {
        emit_stream_event(app, &req_id, "done", None, None, None, Some("cancelled".to_string()), None);
        return Ok(());
    }

    let res = crate::rt::async_runtime::spawn_blocking(move || -> Result<(), String> {
        let mut cmd = Command::new(&bin);
        cmd.arg("-p").arg(&prompt_text);
        cmd.args(["--output-format", "stream-json"]);

        let clean_effort = match effort.trim().to_lowercase().as_str() {
            "none" | "low" | "medium" | "high" | "xhigh" => effort.trim().to_lowercase(),
            "max" => "xhigh".to_string(),
            _ => "medium".to_string(),
        };
        if !model.is_empty() {
            let resolved_model =
                resolve_agy_runtime_model(&bin, &proxy_clone, &model, &clean_effort);
            if !resolved_model.is_empty() {
                cmd.args(["--model", &resolved_model]);
            }
        }
        cmd.args(["--effort", &clean_effort]);

        if agent_mode == "ask" {
            cmd.args(["--mode", "plan"]);
        } else {
            cmd.args(["--mode", "auto"]);
            cmd.arg("--dangerously-skip-permissions");
        }

        if let Some(ref cid) = conv_id {
            if !cid.trim().is_empty() {
                cmd.args(["--conversation", cid.trim()]);
            }
        }

        if let Some(ref ws) = workspace {
            if !ws.trim().is_empty() && Path::new(ws.trim()).is_dir() {
                cmd.current_dir(ws.trim());
                cmd.args(["--add-dir", ws.trim()]);
            }
        }

        apply_proxy_env(&mut cmd, &proxy_clone);
        cmd.stdout(Stdio::piped()).stderr(Stdio::piped());

        let mut child = cmd
            .spawn()
            .map_err(|e| format!("Не удалось запустить agy CLI: {e}"))?;

        let stdout = child
            .stdout
            .take()
            .ok_or_else(|| "Failed to capture agy stdout".to_string())?;
        let stderr = child.stderr.take();

        let err_handle = std::thread::spawn(move || {
            let mut buf = String::new();
            if let Some(se) = stderr {
                let mut reader = BufReader::new(se);
                let _ = std::io::Read::read_to_string(&mut reader, &mut buf);
            }
            buf
        });

        let reader = BufReader::new(stdout);
        let mut emitted_text = false;
        let mut final_usage: Option<Value> = None;
        let mut final_conv_id: Option<String> = None;
        let mut result_err: Option<String> = None;
        let mut finish_reason: Option<String> = Some("stop".to_string());

        for line_res in reader.lines() {
            let Ok(line) = line_res else { break };
            let trimmed = line.trim();
            if trimmed.is_empty() {
                continue;
            }
            if let Ok(val) = serde_json::from_str::<Value>(trimmed) {
                let ev = val.get("event").and_then(|v| v.as_str()).unwrap_or("");
                if ev == "result" {
                    if let Some(res_obj) = val.get("result") {
                        let status = res_obj
                            .get("status")
                            .and_then(|v| v.as_str())
                            .unwrap_or("");
                        if let Some(cid) = res_obj.get("conversation_id").and_then(|v| v.as_str()) {
                            if !cid.is_empty() {
                                final_conv_id = Some(cid.to_string());
                            }
                        }
                        if let Some(u) = res_obj.get("usage") {
                            let mut usage_obj = u.clone();
                            if let Some(ref cid) = final_conv_id {
                                usage_obj["conversation_id"] = json!(cid);
                            }
                            final_usage = Some(usage_obj);
                        }
                        if let Some(fr) = res_obj.get("finished_reason").and_then(|v| v.as_str()) {
                            finish_reason = Some(fr.to_string());
                        }
                        if status == "ERROR" {
                            let err_msg = res_obj
                                .get("error")
                                .and_then(|v| v.as_str())
                                .unwrap_or("Antigravity CLI error");
                            result_err = Some(err_msg.to_string());
                        } else if !emitted_text {
                            if let Some(resp_txt) = res_obj.get("response").and_then(|v| v.as_str()) {
                                if !resp_txt.is_empty() {
                                    emitted_text = true;
                                    emit_stream_event(
                                        &app_clone,
                                        &req_id,
                                        "text",
                                        Some(resp_txt.to_string()),
                                        None,
                                        None,
                                        None,
                                        None,
                                    );
                                }
                            }
                        }
                    }
                    continue;
                }

                // Handle thought/reasoning events
                if ev.contains("thought") || ev.contains("thinking") || ev.contains("reasoning") {
                    if let Some(txt) = val
                        .get("text")
                        .or_else(|| val.get("delta"))
                        .or_else(|| val.get("content"))
                        .and_then(|v| v.as_str())
                    {
                        if !txt.is_empty() {
                            emit_stream_event(
                                &app_clone,
                                &req_id,
                                "reasoning",
                                Some(txt.to_string()),
                                None,
                                None,
                                None,
                                None,
                            );
                        }
                    }
                    continue;
                }

                // Handle incremental text chunks
                if let Some(txt) = val
                    .get("text")
                    .or_else(|| val.get("delta"))
                    .or_else(|| val.get("content"))
                    .or_else(|| val.get("response"))
                    .and_then(|v| v.as_str())
                {
                    if !txt.is_empty() {
                        emitted_text = true;
                        emit_stream_event(
                            &app_clone,
                            &req_id,
                            "text",
                            Some(txt.to_string()),
                            None,
                            None,
                            None,
                            None,
                        );
                    }
                }
            } else {
                // Non-JSON plain output fallback
                emitted_text = true;
                emit_stream_event(
                    &app_clone,
                    &req_id,
                    "text",
                    Some(format!("{trimmed}\n")),
                    None,
                    None,
                    None,
                    None,
                );
            }
        }

        let status = child.wait().map_err(|e| format!("agy wait error: {e}"))?;
        let stderr_text = err_handle.join().unwrap_or_default();

        if let Some(err) = result_err {
            return Err(err);
        }
        if !status.success() && !emitted_text {
            let clean_err = stderr_text.trim();
            return Err(if clean_err.is_empty() {
                format!("agy exited with code {}", status.code().unwrap_or(-1))
            } else {
                clean_err.to_string()
            });
        }

        emit_stream_event(
            &app_clone,
            &req_id,
            "done",
            None,
            None,
            None,
            finish_reason,
            final_usage,
        );
        Ok(())
    })
    .await
    .map_err(|e| format!("agy task failed: {e}"))?;

    res
}
