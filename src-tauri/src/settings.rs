use std::fs;
use std::path::PathBuf;
use crate::rt::{AppHandle, Manager};

fn settings_file_path(app: &AppHandle) -> Result<PathBuf, String> {
    #[cfg(target_os = "android")]
    {
        let dir = app
            .path()
            .app_data_dir()
            .map_err(|e| format!("Failed resolving Android app_data_dir: {e}"))?;
        return Ok(dir.join("settings.json"));
    }

    #[cfg(not(target_os = "android"))]
    {
        #[cfg(not(feature = "desktop"))]
        {
            if let Ok(dir) = app.path().app_data_dir() {
                return Ok(dir.join("settings.json"));
            }
        }
        if let Some(home) = std::env::var_os("USERPROFILE").or_else(|| std::env::var_os("HOME")) {
            return Ok(PathBuf::from(home).join(".velox-ide").join("settings.json"));
        }
        let dir = app
            .path()
            .app_data_dir()
            .map_err(|e| format!("Could not determine settings directory: {e}"))?;
        Ok(dir.join("settings.json"))
    }
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub fn get_settings_path(app: AppHandle) -> Result<String, String> {
    let path = settings_file_path(&app)?;
    Ok(path.to_string_lossy().replace('\\', "/"))
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub fn load_settings_json(app: AppHandle) -> Result<Option<String>, String> {
    let path = settings_file_path(&app)?;
    if !path.exists() {
        return Ok(None);
    }
    let content = fs::read_to_string(&path)
        .map_err(|e| format!("Failed to read settings file: {e}"))?;
    Ok(Some(content))
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub fn save_settings_json(app: AppHandle, json: String) -> Result<(), String> {
    let path = settings_file_path(&app)?;
    if let Some(parent) = path.parent() {
        if !parent.exists() {
            fs::create_dir_all(parent)
                .map_err(|e| format!("Failed to create settings directory: {e}"))?;
        }
    }
    fs::write(&path, json.as_bytes())
        .map_err(|e| format!("Failed to save settings file: {e}"))
}
