use serde::Serialize;
use std::path::Path;
use std::process::Command;
use crate::rt::{AppHandle, State};

use crate::github::{git_auth_args, GithubState};

#[cfg(windows)]
use std::os::windows::process::CommandExt;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GitFileStatus {
    pub path: String,
    pub index_status: String,
    pub worktree_status: String,
    pub staged: bool,
    pub unstaged: bool,
    pub untracked: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GitStatusSummary {
    pub is_repo: bool,
    pub branch: String,
    pub files: Vec<GitFileStatus>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GitDiffResult {
    pub file_path: String,
    pub staged: bool,
    pub diff: String,
}

struct GitOutput {
    success: bool,
    stdout: Vec<u8>,
    stderr: Vec<u8>,
}

fn run_git_with_app(
    app: Option<&AppHandle>,
    root_path: &str,
    args: &[&str],
) -> Result<GitOutput, String> {
    let mut cmd = Command::new("git");
    cmd.arg("-c")
        .arg("safe.directory=*")
        .arg("-c")
        .arg("core.quotepath=false")
        .args(args)
        .current_dir(root_path);
    #[cfg(windows)]
    {
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }

    match cmd.output() {
        Ok(o) => Ok(GitOutput {
            success: o.status.success(),
            stdout: o.stdout,
            stderr: o.stderr,
        }),
        Err(e) => {
            #[cfg(target_os = "android")]
            if let Some(app_handle) = app {
                if let Some(res) =
                    crate::linux::exec_git_in_container_sync(app_handle, root_path, args)
                {
                    return res.map(|(success, stdout, stderr)| GitOutput {
                        success,
                        stdout,
                        stderr,
                    });
                }
            }
            #[cfg(not(target_os = "android"))]
            let _ = app;
            Err(format!("Failed to run git command: {e}"))
        }
    }
}

fn resolve_repo_root(app: Option<&AppHandle>, root_path: &str) -> String {
    if let Ok(out) = run_git_with_app(app, root_path, &["rev-parse", "--show-toplevel"]) {
        if out.success {
            let top = String::from_utf8_lossy(&out.stdout).trim().to_string();
            if !top.is_empty() {
                if Path::new(&top).exists() {
                    return top;
                }
            }
        }
    }
    root_path.to_string()
}

fn current_branch_name(app: Option<&AppHandle>, repo_root: &str) -> String {
    if let Ok(sym) = run_git_with_app(app, repo_root, &["symbolic-ref", "--short", "HEAD"]) {
        if sym.success {
            let name = String::from_utf8_lossy(&sym.stdout).trim().to_string();
            if !name.is_empty() {
                return name;
            }
        }
    }
    if let Ok(out) = run_git_with_app(app, repo_root, &["rev-parse", "--abbrev-ref", "HEAD"]) {
        if out.success {
            let name = String::from_utf8_lossy(&out.stdout).trim().to_string();
            if !name.is_empty() && name != "HEAD" {
                return name;
            }
        }
    }
    "main".to_string()
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub fn git_status(app: AppHandle, root_path: String) -> Result<GitStatusSummary, String> {
    if !Path::new(&root_path).exists() {
        return Ok(GitStatusSummary {
            is_repo: false,
            branch: String::new(),
            files: Vec::new(),
        });
    }

    let check = run_git_with_app(Some(&app), &root_path, &["rev-parse", "--is-inside-work-tree"])?;
    let is_repo = check.success && String::from_utf8_lossy(&check.stdout).trim() == "true";

    if !is_repo {
        return Ok(GitStatusSummary {
            is_repo: false,
            branch: String::new(),
            files: Vec::new(),
        });
    }

    let repo_root = resolve_repo_root(Some(&app), &root_path);
    let branch = current_branch_name(Some(&app), &repo_root);

    // `-z` outputs NUL-separated exact UTF-8 paths without quoting/escaping corruption
    let status_out =
        run_git_with_app(Some(&app), &repo_root, &["status", "--porcelain=v1", "-z", "-uall"])?;
    if !status_out.success {
        return Err(String::from_utf8_lossy(&status_out.stderr).into_owned());
    }

    let mut files = Vec::new();
    let chunks: Vec<&[u8]> = status_out.stdout.split(|&b| b == 0).collect();
    let mut i = 0usize;
    while i < chunks.len() {
        let rec = chunks[i];
        i += 1;
        if rec.len() < 4 {
            continue;
        }
        let x = rec[0] as char;
        let y = rec[1] as char;
        let path_bytes = &rec[3..];
        let raw_path = String::from_utf8_lossy(path_bytes).replace('\\', "/");

        // In `-z` mode, rename/copy (`R` or `C` in X or Y) is followed by original path NUL record
        if x == 'R' || x == 'C' || y == 'R' || y == 'C' {
            if i < chunks.len() {
                i += 1;
            }
        }

        if raw_path.is_empty() {
            continue;
        }

        let untracked = x == '?' && y == '?';
        let staged = !untracked && x != ' ';
        let unstaged = untracked || y != ' ';

        files.push(GitFileStatus {
            path: raw_path,
            index_status: x.to_string(),
            worktree_status: y.to_string(),
            staged,
            unstaged,
            untracked,
        });
    }

    Ok(GitStatusSummary {
        is_repo: true,
        branch,
        files,
    })
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub fn git_diff(
    app: AppHandle,
    root_path: String,
    file_path: String,
    staged: bool,
) -> Result<GitDiffResult, String> {
    let repo_root = resolve_repo_root(Some(&app), &root_path);
    let mut args = vec!["diff", "--no-color"];
    if staged {
        args.push("--cached");
    }
    args.push("--");
    args.push(&file_path);

    let out = run_git_with_app(Some(&app), &repo_root, &args)?;
    let mut diff = String::from_utf8_lossy(&out.stdout).into_owned();

    if diff.trim().is_empty() && !staged {
        let full = Path::new(&repo_root).join(&file_path);
        if full.is_file() {
            if let Ok(content) = std::fs::read_to_string(&full) {
                let lines: Vec<&str> = content.lines().collect();
                let mut preview = format!(
                    "--- /dev/null\n+++ b/{file_path}\n@@ -0,0 +1,{} @@\n",
                    lines.len()
                );
                for line in lines {
                    preview.push('+');
                    preview.push_str(line);
                    preview.push('\n');
                }
                diff = preview;
            }
        }
    }

    Ok(GitDiffResult {
        file_path,
        staged,
        diff,
    })
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub fn git_stage(app: AppHandle, root_path: String, file_path: String) -> Result<(), String> {
    let repo_root = resolve_repo_root(Some(&app), &root_path);
    let out = run_git_with_app(Some(&app), &repo_root, &["add", "--", &file_path])?;
    if !out.success {
        return Err(String::from_utf8_lossy(&out.stderr).into_owned());
    }
    Ok(())
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub fn git_unstage(app: AppHandle, root_path: String, file_path: String) -> Result<(), String> {
    let repo_root = resolve_repo_root(Some(&app), &root_path);
    let out = run_git_with_app(Some(&app), &repo_root, &["restore", "--staged", "--", &file_path])?;
    if !out.success {
        let rm_out = run_git_with_app(Some(&app), &repo_root, &["rm", "--cached", "--", &file_path])?;
        if !rm_out.success {
            return Err(String::from_utf8_lossy(&out.stderr).into_owned());
        }
    }
    Ok(())
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub fn git_stage_all(app: AppHandle, root_path: String) -> Result<(), String> {
    let repo_root = resolve_repo_root(Some(&app), &root_path);
    let out = run_git_with_app(Some(&app), &repo_root, &["add", "-A"])?;
    if !out.success {
        let stderr = String::from_utf8_lossy(&out.stderr);
        let stdout = String::from_utf8_lossy(&out.stdout);
        return Err(format!("{stderr}\n{stdout}").trim().to_string());
    }
    Ok(())
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub fn git_discard(
    app: AppHandle,
    root_path: String,
    file_path: String,
    untracked: bool,
) -> Result<(), String> {
    let repo_root = resolve_repo_root(Some(&app), &root_path);
    if untracked {
        let full = Path::new(&repo_root).join(&file_path);
        if full.exists() {
            std::fs::remove_file(&full).map_err(|e| format!("Failed to remove untracked file: {e}"))?;
        }
        return Ok(());
    }
    let out = run_git_with_app(Some(&app), &repo_root, &["restore", "--", &file_path])?;
    if !out.success {
        return Err(String::from_utf8_lossy(&out.stderr).into_owned());
    }
    Ok(())
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub fn git_commit(
    app: AppHandle,
    github_state: State<'_, GithubState>,
    root_path: String,
    message: String,
    stage_all: Option<bool>,
) -> Result<String, String> {
    let trimmed = message.trim();
    if trimmed.is_empty() {
        return Err("Сообщение коммита не может быть пустым".to_string());
    }

    let repo_root = resolve_repo_root(Some(&app), &root_path);

    if stage_all.unwrap_or(false) {
        let add_out = run_git_with_app(Some(&app), &repo_root, &["add", "-A"])?;
        if !add_out.success {
            let stderr = String::from_utf8_lossy(&add_out.stderr);
            let stdout = String::from_utf8_lossy(&add_out.stdout);
            return Err(format!("git add failed: {stderr}\n{stdout}").trim().to_string());
        }
    } else {
        // If nothing is staged yet, auto-stage all modified/untracked changes so user clicks always commit cleanly
        let has_staged = run_git_with_app(Some(&app), &repo_root, &["diff", "--cached", "--quiet"])
            .map(|o| !o.success)
            .unwrap_or(false);
        let has_untracked_staged = !has_staged
            && run_git_with_app(Some(&app), &repo_root, &["status", "--porcelain=v1", "-z"])
                .map(|o| {
                    o.stdout
                        .split(|&b| b == 0)
                        .any(|rec| rec.len() >= 4 && rec[0] != b' ' && rec[0] != b'?')
                })
                .unwrap_or(false);
        if !has_staged && !has_untracked_staged {
            let _ = run_git_with_app(Some(&app), &repo_root, &["add", "-A"]);
        }
    }

    let has_name = run_git_with_app(Some(&app), &repo_root, &["config", "--get", "user.name"])
        .map(|o| o.success && !String::from_utf8_lossy(&o.stdout).trim().is_empty())
        .unwrap_or(false);
    let has_email = run_git_with_app(Some(&app), &repo_root, &["config", "--get", "user.email"])
        .map(|o| o.success && !String::from_utf8_lossy(&o.stdout).trim().is_empty())
        .unwrap_or(false);

    let gh_auth = github_state.load_or_read(&app);
    let fallback_name = gh_auth
        .as_ref()
        .map(|a| a.name.clone().filter(|n| !n.trim().is_empty()).unwrap_or_else(|| a.username.clone()))
        .unwrap_or_else(|| "Velox Developer".to_string());
    let fallback_email = gh_auth
        .as_ref()
        .map(|a| format!("{}@users.noreply.github.com", a.username.trim()))
        .unwrap_or_else(|| "developer@velox.local".to_string());

    let name_cfg = format!("user.name={fallback_name}");
    let email_cfg = format!("user.email={fallback_email}");

    let mut args: Vec<&str> = Vec::new();
    if !has_name {
        args.push("-c");
        args.push(&name_cfg);
    }
    if !has_email {
        args.push("-c");
        args.push(&email_cfg);
    }
    args.push("commit");
    args.push("-m");
    args.push(trimmed);

    let out = run_git_with_app(Some(&app), &repo_root, &args)?;
    if !out.success {
        let stderr = String::from_utf8_lossy(&out.stderr);
        let stdout = String::from_utf8_lossy(&out.stdout);
        let combined = format!("{stderr}\n{stdout}").trim().to_string();
        if combined.contains("nothing to commit") || combined.contains("no changes added") {
            return Err("Нет изменений для коммита (убедитесь, что изменённые файлы сохранены).".to_string());
        }
        return Err(combined);
    }
    let summary = String::from_utf8_lossy(&out.stdout).trim().to_string();
    Ok(if summary.is_empty() {
        "Committed cleanly.".to_string()
    } else {
        summary
    })
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub fn git_init(app: AppHandle, root_path: String) -> Result<String, String> {
    let out = run_git_with_app(Some(&app), &root_path, &["init", "-b", "main"])
        .or_else(|_| run_git_with_app(Some(&app), &root_path, &["init"]))?;
    if !out.success {
        let fallback = run_git_with_app(Some(&app), &root_path, &["init"])?;
        if !fallback.success {
            let stderr = String::from_utf8_lossy(&fallback.stderr);
            let stdout = String::from_utf8_lossy(&fallback.stdout);
            return Err(format!("{stderr}\n{stdout}").trim().to_string());
        }
        return Ok(String::from_utf8_lossy(&fallback.stdout).trim().to_string());
    }
    Ok(String::from_utf8_lossy(&out.stdout).trim().to_string())
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub fn git_pull(
    app: AppHandle,
    github_state: State<'_, GithubState>,
    root_path: String,
) -> Result<String, String> {
    let repo_root = resolve_repo_root(Some(&app), &root_path);
    let tok = github_state.load_or_read(&app).map(|a| a.token);
    let auth_args = git_auth_args(tok.as_deref());
    let mut full_args: Vec<&str> = auth_args.iter().map(|s| s.as_str()).collect();
    full_args.push("pull");

    let out = run_git_with_app(Some(&app), &repo_root, &full_args)?;
    if !out.success {
        let stderr = String::from_utf8_lossy(&out.stderr);
        let stdout = String::from_utf8_lossy(&out.stdout);
        return Err(format!("{stderr}\n{stdout}").trim().to_string());
    }
    Ok(String::from_utf8_lossy(&out.stdout).trim().to_string())
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub fn git_push(
    app: AppHandle,
    github_state: State<'_, GithubState>,
    root_path: String,
) -> Result<String, String> {
    let repo_root = resolve_repo_root(Some(&app), &root_path);
    let tok = github_state.load_or_read(&app).map(|a| a.token);
    let auth_args = git_auth_args(tok.as_deref());

    let mut full_args: Vec<&str> = auth_args.iter().map(|s| s.as_str()).collect();
    full_args.push("push");

    let out = run_git_with_app(Some(&app), &repo_root, &full_args)?;
    if out.success {
        let stdout = String::from_utf8_lossy(&out.stdout).trim().to_string();
        let stderr = String::from_utf8_lossy(&out.stderr).trim().to_string();
        return Ok(if stdout.is_empty() { stderr } else { stdout });
    }
    let stderr_initial = String::from_utf8_lossy(&out.stderr).to_string();
    if stderr_initial.contains("has no upstream branch")
        || stderr_initial.contains("set-upstream")
    {
        let branch = current_branch_name(Some(&app), &repo_root);
        let mut retry_args: Vec<&str> = auth_args.iter().map(|s| s.as_str()).collect();
        retry_args.extend(["push", "-u", "origin", &branch]);
        let retry = run_git_with_app(Some(&app), &repo_root, &retry_args)?;
        if retry.success {
            let stdout = String::from_utf8_lossy(&retry.stdout).trim().to_string();
            let stderr = String::from_utf8_lossy(&retry.stderr).trim().to_string();
            return Ok(if stdout.is_empty() { stderr } else { stdout });
        }
        let s_err = String::from_utf8_lossy(&retry.stderr);
        let s_out = String::from_utf8_lossy(&retry.stdout);
        return Err(format!("{s_err}\n{s_out}").trim().to_string());
    }
    let stdout = String::from_utf8_lossy(&out.stdout);
    Err(format!("{stderr_initial}\n{stdout}").trim().to_string())
}
