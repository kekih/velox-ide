use flate2::read::GzDecoder;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs::{self, File};
use std::io::{BufRead, BufReader, BufWriter, Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use crate::rt::{AppHandle, Emitter, Manager, State};

use crate::fs_ops::FileEntry;
use crate::proxy::{ProxyScope, ProxyState};

#[cfg(unix)]
use std::os::unix::fs::PermissionsExt;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct LinuxConfig {
    pub distro: String,          // "ubuntu" | "debian"
    pub dns_preset: String,      // "1.1.1.1" | "8.8.8.8" | "9.9.9.9" | "auto" | "custom"
    pub custom_dns: String,      // comma-separated DNS servers
    pub vpn_mode: String,        // "none" | "system_tun" | "dns_bypass" | "split_route"
    pub vpn_mtu: u16,            // e.g. 1280 or 1500
    pub vpn_allow_lan: bool,
    pub proxy_enabled: bool,
    pub proxy_url: String,
    pub sync_ide_proxy: bool,
    pub root_password: String,
    pub apt_mirror: String,
    pub mount_workspace: bool,
    pub mount_sdcard: bool,
    pub no_seccomp: bool,
    pub shell: String,
    pub hostname: String,
    pub startup_env: String,
}

impl Default for LinuxConfig {
    fn default() -> Self {
        Self {
            distro: "ubuntu".to_string(),
            dns_preset: "1.1.1.1".to_string(),
            custom_dns: "1.1.1.1, 8.8.8.8".to_string(),
            vpn_mode: "system_tun".to_string(),
            vpn_mtu: 1280,
            vpn_allow_lan: true,
            proxy_enabled: false,
            proxy_url: String::new(),
            sync_ide_proxy: true,
            root_password: String::new(),
            apt_mirror: String::new(),
            mount_workspace: true,
            mount_sdcard: true,
            no_seccomp: true,
            shell: "/bin/bash".to_string(),
            hostname: "velox-linux".to_string(),
            startup_env: String::new(),
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LinuxStatus {
    pub supported: bool,
    pub active_distro: String,
    pub ubuntu_installed: bool,
    pub debian_installed: bool,
    pub ubuntu_size_mb: f64,
    pub debian_size_mb: f64,
    pub rootfs_path: String,
    pub proot_path: Option<String>,
    pub loader_path: Option<String>,
    pub proot_ready: bool,
    pub config: LinuxConfig,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LinuxInstallProgressEvent {
    pub distro: String,
    pub stage: String,
    pub percent: u8,
    pub message: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LinuxExecOutputEvent {
    pub run_id: String,
    pub stream: String, // "stdout" | "stderr" | "status"
    pub text: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LinuxExecResult {
    pub run_id: String,
    pub exit_code: i32,
    pub stdout: String,
    pub stderr: String,
    pub background: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LinuxRunningTask {
    pub run_id: String,
    pub distro: String,
    pub command: String,
    pub started_at_sec: u64,
    pub detected_port: Option<u16>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LinuxToolInfo {
    pub name: String,
    pub installed: bool,
    pub version: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LinuxDiagnostics {
    pub distro: String,
    pub proot_ready: bool,
    pub rootfs_ready: bool,
    pub kernel_uname: String,
    pub dns_ok: bool,
    pub internet_ok: bool,
    pub internet_message: String,
    pub proxy_active: Option<String>,
    pub disk_used_mb: f64,
    pub tools: Vec<LinuxToolInfo>,
}

pub struct LinuxState {
    config: Mutex<LinuxConfig>,
    running_children: Arc<Mutex<HashMap<String, Arc<Mutex<Option<Child>>>>>>,
    running_tasks: Arc<Mutex<HashMap<String, LinuxRunningTask>>>,
    installing: AtomicBool,
}

impl LinuxState {
    pub fn new() -> Self {
        Self {
            config: Mutex::new(LinuxConfig::default()),
            running_children: Arc::new(Mutex::new(HashMap::new())),
            running_tasks: Arc::new(Mutex::new(HashMap::new())),
            installing: AtomicBool::new(false),
        }
    }

    pub fn get_config_loaded(&self, app: &AppHandle) -> LinuxConfig {
        let mut guard = self.config.lock().unwrap_or_else(|e| e.into_inner());
        if let Ok(path) = config_file_path(app) {
            if path.exists() {
                if let Ok(raw) = fs::read_to_string(&path) {
                    if let Ok(parsed) = serde_json::from_str::<LinuxConfig>(&raw) {
                        *guard = parsed;
                    }
                }
            }
        }
        guard.clone()
    }
}

fn now_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

fn detect_port_in_command(command: &str) -> Option<u16> {
    for tok in command.split([' ', ':', '=', '\t', '"', '\'']) {
        if let Ok(p) = tok.trim().parse::<u16>() {
            if p >= 1024 {
                return Some(p);
            }
        }
    }
    None
}

fn clean_distro_name(raw: &str) -> Result<String, String> {
    match raw.trim().to_lowercase().as_str() {
        "ubuntu" => Ok("ubuntu".to_string()),
        "debian" => Ok("debian".to_string()),
        other => Err(format!(
            "Unsupported Linux distribution '{other}'. Choose 'ubuntu' or 'debian'."
        )),
    }
}

fn linux_base_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let base = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Failed resolving app data dir: {e}"))?;
    Ok(base.join("linux"))
}

fn config_file_path(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(linux_base_dir(app)?.join("linux_config.json"))
}

pub(crate) fn distro_rootfs_dir(app: &AppHandle, distro: &str) -> Result<PathBuf, String> {
    Ok(linux_base_dir(app)?.join(distro).join("rootfs"))
}

pub(crate) fn is_rootfs_installed(rootfs: &Path) -> bool {
    rootfs.join("bin").exists() && (rootfs.join("etc").exists() || rootfs.join("usr").exists())
}

fn compute_dir_size_mb(path: &Path) -> f64 {
    if !path.exists() {
        return 0.0;
    }
    let mut total_bytes: u64 = 0;
    let mut stack = vec![path.to_path_buf()];
    let mut visited = 0usize;
    while let Some(dir) = stack.pop() {
        visited += 1;
        if visited > 60_000 {
            break;
        }
        if let Ok(entries) = fs::read_dir(&dir) {
            for entry in entries.flatten() {
                let p = entry.path();
                if let Ok(meta) = fs::symlink_metadata(&p) {
                    if meta.is_file() {
                        total_bytes += meta.len();
                    } else if meta.file_type().is_dir() {
                        stack.push(p);
                    }
                }
            }
        }
    }
    (total_bytes as f64) / (1024.0 * 1024.0)
}

pub(crate) fn resolve_proot_binaries(app: &AppHandle) -> (Option<String>, Option<String>) {
    let mut candidate_dirs: Vec<PathBuf> = Vec::new();
    if let Ok(data_dir) = app.path().app_data_dir() {
        for marker_name in ["velox_native_lib_dir.txt", "files/velox_native_lib_dir.txt"] {
            let marker = data_dir.join(marker_name);
            if let Ok(txt) = fs::read_to_string(&marker) {
                let p = PathBuf::from(txt.trim());
                if p.exists() {
                    candidate_dirs.push(p);
                }
            }
        }
        candidate_dirs.push(data_dir.join("linux").join("bin"));
    }

    let mut proot_found: Option<String> = None;
    let mut loader_found: Option<String> = None;

    for dir in candidate_dirs {
        for name in ["libproot.so", "proot"] {
            let p = dir.join(name);
            if p.exists() && proot_found.is_none() {
                proot_found = Some(p.to_string_lossy().replace('\\', "/"));
            }
        }
        for name in ["libproot-loader.so", "loader"] {
            let p = dir.join(name);
            if p.exists() && loader_found.is_none() {
                loader_found = Some(p.to_string_lossy().replace('\\', "/"));
            }
        }
    }

    (proot_found, loader_found)
}

fn build_status(app: &AppHandle, cfg: LinuxConfig) -> LinuxStatus {
    let active = if cfg.distro == "debian" {
        "debian".to_string()
    } else {
        "ubuntu".to_string()
    };
    let ubuntu_dir = distro_rootfs_dir(app, "ubuntu").unwrap_or_default();
    let debian_dir = distro_rootfs_dir(app, "debian").unwrap_or_default();
    let ubuntu_installed = is_rootfs_installed(&ubuntu_dir);
    let debian_installed = is_rootfs_installed(&debian_dir);
    let active_dir = if active == "debian" {
        &debian_dir
    } else {
        &ubuntu_dir
    };
    let (proot_path, loader_path) = resolve_proot_binaries(app);
    let proot_ready = proot_path.is_some();

    LinuxStatus {
        supported: linux_is_supported(),
        active_distro: active,
        ubuntu_installed,
        debian_installed,
        ubuntu_size_mb: if ubuntu_installed {
            (compute_dir_size_mb(&ubuntu_dir) * 10.0).round() / 10.0
        } else {
            0.0
        },
        debian_size_mb: if debian_installed {
            (compute_dir_size_mb(&debian_dir) * 10.0).round() / 10.0
        } else {
            0.0
        },
        rootfs_path: active_dir.to_string_lossy().replace('\\', "/"),
        proot_path,
        loader_path,
        proot_ready,
        config: cfg,
    }
}

fn effective_proxy_url(cfg: &LinuxConfig, proxy_state: &ProxyState) -> Option<String> {
    if cfg.sync_ide_proxy {
        let ide_cfg = proxy_state.get_config();
        if ide_cfg.enabled && !ide_cfg.host.trim().is_empty() && ide_cfg.port > 0 {
            let host = ide_cfg.host.trim();
            let proto = match ide_cfg.protocol.trim().to_lowercase().as_str() {
                "http" => "http",
                "https" => "https",
                "socks5" => "socks5",
                _ => "socks5h",
            };
            let clean_host = host
                .trim_start_matches("http://")
                .trim_start_matches("https://")
                .trim_start_matches("socks5://")
                .trim_start_matches("socks5h://");
            let u = ide_cfg.username.trim();
            let p = ide_cfg.password.as_str();
            let auth = if !u.is_empty() && !p.is_empty() {
                format!("{u}:{p}@")
            } else if !u.is_empty() {
                format!("{u}@")
            } else {
                String::new()
            };
            return Some(format!("{proto}://{auth}{clean_host}:{}", ide_cfg.port));
        }
    }
    if cfg.proxy_enabled && !cfg.proxy_url.trim().is_empty() {
        return Some(cfg.proxy_url.trim().to_string());
    }
    None
}

fn apply_rootfs_config(
    rootfs: &Path,
    distro: &str,
    cfg: &LinuxConfig,
    proxy_state: &ProxyState,
) -> Result<(), String> {
    if !rootfs.exists() {
        return Ok(());
    }
    for rel in [
        "etc",
        "etc/apt",
        "etc/apt/apt.conf.d",
        "etc/profile.d",
        "root",
        "home",
        "run",
        "tmp",
        "var/tmp",
        "var/log",
        "var/cache/apt/archives/partial",
        "var/lib/apt/lists/partial",
        "workspace",
        "sdcard",
        "dev",
        "proc",
        "sys",
    ] {
        let _ = fs::create_dir_all(rootfs.join(rel));
    }

    // DNS / VPN resolv.conf
    let dns_servers: Vec<String> = match cfg.dns_preset.as_str() {
        "8.8.8.8" => vec!["8.8.8.8".into(), "8.8.4.4".into()],
        "9.9.9.9" => vec!["9.9.9.9".into(), "149.112.112.112".into()],
        "custom" => cfg
            .custom_dns
            .split([',', ';', ' ', '\n'])
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .collect(),
        _ => vec!["1.1.1.1".into(), "1.0.0.1".into(), "8.8.8.8".into()],
    };
    let mut resolv = String::from("# Generated by Velox IDE Linux Subsystem\n");
    for d in &dns_servers {
        resolv.push_str(&format!("nameserver {d}\n"));
    }
    if dns_servers.is_empty() {
        resolv.push_str("nameserver 1.1.1.1\nnameserver 8.8.8.8\n");
    }
    if cfg.vpn_mode != "none" {
        resolv.push_str("options attempts:3 timeout:2 single-request-reopen\n");
    }
    let _ = fs::write(rootfs.join("etc/resolv.conf"), resolv);

    // Hostname & hosts
    let hostname = if cfg.hostname.trim().is_empty() {
        "velox-linux"
    } else {
        cfg.hostname.trim()
    };
    let _ = fs::write(rootfs.join("etc/hostname"), format!("{hostname}\n"));
    let _ = fs::write(
        rootfs.join("etc/hosts"),
        format!("127.0.0.1 localhost {hostname}\n::1 localhost ip6-localhost ip6-loopback\n"),
    );

    // Passwd / group / Android AID_INET socket permissions for PRoot fake-root
    let etc_passwd = rootfs.join("etc/passwd");
    if let Ok(mut p_txt) = fs::read_to_string(&etc_passwd) {
        let mut changed = false;
        if !p_txt.contains("_apt:") {
            p_txt.push_str("\n_apt:x:100:65534::/nonexistent:/usr/sbin/nologin\n");
            changed = true;
        }
        if !p_txt.contains("root:") {
            p_txt.insert_str(0, "root:x:0:0:root:/root:/bin/bash\n");
            changed = true;
        }
        if changed {
            let _ = fs::write(&etc_passwd, p_txt);
        }
    }
    let etc_group = rootfs.join("etc/group");
    if let Ok(mut g_txt) = fs::read_to_string(&etc_group) {
        let mut changed = false;
        for line in [
            "root:x:0:",
            "_apt:x:100:",
            "nogroup:x:65534:",
            "aid_inet:x:3003:root,_apt",
            "aid_net_raw:x:3004:root",
            "aid_everybody:x:9997:root",
        ] {
            let key = line.split(':').next().unwrap_or("");
            if !key.is_empty() && !g_txt.contains(&format!("{key}:")) {
                if !g_txt.ends_with('\n') {
                    g_txt.push('\n');
                }
                g_txt.push_str(line);
                g_txt.push('\n');
                changed = true;
            }
        }
        if changed {
            let _ = fs::write(&etc_group, g_txt);
        }
    }

    // APT sandbox + retry + noninteractive settings for Android unrooted PRoot
    let _ = fs::write(
        rootfs.join("etc/apt/apt.conf.d/99velox-proot"),
        "APT::Sandbox::User \"root\";\nAcquire::Retries \"3\";\nDpkg::Options {\n   \"--force-confdef\";\n   \"--force-confold\";\n}\n",
    );

    // Proxy environment + APT proxy + LAN bypass
    let proxy = effective_proxy_url(cfg, proxy_state);
    let apt_proxy_path = rootfs.join("etc/apt/apt.conf.d/99velox-proxy");
    let no_proxy = if cfg.vpn_allow_lan {
        "localhost,127.0.0.1,::1,10.0.0.0/8,172.16.0.0/12,192.168.0.0/16"
    } else {
        "localhost,127.0.0.1,::1"
    };
    let mut env_script = String::from(
        "#!/bin/sh\nexport HOME=/root\nexport TERM=xterm-256color\nexport LANG=C.UTF-8\nexport DEBIAN_FRONTEND=noninteractive\nexport TMPDIR=/tmp\n",
    );
    env_script.push_str(&format!(
        "export VELOX_DISTRO={distro}\nexport VELOX_VPN_MODE={}\nexport VELOX_VPN_MTU={}\n",
        cfg.vpn_mode, cfg.vpn_mtu
    ));
    if let Some(ref p_url) = proxy {
        env_script.push_str(&format!(
            "export http_proxy=\"{p_url}\"\nexport https_proxy=\"{p_url}\"\nexport all_proxy=\"{p_url}\"\nexport HTTP_PROXY=\"{p_url}\"\nexport HTTPS_PROXY=\"{p_url}\"\nexport ALL_PROXY=\"{p_url}\"\nexport NO_PROXY=\"{no_proxy}\"\nexport no_proxy=\"{no_proxy}\"\n"
        ));
        if p_url.starts_with("http://") || p_url.starts_with("https://") {
            let _ = fs::write(
                &apt_proxy_path,
                format!("Acquire::http::Proxy \"{p_url}\";\nAcquire::https::Proxy \"{p_url}\";\n"),
            );
        } else {
            let _ = fs::write(
                &apt_proxy_path,
                format!("Acquire::socks5h::Proxy \"{p_url}\";\nAcquire::socks::Proxy \"{p_url}\";\n"),
            );
        }
    } else {
        let _ = fs::remove_file(&apt_proxy_path);
    }

    for line in cfg.startup_env.lines() {
        let t = line.trim();
        if !t.is_empty() && !t.starts_with('#') && t.contains('=') {
            env_script.push_str(&format!("export {t}\n"));
        }
    }

    let _ = fs::write(rootfs.join("root/.velox_env.sh"), &env_script);
    let _ = fs::write(rootfs.join("etc/profile.d/velox_proxy.sh"), &env_script);

    // Friendly interactive bashrc
    let bashrc_path = rootfs.join("root/.bashrc");
    let bashrc_marker = "# velox-linux-env";
    let existing_rc = fs::read_to_string(&bashrc_path).unwrap_or_default();
    if !existing_rc.contains(bashrc_marker) {
        let mut next_rc = existing_rc;
        if !next_rc.is_empty() && !next_rc.ends_with('\n') {
            next_rc.push('\n');
        }
        next_rc.push_str(&format!(
            "{bashrc_marker}\n\
             [ -f /root/.velox_env.sh ] && . /root/.velox_env.sh\n\
             export PS1='\\[\\e[1;32m\\]{distro}\\[\\e[0m\\]:\\[\\e[1;34m\\]\\w\\[\\e[0m\\]# '\n\
             alias ll='ls -alF'\n"
        ));
        let _ = fs::write(&bashrc_path, next_rc);
    }

    // Optional APT mirror override
    if !cfg.apt_mirror.trim().is_empty() {
        let mirror = cfg.apt_mirror.trim().trim_end_matches('/');
        if distro == "ubuntu" {
            let list = format!(
                "deb {mirror} noble main universe restricted multiverse\n\
                 deb {mirror} noble-updates main universe restricted multiverse\n\
                 deb {mirror} noble-security main universe restricted multiverse\n"
            );
            let _ = fs::write(rootfs.join("etc/apt/sources.list"), list);
        } else {
            let list = format!(
                "deb {mirror} bookworm main contrib non-free non-free-firmware\n\
                 deb {mirror} bookworm-updates main contrib non-free non-free-firmware\n\
                 deb {mirror} bookworm-security main contrib non-free non-free-firmware\n"
            );
            let _ = fs::write(rootfs.join("etc/apt/sources.list"), list);
        }
    }

    // Store root password pending script if provided
    if !cfg.root_password.is_empty() {
        let escaped = cfg.root_password.replace('\'', "'\\''");
        let pw_script = format!("echo 'root:{escaped}' | chpasswd 2>/dev/null || true\n");
        let _ = fs::write(rootfs.join("root/.velox_pw_apply.sh"), pw_script);
    }

    Ok(())
}

fn emit_install_progress(app: &AppHandle, distro: &str, stage: &str, percent: u8, message: &str) {
    let _ = app.emit(
        "linux-install-progress",
        LinuxInstallProgressEvent {
            distro: distro.to_string(),
            stage: stage.to_string(),
            percent,
            message: message.to_string(),
        },
    );
}

async fn resolve_rootfs_candidates(
    client: &reqwest::Client,
    distro: &str,
    custom_url: Option<String>,
) -> Result<Vec<(String, bool)>, String> {
    if let Some(u) = custom_url {
        let t = u.trim().to_string();
        if !t.is_empty() {
            let is_xz = t.ends_with(".xz");
            return Ok(vec![(t, is_xz)]);
        }
    }

    let mut candidates: Vec<(String, bool)> = Vec::new();

    if distro == "ubuntu" {
        let release_index_url = "https://cdimage.ubuntu.com/ubuntu-base/releases/24.04/release/";
        if let Ok(resp) = client.get(release_index_url).send().await {
            if resp.status().is_success() {
                if let Ok(html) = resp.text().await {
                    let mut best: Option<String> = None;
                    for token in html.split('"') {
                        if token.starts_with("ubuntu-base-24.04")
                            && token.ends_with("-base-arm64.tar.gz")
                        {
                            best = Some(token.to_string());
                        }
                    }
                    if let Some(filename) = best {
                        candidates.push((format!("{release_index_url}{filename}"), false));
                    }
                }
            }
        }
    }

    // Resolve via Linux Containers index-user (official builds for Debian 12 / Ubuntu 24.04 ARM64)
    if let Ok(meta_resp) = client
        .get("https://images.linuxcontainers.org/meta/1.0/index-user")
        .send()
        .await
    {
        if meta_resp.status().is_success() {
            if let Ok(meta_body) = meta_resp.text().await {
                let prefixes: &[&str] = if distro == "debian" {
                    &["debian;bookworm;arm64;default;", "debian;trixie;arm64;default;"]
                } else {
                    &["ubuntu;noble;arm64;default;", "ubuntu;jammy;arm64;default;"]
                };
                for prefix in prefixes {
                    let mut matched_path: Option<String> = None;
                    for line in meta_body.lines() {
                        if line.starts_with(prefix) {
                            let parts: Vec<&str> = line.split(';').collect();
                            if let Some(rel) = parts.last() {
                                let clean = rel.trim();
                                if !clean.is_empty() {
                                    matched_path = Some(clean.to_string());
                                }
                            }
                        }
                    }
                    if let Some(rel_path) = matched_path {
                        let rel_slash = if rel_path.ends_with('/') {
                            rel_path
                        } else {
                            format!("{rel_path}/")
                        };
                        candidates.push((
                            format!("https://images.linuxcontainers.org{rel_slash}rootfs.tar.xz"),
                            true,
                        ));
                    }
                }
            }
        }
    }

    if candidates.is_empty() {
        return Err(format!(
            "Could not resolve ARM64 rootfs mirror for '{distro}'. Check internet or IDE Proxy settings."
        ));
    }
    Ok(candidates)
}

fn safe_join_rootfs(rootfs: &Path, entry_path: &Path) -> Option<PathBuf> {
    let mut out = rootfs.to_path_buf();
    for comp in entry_path.components() {
        match comp {
            std::path::Component::Normal(p) => out.push(p),
            std::path::Component::CurDir => {}
            std::path::Component::RootDir | std::path::Component::Prefix(_) => {}
            std::path::Component::ParentDir => return None,
        }
    }
    Some(out)
}

fn unpack_tar_reader<R: Read>(reader: R, rootfs: &Path) -> Result<usize, String> {
    let mut archive = tar::Archive::new(reader);
    let mut count = 0usize;
    let mut hardlinks: Vec<(PathBuf, PathBuf)> = Vec::new();

    let entries = archive
        .entries()
        .map_err(|e| format!("Failed reading tarball entries: {e}"))?;

    for entry_res in entries {
        let mut entry = match entry_res {
            Ok(e) => e,
            Err(_) => continue,
        };
        let entry_type = entry.header().entry_type();
        // Unrooted Android cannot create special block/char device nodes
        if matches!(
            entry_type,
            tar::EntryType::Char | tar::EntryType::Block | tar::EntryType::Fifo
        ) {
            continue;
        }
        let rel_path = match entry.path() {
            Ok(p) => p.into_owned(),
            Err(_) => continue,
        };
        let Some(dest) = safe_join_rootfs(rootfs, &rel_path) else {
            continue;
        };
        if dest == rootfs {
            continue;
        }

        if entry_type == tar::EntryType::Directory {
            let _ = fs::create_dir_all(&dest);
            #[cfg(unix)]
            if let Ok(mode) = entry.header().mode() {
                let _ = fs::set_permissions(&dest, fs::Permissions::from_mode(mode | 0o700));
            }
            count += 1;
            continue;
        }

        if let Some(parent) = dest.parent() {
            let _ = fs::create_dir_all(parent);
        }

        if entry_type == tar::EntryType::Symlink {
            if let Ok(Some(link_target)) = entry.link_name() {
                let _ = fs::remove_file(&dest);
                #[cfg(unix)]
                {
                    let _ = std::os::unix::fs::symlink(link_target.as_ref(), &dest);
                }
                #[cfg(not(unix))]
                {
                    let _ = link_target;
                }
                count += 1;
            }
            continue;
        }

        if entry_type == tar::EntryType::Link {
            if let Ok(Some(link_target)) = entry.link_name() {
                if let Some(target_abs) = safe_join_rootfs(rootfs, link_target.as_ref()) {
                    hardlinks.push((target_abs, dest));
                    count += 1;
                }
            }
            continue;
        }

        if entry_type == tar::EntryType::Regular || entry_type == tar::EntryType::Continuous {
            let _ = fs::remove_file(&dest);
            if let Ok(mut out_file) = File::create(&dest) {
                let _ = std::io::copy(&mut entry, &mut out_file);
                #[cfg(unix)]
                if let Ok(mode) = entry.header().mode() {
                    let _ = fs::set_permissions(&dest, fs::Permissions::from_mode(mode));
                }
                count += 1;
            }
        }
    }

    for (src, dst) in hardlinks {
        if src.exists() {
            let _ = fs::remove_file(&dst);
            if fs::hard_link(&src, &dst).is_err() {
                let _ = fs::copy(&src, &dst);
            }
        }
    }

    Ok(count)
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub fn linux_is_supported() -> bool {
    cfg!(target_os = "android")
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub fn linux_status(app: AppHandle, state: State<'_, LinuxState>) -> Result<LinuxStatus, String> {
    let cfg = state.get_config_loaded(&app);
    Ok(build_status(&app, cfg))
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub async fn linux_install(
    app: AppHandle,
    state: State<'_, LinuxState>,
    proxy_state: State<'_, ProxyState>,
    distro: String,
    custom_url: Option<String>,
) -> Result<LinuxStatus, String> {
    let clean_distro = clean_distro_name(&distro)?;
    if state
        .installing
        .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
        .is_err()
    {
        return Err("Another Linux installation is already in progress".to_string());
    }

    let install_res = async {
        let base_dir = linux_base_dir(&app)?;
        let tmp_dir = base_dir.join("tmp");
        let rootfs = distro_rootfs_dir(&app, &clean_distro)?;
        fs::create_dir_all(&tmp_dir).map_err(|e| format!("Failed creating tmp dir: {e}"))?;

        emit_install_progress(
            &app,
            &clean_distro,
            "resolve",
            5,
            &format!("Resolving official ARM64 rootfs mirrors for {clean_distro}..."),
        );

        let client = proxy_state.build_client(ProxyScope::Always, Duration::from_secs(600))?;
        let candidates = resolve_rootfs_candidates(&client, &clean_distro, custom_url).await?;

        let mut downloaded_archive: Option<(PathBuf, bool)> = None;
        let mut last_dl_err = String::new();

        for (idx, (url, is_xz)) in candidates.iter().enumerate() {
            emit_install_progress(
                &app,
                &clean_distro,
                "download",
                10,
                &format!("Downloading mirror {}/{}: {url}", idx + 1, candidates.len()),
            );

            let archive_ext = if *is_xz { "tar.xz" } else { "tar.gz" };
            let archive_path = tmp_dir.join(format!("{clean_distro}-rootfs.{archive_ext}"));
            let _ = fs::remove_file(&archive_path);

            let resp = match client
                .get(url)
                .header("User-Agent", "VeloxIDE/0.8 (LinuxSubsystem)")
                .send()
                .await
            {
                Ok(r) if r.status().is_success() => r,
                Ok(r) => {
                    last_dl_err = format!("HTTP {} from {url}", r.status());
                    continue;
                }
                Err(e) => {
                    last_dl_err = format!("Download error from {url}: {e}");
                    continue;
                }
            };

            let total_len = resp.content_length().unwrap_or(0);
            let mut downloaded: u64 = 0;
            let mut stream = resp.bytes_stream();
            let mut file = BufWriter::new(
                File::create(&archive_path)
                    .map_err(|e| format!("Failed creating archive file: {e}"))?,
            );

            use futures_util::StreamExt;
            let mut last_pct = 10u8;
            let mut stream_failed = false;
            while let Some(chunk_res) = stream.next().await {
                match chunk_res {
                    Ok(chunk) => {
                        if let Err(e) = file.write_all(&chunk) {
                            last_dl_err = format!("Write error: {e}");
                            stream_failed = true;
                            break;
                        }
                        downloaded += chunk.len() as u64;
                        if total_len > 0 {
                            let pct = 10 + ((downloaded * 50) / total_len) as u8;
                            if pct >= last_pct + 4 {
                                last_pct = pct;
                                let mb = (downloaded as f64) / (1024.0 * 1024.0);
                                let total_mb = (total_len as f64) / (1024.0 * 1024.0);
                                emit_install_progress(
                                    &app,
                                    &clean_distro,
                                    "download",
                                    pct.min(60),
                                    &format!("Downloaded {mb:.1} / {total_mb:.1} MB..."),
                                );
                            }
                        }
                    }
                    Err(e) => {
                        last_dl_err = format!("Stream error from {url}: {e}");
                        stream_failed = true;
                        break;
                    }
                }
            }
            if !stream_failed && file.flush().is_ok() && downloaded > 1_000_000 {
                downloaded_archive = Some((archive_path, *is_xz));
                break;
            }
        }

        let (archive_path, is_xz) = downloaded_archive.ok_or_else(|| {
            if last_dl_err.is_empty() {
                "Failed downloading rootfs archive".to_string()
            } else {
                last_dl_err
            }
        })?;

        emit_install_progress(
            &app,
            &clean_distro,
            "extract",
            64,
            "Extracting rootfs filesystem (may take 30-90s)...",
        );

        if rootfs.exists() {
            let _ = fs::remove_dir_all(&rootfs);
        }
        fs::create_dir_all(&rootfs).map_err(|e| format!("Failed creating rootfs dir: {e}"))?;

        let rootfs_clone = rootfs.clone();
        let archive_clone = archive_path.clone();
        let tmp_tar_path = tmp_dir.join(format!("{clean_distro}-rootfs.tar"));
        let tmp_tar_clone = tmp_tar_path.clone();

        let extracted_files = crate::rt::async_runtime::spawn_blocking(move || -> Result<usize, String> {
            let count = if is_xz {
                {
                    let in_f = File::open(&archive_clone)
                        .map_err(|e| format!("Failed opening .tar.xz: {e}"))?;
                    let mut buf_in = BufReader::with_capacity(64 * 1024, in_f);
                    let out_f = File::create(&tmp_tar_clone)
                        .map_err(|e| format!("Failed creating temp .tar: {e}"))?;
                    let mut buf_out = BufWriter::with_capacity(64 * 1024, out_f);
                    lzma_rs::xz_decompress(&mut buf_in, &mut buf_out)
                        .map_err(|e| format!("XZ decompression failed: {e}"))?;
                    buf_out
                        .flush()
                        .map_err(|e| format!("Temp .tar flush failed: {e}"))?;
                }
                let tar_f = File::open(&tmp_tar_clone)
                    .map_err(|e| format!("Failed opening decompressed .tar: {e}"))?;
                unpack_tar_reader(BufReader::with_capacity(64 * 1024, tar_f), &rootfs_clone)?
            } else {
                let gz_f = File::open(&archive_clone)
                    .map_err(|e| format!("Failed opening .tar.gz: {e}"))?;
                let gz = GzDecoder::new(BufReader::with_capacity(64 * 1024, gz_f));
                unpack_tar_reader(gz, &rootfs_clone)?
            };
            let _ = fs::remove_file(&archive_clone);
            let _ = fs::remove_file(&tmp_tar_clone);
            Ok(count)
        })
        .await
        .map_err(|e| format!("Extract task error: {e}"))??;

        emit_install_progress(
            &app,
            &clean_distro,
            "configure",
            92,
            &format!("Configured {extracted_files} entries. Applying network, DNS, proxy & bash setup..."),
        );

        let mut cfg = state.get_config_loaded(&app);
        cfg.distro = clean_distro.clone();
        save_config_inner(&app, &state, &proxy_state, &cfg)?;

        emit_install_progress(
            &app,
            &clean_distro,
            "done",
            100,
            &format!("{clean_distro} container is ready!"),
        );

        Ok(build_status(&app, cfg))
    }
    .await;

    state.installing.store(false, Ordering::SeqCst);
    install_res
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub fn linux_remove(
    app: AppHandle,
    state: State<'_, LinuxState>,
    distro: String,
) -> Result<LinuxStatus, String> {
    let clean = clean_distro_name(&distro)?;
    let dir = linux_base_dir(&app)?.join(&clean);
    if dir.exists() {
        fs::remove_dir_all(&dir).map_err(|e| format!("Failed removing {clean}: {e}"))?;
    }
    let cfg = state.get_config_loaded(&app);
    Ok(build_status(&app, cfg))
}

fn save_config_inner(
    app: &AppHandle,
    state: &LinuxState,
    proxy_state: &ProxyState,
    cfg: &LinuxConfig,
) -> Result<(), String> {
    let base = linux_base_dir(app)?;
    fs::create_dir_all(&base).map_err(|e| format!("Failed creating linux dir: {e}"))?;
    let path = config_file_path(app)?;
    let json = serde_json::to_string_pretty(cfg)
        .map_err(|e| format!("Failed serializing Linux config: {e}"))?;
    fs::write(&path, json).map_err(|e| format!("Failed saving Linux config: {e}"))?;

    {
        let mut guard = state.config.lock().unwrap_or_else(|e| e.into_inner());
        *guard = cfg.clone();
    }

    for distro in ["ubuntu", "debian"] {
        if let Ok(rootfs) = distro_rootfs_dir(app, distro) {
            if is_rootfs_installed(&rootfs) {
                apply_rootfs_config(&rootfs, distro, cfg, proxy_state)?;
            }
        }
    }
    Ok(())
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub async fn linux_save_config(
    app: AppHandle,
    state: State<'_, LinuxState>,
    proxy_state: State<'_, ProxyState>,
    config: LinuxConfig,
) -> Result<LinuxStatus, String> {
    let mut cfg = config;
    cfg.distro = clean_distro_name(&cfg.distro).unwrap_or_else(|_| "ubuntu".to_string());
    save_config_inner(&app, &state, &proxy_state, &cfg)?;

    if !cfg.root_password.is_empty() {
        if let Ok(rootfs) = distro_rootfs_dir(&app, &cfg.distro) {
            let (proot_opt, loader_opt) = resolve_proot_binaries(&app);
            if is_rootfs_installed(&rootfs) && proot_opt.is_some() {
                let escaped = cfg.root_password.replace('\'', "'\\''");
                let _ = run_proot_command_sync(
                    &app,
                    &state,
                    &proxy_state,
                    &format!("echo 'root:{escaped}' | chpasswd 2>/dev/null || true"),
                    Some("/root".to_string()),
                    Some(cfg.distro.clone()),
                    None,
                    Some(15),
                    proot_opt,
                    loader_opt,
                );
            }
        }
    }

    Ok(build_status(&app, cfg))
}

fn prepare_base_proot_args(
    app: &AppHandle,
    cfg: &LinuxConfig,
    proxy_state: &ProxyState,
    distro: &str,
    rootfs: &Path,
    proot_path: &str,
    loader_path: Option<&str>,
    cwd: Option<&str>,
    workspace_path: Option<&str>,
) -> Result<(Command, String), String> {
    let base_dir = linux_base_dir(app)?;
    let tmp_dir = base_dir.join("tmp");
    let shm_dir = base_dir.join("shm");
    fs::create_dir_all(&tmp_dir).map_err(|e| format!("Failed creating PRoot tmp dir: {e}"))?;
    let _ = fs::create_dir_all(&shm_dir);

    let _ = apply_rootfs_config(rootfs, distro, cfg, proxy_state);

    let mut cmd = Command::new(proot_path);
    cmd.env("PROOT_TMP_DIR", &tmp_dir);
    if let Some(loader) = loader_path {
        cmd.env("PROOT_LOADER", loader);
    }
    if cfg.no_seccomp {
        cmd.env("PROOT_NO_SECCOMP", "1");
    }

    let work_dir = match cwd {
        Some(c) if !c.trim().is_empty() => c.trim(),
        _ if cfg.mount_workspace && workspace_path.is_some() => "/workspace",
        _ => "/root",
    };

    let rootfs_str = rootfs.to_string_lossy().to_string();
    let tmp_bind = format!("{}:/tmp", tmp_dir.to_string_lossy());
    let shm_bind = format!("{}:/dev/shm", shm_dir.to_string_lossy());

    cmd.args([
        "-0",
        "--link2symlink",
        "--sysvipc",
        "--kill-on-exit",
        "-k",
        "6.6.0-velox-arm64",
        "-r",
        &rootfs_str,
        "-w",
        work_dir,
        "-b",
        "/dev",
        "-b",
        "/dev/urandom:/dev/random",
        "-b",
        "/proc",
        "-b",
        "/proc/self/fd:/dev/fd",
        "-b",
        "/proc/self/fd/0:/dev/stdin",
        "-b",
        "/proc/self/fd/1:/dev/stdout",
        "-b",
        "/proc/self/fd/2:/dev/stderr",
        "-b",
        "/sys",
        "-b",
        &tmp_bind,
        "-b",
        &shm_bind,
    ]);

    if cfg.mount_workspace {
        if let Some(ws) = workspace_path {
            let ws_clean = ws.trim();
            if !ws_clean.is_empty() && Path::new(ws_clean).exists() {
                cmd.args(["-b", &format!("{ws_clean}:/workspace")]);
            }
        }
    }

    if cfg.mount_sdcard && Path::new("/sdcard").exists() {
        cmd.args(["-b", "/sdcard:/sdcard"]);
    }

    let shell_bin = if rootfs.join("bin/bash").exists() && cfg.shell.contains("bash") {
        "/bin/bash".to_string()
    } else {
        "/bin/sh".to_string()
    };

    Ok((cmd, shell_bin))
}

fn prepare_proot_command(
    app: &AppHandle,
    cfg: &LinuxConfig,
    proxy_state: &ProxyState,
    distro: &str,
    rootfs: &Path,
    proot_path: &str,
    loader_path: Option<&str>,
    command: &str,
    cwd: Option<&str>,
    workspace_path: Option<&str>,
) -> Result<Command, String> {
    let (mut cmd, shell_bin) = prepare_base_proot_args(
        app,
        cfg,
        proxy_state,
        distro,
        rootfs,
        proot_path,
        loader_path,
        cwd,
        workspace_path,
    )?;

    let wrapped = format!(
        "export PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin; \
         [ -f /root/.velox_env.sh ] && . /root/.velox_env.sh; \
         if [ -f /root/.velox_pw_apply.sh ]; then sh /root/.velox_pw_apply.sh && rm -f /root/.velox_pw_apply.sh; fi; \
         {command}"
    );

    cmd.args([&shell_bin, "-c", &wrapped]);
    cmd.stdout(Stdio::piped()).stderr(Stdio::piped());
    Ok(cmd)
}

pub(crate) fn build_interactive_proot_command(
    app: &AppHandle,
    cfg: &LinuxConfig,
    proxy_state: &ProxyState,
    workspace_path: Option<&str>,
) -> Result<Command, String> {
    let distro = clean_distro_name(&cfg.distro).unwrap_or_else(|_| "ubuntu".to_string());
    let rootfs = distro_rootfs_dir(app, &distro)?;
    if !is_rootfs_installed(&rootfs) {
        return Err(format!(
            "Linux container '{distro}' is not installed. Install it in Settings -> Linux first."
        ));
    }
    let (proot_opt, loader_opt) = resolve_proot_binaries(app);
    let proot_path = proot_opt.ok_or_else(|| {
        "PRoot runtime (libproot.so) not found in nativeLibraryDir.".to_string()
    })?;
    let start_dir = if cfg.mount_workspace && workspace_path.is_some() {
        "/workspace"
    } else {
        "/root"
    };
    let (mut cmd, shell_bin) = prepare_base_proot_args(
        app,
        cfg,
        proxy_state,
        &distro,
        &rootfs,
        &proot_path,
        loader_opt.as_deref(),
        Some(start_dir),
        workspace_path,
    )?;

    cmd.env("HOME", "/root")
        .env("TERM", "xterm-256color")
        .env("PATH", "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin");
    if shell_bin.ends_with("bash") {
        cmd.args([
            "/bin/bash",
            "--rcfile",
            "/root/.bashrc",
            "-i",
        ]);
    } else {
        cmd.args(["/bin/sh", "-i"]);
    }
    Ok(cmd)
}

fn spawn_pipe_reader<R: Read + Send + 'static>(
    reader: R,
    app: AppHandle,
    run_id: String,
    stream_kind: &'static str,
    acc: Arc<Mutex<String>>,
) -> std::thread::JoinHandle<()> {
    std::thread::spawn(move || {
        let mut br = BufReader::new(reader);
        let mut line = String::new();
        while let Ok(n) = br.read_line(&mut line) {
            if n == 0 {
                break;
            }
            {
                let mut g = acc.lock().unwrap_or_else(|e| e.into_inner());
                if g.len() < 120_000 {
                    g.push_str(&line);
                }
            }
            let _ = app.emit(
                "linux-exec-output",
                LinuxExecOutputEvent {
                    run_id: run_id.clone(),
                    stream: stream_kind.to_string(),
                    text: line.clone(),
                },
            );
            line.clear();
        }
    })
}

fn run_proot_command_sync(
    app: &AppHandle,
    state: &LinuxState,
    proxy_state: &ProxyState,
    command: &str,
    cwd: Option<String>,
    distro: Option<String>,
    workspace_path: Option<String>,
    timeout_secs: Option<u64>,
    proot_opt: Option<String>,
    loader_opt: Option<String>,
) -> Result<LinuxExecResult, String> {
    let cfg = state.get_config_loaded(app);
    let target_distro = match distro {
        Some(d) if !d.trim().is_empty() => clean_distro_name(&d)?,
        _ => cfg.distro.clone(),
    };
    let rootfs = distro_rootfs_dir(app, &target_distro)?;
    if !is_rootfs_installed(&rootfs) {
        return Err(format!(
            "Linux container '{target_distro}' is not installed. Install it in Settings -> Linux first."
        ));
    }
    let proot_path = proot_opt.ok_or_else(|| {
        "PRoot runtime (libproot.so) not found in nativeLibraryDir. Reinstall Android APK built with PRoot support.".to_string()
    })?;

    let run_id = format!(
        "lnx-{}",
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_millis())
            .unwrap_or(0)
    );

    let mut cmd = prepare_proot_command(
        app,
        &cfg,
        proxy_state,
        &target_distro,
        &rootfs,
        &proot_path,
        loader_opt.as_deref(),
        command,
        cwd.as_deref(),
        workspace_path.as_deref(),
    )?;

    let mut child = cmd
        .spawn()
        .map_err(|e| format!("Failed starting PRoot ({proot_path}): {e}"))?;

    let stdout_pipe = child.stdout.take();
    let stderr_pipe = child.stderr.take();
    let out_acc = Arc::new(Mutex::new(String::new()));
    let err_acc = Arc::new(Mutex::new(String::new()));

    let h_out = stdout_pipe.map(|r| {
        spawn_pipe_reader(
            r,
            app.clone(),
            run_id.clone(),
            "stdout",
            Arc::clone(&out_acc),
        )
    });
    let h_err = stderr_pipe.map(|r| {
        spawn_pipe_reader(
            r,
            app.clone(),
            run_id.clone(),
            "stderr",
            Arc::clone(&err_acc),
        )
    });

    let child_arc = Arc::new(Mutex::new(Some(child)));
    {
        let mut map = state.running_children.lock().unwrap_or_else(|e| e.into_inner());
        map.insert(run_id.clone(), Arc::clone(&child_arc));
    }

    let max_wait = Duration::from_secs(timeout_secs.unwrap_or(180).max(5));
    let started = Instant::now();
    let mut exit_code = -1;

    loop {
        let done_status = {
            let mut g = child_arc.lock().unwrap_or_else(|e| e.into_inner());
            if let Some(ref mut ch) = *g {
                ch.try_wait().map_err(|e| format!("Wait error: {e}"))?
            } else {
                break;
            }
        };
        if let Some(status) = done_status {
            exit_code = status.code().unwrap_or(-1);
            break;
        }
        if started.elapsed() > max_wait {
            let mut g = child_arc.lock().unwrap_or_else(|e| e.into_inner());
            if let Some(ref mut ch) = *g {
                let _ = ch.kill();
            }
            let _ = err_acc
                .lock()
                .map(|mut e| e.push_str("\n[Command timed out and was terminated]"));
            break;
        }
        std::thread::sleep(Duration::from_millis(80));
    }

    {
        let mut map = state.running_children.lock().unwrap_or_else(|e| e.into_inner());
        map.remove(&run_id);
    }

    if let Some(h) = h_out {
        let _ = h.join();
    }
    if let Some(h) = h_err {
        let _ = h.join();
    }

    let stdout = out_acc.lock().unwrap_or_else(|e| e.into_inner()).clone();
    let stderr = err_acc.lock().unwrap_or_else(|e| e.into_inner()).clone();

    Ok(LinuxExecResult {
        run_id,
        exit_code,
        stdout,
        stderr,
        background: false,
    })
}

pub fn exec_in_container_sync(
    app: &AppHandle,
    state: &LinuxState,
    proxy_state: &ProxyState,
    command: &str,
    cwd: Option<String>,
    workspace_path: Option<String>,
) -> Result<LinuxExecResult, String> {
    let (proot_opt, loader_opt) = resolve_proot_binaries(app);
    run_proot_command_sync(
        app,
        state,
        proxy_state,
        command,
        cwd,
        None,
        workspace_path,
        Some(180),
        proot_opt,
        loader_opt,
    )
}

pub(crate) fn exec_git_in_container_sync(
    app: &AppHandle,
    host_repo_root: &str,
    git_args: &[&str],
) -> Option<Result<(bool, Vec<u8>, Vec<u8>), String>> {
    let linux_state = app.try_state::<LinuxState>()?;
    let proxy_state = app.try_state::<ProxyState>()?;
    let cfg = linux_state.get_config_loaded(app);
    let distro = clean_distro_name(&cfg.distro).ok()?;
    let rootfs = distro_rootfs_dir(app, &distro).ok()?;
    if !is_rootfs_installed(&rootfs) || !rootfs.join("usr/bin/git").exists() {
        return None;
    }
    let (proot_opt, loader_opt) = resolve_proot_binaries(app);
    let proot_path = proot_opt?;

    let mut cfg_mount = cfg.clone();
    cfg_mount.mount_workspace = true;
    let Ok((mut cmd, _)) = prepare_base_proot_args(
        app,
        &cfg_mount,
        &proxy_state,
        &distro,
        &rootfs,
        &proot_path,
        loader_opt.as_deref(),
        Some("/workspace"),
        Some(host_repo_root),
    ) else {
        return None;
    };

    cmd.args(["/usr/bin/git", "-c", "safe.directory=*", "-c", "core.quotepath=false"]);
    cmd.args(git_args);

    Some(
        cmd.output()
            .map(|o| (o.status.success(), o.stdout, o.stderr))
            .map_err(|e| format!("Failed executing git inside Linux container: {e}")),
    )
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub async fn linux_exec(
    app: AppHandle,
    state: State<'_, LinuxState>,
    proxy_state: State<'_, ProxyState>,
    command: String,
    cwd: Option<String>,
    distro: Option<String>,
    workspace_path: Option<String>,
    background: Option<bool>,
    timeout_secs: Option<u64>,
) -> Result<LinuxExecResult, String> {
    let cfg = state.get_config_loaded(&app);
    let target_distro = match distro {
        Some(ref d) if !d.trim().is_empty() => clean_distro_name(d)?,
        _ => cfg.distro.clone(),
    };
    let (proot_opt, loader_opt) = resolve_proot_binaries(&app);

    if background.unwrap_or(false) {
        let rootfs = distro_rootfs_dir(&app, &target_distro)?;
        if !is_rootfs_installed(&rootfs) {
            return Err(format!("Linux container '{target_distro}' is not installed."));
        }
        let proot_path = proot_opt.ok_or_else(|| {
            "PRoot runtime (libproot.so) not found. Reinstall APK with PRoot bundled.".to_string()
        })?;
        let run_id = format!(
            "lnx-bg-{}",
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map(|d| d.as_millis())
                .unwrap_or(0)
        );
        let mut cmd = prepare_proot_command(
            &app,
            &cfg,
            &proxy_state,
            &target_distro,
            &rootfs,
            &proot_path,
            loader_opt.as_deref(),
            &command,
            cwd.as_deref(),
            workspace_path.as_deref(),
        )?;
        let mut child = cmd
            .spawn()
            .map_err(|e| format!("Failed starting background Linux process: {e}"))?;
        let stdout_pipe = child.stdout.take();
        let stderr_pipe = child.stderr.take();
        let out_acc = Arc::new(Mutex::new(String::new()));
        let err_acc = Arc::new(Mutex::new(String::new()));
        let h_out = stdout_pipe.map(|r| {
            spawn_pipe_reader(r, app.clone(), run_id.clone(), "stdout", Arc::clone(&out_acc))
        });
        let h_err = stderr_pipe.map(|r| {
            spawn_pipe_reader(r, app.clone(), run_id.clone(), "stderr", Arc::clone(&err_acc))
        });
        let child_arc = Arc::new(Mutex::new(Some(child)));
        {
            let mut map = state.running_children.lock().unwrap_or_else(|e| e.into_inner());
            map.insert(run_id.clone(), Arc::clone(&child_arc));
        }
        {
            let mut tasks = state.running_tasks.lock().unwrap_or_else(|e| e.into_inner());
            tasks.insert(
                run_id.clone(),
                LinuxRunningTask {
                    run_id: run_id.clone(),
                    distro: target_distro.clone(),
                    command: command.clone(),
                    started_at_sec: now_secs(),
                    detected_port: detect_port_in_command(&command),
                },
            );
        }
        let map_ref = Arc::clone(&state.running_children);
        let tasks_ref = Arc::clone(&state.running_tasks);
        let app_clone = app.clone();
        let rid_clone = run_id.clone();
        std::thread::spawn(move || {
            loop {
                let finished = {
                    let mut g = child_arc.lock().unwrap_or_else(|e| e.into_inner());
                    if let Some(ref mut ch) = *g {
                        matches!(ch.try_wait(), Ok(Some(_)) | Err(_))
                    } else {
                        true
                    }
                };
                if finished {
                    break;
                }
                std::thread::sleep(Duration::from_millis(250));
            }
            if let Some(h) = h_out {
                let _ = h.join();
            }
            if let Some(h) = h_err {
                let _ = h.join();
            }
            let _ = map_ref.lock().map(|mut m| m.remove(&rid_clone));
            let _ = tasks_ref.lock().map(|mut m| m.remove(&rid_clone));
            let _ = app_clone.emit(
                "linux-exec-output",
                LinuxExecOutputEvent {
                    run_id: rid_clone,
                    stream: "status".to_string(),
                    text: "[Background process exited]\n".to_string(),
                },
            );
        });

        return Ok(LinuxExecResult {
            run_id,
            exit_code: 0,
            stdout: "Background process started.".to_string(),
            stderr: String::new(),
            background: true,
        });
    }

    let app_clone = app.clone();
    let cfg_clone = cfg.clone();
    let ide_proxy = proxy_state.get_config();
    let map_clone = Arc::clone(&state.running_children);
    let tasks_clone = Arc::clone(&state.running_tasks);
    crate::rt::async_runtime::spawn_blocking(move || {
        let snap_proxy = ProxyState::from_config(ide_proxy);
        let temp_state = LinuxState {
            config: Mutex::new(cfg_clone),
            running_children: map_clone,
            running_tasks: tasks_clone,
            installing: AtomicBool::new(false),
        };
        run_proot_command_sync(
            &app_clone,
            &temp_state,
            &snap_proxy,
            &command,
            cwd,
            Some(target_distro),
            workspace_path,
            timeout_secs,
            proot_opt,
            loader_opt,
        )
    })
    .await
    .map_err(|e| format!("Linux exec task error: {e}"))?
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub fn linux_stop_exec(state: State<'_, LinuxState>, run_id: String) -> Result<(), String> {
    let child_opt = {
        let mut map = state.running_children.lock().unwrap_or_else(|e| e.into_inner());
        map.remove(&run_id)
    };
    {
        let mut tasks = state.running_tasks.lock().unwrap_or_else(|e| e.into_inner());
        tasks.remove(&run_id);
    }
    if let Some(arc_child) = child_opt {
        if let Ok(mut g) = arc_child.lock() {
            if let Some(ref mut ch) = *g {
                let _ = ch.kill();
            }
            *g = None;
        }
    }
    Ok(())
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub fn linux_list_running(state: State<'_, LinuxState>) -> Result<Vec<LinuxRunningTask>, String> {
    let tasks = state.running_tasks.lock().unwrap_or_else(|e| e.into_inner());
    let mut list: Vec<LinuxRunningTask> = tasks.values().cloned().collect();
    list.sort_by(|a, b| b.started_at_sec.cmp(&a.started_at_sec));
    Ok(list)
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub async fn linux_diagnostics(
    app: AppHandle,
    state: State<'_, LinuxState>,
    proxy_state: State<'_, ProxyState>,
    distro: Option<String>,
) -> Result<LinuxDiagnostics, String> {
    let cfg = state.get_config_loaded(&app);
    let target_distro = match distro {
        Some(ref d) if !d.trim().is_empty() => clean_distro_name(d)?,
        _ => cfg.distro.clone(),
    };
    let rootfs = distro_rootfs_dir(&app, &target_distro)?;
    let rootfs_ready = is_rootfs_installed(&rootfs);
    let (proot_opt, loader_opt) = resolve_proot_binaries(&app);
    let proot_ready = proot_opt.is_some();
    let proxy_active = effective_proxy_url(&cfg, &proxy_state);
    let disk_used_mb = if rootfs_ready {
        (compute_dir_size_mb(&rootfs) * 10.0).round() / 10.0
    } else {
        0.0
    };

    if !rootfs_ready || !proot_ready {
        return Ok(LinuxDiagnostics {
            distro: target_distro,
            proot_ready,
            rootfs_ready,
            kernel_uname: String::new(),
            dns_ok: false,
            internet_ok: false,
            internet_message: if !proot_ready {
                "libproot.so не найден".to_string()
            } else {
                "Контейнер не установлен".to_string()
            },
            proxy_active,
            disk_used_mb,
            tools: Vec::new(),
        });
    }

    let script = r#"
echo "UNAME:$(uname -a)"
for t in bash apt git curl python3 node npm gcc cmake java; do
  if command -v "$t" >/dev/null 2>&1; then
    v=$("$t" --version 2>&1 | head -n 1 | tr '\r\n' ' ')
    echo "TOOL:$t:1:$v"
  else
    echo "TOOL:$t:0:"
  fi
done
if getent hosts deb.debian.org >/dev/null 2>&1 || getent hosts archive.ubuntu.com >/dev/null 2>&1 || getent hosts github.com >/dev/null 2>&1; then
  echo "DNS:1"
else
  echo "DNS:0"
fi
if command -v curl >/dev/null 2>&1; then
  if curl -sIL --max-time 6 https://github.com >/dev/null 2>&1; then
    echo "NET:1:HTTPS OK (curl)"
  else
    echo "NET:0:curl failed to reach github.com"
  fi
elif command -v python3 >/dev/null 2>&1; then
  if python3 -c "import urllib.request; urllib.request.urlopen('https://github.com', timeout=6)" >/dev/null 2>&1; then
    echo "NET:1:HTTPS OK (python3)"
  else
    echo "NET:0:python3 HTTPS check failed"
  fi
else
  if apt-get -qq update >/dev/null 2>&1; then
    echo "NET:1:APT OK"
  else
    echo "NET:0:Install curl or run apt update to verify HTTPS"
  fi
fi
"#;

    let app_clone = app.clone();
    let cfg_clone = cfg.clone();
    let ide_proxy = proxy_state.get_config();
    let res = crate::rt::async_runtime::spawn_blocking(move || {
        let snap_proxy = ProxyState::from_config(ide_proxy);
        let temp_state = LinuxState {
            config: Mutex::new(cfg_clone),
            running_children: Arc::new(Mutex::new(HashMap::new())),
            running_tasks: Arc::new(Mutex::new(HashMap::new())),
            installing: AtomicBool::new(false),
        };
        run_proot_command_sync(
            &app_clone,
            &temp_state,
            &snap_proxy,
            script,
            Some("/root".to_string()),
            Some(target_distro.clone()),
            None,
            Some(25),
            proot_opt,
            loader_opt,
        )
        .map(|exec| (exec, target_distro))
    })
    .await
    .map_err(|e| format!("Diagnostics error: {e}"))??;

    let (exec, target_distro) = res;
    let mut kernel_uname = String::new();
    let mut dns_ok = false;
    let mut internet_ok = false;
    let mut internet_message = String::new();
    let mut tools = Vec::new();

    for line in exec.stdout.lines() {
        if let Some(u) = line.strip_prefix("UNAME:") {
            kernel_uname = u.trim().to_string();
        } else if let Some(d) = line.strip_prefix("DNS:") {
            dns_ok = d.trim() == "1";
        } else if let Some(n) = line.strip_prefix("NET:") {
            let mut parts = n.splitn(2, ':');
            internet_ok = parts.next().unwrap_or("0").trim() == "1";
            internet_message = parts.next().unwrap_or("").trim().to_string();
        } else if let Some(rest) = line.strip_prefix("TOOL:") {
            let mut parts = rest.splitn(3, ':');
            let name = parts.next().unwrap_or("").trim().to_string();
            let inst = parts.next().unwrap_or("0").trim() == "1";
            let ver = parts
                .next()
                .map(|v| v.trim().to_string())
                .filter(|v| !v.is_empty());
            if !name.is_empty() {
                tools.push(LinuxToolInfo {
                    name,
                    installed: inst,
                    version: ver,
                });
            }
        }
    }

    Ok(LinuxDiagnostics {
        distro: target_distro,
        proot_ready,
        rootfs_ready,
        kernel_uname,
        dns_ok,
        internet_ok,
        internet_message,
        proxy_active,
        disk_used_mb,
        tools,
    })
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub async fn linux_bootstrap_dev(
    app: AppHandle,
    state: State<'_, LinuxState>,
    proxy_state: State<'_, ProxyState>,
    distro: Option<String>,
    stack: String,
) -> Result<LinuxExecResult, String> {
    let packages = match stack.trim().to_lowercase().as_str() {
        "base" => "ca-certificates curl wget git nano unzip sudo iputils-ping dnsutils",
        "python" => "python3 python3-pip python3-venv python3-dev",
        "node" => "nodejs npm",
        "cpp" => "build-essential cmake gdb pkg-config",
        "java" => "openjdk-17-jdk",
        "rust" => "build-essential curl pkg-config libssl-dev",
        "full" => "ca-certificates curl wget git nano unzip build-essential cmake python3 python3-pip python3-venv nodejs npm openjdk-17-jdk",
        other => return Err(format!("Unknown dev stack preset: {other}")),
    };

    let mut cmd = format!(
        "apt-get update && apt-get install -y --no-install-recommends {packages}"
    );
    if stack.trim().eq_ignore_ascii_case("rust") {
        cmd.push_str(
            " && (command -v rustc >/dev/null 2>&1 || curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y)",
        );
    }

    linux_exec(
        app,
        state,
        proxy_state,
        cmd,
        Some("/root".to_string()),
        distro,
        None,
        Some(false),
        Some(600),
    )
    .await
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub async fn linux_apt_clean(
    app: AppHandle,
    state: State<'_, LinuxState>,
    proxy_state: State<'_, ProxyState>,
    distro: Option<String>,
) -> Result<LinuxExecResult, String> {
    linux_exec(
        app,
        state,
        proxy_state,
        "apt-get clean && rm -rf /var/lib/apt/lists/* /tmp/*".to_string(),
        Some("/root".to_string()),
        distro,
        None,
        Some(false),
        Some(60),
    )
    .await
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub fn linux_list_fs(
    app: AppHandle,
    state: State<'_, LinuxState>,
    distro: Option<String>,
    sub_path: Option<String>,
) -> Result<Vec<FileEntry>, String> {
    let cfg = state.get_config_loaded(&app);
    let target_distro = match distro {
        Some(d) if !d.trim().is_empty() => clean_distro_name(&d)?,
        _ => cfg.distro,
    };
    let rootfs = distro_rootfs_dir(&app, &target_distro)?;
    if !rootfs.exists() {
        return Err(format!("Linux rootfs '{target_distro}' is not installed."));
    }
    let clean_sub = sub_path.unwrap_or_else(|| "/".to_string());
    let target = if clean_sub.trim() == "/" || clean_sub.trim().is_empty() {
        rootfs
    } else {
        safe_join_rootfs(&rootfs, Path::new(clean_sub.trim_start_matches('/')))
            .ok_or_else(|| "Invalid container path".to_string())?
    };
    if !target.exists() {
        return Err(format!("Path does not exist in container: {clean_sub}"));
    }

    let mut dirs = Vec::new();
    let mut files = Vec::new();
    let read_dir = fs::read_dir(&target).map_err(|e| format!("Cannot read container dir: {e}"))?;
    for entry in read_dir.flatten() {
        let p = entry.path();
        let name = entry.file_name().to_string_lossy().to_string();
        let is_dir = p.is_dir();
        let size = p.symlink_metadata().map(|m| m.len()).unwrap_or(0);
        let item = FileEntry {
            name,
            path: p.to_string_lossy().replace('\\', "/"),
            is_dir,
            size,
        };
        if is_dir {
            dirs.push(item);
        } else {
            files.push(item);
        }
    }
    dirs.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    files.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    dirs.extend(files);
    Ok(dirs)
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub fn linux_create_entry(
    app: AppHandle,
    state: State<'_, LinuxState>,
    distro: Option<String>,
    sub_path: String,
    is_dir: bool,
) -> Result<(), String> {
    let cfg = state.get_config_loaded(&app);
    let target_distro = match distro {
        Some(d) if !d.trim().is_empty() => clean_distro_name(&d)?,
        _ => cfg.distro,
    };
    let rootfs = distro_rootfs_dir(&app, &target_distro)?;
    let target = safe_join_rootfs(&rootfs, Path::new(sub_path.trim_start_matches('/')))
        .ok_or_else(|| "Invalid container path".to_string())?;
    if is_dir {
        fs::create_dir_all(&target).map_err(|e| format!("Create dir failed: {e}"))?;
    } else {
        if let Some(parent) = target.parent() {
            fs::create_dir_all(parent).map_err(|e| format!("Create parent dir failed: {e}"))?;
        }
        fs::write(&target, b"").map_err(|e| format!("Create file failed: {e}"))?;
    }
    Ok(())
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub fn linux_delete_entry(
    app: AppHandle,
    state: State<'_, LinuxState>,
    distro: Option<String>,
    sub_path: String,
) -> Result<(), String> {
    let cfg = state.get_config_loaded(&app);
    let target_distro = match distro {
        Some(d) if !d.trim().is_empty() => clean_distro_name(&d)?,
        _ => cfg.distro,
    };
    let rootfs = distro_rootfs_dir(&app, &target_distro)?;
    let clean_rel = sub_path.trim().trim_start_matches('/');
    if clean_rel.is_empty() {
        return Err("Cannot delete container root /".to_string());
    }
    let target = safe_join_rootfs(&rootfs, Path::new(clean_rel))
        .ok_or_else(|| "Invalid container path".to_string())?;
    if !target.exists() {
        return Err("Target does not exist".to_string());
    }
    if target.is_dir() {
        fs::remove_dir_all(&target).map_err(|e| format!("Delete dir failed: {e}"))?;
    } else {
        fs::remove_file(&target).map_err(|e| format!("Delete file failed: {e}"))?;
    }
    Ok(())
}
