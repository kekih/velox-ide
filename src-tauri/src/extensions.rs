use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};
use crate::rt::{AppHandle, Manager};

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExtensionCommandDecl {
    pub id: String,
    pub title: String,
}

#[derive(Clone, Debug, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ExtensionContributes {
    #[serde(default)]
    pub commands: Vec<ExtensionCommandDecl>,
    #[serde(default)]
    pub snippets_count: usize,
    #[serde(default)]
    pub has_theme: bool,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExtensionManifest {
    pub id: String,
    pub name: String,
    #[serde(default = "default_version")]
    pub version: String,
    #[serde(default = "default_publisher")]
    pub publisher: String,
    #[serde(default)]
    pub description: String,
    #[serde(default = "default_main")]
    pub main: String,
    #[serde(default)]
    pub categories: Vec<String>,
    #[serde(default)]
    pub contributes: ExtensionContributes,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExtensionRecord {
    pub id: String,
    pub name: String,
    pub version: String,
    pub publisher: String,
    pub description: String,
    pub entry_file: String,
    pub install_path: String,
    pub manifest_path: String,
    pub entry_path: String,
    pub enabled: bool,
    pub code: String,
    pub readme: String,
    pub categories: Vec<String>,
    pub contributes: ExtensionContributes,
}

#[derive(Clone, Debug, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
struct ExtensionStateFile {
    #[serde(default)]
    disabled_ids: Vec<String>,
}

fn default_version() -> String {
    "1.0.0".to_string()
}

fn default_publisher() -> String {
    "community".to_string()
}

fn default_main() -> String {
    "index.js".to_string()
}

fn normalize_path(path: &Path) -> String {
    path.to_string_lossy().replace('\\', "/")
}

fn sanitize_ext_id(raw: &str) -> Result<String, String> {
    let cleaned: String = raw
        .trim()
        .to_lowercase()
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '.' || c == '-' || c == '_' {
                c
            } else {
                '-'
            }
        })
        .collect();
    let trimmed = cleaned.trim_matches('.').trim_matches('-').to_string();
    if trimmed.is_empty() || trimmed == "." || trimmed == ".." || trimmed.contains("..") {
        return Err("Invalid extension id".to_string());
    }
    Ok(trimmed)
}

fn extensions_root(app: &AppHandle) -> Result<PathBuf, String> {
    let base = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Failed to resolve app_data_dir: {e}"))?;
    let dir = base.join("extensions");
    if !dir.exists() {
        fs::create_dir_all(&dir).map_err(|e| format!("Failed to create extensions dir: {e}"))?;
    }
    Ok(dir)
}

fn load_disabled_ids(root: &Path) -> HashSet<String> {
    let state_path = root.join("_state.json");
    if let Ok(raw) = fs::read_to_string(state_path) {
        if let Ok(parsed) = serde_json::from_str::<ExtensionStateFile>(&raw) {
            return parsed.disabled_ids.into_iter().collect();
        }
    }
    HashSet::new()
}

fn save_disabled_ids(root: &Path, set: &HashSet<String>) -> Result<(), String> {
    let state_path = root.join("_state.json");
    let data = ExtensionStateFile {
        disabled_ids: set.iter().cloned().collect(),
    };
    let json = serde_json::to_string_pretty(&data).map_err(|e| e.to_string())?;
    fs::write(state_path, json).map_err(|e| format!("Failed saving extension state: {e}"))
}

