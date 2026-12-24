use reqwest::header::{ACCEPT, AUTHORIZATION, HeaderMap, HeaderValue, USER_AGENT};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::RwLock;
use std::time::Duration;
use tauri::{AppHandle, Manager, State};

use crate::proxy::{ProxyScope, ProxyState};

#[cfg(windows)]
use std::os::windows::process::CommandExt;

const GITHUB_API_BASE: &str = "https://api.github.com";

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StoredGithubAuth {
    pub token: String,
    pub username: String,
    pub name: Option<String>,
    pub avatar_url: Option<String>,
    pub html_url: Option<String>,
    pub auth_source: String,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GithubAuthStatus {
    pub connected: bool,
    pub username: String,
    pub name: Option<String>,
    pub avatar_url: Option<String>,
    pub html_url: Option<String>,
    pub auth_source: String,
    pub gh_cli_available: bool,
    pub git_cli_available: bool,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GithubRepoItem {
    pub id: u64,
    pub name: String,
    pub full_name: String,
    pub description: Option<String>,
    pub private: bool,
    pub html_url: String,
    pub clone_url: String,
    pub default_branch: String,
    pub language: Option<String>,
    pub stargazers_count: u64,
    pub forks_count: u64,
    pub updated_at: String,
    pub can_push: bool,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GithubIssueItem {
    pub number: u64,
    pub title: String,
    pub state: String,
    pub html_url: String,
    pub user: String,
    pub is_pull_request: bool,
    pub updated_at: String,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GithubDeviceCodeInfo {
    pub device_code: String,
    pub user_code: String,
    pub verification_uri: String,
    pub expires_in: u64,
    pub interval: u64,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GithubDevicePollResult {
    pub status: String,
    pub auth: Option<GithubAuthStatus>,
    pub message: Option<String>,
}

pub struct GithubState {
    auth: RwLock<Option<StoredGithubAuth>>,
}

impl GithubState {
    pub fn new() -> Self {
        Self {
            auth: RwLock::new(None),
        }
    }

    fn load_or_read(&self, app: &AppHandle) -> Option<StoredGithubAuth> {
        if let Ok(g) = self.auth.read() {
            if g.is_some() {
                return g.clone();
            }
        }
        let path = auth_file_path(app).ok()?;
        let raw = fs::read_to_string(path).ok()?;
        let parsed: StoredGithubAuth = serde_json::from_str(&raw).ok()?;
        if parsed.token.trim().is_empty() {
            return None;
        }
        if let Ok(mut g) = self.auth.write() {
            *g = Some(parsed.clone());
        }
        Some(parsed)
    }

    fn set_and_persist(&self, app: &AppHandle, auth: Option<StoredGithubAuth>) -> Result<(), String> {
        if let Ok(mut g) = self.auth.write() {
            *g = auth.clone();
        }
        let path = auth_file_path(app)?;
        if let Some(data) = auth {
            if let Some(parent) = path.parent() {
                if !parent.exists() {
                    fs::create_dir_all(parent)
                        .map_err(|e| format!("Failed creating GitHub config dir: {e}"))?;
                }
            }
            let json_str = serde_json::to_string_pretty(&data)
                .map_err(|e| format!("Serialize auth error: {e}"))?;
            fs::write(&path, json_str.as_bytes())
                .map_err(|e| format!("Failed saving GitHub auth: {e}"))?;
        } else if path.exists() {
            let _ = fs::remove_file(path);
        }
        Ok(())
    }
}

fn auth_file_path(app: &AppHandle) -> Result<PathBuf, String> {
    #[cfg(target_os = "android")]
    {
        let dir = app
            .path()
            .app_data_dir()
            .map_err(|e| format!("Failed resolving Android app_data_dir: {e}"))?;
        return Ok(dir.join("github_auth.json"));
    }

    #[cfg(not(target_os = "android"))]
    {
        if let Some(home) = std::env::var_os("USERPROFILE").or_else(|| std::env::var_os("HOME")) {
            return Ok(PathBuf::from(home).join(".velox-ide").join("github_auth.json"));
        }
        let dir = app
            .path()
            .app_data_dir()
            .map_err(|e| format!("Could not determine config directory: {e}"))?;
        Ok(dir.join("github_auth.json"))
    }
}

fn apply_hidden_window(_cmd: &mut Command) {
    #[cfg(windows)]
    {
        _cmd.creation_flags(0x0800_0000);
    }
}

fn check_cmd_exists(program: &str, args: &[&str]) -> bool {
    let mut cmd = Command::new(program);
    cmd.args(args);
    apply_hidden_window(&mut cmd);
    cmd.output().map(|o| o.status.success()).unwrap_or(false)
}

fn try_gh_cli_token() -> Option<String> {
    let mut cmd = Command::new("gh");
    cmd.args(["auth", "token"]);
    apply_hidden_window(&mut cmd);
    let out = cmd.output().ok()?;
    if !out.status.success() {
        return None;
    }
    let tok = String::from_utf8_lossy(&out.stdout).trim().to_string();
    if tok.is_empty() {
        None
    } else {
        Some(tok)
    }
}

fn try_git_credential_fill(allow_interactive: bool) -> Option<String> {
    let mut cmd = Command::new("git");
    if !allow_interactive {
        cmd.args(["-c", "credential.interactive=never"]);
        cmd.env("GIT_TERMINAL_PROMPT", "0");
        cmd.env("GCM_INTERACTIVE", "never");
    } else {
        cmd.env("GCM_INTERACTIVE", "always");
    }
    cmd.args(["credential", "fill"])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    apply_hidden_window(&mut cmd);

    let mut child = cmd.spawn().ok()?;
    if let Some(mut stdin) = child.stdin.take() {
        let _ = stdin.write_all(b"protocol=https\nhost=github.com\n\n");
    }
    let out = child.wait_with_output().ok()?;
    if !out.status.success() {
        return None;
    }
    let text = String::from_utf8_lossy(&out.stdout);
    for line in text.lines() {
        if let Some(pass) = line.strip_prefix("password=") {
            let trimmed = pass.trim();
            if !trimmed.is_empty() {
                return Some(trimmed.to_string());
            }
        }
    }
    None
}

fn base64_encode(input: &[u8]) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(((input.len() + 2) / 3) * 4);
    for chunk in input.chunks(3) {
        let b0 = chunk[0] as u32;
        let b1 = if chunk.len() > 1 { chunk[1] as u32 } else { 0 };
        let b2 = if chunk.len() > 2 { chunk[2] as u32 } else { 0 };
        let n = (b0 << 16) | (b1 << 8) | b2;
        out.push(TABLE[((n >> 18) & 0x3F) as usize] as char);
        out.push(TABLE[((n >> 12) & 0x3F) as usize] as char);
        if chunk.len() > 1 {
            out.push(TABLE[((n >> 6) & 0x3F) as usize] as char);
        } else {
            out.push('=');
        }
        if chunk.len() > 2 {
            out.push(TABLE[(n & 0x3F) as usize] as char);
        } else {
            out.push('=');
        }
    }
    out
}

fn github_headers(token: Option<&str>) -> Result<HeaderMap, String> {
    let mut headers = HeaderMap::new();
    headers.insert(USER_AGENT, HeaderValue::from_static("velox-ide/0.5.3"));
    headers.insert(
        ACCEPT,
        HeaderValue::from_static("application/vnd.github+json"),
    );
    if let Some(tok) = token {
        let trimmed = tok.trim();
        if !trimmed.is_empty() {
            let val = HeaderValue::from_str(&format!("Bearer {trimmed}"))
                .map_err(|_| "Invalid characters in GitHub token".to_string())?;
            headers.insert(AUTHORIZATION, val);
        }
    }
    Ok(headers)
}

fn git_auth_args(token: Option<&str>) -> Vec<String> {
    let mut args = Vec::new();
    if let Some(tok) = token {
        let trimmed = tok.trim();
        if !trimmed.is_empty() {
            let creds = format!("x-access-token:{trimmed}");
            let b64 = base64_encode(creds.as_bytes());
            args.push("-c".to_string());
            args.push("credential.helper=".to_string());
            args.push("-c".to_string());
            args.push(format!(
                "http.https://github.com/.extraheader=AUTHORIZATION: basic {b64}"
            ));
        }
    }
    args
}

fn run_git_authed(cwd: Option<&str>, args: &[String], token: Option<&str>) -> Result<String, String> {
    let mut cmd = Command::new("git");
    if let Some(dir) = cwd {
        cmd.current_dir(dir);
    }
    for a in git_auth_args(token) {
        cmd.arg(a);
    }
    for a in args {
        cmd.arg(a);
    }
    cmd.env("GIT_TERMINAL_PROMPT", "0");
    apply_hidden_window(&mut cmd);
    let out = cmd
        .output()
        .map_err(|e| format!("Failed running git: {e}"))?;
    let stdout = String::from_utf8_lossy(&out.stdout).to_string();
    let stderr = String::from_utf8_lossy(&out.stderr).to_string();
    if !out.status.success() {
        let msg = if stderr.trim().is_empty() {
            stdout.trim().to_string()
        } else {
            stderr.trim().to_string()
        };
        return Err(if msg.is_empty() {
            format!("git exited with status {:?}", out.status.code())
        } else {
            msg
        });
    }
    let combined = format!("{}\n{}", stdout.trim(), stderr.trim())
        .trim()
        .to_string();
    Ok(if combined.is_empty() {
        "OK".to_string()
    } else {
        combined
    })
}

async fn fetch_user_profile(
    proxy_state: &ProxyState,
    token: &str,
) -> Result<(String, Option<String>, Option<String>, Option<String>), String> {
    let client = proxy_state.build_client(ProxyScope::Updater, Duration::from_secs(20))?;
    let headers = github_headers(Some(token))?;
    let resp = client
        .get(format!("{GITHUB_API_BASE}/user"))
        .headers(headers)
        .send()
        .await
        .map_err(|e| format!("GitHub request failed: {e}"))?;
    if !resp.status().is_success() {
        let status = resp.status();
        let txt = resp.text().await.unwrap_or_default();
        return Err(format!("GitHub auth failed ({status}): {txt}"));
    }
    let val: Value = resp
        .json()
        .await
        .map_err(|e| format!("Failed parsing GitHub /user: {e}"))?;
    let login = val
        .get("login")
        .and_then(|v| v.as_str())
        .ok_or("Missing login in GitHub response")?
        .to_string();
    let name = val.get("name").and_then(|v| v.as_str()).map(|s| s.to_string());
    let avatar_url = val
        .get("avatar_url")
        .and_then(|v| v.as_str())
        .map(|s| s.to_string());
    let html_url = val
        .get("html_url")
        .and_then(|v| v.as_str())
        .map(|s| s.to_string());
    Ok((login, name, avatar_url, html_url))
}

#[tauri::command]
pub fn github_auth_status(
    app: AppHandle,
    state: State<'_, GithubState>,
) -> GithubAuthStatus {
    let gh_cli = check_cmd_exists("gh", &["--version"]);
    let git_cli = check_cmd_exists("git", &["--version"]);
    if let Some(auth) = state.load_or_read(&app) {
        GithubAuthStatus {
            connected: true,
            username: auth.username,
            name: auth.name,
            avatar_url: auth.avatar_url,
            html_url: auth.html_url,
            auth_source: auth.auth_source,
            gh_cli_available: gh_cli,
            git_cli_available: git_cli,
        }
    } else {
        GithubAuthStatus {
            connected: false,
            username: String::new(),
            name: None,
            avatar_url: None,
            html_url: None,
            auth_source: String::new(),
            gh_cli_available: gh_cli,
            git_cli_available: git_cli,
        }
    }
}

#[tauri::command]
pub async fn github_login_pat(
    app: AppHandle,
    state: State<'_, GithubState>,
    proxy_state: State<'_, ProxyState>,
    token: String,
) -> Result<GithubAuthStatus, String> {
    let clean = token.trim().to_string();
    if clean.is_empty() {
        return Err("Token cannot be empty".to_string());
    }
    let (username, name, avatar_url, html_url) = fetch_user_profile(&proxy_state, &clean).await?;
    let stored = StoredGithubAuth {
        token: clean,
        username: username.clone(),
        name: name.clone(),
        avatar_url: avatar_url.clone(),
        html_url: html_url.clone(),
        auth_source: "pat".to_string(),
    };
    state.set_and_persist(&app, Some(stored))?;
    Ok(GithubAuthStatus {
        connected: true,
        username,
        name,
        avatar_url,
        html_url,
        auth_source: "pat".to_string(),
        gh_cli_available: check_cmd_exists("gh", &["--version"]),
        git_cli_available: check_cmd_exists("git", &["--version"]),
    })
}

#[tauri::command]
pub async fn github_import_gh_cli(
    app: AppHandle,
    state: State<'_, GithubState>,
    proxy_state: State<'_, ProxyState>,
) -> Result<GithubAuthStatus, String> {
    let mut cmd = Command::new("gh");
    cmd.args(["auth", "token"]);
    apply_hidden_window(&mut cmd);
    let out = cmd
        .output()
        .map_err(|e| format!("GitHub CLI (gh) not found or failed: {e}"))?;
    if !out.status.success() {
        return Err(
            "No signed-in session found in `gh auth token`. Run `gh auth login` or paste a token."
                .to_string(),
        );
    }
    let token = String::from_utf8_lossy(&out.stdout).trim().to_string();
    if token.is_empty() {
        return Err("`gh auth token` returned an empty token.".to_string());
    }
    let (username, name, avatar_url, html_url) = fetch_user_profile(&proxy_state, &token).await?;
    let stored = StoredGithubAuth {
        token,
        username: username.clone(),
        name: name.clone(),
        avatar_url: avatar_url.clone(),
        html_url: html_url.clone(),
        auth_source: "gh_cli".to_string(),
    };
    state.set_and_persist(&app, Some(stored))?;
    Ok(GithubAuthStatus {
        connected: true,
        username,
        name,
        avatar_url,
        html_url,
        auth_source: "gh_cli".to_string(),
        gh_cli_available: true,
        git_cli_available: check_cmd_exists("git", &["--version"]),
    })
}

#[tauri::command]
pub fn github_logout(
    app: AppHandle,
    state: State<'_, GithubState>,
) -> Result<(), String> {
    state.set_and_persist(&app, None)
}

#[tauri::command]
pub async fn github_auto_connect(
    app: AppHandle,
    state: State<'_, GithubState>,
    proxy_state: State<'_, ProxyState>,
    allow_interactive: bool,
) -> Result<GithubAuthStatus, String> {
    let (token, source) = tokio::task::spawn_blocking(move || {
        if let Some(t) = try_gh_cli_token() {
            return Some((t, "gh_cli".to_string()));
        }
        if let Some(t) = try_git_credential_fill(allow_interactive) {
            return Some((t, "git_oauth".to_string()));
        }
        None
    })
    .await
    .map_err(|e| format!("Credential lookup task failed: {e}"))?
    .ok_or_else(|| {
        "Не удалось автоматически получить сессию GitHub через Git/gh CLI. Используйте вход через браузер (OAuth) или токен.".to_string()
    })?;

    let (username, name, avatar_url, html_url) = fetch_user_profile(&proxy_state, &token).await?;
    let stored = StoredGithubAuth {
        token,
        username: username.clone(),
        name: name.clone(),
        avatar_url: avatar_url.clone(),
        html_url: html_url.clone(),
        auth_source: source.clone(),
    };
    state.set_and_persist(&app, Some(stored))?;
    Ok(GithubAuthStatus {
        connected: true,
        username,
        name,
        avatar_url,
        html_url,
        auth_source: source,
        gh_cli_available: check_cmd_exists("gh", &["--version"]),
        git_cli_available: check_cmd_exists("git", &["--version"]),
    })
}

#[tauri::command]
pub async fn github_device_start(
    proxy_state: State<'_, ProxyState>,
    client_id: String,
) -> Result<GithubDeviceCodeInfo, String> {
    let cid = client_id.trim().to_string();
    if cid.is_empty() {
        return Err("GitHub OAuth Client ID is required for Device Flow.".to_string());
    }
    let client = proxy_state.build_client(ProxyScope::Updater, Duration::from_secs(20))?;
    let resp = client
        .post("https://github.com/login/device/code")
        .header(ACCEPT, "application/json")
        .header(USER_AGENT, "velox-ide/0.5.4")
        .form(&[("client_id", cid.as_str()), ("scope", "repo read:user workflow delete_repo")])
        .send()
        .await
        .map_err(|e| format!("GitHub Device Flow request failed: {e}"))?;
    if !resp.status().is_success() {
        let st = resp.status();
        let body = resp.text().await.unwrap_or_default();
        return Err(format!("GitHub Device Flow start failed ({st}): {body}"));
    }
    let v: Value = resp
        .json()
        .await
        .map_err(|e| format!("Failed parsing device code response: {e}"))?;
    if let Some(err) = v.get("error").and_then(|e| e.as_str()) {
        let desc = v.get("error_description").and_then(|d| d.as_str()).unwrap_or(err);
        return Err(desc.to_string());
    }
    Ok(GithubDeviceCodeInfo {
        device_code: v
            .get("device_code")
            .and_then(|x| x.as_str())
            .ok_or("Missing device_code")?
            .to_string(),
        user_code: v
            .get("user_code")
            .and_then(|x| x.as_str())
            .ok_or("Missing user_code")?
            .to_string(),
        verification_uri: v
            .get("verification_uri")
            .and_then(|x| x.as_str())
            .unwrap_or("https://github.com/login/device")
            .to_string(),
        expires_in: v.get("expires_in").and_then(|x| x.as_u64()).unwrap_or(900),
        interval: v.get("interval").and_then(|x| x.as_u64()).unwrap_or(5),
    })
}

#[tauri::command]
pub async fn github_device_poll(
    app: AppHandle,
    state: State<'_, GithubState>,
    proxy_state: State<'_, ProxyState>,
    client_id: String,
    device_code: String,
) -> Result<GithubDevicePollResult, String> {
    let client = proxy_state.build_client(ProxyScope::Updater, Duration::from_secs(20))?;
    let resp = client
        .post("https://github.com/login/oauth/access_token")
        .header(ACCEPT, "application/json")
        .header(USER_AGENT, "velox-ide/0.5.4")
        .form(&[
            ("client_id", client_id.trim()),
            ("device_code", device_code.trim()),
            ("grant_type", "urn:ietf:params:oauth:grant-type:device_code"),
        ])
        .send()
        .await
        .map_err(|e| format!("GitHub Device poll failed: {e}"))?;
    let v: Value = resp
        .json()
        .await
        .map_err(|e| format!("Failed parsing poll response: {e}"))?;

    if let Some(token) = v.get("access_token").and_then(|x| x.as_str()) {
        let (username, name, avatar_url, html_url) =
            fetch_user_profile(&proxy_state, token).await?;
        let stored = StoredGithubAuth {
            token: token.to_string(),
            username: username.clone(),
            name: name.clone(),
            avatar_url: avatar_url.clone(),
            html_url: html_url.clone(),
            auth_source: "oauth_device".to_string(),
        };
        state.set_and_persist(&app, Some(stored))?;
        return Ok(GithubDevicePollResult {
            status: "authorized".to_string(),
            auth: Some(GithubAuthStatus {
                connected: true,
                username,
                name,
                avatar_url,
                html_url,
                auth_source: "oauth_device".to_string(),
                gh_cli_available: check_cmd_exists("gh", &["--version"]),
                git_cli_available: check_cmd_exists("git", &["--version"]),
            }),
            message: None,
        });
    }

    let err_code = v
        .get("error")
        .and_then(|x| x.as_str())
        .unwrap_or("authorization_pending");
    let desc = v
        .get("error_description")
        .and_then(|x| x.as_str())
        .map(|s| s.to_string());

    let mapped = match err_code {
        "authorization_pending" => "pending",
        "slow_down" => "slow_down",
        "expired_token" | "access_denied" => "expired",
        _ => "error",
    };

    Ok(GithubDevicePollResult {
        status: mapped.to_string(),
        auth: None,
        message: desc,
    })
}

#[tauri::command]
pub async fn github_list_repos(
    app: AppHandle,
    state: State<'_, GithubState>,
    proxy_state: State<'_, ProxyState>,
    query: Option<String>,
) -> Result<Vec<GithubRepoItem>, String> {
    let auth = state
        .load_or_read(&app)
        .ok_or("Sign in to GitHub first in Settings -> GitHub.")?;
    let client = proxy_state.build_client(ProxyScope::Updater, Duration::from_secs(20))?;
    let headers = github_headers(Some(&auth.token))?;

    let resp = client
        .get(format!(
            "{GITHUB_API_BASE}/user/repos?affiliation=owner,collaborator,organization_member&sort=updated&per_page=80"
        ))
        .headers(headers)
        .send()
        .await
        .map_err(|e| format!("Failed listing GitHub repos: {e}"))?;

    if !resp.status().is_success() {
        let status = resp.status();
        let txt = resp.text().await.unwrap_or_default();
        return Err(format!("GitHub API error ({status}): {txt}"));
    }

    let arr: Vec<Value> = resp
        .json()
        .await
        .map_err(|e| format!("Failed parsing repos JSON: {e}"))?;

    let q = query.unwrap_or_default().trim().to_lowercase();
    let mut list = Vec::new();
    for item in arr {
        let name = item.get("name").and_then(|v| v.as_str()).unwrap_or("").to_string();
        let full_name = item
            .get("full_name")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();
        let description = item
            .get("description")
            .and_then(|v| v.as_str())
            .map(|s| s.to_string());
        if !q.is_empty()
            && !full_name.to_lowercase().contains(&q)
            && !description
                .as_deref()
                .unwrap_or("")
                .to_lowercase()
                .contains(&q)
        {
            continue;
        }
        list.push(GithubRepoItem {
            id: item.get("id").and_then(|v| v.as_u64()).unwrap_or(0),
            name,
            full_name,
            description,
            private: item.get("private").and_then(|v| v.as_bool()).unwrap_or(false),
            html_url: item
                .get("html_url")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string(),
            clone_url: item
                .get("clone_url")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string(),
            default_branch: item
                .get("default_branch")
                .and_then(|v| v.as_str())
                .unwrap_or("main")
                .to_string(),
            language: item
                .get("language")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string()),
            stargazers_count: item
                .get("stargazers_count")
                .and_then(|v| v.as_u64())
                .unwrap_or(0),
            forks_count: item
                .get("forks_count")
                .and_then(|v| v.as_u64())
                .unwrap_or(0),
            updated_at: item
                .get("updated_at")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string(),
            can_push: item
                .get("permissions")
                .and_then(|p| p.get("push"))
                .and_then(|v| v.as_bool())
                .unwrap_or(true),
        });
    }
    Ok(list)
}

#[tauri::command]
pub async fn github_create_repo(
    app: AppHandle,
    state: State<'_, GithubState>,
    proxy_state: State<'_, ProxyState>,
    name: String,
    description: Option<String>,
    private: bool,
    auto_init: bool,
) -> Result<GithubRepoItem, String> {
    let clean = name.trim();
    if clean.is_empty() {
        return Err("Repository name cannot be empty".to_string());
    }
    let auth = state
        .load_or_read(&app)
        .ok_or("Sign in to GitHub first in Settings -> GitHub.")?;
    let client = proxy_state.build_client(ProxyScope::Updater, Duration::from_secs(20))?;
    let headers = github_headers(Some(&auth.token))?;

    let body = json!({
        "name": clean,
        "description": description.unwrap_or_default(),
        "private": private,
        "auto_init": auto_init,
    });

    let resp = client
        .post(format!("{GITHUB_API_BASE}/user/repos"))
        .headers(headers)
        .json(&body)
        .send()
        .await
        .map_err(|e| format!("Failed creating GitHub repo: {e}"))?;

    if !resp.status().is_success() {
        let status = resp.status();
        let txt = resp.text().await.unwrap_or_default();
        return Err(format!("GitHub create repo failed ({status}): {txt}"));
    }
    let item: Value = resp
        .json()
        .await
        .map_err(|e| format!("Failed parsing created repo JSON: {e}"))?;

    Ok(GithubRepoItem {
        id: item.get("id").and_then(|v| v.as_u64()).unwrap_or(0),
        name: item.get("name").and_then(|v| v.as_str()).unwrap_or(clean).to_string(),
        full_name: item.get("full_name").and_then(|v| v.as_str()).unwrap_or("").to_string(),
        description: item.get("description").and_then(|v| v.as_str()).map(|s| s.to_string()),
        private: item.get("private").and_then(|v| v.as_bool()).unwrap_or(private),
        html_url: item.get("html_url").and_then(|v| v.as_str()).unwrap_or("").to_string(),
        clone_url: item.get("clone_url").and_then(|v| v.as_str()).unwrap_or("").to_string(),
        default_branch: item.get("default_branch").and_then(|v| v.as_str()).unwrap_or("main").to_string(),
        language: None,
        stargazers_count: 0,
        forks_count: 0,
        updated_at: item.get("updated_at").and_then(|v| v.as_str()).unwrap_or("").to_string(),
        can_push: true,
    })
}

#[tauri::command]
pub async fn github_delete_repo(
    app: AppHandle,
    state: State<'_, GithubState>,
    proxy_state: State<'_, ProxyState>,
    full_name: String,
) -> Result<(), String> {
    let auth = state
        .load_or_read(&app)
        .ok_or("Sign in to GitHub first in Settings -> GitHub.")?;
    let client = proxy_state.build_client(ProxyScope::Updater, Duration::from_secs(20))?;
    let headers = github_headers(Some(&auth.token))?;
    let clean = full_name.trim().trim_matches('/');
    let resp = client
        .delete(format!("{GITHUB_API_BASE}/repos/{clean}"))
        .headers(headers)
        .send()
        .await
        .map_err(|e| format!("Failed deleting GitHub repo: {e}"))?;
    if !resp.status().is_success() {
        let status = resp.status();
        let txt = resp.text().await.unwrap_or_default();
        return Err(format!("GitHub delete failed ({status}): {txt} (ensure delete_repo scope)"));
    }
    Ok(())
}

#[tauri::command]
pub async fn github_clone_repo(
    app: AppHandle,
    state: State<'_, GithubState>,
    repo_or_url: String,
    target_parent_dir: String,
    folder_name: Option<String>,
) -> Result<String, String> {
    let auth = state.load_or_read(&app);
    let url = if repo_or_url.starts_with("http://") || repo_or_url.starts_with("https://") {
        repo_or_url.trim().to_string()
    } else {
        let clean = repo_or_url.trim().trim_matches('/');
        if clean.contains('/') {
            format!("https://github.com/{clean}.git")
        } else if let Some(ref a) = auth {
            format!("https://github.com/{}/{clean}.git", a.username)
        } else {
            return Err("Provide full repository name (owner/repo) or HTTPS URL.".to_string());
        }
    };

    let parent = PathBuf::from(target_parent_dir.trim());
    if !parent.is_dir() {
        return Err("Target directory does not exist.".to_string());
    }
    let derived_name = folder_name
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| {
            url.trim_end_matches('/')
                .rsplit('/')
                .next()
                .unwrap_or("repo")
                .trim_end_matches(".git")
                .to_string()
        });
    let dest = parent.join(&derived_name);
    let dest_str = dest.to_string_lossy().replace('\\', "/");
    let tok = auth.map(|a| a.token);

    tokio::task::spawn_blocking(move || {
        let args = vec!["clone".to_string(), url, dest_str.clone()];
        run_git_authed(None, &args, tok.as_deref())?;
        Ok(dest_str)
    })
    .await
    .map_err(|e| format!("Clone task error: {e}"))?
}

#[tauri::command]
pub async fn github_pull_repo(
    app: AppHandle,
    state: State<'_, GithubState>,
    repo_path: String,
) -> Result<String, String> {
    let tok = state.load_or_read(&app).map(|a| a.token);
    tokio::task::spawn_blocking(move || {
        run_git_authed(
            Some(&repo_path),
            &["pull".to_string(), "--ff-only".to_string()],
            tok.as_deref(),
        )
    })
    .await
    .map_err(|e| format!("Pull task failed: {e}"))?
}

#[tauri::command]
pub async fn github_push_repo(
    app: AppHandle,
    state: State<'_, GithubState>,
    repo_path: String,
    commit_message: Option<String>,
    stage_all: bool,
    remote: Option<String>,
    branch: Option<String>,
) -> Result<String, String> {
    let auth = state.load_or_read(&app);
    let tok = auth.as_ref().map(|a| a.token.clone());
    let author_name = auth
        .as_ref()
        .map(|a| a.name.clone().unwrap_or_else(|| a.username.clone()));

    tokio::task::spawn_blocking(move || {
        let mut logs = Vec::new();
        if stage_all {
            let _ = run_git_authed(Some(&repo_path), &["add".to_string(), "-A".to_string()], None)?;
        }
        if let Some(msg) = commit_message.filter(|s| !s.trim().is_empty()) {
            let status_out = run_git_authed(
                Some(&repo_path),
                &["status".to_string(), "--porcelain".to_string()],
                None,
            )?;
            if status_out != "OK" {
                let mut c_args = Vec::new();
                if let Some(ref name) = author_name {
                    c_args.push("-c".to_string());
                    c_args.push(format!("user.name={name}"));
                }
                c_args.push("commit".to_string());
                c_args.push("-m".to_string());
                c_args.push(msg.trim().to_string());
                let res = run_git_authed(Some(&repo_path), &c_args, None)?;
                logs.push(res);
            }
        }
        let rem = remote.unwrap_or_else(|| "origin".to_string());
        let br = match branch.filter(|s| !s.trim().is_empty()) {
            Some(b) => b,
            None => {
                let b_res = run_git_authed(
                    Some(&repo_path),
                    &["rev-parse".to_string(), "--abbrev-ref".to_string(), "HEAD".to_string()],
                    None,
                )
                .unwrap_or_else(|_| "main".to_string());
                if b_res == "OK" || b_res == "HEAD" {
                    "main".to_string()
                } else {
                    b_res
                }
            }
        };
        let push_res = run_git_authed(
            Some(&repo_path),
            &["push".to_string(), "-u".to_string(), rem, br],
            tok.as_deref(),
        )?;
        logs.push(push_res);
        Ok(logs.join("\n"))
    })
    .await
    .map_err(|e| format!("Push task failed: {e}"))?
}

#[tauri::command]
pub async fn github_publish_workspace(
    app: AppHandle,
    state: State<'_, GithubState>,
    proxy_state: State<'_, ProxyState>,
    workspace_path: String,
    repo_name: String,
    description: Option<String>,
    private: bool,
) -> Result<GithubRepoItem, String> {
    let created = github_create_repo(
        app.clone(),
        state.clone(),
        proxy_state,
        repo_name,
        description,
        private,
        false,
    )
    .await?;

    let tok = state.load_or_read(&app).map(|a| a.token);
    let clone_url = created.clone_url.clone();
    let ws = workspace_path.clone();

    tokio::task::spawn_blocking(move || -> Result<(), String> {
        let is_git = Path::new(&ws).join(".git").exists();
        if !is_git {
            run_git_authed(Some(&ws), &["init".to_string()], None)?;
            let _ = run_git_authed(
                Some(&ws),
                &["branch".to_string(), "-M".to_string(), "main".to_string()],
                None,
            );
        }
        let has_origin = run_git_authed(
            Some(&ws),
            &["remote".to_string(), "get-url".to_string(), "origin".to_string()],
            None,
        )
        .is_ok();
        if has_origin {
            run_git_authed(
                Some(&ws),
                &[
                    "remote".to_string(),
                    "set-url".to_string(),
                    "origin".to_string(),
                    clone_url,
                ],
                None,
            )?;
        } else {
            run_git_authed(
                Some(&ws),
                &[
                    "remote".to_string(),
                    "add".to_string(),
                    "origin".to_string(),
                    clone_url,
                ],
                None,
            )?;
        }
        run_git_authed(Some(&ws), &["add".to_string(), "-A".to_string()], None)?;
        let _ = run_git_authed(
            Some(&ws),
            &[
                "commit".to_string(),
                "-m".to_string(),
                "Initial commit from Velox IDE".to_string(),
            ],
            None,
        );
        run_git_authed(
            Some(&ws),
            &[
                "push".to_string(),
                "-u".to_string(),
                "origin".to_string(),
                "HEAD".to_string(),
            ],
            tok.as_deref(),
        )?;
        Ok(())
    })
    .await
    .map_err(|e| format!("Publish workspace failed: {e}"))??;

    Ok(created)
}

#[tauri::command]
pub async fn github_create_issue(
    app: AppHandle,
    state: State<'_, GithubState>,
    proxy_state: State<'_, ProxyState>,
    full_name: String,
    title: String,
    body: Option<String>,
) -> Result<GithubIssueItem, String> {
    let auth = state
        .load_or_read(&app)
        .ok_or("Sign in to GitHub first in Settings -> GitHub.")?;
    let client = proxy_state.build_client(ProxyScope::Updater, Duration::from_secs(20))?;
    let headers = github_headers(Some(&auth.token))?;
    let clean = full_name.trim().trim_matches('/');

    let resp = client
        .post(format!("{GITHUB_API_BASE}/repos/{clean}/issues"))
        .headers(headers)
        .json(&json!({
            "title": title.trim(),
            "body": body.unwrap_or_default(),
        }))
        .send()
        .await
        .map_err(|e| format!("Failed creating GitHub issue: {e}"))?;
    if !resp.status().is_success() {
        let status = resp.status();
        let txt = resp.text().await.unwrap_or_default();
        return Err(format!("GitHub create issue failed ({status}): {txt}"));
    }
    let val: Value = resp
        .json()
        .await
        .map_err(|e| format!("Parse issue error: {e}"))?;
    Ok(GithubIssueItem {
        number: val.get("number").and_then(|v| v.as_u64()).unwrap_or(0),
        title: val.get("title").and_then(|v| v.as_str()).unwrap_or("").to_string(),
        state: val.get("state").and_then(|v| v.as_str()).unwrap_or("open").to_string(),
        html_url: val.get("html_url").and_then(|v| v.as_str()).unwrap_or("").to_string(),
        user: val
            .get("user")
            .and_then(|u| u.get("login"))
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string(),
        is_pull_request: false,
        updated_at: val.get("updated_at").and_then(|v| v.as_str()).unwrap_or("").to_string(),
    })
}

#[tauri::command]
pub async fn github_create_pull_request(
    app: AppHandle,
    state: State<'_, GithubState>,
    proxy_state: State<'_, ProxyState>,
    full_name: String,
    title: String,
    head: String,
    base: String,
    body: Option<String>,
) -> Result<GithubIssueItem, String> {
    let auth = state
        .load_or_read(&app)
        .ok_or("Sign in to GitHub first in Settings -> GitHub.")?;
    let client = proxy_state.build_client(ProxyScope::Updater, Duration::from_secs(20))?;
    let headers = github_headers(Some(&auth.token))?;
    let clean = full_name.trim().trim_matches('/');

    let resp = client
        .post(format!("{GITHUB_API_BASE}/repos/{clean}/pulls"))
        .headers(headers)
        .json(&json!({
            "title": title.trim(),
            "head": head.trim(),
            "base": base.trim(),
            "body": body.unwrap_or_default(),
        }))
        .send()
        .await
        .map_err(|e| format!("Failed creating GitHub PR: {e}"))?;
    if !resp.status().is_success() {
        let status = resp.status();
        let txt = resp.text().await.unwrap_or_default();
        return Err(format!("GitHub create PR failed ({status}): {txt}"));
    }
    let val: Value = resp
        .json()
        .await
        .map_err(|e| format!("Parse PR error: {e}"))?;
    Ok(GithubIssueItem {
        number: val.get("number").and_then(|v| v.as_u64()).unwrap_or(0),
        title: val.get("title").and_then(|v| v.as_str()).unwrap_or("").to_string(),
        state: val.get("state").and_then(|v| v.as_str()).unwrap_or("open").to_string(),
        html_url: val.get("html_url").and_then(|v| v.as_str()).unwrap_or("").to_string(),
        user: val
            .get("user")
            .and_then(|u| u.get("login"))
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string(),
        is_pull_request: true,
        updated_at: val.get("updated_at").and_then(|v| v.as_str()).unwrap_or("").to_string(),
    })
}

#[tauri::command]
pub async fn github_read_remote_file(
    app: AppHandle,
    state: State<'_, GithubState>,
    proxy_state: State<'_, ProxyState>,
    full_name: String,
    file_path: String,
    git_ref: Option<String>,
) -> Result<String, String> {
    let auth = state
        .load_or_read(&app)
        .ok_or("Sign in to GitHub first in Settings -> GitHub.")?;
    let client = proxy_state.build_client(ProxyScope::Updater, Duration::from_secs(20))?;
    let mut headers = github_headers(Some(&auth.token))?;
    headers.insert(
        ACCEPT,
        HeaderValue::from_static("application/vnd.github.raw+json"),
    );
    let clean = full_name.trim().trim_matches('/');
    let fpath = file_path.trim().trim_start_matches('/');
    let mut url = format!("{GITHUB_API_BASE}/repos/{clean}/contents/{fpath}");
    if let Some(r) = git_ref.filter(|s| !s.trim().is_empty()) {
        url.push_str(&format!("?ref={r}"));
    }

    let resp = client
        .get(&url)
        .headers(headers)
        .send()
        .await
        .map_err(|e| format!("Failed reading remote file: {e}"))?;
    if !resp.status().is_success() {
        let status = resp.status();
        let txt = resp.text().await.unwrap_or_default();
        return Err(format!("GitHub read file failed ({status}): {txt}"));
    }
    resp.text()
        .await
        .map_err(|e| format!("Failed decoding remote file body: {e}"))
}

#[tauri::command]
pub async fn github_write_remote_file(
    app: AppHandle,
    state: State<'_, GithubState>,
    proxy_state: State<'_, ProxyState>,
    full_name: String,
    file_path: String,
    content: String,
    commit_message: String,
    branch: Option<String>,
) -> Result<String, String> {
    let auth = state
        .load_or_read(&app)
        .ok_or("Sign in to GitHub first in Settings -> GitHub.")?;
    let client = proxy_state.build_client(ProxyScope::Updater, Duration::from_secs(20))?;
    let headers = github_headers(Some(&auth.token))?;
    let clean = full_name.trim().trim_matches('/');
    let fpath = file_path.trim().trim_start_matches('/');
    let url = format!("{GITHUB_API_BASE}/repos/{clean}/contents/{fpath}");

    // Fetch existing SHA if updating an existing file
    let mut existing_sha: Option<String> = None;
    let mut get_url = url.clone();
    if let Some(ref br) = branch {
        if !br.trim().is_empty() {
            get_url.push_str(&format!("?ref={}", br.trim()));
        }
    }
    if let Ok(r) = client.get(&get_url).headers(headers.clone()).send().await {
        if r.status().is_success() {
            if let Ok(v) = r.json::<Value>().await {
                existing_sha = v.get("sha").and_then(|s| s.as_str()).map(|s| s.to_string());
            }
        }
    }

    let b64 = base64_encode(content.as_bytes());
    let mut payload = json!({
        "message": if commit_message.trim().is_empty() { "Update via Velox AI" } else { commit_message.trim() },
        "content": b64,
    });
    if let Some(sha) = existing_sha {
        payload["sha"] = Value::String(sha);
    }
    if let Some(br) = branch.filter(|s| !s.trim().is_empty()) {
        payload["branch"] = Value::String(br);
    }

    let resp = client
        .put(&url)
        .headers(headers)
        .json(&payload)
        .send()
        .await
        .map_err(|e| format!("Failed writing remote file: {e}"))?;
    if !resp.status().is_success() {
        let status = resp.status();
        let txt = resp.text().await.unwrap_or_default();
        return Err(format!("GitHub write file failed ({status}): {txt}"));
    }
    Ok(format!("Committed {fpath} to {clean}"))
}
