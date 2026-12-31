use ignore::WalkBuilder;
use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};
use crate::rt::{AppHandle, Manager};

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FileEntry {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
    pub size: u64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct QuickFileItem {
    pub name: String,
    pub relative_path: String,
    pub path: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchMatch {
    pub path: String,
    pub relative_path: String,
    pub line_number: usize,
    pub line_text: String,
}

fn normalize_path(path: &Path) -> String {
    path.to_string_lossy().replace('\\', "/")
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub fn list_directory(dir_path: String) -> Result<Vec<FileEntry>, String> {
    let target = Path::new(&dir_path);
    if !target.exists() {
        return Err(format!("Directory does not exist: {dir_path}"));
    }

    let entries = fs::read_dir(target).map_err(|e| format!("Failed to read directory: {e}"))?;
    let mut items = Vec::new();

    for entry in entries.flatten() {
        let path = entry.path();
        let name = entry.file_name().to_string_lossy().to_string();
        if name == ".DS_Store" {
            continue;
        }
        let metadata = entry.metadata();
        let (is_dir, size) = match metadata {
            Ok(m) => (m.is_dir(), if m.is_file() { m.len() } else { 0 }),
            Err(_) => (path.is_dir(), 0),
        };

        items.push(FileEntry {
            name,
            path: normalize_path(&path),
            is_dir,
            size,
        });
    }

    items.sort_by(|a, b| {
        b.is_dir
            .cmp(&a.is_dir)
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
    });

    Ok(items)
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub fn read_file_content(file_path: String) -> Result<String, String> {
    let path = Path::new(&file_path);
    let metadata = fs::metadata(path).map_err(|e| format!("Cannot access file: {e}"))?;
    if metadata.is_dir() {
        return Err("Cannot open a directory as a file".to_string());
    }
    if metadata.len() > 10 * 1024 * 1024 {
        return Err("File is larger than 10 MB and cannot be opened in the editor".to_string());
    }

    let bytes = fs::read(path).map_err(|e| format!("Failed to read file: {e}"))?;
    let check_len = bytes.len().min(8192);
    if bytes[..check_len].contains(&0) {
        return Err("Binary file cannot be displayed in the text editor".to_string());
    }

    Ok(String::from_utf8_lossy(&bytes).into_owned())
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub fn write_file_content(file_path: String, content: String) -> Result<(), String> {
    let path = Path::new(&file_path);
    if let Some(parent) = path.parent() {
        if !parent.as_os_str().is_empty() && !parent.exists() {
            fs::create_dir_all(parent)
                .map_err(|e| format!("Failed to create parent directories: {e}"))?;
        }
    }
    fs::write(path, content.as_bytes()).map_err(|e| format!("Failed to save file: {e}"))
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub fn create_file(file_path: String) -> Result<(), String> {
    let path = Path::new(&file_path);
    if path.exists() {
        return Err("File already exists".to_string());
    }
    if let Some(parent) = path.parent() {
        if !parent.as_os_str().is_empty() && !parent.exists() {
            fs::create_dir_all(parent)
                .map_err(|e| format!("Failed to create parent directories: {e}"))?;
        }
    }
    fs::File::create(path).map_err(|e| format!("Failed to create file: {e}"))?;
    Ok(())
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub fn create_directory(dir_path: String) -> Result<(), String> {
    let path = Path::new(&dir_path);
    if path.exists() {
        return Err("Directory already exists".to_string());
    }
    fs::create_dir_all(path).map_err(|e| format!("Failed to create directory: {e}"))
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub fn rename_entry(old_path: String, new_path: String) -> Result<(), String> {
    let from = Path::new(&old_path);
    let to = Path::new(&new_path);
    if !from.exists() {
        return Err("Source path does not exist".to_string());
    }
    if to.exists() {
        return Err("Destination already exists".to_string());
    }
    fs::rename(from, to).map_err(|e| format!("Failed to rename: {e}"))
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub fn delete_entry(target_path: String) -> Result<(), String> {
    let path = Path::new(&target_path);
    if !path.exists() {
        return Err("Target path does not exist".to_string());
    }
    if path.is_dir() {
        fs::remove_dir_all(path).map_err(|e| format!("Failed to delete directory: {e}"))
    } else {
        fs::remove_file(path).map_err(|e| format!("Failed to delete file: {e}"))
    }
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub fn list_workspace_files(
    root_path: String,
    limit: Option<usize>,
) -> Result<Vec<QuickFileItem>, String> {
    let root = PathBuf::from(&root_path);
    if !root.exists() {
        return Err("Workspace path does not exist".to_string());
    }

    let max_items = limit.unwrap_or(5000);
    let mut results = Vec::new();

    let walker = WalkBuilder::new(&root)
        .hidden(false)
        .git_ignore(true)
        .git_global(true)
        .git_exclude(true)
        .filter_entry(|entry| {
            let name = entry.file_name().to_string_lossy();
            name != ".git" && name != "node_modules" && name != "target"
        })
        .build();

    for entry in walker.flatten() {
        if results.len() >= max_items {
            break;
        }
        let path = entry.path();
        if path.is_file() {
            let rel = path.strip_prefix(&root).unwrap_or(path);
            let name = path
                .file_name()
                .map(|n| n.to_string_lossy().to_string())
                .unwrap_or_default();
            results.push(QuickFileItem {
                name,
                relative_path: normalize_path(rel),
                path: normalize_path(path),
            });
        }
    }

    Ok(results)
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub fn search_in_workspace(
    root_path: String,
    query: String,
    case_sensitive: bool,
    max_results: Option<usize>,
) -> Result<Vec<SearchMatch>, String> {
    let trimmed = query.trim();
    if trimmed.is_empty() {
        return Ok(Vec::new());
    }

    let root = PathBuf::from(&root_path);
    if !root.exists() {
        return Err("Workspace path does not exist".to_string());
    }

    let limit = max_results.unwrap_or(300);
    let needle = if case_sensitive {
        trimmed.to_string()
    } else {
        trimmed.to_lowercase()
    };

    let mut matches = Vec::new();

    let walker = WalkBuilder::new(&root)
        .hidden(false)
        .git_ignore(true)
        .git_global(true)
        .git_exclude(true)
        .filter_entry(|entry| {
            let name = entry.file_name().to_string_lossy();
            name != ".git" && name != "node_modules" && name != "target"
        })
        .build();

    for entry in walker.flatten() {
        if matches.len() >= limit {
            break;
        }
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        if let Ok(meta) = fs::metadata(path) {
            if meta.len() > 1024 * 1024 {
                continue;
            }
        }
        let Ok(bytes) = fs::read(path) else {
            continue;
        };
        let check_len = bytes.len().min(2048);
        if bytes[..check_len].contains(&0) {
            continue;
        }

        let text = String::from_utf8_lossy(&bytes);
        let rel = normalize_path(path.strip_prefix(&root).unwrap_or(path));
        let full_path = normalize_path(path);

        for (idx, line) in text.lines().enumerate() {
            let found = if case_sensitive {
                line.contains(&needle)
            } else {
                line.to_lowercase().contains(&needle)
            };

            if found {
                let preview = if line.chars().count() > 220 {
                    let truncated: String = line.chars().take(220).collect();
                    format!("{truncated}...")
                } else {
                    line.to_string()
                };

                matches.push(SearchMatch {
                    path: full_path.clone(),
                    relative_path: rel.clone(),
                    line_number: idx + 1,
                    line_text: preview,
                });

                if matches.len() >= limit {
                    break;
                }
            }
        }
    }

    Ok(matches)
}

fn encode_base64(input: &[u8]) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(((input.len() + 2) / 3) * 4);
    for chunk in input.chunks(3) {
        let b0 = chunk[0] as usize;
        let b1 = if chunk.len() > 1 { chunk[1] as usize } else { 0 };
        let b2 = if chunk.len() > 2 { chunk[2] as usize } else { 0 };
        let triple = (b0 << 16) | (b1 << 8) | b2;
        out.push(TABLE[(triple >> 18) & 0x3F] as char);
        out.push(TABLE[(triple >> 12) & 0x3F] as char);
        out.push(if chunk.len() > 1 {
            TABLE[(triple >> 6) & 0x3F] as char
        } else {
            '='
        });
        out.push(if chunk.len() > 2 {
            TABLE[triple & 0x3F] as char
        } else {
            '='
        });
    }
    out
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub fn read_image_data_url(file_path: String) -> Result<String, String> {
    let path = Path::new(&file_path);
    let meta = fs::metadata(path).map_err(|e| format!("Cannot read image: {e}"))?;
    if meta.len() > 15 * 1024 * 1024 {
        return Err("Image is larger than 15 MB".to_string());
    }
    let bytes = fs::read(path).map_err(|e| format!("Failed to read image: {e}"))?;
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_lowercase();
    let mime = match ext.as_str() {
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "webp" => "image/webp",
        "gif" => "image/gif",
        "bmp" => "image/bmp",
        "svg" => "image/svg+xml",
        _ => "application/octet-stream",
    };
    let encoded = encode_base64(&bytes);
    Ok(format!("data:{mime};base64,{encoded}"))
}

fn mobile_projects_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let base = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Cannot resolve app_data_dir: {e}"))?;
    let root = base.join("projects");
    if !root.exists() {
        fs::create_dir_all(&root).map_err(|e| format!("Cannot create projects dir: {e}"))?;
    }
    Ok(root)
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub fn is_mobile_platform() -> bool {
    cfg!(target_os = "android")
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub fn get_mobile_projects_root(app: AppHandle) -> Result<String, String> {
    #[cfg(not(feature = "desktop"))]
    if let Some(ws) = app.default_workspace() {
        return Ok(normalize_path(ws));
    }
    let root = mobile_projects_dir(&app)?;
    let has_any = fs::read_dir(&root)
        .map(|mut it| it.next().is_some())
        .unwrap_or(false);

    if !has_any {
        let starter = root.join("VeloxStarter");
        let src_dir = starter.join("src").join("com").join("example");
        let _ = fs::create_dir_all(&src_dir);
        let _ = fs::write(
            src_dir.join("Main.java"),
            r#"package com.example;

public class Main {
    public static void main(String[] args) {
        System.out.println("Привет из Velox IDE на Android 15!");
    }
}
"#,
        );
        let _ = fs::write(
            starter.join("README.md"),
            "# VeloxStarter (Android)\n\nРабочее пространство хранится во внутренней памяти приложения и полностью доступно для редактирования, поиска, ИИ-агента и терминала.\n",
        );
        return Ok(normalize_path(&starter));
    }

    // Return first existing project directory if available, else projects root
    if let Ok(entries) = fs::read_dir(&root) {
        for entry in entries.flatten() {
            if entry.path().is_dir() {
                return Ok(normalize_path(&entry.path()));
            }
        }
    }
    Ok(normalize_path(&root))
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub fn list_mobile_projects(app: AppHandle) -> Result<Vec<FileEntry>, String> {
    let root = mobile_projects_dir(&app)?;
    let _ = get_mobile_projects_root(app)?;
    list_directory(normalize_path(&root))
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub fn create_mobile_project(app: AppHandle, name: String) -> Result<String, String> {
    let clean = name
        .trim()
        .replace(['/', '\\', ':', '*', '?', '"', '<', '>', '|'], "_");
    if clean.is_empty() {
        return Err("Имя проекта не может быть пустым".to_string());
    }
    let root = mobile_projects_dir(&app)?;
    let target = root.join(&clean);
    fs::create_dir_all(&target).map_err(|e| format!("Failed creating project: {e}"))?;
    Ok(normalize_path(&target))
}

fn copy_dir_recursive(src: &Path, dst: &Path) -> std::io::Result<()> {
    fs::create_dir_all(dst)?;
    for entry in fs::read_dir(src)? {
        let entry = entry?;
        let ty = entry.file_type()?;
        let dst_path = dst.join(entry.file_name());
        if ty.is_dir() {
            copy_dir_recursive(&entry.path(), &dst_path)?;
        } else {
            fs::copy(entry.path(), dst_path)?;
        }
    }
    Ok(())
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub fn move_entry(source_path: String, target_dir: String) -> Result<String, String> {
    let from = Path::new(&source_path);
    if !from.exists() {
        return Err(format!("Source path does not exist: {source_path}"));
    }
    let file_name = from
        .file_name()
        .ok_or_else(|| "Invalid source path".to_string())?;
    let dest_dir = Path::new(&target_dir);
    if !dest_dir.exists() {
        fs::create_dir_all(dest_dir)
            .map_err(|e| format!("Failed to create target directory: {e}"))?;
    }
    if !dest_dir.is_dir() {
        return Err("Target destination is not a directory".to_string());
    }
    let dest = dest_dir.join(file_name);
    if from == dest {
        return Ok(normalize_path(&dest));
    }
    if from.is_dir() {
        let from_canon = fs::canonicalize(from).unwrap_or_else(|_| from.to_path_buf());
        let dir_canon = fs::canonicalize(dest_dir).unwrap_or_else(|_| dest_dir.to_path_buf());
        if dir_canon == from_canon || dir_canon.starts_with(&from_canon) {
            return Err("Cannot move a folder into itself or a subfolder".to_string());
        }
    }
    if dest.exists() {
        return Err(format!(
            "Item already exists in target folder: {}",
            normalize_path(&dest)
        ));
    }

    if let Err(_rename_err) = fs::rename(from, &dest) {
        if from.is_dir() {
            copy_dir_recursive(from, &dest)
                .map_err(|e| format!("Failed copying folder during move: {e}"))?;
            fs::remove_dir_all(from)
                .map_err(|e| format!("Failed removing source folder after copy: {e}"))?;
        } else {
            fs::copy(from, &dest)
                .map_err(|e| format!("Failed copying file during move: {e}"))?;
            fs::remove_file(from)
                .map_err(|e| format!("Failed removing source file after copy: {e}"))?;
        }
    }
    Ok(normalize_path(&dest))
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub fn list_workspace_dirs(
    root_path: String,
    limit: Option<usize>,
) -> Result<Vec<QuickFileItem>, String> {
    let root = PathBuf::from(&root_path);
    if !root.exists() {
        return Err("Workspace path does not exist".to_string());
    }
    let max_items = limit.unwrap_or(1000);
    let mut results = Vec::new();
    let walker = WalkBuilder::new(&root)
        .hidden(false)
        .git_ignore(true)
        .git_global(true)
        .git_exclude(true)
        .filter_entry(|entry| {
            let name = entry.file_name().to_string_lossy();
            name != ".git" && name != "node_modules" && name != "target"
        })
        .build();

    for entry in walker.flatten() {
        if results.len() >= max_items {
            break;
        }
        let path = entry.path();
        if path.is_dir() && path != root {
            let rel = path.strip_prefix(&root).unwrap_or(path);
            let name = path
                .file_name()
                .map(|n| n.to_string_lossy().to_string())
                .unwrap_or_default();
            results.push(QuickFileItem {
                name,
                relative_path: normalize_path(rel),
                path: normalize_path(path),
            });
        }
    }
    results.sort_by(|a, b| a.relative_path.to_lowercase().cmp(&b.relative_path.to_lowercase()));
    Ok(results)
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub fn validate_directory_path(
    dir_path: String,
    create_if_missing: Option<bool>,
) -> Result<String, String> {
    let trimmed = dir_path.trim();
    if trimmed.is_empty() {
        return Err("Directory path is empty".to_string());
    }
    let p = Path::new(trimmed);
    if !p.exists() {
        if create_if_missing.unwrap_or(false) {
            fs::create_dir_all(p).map_err(|e| format!("Failed to create directory: {e}"))?;
        } else {
            return Err(format!("Directory does not exist: {trimmed}"));
        }
    }
    if !p.is_dir() {
        return Err(format!("Path is not a directory: {trimmed}"));
    }
    Ok(normalize_path(p))
}