fn read_extension_dir(dir: &Path, disabled: &HashSet<String>) -> Option<ExtensionRecord> {
    let manifest_path = dir.join("manifest.json");
    let fallback_pkg = dir.join("package.json");
    let (chosen_manifest, raw_manifest) = if manifest_path.is_file() {
        (
            manifest_path.clone(),
            fs::read_to_string(&manifest_path).ok()?,
        )
    } else if fallback_pkg.is_file() {
        (
            fallback_pkg.clone(),
            fs::read_to_string(&fallback_pkg).ok()?,
        )
    } else {
        return None;
    };

    let parsed_val: serde_json::Value = serde_json::from_str(&raw_manifest).ok()?;
    let id_raw = parsed_val
        .get("id")
        .and_then(|v| v.as_str())
        .map(|s| s.to_string())
        .unwrap_or_else(|| {
            let publisher = parsed_val
                .get("publisher")
                .and_then(|v| v.as_str())
                .unwrap_or("ext");
            let name = parsed_val
                .get("name")
                .and_then(|v| v.as_str())
                .unwrap_or_else(|| {
                    dir.file_name()
                        .and_then(|s| s.to_str())
                        .unwrap_or("extension")
                });
            format!("{publisher}.{name}")
        });

    let id = sanitize_ext_id(&id_raw).ok()?;
    let name = parsed_val
        .get("displayName")
        .or_else(|| parsed_val.get("name"))
        .and_then(|v| v.as_str())
        .unwrap_or(&id)
        .to_string();
    let version = parsed_val
        .get("version")
        .and_then(|v| v.as_str())
        .unwrap_or("1.0.0")
        .to_string();
    let publisher = parsed_val
        .get("publisher")
        .and_then(|v| v.as_str())
        .unwrap_or("community")
        .to_string();
    let description = parsed_val
        .get("description")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    let entry_file = parsed_val
        .get("main")
        .and_then(|v| v.as_str())
        .unwrap_or("index.js")
        .trim_start_matches("./")
        .to_string();

    let mut entry_path = dir.join(&entry_file);
    if !entry_path.is_file() {
        let alt = dir.join("index.js");
        if alt.is_file() {
            entry_path = alt;
        }
    }
    let code = if entry_path.is_file() {
        fs::read_to_string(&entry_path).unwrap_or_default()
    } else {
        String::new()
    };

    let readme = fs::read_to_string(dir.join("README.md"))
        .or_else(|_| fs::read_to_string(dir.join("readme.md")))
        .unwrap_or_default();

    let categories = parsed_val
        .get("categories")
        .and_then(|v| v.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|v| v.as_str().map(|s| s.to_string()))
                .collect()
        })
        .unwrap_or_default();

    let commands = parsed_val
        .get("contributes")
        .and_then(|c| c.get("commands"))
        .and_then(|v| v.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|item| {
                    let cid = item
                        .get("id")
                        .or_else(|| item.get("command"))
                        .and_then(|v| v.as_str())?;
                    let title = item
                        .get("title")
                        .and_then(|v| v.as_str())
                        .unwrap_or(cid);
                    Some(ExtensionCommandDecl {
                        id: cid.to_string(),
                        title: title.to_string(),
                    })
                })
                .collect()
        })
        .unwrap_or_default();

    let snippets_count = parsed_val
        .get("contributes")
        .and_then(|c| c.get("snippetsCount").or_else(|| c.get("snippets")))
        .map(|v| {
            v.as_u64()
                .map(|n| n as usize)
                .or_else(|| v.as_array().map(|a| a.len()))
                .unwrap_or(0)
        })
        .unwrap_or(0);

    let has_theme = parsed_val
        .get("contributes")
        .and_then(|c| c.get("hasTheme").or_else(|| c.get("themes")))
        .map(|v| {
            v.as_bool()
                .unwrap_or_else(|| v.as_array().map(|a| !a.is_empty()).unwrap_or(false))
        })
        .unwrap_or(false);

    Some(ExtensionRecord {
        enabled: !disabled.contains(&id),
        id,
        name,
        version,
        publisher,
        description,
        entry_file,
        install_path: normalize_path(dir),
        manifest_path: normalize_path(&chosen_manifest),
        entry_path: normalize_path(&entry_path),
        code,
        readme,
        categories,
        contributes: ExtensionContributes {
            commands,
            snippets_count,
            has_theme,
        },
    })
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub fn ext_list(app: AppHandle) -> Result<Vec<ExtensionRecord>, String> {
    let root = extensions_root(&app)?;
    let disabled = load_disabled_ids(&root);
    let mut list = Vec::new();
    let entries = fs::read_dir(&root).map_err(|e| format!("Failed reading extensions: {e}"))?;
    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_dir() {
            continue;
        }
        if let Some(rec) = read_extension_dir(&path, &disabled) {
            list.push(rec);
        }
    }
    list.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    Ok(list)
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub fn ext_install_bundle(
    app: AppHandle,
    manifest_json: String,
    code: String,
    readme: Option<String>,
) -> Result<ExtensionRecord, String> {
    let val: serde_json::Value =
        serde_json::from_str(&manifest_json).map_err(|e| format!("Invalid manifest JSON: {e}"))?;
    let id_raw = val
        .get("id")
        .and_then(|v| v.as_str())
        .ok_or_else(|| "Manifest missing required field 'id'".to_string())?;
    let safe_id = sanitize_ext_id(id_raw)?;
    let entry_file = val
        .get("main")
        .and_then(|v| v.as_str())
        .unwrap_or("index.js")
        .trim_start_matches("./");

    let root = extensions_root(&app)?;
    let ext_dir = root.join(&safe_id);
    fs::create_dir_all(&ext_dir).map_err(|e| e.to_string())?;

    let formatted_manifest =
        serde_json::to_string_pretty(&val).unwrap_or_else(|_| manifest_json.clone());
    fs::write(ext_dir.join("manifest.json"), formatted_manifest).map_err(|e| e.to_string())?;
    fs::write(ext_dir.join(entry_file), code).map_err(|e| e.to_string())?;
    if let Some(rd) = readme {
        if !rd.trim().is_empty() {
            fs::write(ext_dir.join("README.md"), rd).map_err(|e| e.to_string())?;
        }
    }

    let mut disabled = load_disabled_ids(&root);
    disabled.remove(&safe_id);
    save_disabled_ids(&root, &disabled)?;

    read_extension_dir(&ext_dir, &disabled)
        .ok_or_else(|| "Installed extension failed manifest validation".to_string())
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub fn ext_create_template(
    app: AppHandle,
    id: String,
    name: String,
    description: String,
    publisher: Option<String>,
) -> Result<ExtensionRecord, String> {
    let safe_id = sanitize_ext_id(&id)?;
    let clean_name = if name.trim().is_empty() {
        safe_id.clone()
    } else {
        name.trim().to_string()
    };
    let pub_name = publisher
        .as_deref()
        .map(|s| s.trim())
        .filter(|s| !s.is_empty())
        .unwrap_or("local-dev")
        .to_string();
    let desc = if description.trim().is_empty() {
        "Custom Velox IDE extension".to_string()
    } else {
        description.trim().to_string()
    };
    let cmd_id = format!("{safe_id}.hello");

    let manifest = serde_json::json!({
        "id": safe_id,
        "name": clean_name,
        "version": "1.0.0",
        "publisher": pub_name,
        "description": desc,
        "main": "index.js",
        "categories": ["Custom"],
        "contributes": {
            "commands": [
                {
                    "id": cmd_id,
                    "title": format!("{clean_name}: Run Action")
                }
            ]
        }
    });

    let code = format!(
        r#"// Velox IDE Extension: {clean_name}
// Full SDK documentation is available in Velox IDE -> Guides -> Extensions SDK.

async function activate(velox) {{
  // 1. Add a Status Bar indicator
  velox.window.setStatusBarItem(
    "{safe_id}-badge",
    "🧩 {clean_name}",
    "Click to run extension command",
    "{cmd_id}"
  );

  // 2. Register a command in Search Everywhere & Extensions panel
  velox.commands.registerCommand(
    "{cmd_id}",
    "{clean_name}: Run Action",
    async () => {{
      const doc = velox.editor.getActiveFile();
      if (!doc) {{
        velox.window.showInformationMessage("{clean_name}: Open a file first!");
        return;
      }}
      const lineCount = doc.content.split(/\r?\n/).length;
      velox.window.showInformationMessage(
        `{clean_name}: ${{doc.path.split('/').pop()}} (${{lineCount}} lines)`
      );
    }}
  );

  // 3. React cleanly to saving any file
  velox.events.onDidSaveDocument((doc) => {{
    // Example: log save event in console
    console.log("[{safe_id}] Saved:", doc.path);
  }});
}}
"#
    );

    let readme = format!(
        "# {clean_name}\n\n{desc}\n\n## Commands\n- `{cmd_id}` — Run sample extension action\n"
    );

    ext_install_bundle(app, manifest.to_string(), code, Some(readme))
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub fn ext_import_package(app: AppHandle, source_path: String) -> Result<ExtensionRecord, String> {
    let src = PathBuf::from(source_path.trim());
    if !src.exists() {
        return Err(format!("Path does not exist: {}", source_path.trim()));
    }

    let root = extensions_root(&app)?;
    let mut disabled = load_disabled_ids(&root);

    if src.is_dir() {
        let probe = read_extension_dir(&src, &disabled).ok_or_else(|| {
            "Selected folder must contain a valid manifest.json or package.json".to_string()
        })?;
        let dest = root.join(&probe.id);
        if dest.exists() {
            let _ = fs::remove_dir_all(&dest);
        }
        copy_dir_recursive(&src, &dest)?;
        disabled.remove(&probe.id);
        save_disabled_ids(&root, &disabled)?;
        return read_extension_dir(&dest, &disabled)
            .ok_or_else(|| "Imported extension failed to load".to_string());
    }

    // ZIP / .vsix / .vxext archive import
    let file = fs::File::open(&src).map_err(|e| format!("Failed opening archive: {e}"))?;
    let mut archive =
        zip::ZipArchive::new(file).map_err(|e| format!("Invalid .zip/.vsix package: {e}"))?;

    let tmp_dir = root.join(format!("_tmp_import_{}", std::process::id()));
    if tmp_dir.exists() {
        let _ = fs::remove_dir_all(&tmp_dir);
    }
    fs::create_dir_all(&tmp_dir).map_err(|e| e.to_string())?;

    for i in 0..archive.len() {
        let mut entry = archive.by_index(i).map_err(|e| e.to_string())?;
        let Some(rel) = entry.enclosed_name().map(|p| p.to_path_buf()) else {
            continue;
        };
        if entry.is_dir() {
            let _ = fs::create_dir_all(tmp_dir.join(&rel));
            continue;
        }
        let target = tmp_dir.join(&rel);
        if let Some(parent) = target.parent() {
            let _ = fs::create_dir_all(parent);
        }
        let mut buf = Vec::new();
        entry.read_to_end(&mut buf).map_err(|e| e.to_string())?;
        fs::write(&target, &buf).map_err(|e| e.to_string())?;
    }

    // VSIX wraps files under `extension/` subfolder
    let candidate_dir = if tmp_dir.join("extension").is_dir()
        && (tmp_dir.join("extension/manifest.json").is_file()
            || tmp_dir.join("extension/package.json").is_file())
    {
        tmp_dir.join("extension")
    } else {
        tmp_dir.clone()
    };

    let imported = match read_extension_dir(&candidate_dir, &disabled) {
        Some(rec) => rec,
        None => {
            let _ = fs::remove_dir_all(&tmp_dir);
            return Err("Archive does not contain manifest.json or package.json".to_string());
        }
    };

    let dest = root.join(&imported.id);
    if dest.exists() {
        let _ = fs::remove_dir_all(&dest);
    }
    copy_dir_recursive(&candidate_dir, &dest)?;
    let _ = fs::remove_dir_all(&tmp_dir);

    disabled.remove(&imported.id);
    save_disabled_ids(&root, &disabled)?;

    read_extension_dir(&dest, &disabled)
        .ok_or_else(|| "Imported package failed validation".to_string())
}

fn copy_dir_recursive(src: &Path, dst: &Path) -> Result<(), String> {
    fs::create_dir_all(dst).map_err(|e| e.to_string())?;
    for entry in fs::read_dir(src).map_err(|e| e.to_string())?.flatten() {
        let from = entry.path();
        let to = dst.join(entry.file_name());
        if from.is_dir() {
            copy_dir_recursive(&from, &to)?;
        } else {
            fs::copy(&from, &to).map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub fn ext_set_enabled(app: AppHandle, id: String, enabled: bool) -> Result<(), String> {
    let safe_id = sanitize_ext_id(&id)?;
    let root = extensions_root(&app)?;
    let mut disabled = load_disabled_ids(&root);
    if enabled {
        disabled.remove(&safe_id);
    } else {
        disabled.insert(safe_id);
    }
    save_disabled_ids(&root, &disabled)
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub fn ext_uninstall(app: AppHandle, id: String) -> Result<(), String> {
    let safe_id = sanitize_ext_id(&id)?;
    let root = extensions_root(&app)?;
    let target = root.join(&safe_id);
    if target.is_dir() {
        fs::remove_dir_all(&target).map_err(|e| format!("Failed uninstalling extension: {e}"))?;
    }
    let mut disabled = load_disabled_ids(&root);
    disabled.remove(&safe_id);
    save_disabled_ids(&root, &disabled)
}
