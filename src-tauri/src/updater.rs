use futures_util::StreamExt;
use serde::{Deserialize, Serialize};
use std::fs::{self, File};
use std::io::Write;
#[cfg(not(target_os = "android"))]
use std::process::Command;
use crate::rt::{AppHandle, Emitter, Manager, State};

use crate::proxy::{ProxyScope, ProxyState};

#[cfg(windows)]
use std::os::windows::process::CommandExt;

const GITHUB_RELEASES_LIST_URL: &str =
    "https://api.github.com/repos/kekih/velox-ide/releases?per_page=30";

#[derive(Deserialize)]
struct GitHubAsset {
    name: String,
    browser_download_url: String,
    size: u64,
}

#[derive(Deserialize)]
struct GitHubRelease {
    tag_name: String,
    name: Option<String>,
    body: Option<String>,
    html_url: String,
    published_at: Option<String>,
    #[serde(default)]
    draft: bool,
    #[serde(default)]
    prerelease: bool,
    assets: Vec<GitHubAsset>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateCheckResult {
    pub current_version: String,
    pub latest_version: String,
    pub update_available: bool,
    pub platform: String,
    pub channel: String,
    pub release_name: String,
    pub notes: String,
    pub html_url: String,
    pub published_at: String,
    pub asset_name: Option<String>,
    pub download_url: Option<String>,
    pub asset_size: Option<u64>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct UpdaterProgressEvent {
    downloaded: u64,
    total: u64,
    percent: f32,
    stage: String,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct AndroidUpdateReadyEvent {
    file_path: String,
    file_name: String,
    download_url: String,
}

fn clean_release_version(raw: &str) -> String {
    let mut s = raw.trim();
    for prefix in [
        "desktop-v",
        "desktop-",
        "mobile-v",
        "mobile-",
        "android-v",
        "android-",
        "pc-v",
        "pc-",
        "v",
        "V",
    ] {
        if let Some(rest) = s.strip_prefix(prefix) {
            s = rest;
            break;
        }
    }
    s.trim_start_matches(['v', 'V']).to_string()
}

fn parse_semver(raw: &str) -> (u64, u64, u64) {
    let clean = clean_release_version(raw);
    let core = clean.split(['-', '+']).next().unwrap_or(&clean);
    let mut parts = core.split('.');
    let major = parts.next().and_then(|p| p.parse::<u64>().ok()).unwrap_or(0);
    let minor = parts.next().and_then(|p| p.parse::<u64>().ok()).unwrap_or(0);
    let patch = parts.next().and_then(|p| p.parse::<u64>().ok()).unwrap_or(0);
    (major, minor, patch)
}

fn release_matches_channel(release: &GitHubRelease) -> bool {
    if release.draft || release.prerelease {
        return false;
    }
    let tag = release.tag_name.trim().to_ascii_lowercase();
    if cfg!(target_os = "android") {
        if tag.starts_with("desktop-") || tag.starts_with("pc-") {
            return false;
        }
        tag.starts_with("mobile-")
            || tag.starts_with("android-")
            || release
                .assets
                .iter()
                .any(|a| a.name.to_lowercase().ends_with(".apk"))
    } else {
        if tag.starts_with("mobile-") || tag.starts_with("android-") {
            return false;
        }
        tag.starts_with("desktop-")
            || tag.starts_with("pc-")
            || release.assets.iter().any(|a| {
                let n = a.name.to_lowercase();
                n.ends_with(".exe")
                    || n.ends_with(".msi")
                    || n.ends_with(".deb")
                    || n.ends_with(".appimage")
            })
    }
}

fn pick_best_asset(assets: &[GitHubAsset]) -> Option<&GitHubAsset> {
    if cfg!(target_os = "android") {
        assets
            .iter()
            .find(|a| a.name.to_lowercase().ends_with(".apk"))
    } else if cfg!(target_os = "windows") {
        assets
            .iter()
            .find(|a| a.name.to_lowercase().ends_with("-setup.exe"))
            .or_else(|| {
                assets
                    .iter()
                    .find(|a| a.name.to_lowercase().ends_with(".exe"))
            })
            .or_else(|| {
                assets
                    .iter()
                    .find(|a| a.name.to_lowercase().ends_with(".msi"))
            })
    } else if cfg!(target_os = "linux") {
        let is_appimage = std::env::var_os("APPIMAGE").is_some();
        if is_appimage {
            assets
                .iter()
                .find(|a| a.name.ends_with(".AppImage"))
                .or_else(|| assets.iter().find(|a| a.name.ends_with(".deb")))
        } else {
            assets
                .iter()
                .find(|a| a.name.ends_with(".deb"))
                .or_else(|| assets.iter().find(|a| a.name.ends_with(".AppImage")))
        }
    } else {
        assets.first()
    }
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub fn updater_current_version() -> String {
    env!("CARGO_PKG_VERSION").to_string()
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub async fn updater_check_github(
    proxy_state: State<'_, ProxyState>,
) -> Result<UpdateCheckResult, String> {
    let client = proxy_state.build_client(ProxyScope::Updater, std::time::Duration::from_secs(15))?;

    let resp = client
        .get(GITHUB_RELEASES_LIST_URL)
        .header("User-Agent", "Velox-IDE-Updater")
        .header("Accept", "application/vnd.github+json")
        .send()
        .await
        .map_err(|e| format!("GitHub request failed: {e}"))?;

    if !resp.status().is_success() {
        return Err(format!("GitHub API returned HTTP {}", resp.status()));
    }

    let releases: Vec<GitHubRelease> = resp
        .json()
        .await
        .map_err(|e| format!("Failed to parse GitHub releases JSON: {e}"))?;

    let current_version = env!("CARGO_PKG_VERSION").to_string();
    let release = releases
        .into_iter()
        .filter(|r| release_matches_channel(r))
        .max_by_key(|r| parse_semver(&r.tag_name))
        .ok_or_else(|| "No compatible GitHub release found for this platform channel".to_string())?;

    let latest_version = clean_release_version(&release.tag_name);
    let update_available = parse_semver(&latest_version) > parse_semver(&current_version);
    let chosen = pick_best_asset(&release.assets);

    let platform = if cfg!(target_os = "android") {
        "android"
    } else if cfg!(target_os = "windows") {
        "windows"
    } else {
        "linux"
    }
    .to_string();

    let channel = if cfg!(target_os = "android") {
        "mobile"
    } else {
        "desktop"
    }
    .to_string();

    Ok(UpdateCheckResult {
        current_version,
        latest_version,
        update_available,
        platform,
        channel,
        release_name: release
            .name
            .unwrap_or_else(|| format!("Velox IDE {}", release.tag_name)),
        notes: release.body.unwrap_or_default(),
        html_url: release.html_url,
        published_at: release.published_at.unwrap_or_default(),
        asset_name: chosen.map(|a| a.name.clone()),
        download_url: chosen.map(|a| a.browser_download_url.clone()),
        asset_size: chosen.map(|a| a.size),
    })
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub async fn updater_download_and_install(
    app: AppHandle,
    proxy_state: State<'_, ProxyState>,
    download_url: String,
    asset_name: String,
) -> Result<(), String> {
    let client = proxy_state.build_client(ProxyScope::Updater, std::time::Duration::from_secs(300))?;

    let _ = app.emit(
        "updater-progress",
        UpdaterProgressEvent {
            downloaded: 0,
            total: 0,
            percent: 0.0,
            stage: "Connecting to GitHub...".to_string(),
        },
    );

    let resp = client
        .get(&download_url)
        .header("User-Agent", "Velox-IDE-Updater")
        .send()
        .await
        .map_err(|e| format!("Download failed: {e}"))?;

    if !resp.status().is_success() {
        return Err(format!("Download failed with HTTP {}", resp.status()));
    }

    let total = resp.content_length().unwrap_or(0);
    let safe_name = asset_name
        .replace(['/', '\\', ':', '*', '?', '"', '<', '>', '|'], "_");
    let base_temp = app
        .path()
        .app_cache_dir()
        .unwrap_or_else(|_| std::env::temp_dir());
    let update_dir = base_temp.join("velox-ide-updates");
    fs::create_dir_all(&update_dir)
        .map_err(|e| format!("Failed creating temp update directory: {e}"))?;
    let installer_path = update_dir.join(&safe_name);

    let mut file = File::create(&installer_path)
        .map_err(|e| format!("Failed creating installer file: {e}"))?;

    let mut stream = resp.bytes_stream();
    let mut downloaded: u64 = 0;

    while let Some(chunk_res) = stream.next().await {
        let chunk = chunk_res.map_err(|e| format!("Download stream error: {e}"))?;
        file.write_all(&chunk)
            .map_err(|e| format!("Failed writing installer file: {e}"))?;
        downloaded += chunk.len() as u64;
        let percent = if total > 0 {
            ((downloaded as f64 / total as f64) * 100.0).min(100.0) as f32
        } else {
            0.0
        };
        let _ = app.emit(
            "updater-progress",
            UpdaterProgressEvent {
                downloaded,
                total,
                percent,
                stage: format!("Downloading {safe_name}..."),
            },
        );
    }

    drop(file);

    let _ = app.emit(
        "updater-progress",
        UpdaterProgressEvent {
            downloaded,
            total,
            percent: 100.0,
            stage: "Launching installer and restarting...".to_string(),
        },
    );

    #[cfg(target_os = "windows")]
    {
        let path_str = installer_path.to_string_lossy().to_string();
        let lower = path_str.to_lowercase();
        let launch_line = if lower.ends_with(".msi") {
            format!("start \"\" msiexec /i \"{path_str}\"")
        } else {
            format!("start \"\" \"{path_str}\"")
        };
        let bat_path = update_dir.join("apply-update.cmd");
        let bat_contents = format!(
            "@echo off\r\nping 127.0.0.1 -n 3 > nul\r\n{launch_line}\r\n"
        );
        fs::write(&bat_path, bat_contents.as_bytes())
            .map_err(|e| format!("Failed writing updater launcher script: {e}"))?;

        let mut cmd = Command::new("cmd");
        cmd.args(["/C", &bat_path.to_string_lossy().to_string()]);
        cmd.creation_flags(0x0800_0000);
        cmd.spawn()
            .map_err(|e| format!("Failed to launch Windows installer: {e}"))?;
        app.exit(0);
    }

    #[cfg(target_os = "linux")]
    {
        use std::os::unix::fs::PermissionsExt;
        if let Ok(meta) = fs::metadata(&installer_path) {
            let mut perms = meta.permissions();
            perms.set_mode(0o755);
            let _ = fs::set_permissions(&installer_path, perms);
        }

        if let Some(current_appimage) = std::env::var_os("APPIMAGE") {
            if safe_name.ends_with(".AppImage") {
                let target = std::path::PathBuf::from(current_appimage);
                let backup = target.with_extension("AppImage.bak");
                let _ = fs::remove_file(&backup);
                fs::rename(&target, &backup)
                    .map_err(|e| format!("Failed backing up AppImage: {e}"))?;
                if let Err(err) = fs::copy(&installer_path, &target) {
                    let _ = fs::rename(&backup, &target);
                    return Err(format!("Failed writing updated AppImage: {err}"));
                }
                if let Ok(meta) = fs::metadata(&target) {
                    let mut perms = meta.permissions();
                    perms.set_mode(0o755);
                    let _ = fs::set_permissions(&target, perms);
                }
                let _ = fs::remove_file(&backup);
                Command::new(&target)
                    .spawn()
                    .map_err(|e| format!("Failed relaunching AppImage: {e}"))?;
                app.exit(0);
                return Ok(());
            }
        }

        if safe_name.ends_with(".AppImage") {
            Command::new(&installer_path)
                .spawn()
                .map_err(|e| format!("Failed launching AppImage: {e}"))?;
            app.exit(0);
        } else {
            Command::new("xdg-open")
                .arg(&installer_path)
                .spawn()
                .map_err(|e| format!("Failed opening installer package: {e}"))?;
        }
    }

    #[cfg(target_os = "android")]
    {
        let file_path_str = installer_path.to_string_lossy().to_string();
        let _ = app.emit(
            "updater-android-ready",
            AndroidUpdateReadyEvent {
                file_path: file_path_str,
                file_name: safe_name,
                download_url,
            },
        );
        return Ok(());
    }

    #[cfg(not(any(target_os = "windows", target_os = "linux", target_os = "android")))]
    {
        let _ = installer_path;
        return Err("Auto-install is currently supported on Windows and Linux".to_string());
    }

    #[allow(unreachable_code)]
    Ok(())
}
