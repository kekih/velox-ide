use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};
use crate::rt::{AppHandle, Manager};

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct KnowledgeEntry {
    pub id: String,
    pub title: String,
    #[serde(default = "default_category")]
    pub category: String,
    #[serde(default)]
    pub tags: Vec<String>,
    pub content: String,
    #[serde(default = "default_scope")]
    pub scope: String, // "global" | "workspace"
    #[serde(default = "default_true")]
    pub enabled: bool,
    #[serde(default)]
    pub updated_at: u64,
}

fn default_category() -> String {
    "General".to_string()
}

fn default_scope() -> String {
    "global".to_string()
}

fn default_true() -> bool {
    true
}

fn now_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

fn global_kb_path(app: &AppHandle) -> Result<PathBuf, String> {
    let base = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Cannot resolve app_data_dir: {e}"))?;
    let dir = base.join("knowledge-base");
    if !dir.exists() {
        fs::create_dir_all(&dir).map_err(|e| format!("Failed creating KB directory: {e}"))?;
    }
    Ok(dir.join("entries.json"))
}

fn workspace_kb_path(workspace_path: &str) -> Option<PathBuf> {
    let clean = workspace_path.trim();
    if clean.is_empty() {
        return None;
    }
    let ws = Path::new(clean);
    if !ws.is_dir() {
        return None;
    }
    Some(ws.join(".velox").join("knowledge.json"))
}

fn read_entries_file(path: &Path) -> Vec<KnowledgeEntry> {
    if !path.is_file() {
        return Vec::new();
    }
    let Ok(raw) = fs::read_to_string(path) else {
        return Vec::new();
    };
    serde_json::from_str::<Vec<KnowledgeEntry>>(&raw).unwrap_or_default()
}

fn write_entries_file(path: &Path, items: &[KnowledgeEntry]) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        if !parent.exists() {
            fs::create_dir_all(parent).map_err(|e| format!("Failed creating KB dir: {e}"))?;
        }
    }
    let json = serde_json::to_string_pretty(items).map_err(|e| e.to_string())?;
    fs::write(path, json).map_err(|e| format!("Failed writing KB file: {e}"))
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub fn kb_list(
    app: AppHandle,
    workspace_path: Option<String>,
) -> Result<Vec<KnowledgeEntry>, String> {
    let mut all = Vec::new();
    let gpath = global_kb_path(&app)?;
    for mut item in read_entries_file(&gpath) {
        item.scope = "global".to_string();
        all.push(item);
    }

    if let Some(ws) = workspace_path.as_deref().and_then(workspace_kb_path) {
        for mut item in read_entries_file(&ws) {
            item.scope = "workspace".to_string();
            all.push(item);
        }
    }

    all.sort_by(|a, b| b.updated_at.cmp(&a.updated_at));
    Ok(all)
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub fn kb_upsert(
    app: AppHandle,
    workspace_path: Option<String>,
    mut entry: KnowledgeEntry,
) -> Result<KnowledgeEntry, String> {
    if entry.title.trim().is_empty() {
        return Err("Knowledge entry title cannot be empty".to_string());
    }
    if entry.id.trim().is_empty() {
        entry.id = format!("kb-{}-{}", now_secs(), entry.title.len());
    }
    entry.title = entry.title.trim().to_string();
    entry.category = if entry.category.trim().is_empty() {
        "General".to_string()
    } else {
        entry.category.trim().to_string()
    };
    entry.tags = entry
        .tags
        .into_iter()
        .map(|t| t.trim().to_string())
        .filter(|t| !t.is_empty())
        .collect();
    entry.updated_at = now_secs();

    let use_ws = entry.scope == "workspace"
        && workspace_path
            .as_deref()
            .and_then(workspace_kb_path)
            .is_some();

    let target_file = if use_ws {
        entry.scope = "workspace".to_string();
        workspace_path
            .as_deref()
            .and_then(workspace_kb_path)
            .ok_or_else(|| "Workspace folder not found".to_string())?
    } else {
        entry.scope = "global".to_string();
        global_kb_path(&app)?
    };

    let mut list = read_entries_file(&target_file);
    if let Some(pos) = list.iter().position(|x| x.id == entry.id) {
        list[pos] = entry.clone();
    } else {
        list.insert(0, entry.clone());
    }
    write_entries_file(&target_file, &list)?;
    Ok(entry)
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub fn kb_delete(
    app: AppHandle,
    workspace_path: Option<String>,
    id: String,
    scope: String,
) -> Result<(), String> {
    if scope == "workspace" {
        if let Some(ws_file) = workspace_path.as_deref().and_then(workspace_kb_path) {
            let mut list = read_entries_file(&ws_file);
            list.retain(|x| x.id != id);
            write_entries_file(&ws_file, &list)?;
        }
    } else {
        let gpath = global_kb_path(&app)?;
        let mut list = read_entries_file(&gpath);
        list.retain(|x| x.id != id);
        write_entries_file(&gpath, &list)?;
    }
    Ok(())
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub fn kb_search(
    app: AppHandle,
    workspace_path: Option<String>,
    query: String,
    limit: Option<usize>,
) -> Result<Vec<KnowledgeEntry>, String> {
    let entries = kb_list(app, workspace_path)?;
    let max_items = limit.unwrap_or(10).max(1);
    let q = query.trim().to_lowercase();
    let terms: Vec<&str> = q.split_whitespace().filter(|t| t.len() >= 2).collect();

    let mut scored: Vec<(i32, KnowledgeEntry)> = entries
        .into_iter()
        .filter(|e| e.enabled)
        .filter_map(|e| {
            if q.is_empty() || terms.is_empty() {
                return Some((1, e));
            }
            let title_l = e.title.to_lowercase();
            let cat_l = e.category.to_lowercase();
            let tags_l = e.tags.join(" ").to_lowercase();
            let body_l = e.content.to_lowercase();

            let mut score = 0i32;
            for term in &terms {
                if title_l.contains(term) {
                    score += 8;
                }
                if tags_l.contains(term) || cat_l.contains(term) {
                    score += 5;
                }
                if body_l.contains(term) {
                    score += 2;
                }
            }
            if score > 0 {
                if e.scope == "workspace" {
                    score += 2;
                }
                Some((score, e))
            } else {
                None
            }
        })
        .collect();

    scored.sort_by(|a, b| {
        b.0.cmp(&a.0)
            .then_with(|| b.1.updated_at.cmp(&a.1.updated_at))
    });
    Ok(scored.into_iter().take(max_items).map(|(_, e)| e).collect())
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub fn kb_import_file(
    app: AppHandle,
    workspace_path: Option<String>,
    file_path: String,
    scope: Option<String>,
    category: Option<String>,
    tags: Option<Vec<String>>,
) -> Result<KnowledgeEntry, String> {
    let p = Path::new(file_path.trim());
    if !p.is_file() {
        return Err(format!("File not found: {}", file_path.trim()));
    }
    let content = fs::read_to_string(p).map_err(|e| format!("Failed reading file: {e}"))?;
    let title = p
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("Imported Note")
        .to_string();

    let entry = KnowledgeEntry {
        id: format!("kb-file-{}", now_secs()),
        title,
        category: category.unwrap_or_else(|| "Docs".to_string()),
        tags: tags.unwrap_or_default(),
        content: content.chars().take(60_000).collect(),
        scope: scope.unwrap_or_else(|| {
            if workspace_path.is_some() {
                "workspace".to_string()
            } else {
                "global".to_string()
            }
        }),
        enabled: true,
        updated_at: now_secs(),
    };

    kb_upsert(app, workspace_path, entry)
}
