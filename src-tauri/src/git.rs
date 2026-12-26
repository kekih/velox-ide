use serde::Serialize;
use std::path::Path;
use std::process::Command;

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

fn run_git(root_path: &str, args: &[&str]) -> Result<std::process::Output, String> {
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
    cmd.output()
        .map_err(|e| format!("Failed to run git command: {e}"))
}

fn current_branch_name(root_path: &str) -> String {
    if let Ok(sym) = run_git(root_path, &["symbolic-ref", "--short", "HEAD"]) {
        if sym.status.success() {
            let name = String::from_utf8_lossy(&sym.stdout).trim().to_string();
            if !name.is_empty() {
                return name;
            }
        }
    }
    if let Ok(out) = run_git(root_path, &["rev-parse", "--abbrev-ref", "HEAD"]) {
        if out.status.success() {
            let name = String::from_utf8_lossy(&out.stdout).trim().to_string();
            if !name.is_empty() && name != "HEAD" {
                return name;
            }
        }
    }
    "main".to_string()
}

#[tauri::command]
pub fn git_status(root_path: String) -> Result<GitStatusSummary, String> {
    if !Path::new(&root_path).exists() {
        return Ok(GitStatusSummary {
            is_repo: false,
            branch: String::new(),
            files: Vec::new(),
        });
    }

    let check = run_git(&root_path, &["rev-parse", "--is-inside-work-tree"])?;
    let is_repo = check.status.success() && String::from_utf8_lossy(&check.stdout).trim() == "true";

    if !is_repo {
        return Ok(GitStatusSummary {
            is_repo: false,
            branch: String::new(),
            files: Vec::new(),
        });
    }

    let branch = current_branch_name(&root_path);

    let status_out = run_git(&root_path, &["status", "--porcelain=v1", "-uall"])?;
    if !status_out.status.success() {
        return Err(String::from_utf8_lossy(&status_out.stderr).into_owned());
    }

    let stdout = String::from_utf8_lossy(&status_out.stdout);
    let mut files = Vec::new();

    for line in stdout.lines() {
        let line = line.trim_end_matches('\r');
        if line.len() < 4 {
            continue;
        }
        let chars: Vec<char> = line.chars().collect();
        let x = chars[0];
        let y = chars[1];
        let raw_path = line[3..].trim();
        let normalized_raw = if x == 'R' || x == 'C' || y == 'R' || y == 'C' {
            raw_path.rsplit(" -> ").next().unwrap_or(raw_path)
        } else {
            raw_path
        };
        let clean_path = normalized_raw
            .strip_prefix('"')
            .and_then(|s| s.strip_suffix('"'))
            .unwrap_or(normalized_raw)
            .replace('\\', "/");

        let untracked = x == '?' && y == '?';
        let staged = !untracked && x != ' ';
        let unstaged = untracked || y != ' ';

        files.push(GitFileStatus {
            path: clean_path,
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

#[tauri::command]
pub fn git_diff(root_path: String, file_path: String, staged: bool) -> Result<GitDiffResult, String> {
    let mut args = vec!["diff", "--no-color"];
    if staged {
        args.push("--cached");
    }
    args.push("--");
    args.push(&file_path);

    let out = run_git(&root_path, &args)?;
    let mut diff = String::from_utf8_lossy(&out.stdout).into_owned();

    // For untracked files, synthesize a clean unified diff preview from file contents
    if diff.trim().is_empty() && !staged {
        let full = Path::new(&root_path).join(&file_path);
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

#[tauri::command]
pub fn git_stage(root_path: String, file_path: String) -> Result<(), String> {
    let out = run_git(&root_path, &["add", "--", &file_path])?;
    if !out.status.success() {
        return Err(String::from_utf8_lossy(&out.stderr).into_owned());
    }
    Ok(())
}

#[tauri::command]
pub fn git_unstage(root_path: String, file_path: String) -> Result<(), String> {
    let out = run_git(&root_path, &["restore", "--staged", "--", &file_path])?;
    if !out.status.success() {
        // Fallback for initial commit with no HEAD
        let rm_out = run_git(&root_path, &["rm", "--cached", "--", &file_path])?;
        if !rm_out.status.success() {
            return Err(String::from_utf8_lossy(&out.stderr).into_owned());
        }
    }
    Ok(())
}

#[tauri::command]
pub fn git_stage_all(root_path: String) -> Result<(), String> {
    let out = run_git(&root_path, &["add", "-A"])?;
    if !out.status.success() {
        return Err(String::from_utf8_lossy(&out.stderr).into_owned());
    }
    Ok(())
}

#[tauri::command]
pub fn git_discard(root_path: String, file_path: String, untracked: bool) -> Result<(), String> {
    if untracked {
        let full = Path::new(&root_path).join(&file_path);
        if full.exists() {
            std::fs::remove_file(&full).map_err(|e| format!("Failed to remove untracked file: {e}"))?;
        }
        return Ok(());
    }
    let out = run_git(&root_path, &["restore", "--", &file_path])?;
    if !out.status.success() {
        return Err(String::from_utf8_lossy(&out.stderr).into_owned());
    }
    Ok(())
}

#[tauri::command]
pub fn git_commit(
    root_path: String,
    message: String,
    stage_all: Option<bool>,
) -> Result<String, String> {
    let trimmed = message.trim();
    if trimmed.is_empty() {
        return Err("Commit message cannot be empty".to_string());
    }

    if stage_all.unwrap_or(false) {
        git_stage_all(root_path.clone())?;
    }

    let has_name = run_git(&root_path, &["config", "--get", "user.name"])
        .map(|o| o.status.success() && !String::from_utf8_lossy(&o.stdout).trim().is_empty())
        .unwrap_or(false);
    let has_email = run_git(&root_path, &["config", "--get", "user.email"])
        .map(|o| o.status.success() && !String::from_utf8_lossy(&o.stdout).trim().is_empty())
        .unwrap_or(false);

    let mut args: Vec<&str> = Vec::new();
    if !has_name {
        args.push("-c");
        args.push("user.name=Velox Developer");
    }
    if !has_email {
        args.push("-c");
        args.push("user.email=developer@velox.local");
    }
    args.push("commit");
    args.push("-m");
    args.push(trimmed);

    let out = run_git(&root_path, &args)?;
    if !out.status.success() {
        let stderr = String::from_utf8_lossy(&out.stderr);
        let stdout = String::from_utf8_lossy(&out.stdout);
        return Err(format!("{stderr}\n{stdout}").trim().to_string());
    }
    Ok(String::from_utf8_lossy(&out.stdout).trim().to_string())
}

#[tauri::command]
pub fn git_init(root_path: String) -> Result<String, String> {
    let out = run_git(&root_path, &["init", "-b", "main"]).or_else(|_| run_git(&root_path, &["init"]))?;
    if !out.status.success() {
        let fallback = run_git(&root_path, &["init"])?;
        if !fallback.status.success() {
            let stderr = String::from_utf8_lossy(&fallback.stderr);
            let stdout = String::from_utf8_lossy(&fallback.stdout);
            return Err(format!("{stderr}\n{stdout}").trim().to_string());
        }
        return Ok(String::from_utf8_lossy(&fallback.stdout).trim().to_string());
    }
    Ok(String::from_utf8_lossy(&out.stdout).trim().to_string())
}

#[tauri::command]
pub fn git_pull(root_path: String) -> Result<String, String> {
    let out = run_git(&root_path, &["pull"])?;
    if !out.status.success() {
        let stderr = String::from_utf8_lossy(&out.stderr);
        let stdout = String::from_utf8_lossy(&out.stdout);
        return Err(format!("{stderr}\n{stdout}").trim().to_string());
    }
    Ok(String::from_utf8_lossy(&out.stdout).trim().to_string())
}

#[tauri::command]
pub fn git_push(root_path: String) -> Result<String, String> {
    let out = run_git(&root_path, &["push"])?;
    if out.status.success() {
        let stdout = String::from_utf8_lossy(&out.stdout).trim().to_string();
        let stderr = String::from_utf8_lossy(&out.stderr).trim().to_string();
        return Ok(if stdout.is_empty() { stderr } else { stdout });
    }
    let stderr_initial = String::from_utf8_lossy(&out.stderr).to_string();
    if stderr_initial.contains("has no upstream branch")
        || stderr_initial.contains("set-upstream")
    {
        let branch = current_branch_name(&root_path);
        let retry = run_git(&root_path, &["push", "-u", "origin", &branch])?;
        if retry.status.success() {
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
