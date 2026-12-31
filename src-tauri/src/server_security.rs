use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine as _};
use hmac::{Hmac, Mac};
use rand::RngCore;
use reqwest::header::{ACCEPT, AUTHORIZATION, CONTENT_TYPE, USER_AGENT};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::fs;
use std::net::{IpAddr, Ipv4Addr, Ipv6Addr, SocketAddr};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::RwLock;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

type HmacSha256 = Hmac<Sha256>;

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OidcSsoConfig {
    #[serde(default)]
    pub enabled: bool,
    #[serde(default = "default_oidc_name")]
    pub provider_name: String,
    #[serde(default)]
    pub issuer_url: String,
    #[serde(default)]
    pub auth_url: String,
    #[serde(default)]
    pub token_url: String,
    #[serde(default)]
    pub userinfo_url: String,
    #[serde(default)]
    pub client_id: String,
    #[serde(default)]
    pub client_secret: String,
    #[serde(default = "default_oidc_scopes")]
    pub scopes: String,
    #[serde(default)]
    pub redirect_url: String,
    #[serde(default)]
    pub allowed_emails: Vec<String>,
    #[serde(default)]
    pub allowed_domains: Vec<String>,
    #[serde(default)]
    pub allowed_subjects: Vec<String>,
}

fn default_oidc_name() -> String {
    "OIDC SSO".to_string()
}

fn default_oidc_scopes() -> String {
    "openid profile email".to_string()
}

impl Default for OidcSsoConfig {
    fn default() -> Self {
        Self {
            enabled: false,
            provider_name: default_oidc_name(),
            issuer_url: String::new(),
            auth_url: String::new(),
            token_url: String::new(),
            userinfo_url: String::new(),
            client_id: String::new(),
            client_secret: String::new(),
            scopes: default_oidc_scopes(),
            redirect_url: String::new(),
            allowed_emails: Vec::new(),
            allowed_domains: Vec::new(),
            allowed_subjects: Vec::new(),
        }
    }
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TailscaleSsoConfig {
    #[serde(default)]
    pub enabled: bool,
    #[serde(default)]
    pub allowed_logins: Vec<String>,
    #[serde(default)]
    pub auto_login: bool,
}

impl Default for TailscaleSsoConfig {
    fn default() -> Self {
        Self {
            enabled: true,
            allowed_logins: Vec::new(),
            auto_login: false,
        }
    }
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProxySsoConfig {
    #[serde(default)]
    pub enabled: bool,
    #[serde(default = "default_trusted_proxies")]
    pub trusted_proxies: Vec<String>,
    #[serde(default = "default_proxy_user_header")]
    pub user_header: String,
    #[serde(default = "default_proxy_email_header")]
    pub email_header: String,
    #[serde(default)]
    pub allowed_users: Vec<String>,
}

fn default_trusted_proxies() -> Vec<String> {
    vec!["127.0.0.1".to_string(), "::1".to_string()]
}

fn default_proxy_user_header() -> String {
    "Remote-User".to_string()
}

fn default_proxy_email_header() -> String {
    "Remote-Email".to_string()
}

impl Default for ProxySsoConfig {
    fn default() -> Self {
        Self {
            enabled: false,
            trusted_proxies: default_trusted_proxies(),
            user_header: default_proxy_user_header(),
            email_header: default_proxy_email_header(),
            allowed_users: Vec::new(),
        }
    }
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ServerSsoConfig {
    #[serde(default)]
    pub oidc: OidcSsoConfig,
    #[serde(default)]
    pub tailscale: TailscaleSsoConfig,
    #[serde(default)]
    pub proxy: ProxySsoConfig,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ServerConfig {
    #[serde(default = "default_port")]
    pub port: u16,
    #[serde(default = "default_bind_mode")]
    pub bind_mode: String, // "auto" | "tailscale" | "local" | "0.0.0.0"
    #[serde(default)]
    pub workspace: String,
    #[serde(default)]
    pub allow_lan: bool,
    #[serde(default)]
    pub allow_tailscale: bool,
    #[serde(default = "default_true")]
    pub password_enabled: bool,
    #[serde(default)]
    pub password_salt: String,
    #[serde(default)]
    pub password_hash: String,
    #[serde(default)]
    pub session_secret: String,
    #[serde(default = "default_ttl_secs")]
    pub session_ttl_secs: u64,
    #[serde(default)]
    pub sso: ServerSsoConfig,
}

fn default_port() -> u16 {
    8484
}

fn default_bind_mode() -> String {
    "auto".to_string()
}

fn default_true() -> bool {
    true
}

fn default_ttl_secs() -> u64 {
    86400
}

impl Default for ServerConfig {
    fn default() -> Self {
        Self {
            port: default_port(),
            bind_mode: default_bind_mode(),
            workspace: String::new(),
            allow_lan: true,
            allow_tailscale: true,
            password_enabled: true,
            password_salt: String::new(),
            password_hash: String::new(),
            session_secret: String::new(),
            session_ttl_secs: default_ttl_secs(),
            sso: ServerSsoConfig::default(),
        }
    }
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionUser {
    pub login: String,
    pub name: String,
    pub email: Option<String>,
    pub method: String,
    pub exp: u64,
}

#[derive(Clone)]
pub struct PendingOidcState {
    pub code_verifier: String,
    pub token_url: String,
    pub userinfo_url: String,
    pub redirect_uri: String,
    pub created_at: u64,
}

pub struct ServerSecurity {
    pub config: RwLock<ServerConfig>,
    pub config_path: PathBuf,
    pub bootstrap_password: RwLock<Option<String>>,
    pending_oidc: RwLock<HashMap<String, PendingOidcState>>,
}

impl ServerSecurity {
    pub fn load_or_init(
        config_path: PathBuf,
        default_workspace: &str,
    ) -> Result<(Self, Option<String>), String> {
        let mut cfg: ServerConfig = if config_path.exists() {
            let raw = fs::read_to_string(&config_path)
                .map_err(|e| format!("Failed reading {}: {e}", config_path.display()))?;
            serde_json::from_str(&raw)
                .map_err(|e| format!("Failed parsing {}: {e}", config_path.display()))?
        } else {
            ServerConfig::default()
        };

        let mut changed = false;
        let mut generated_password: Option<String> = None;

        if cfg.workspace.trim().is_empty() && !default_workspace.trim().is_empty() {
            cfg.workspace = default_workspace.to_string();
            changed = true;
        }
        if !cfg.allow_lan && !cfg.allow_tailscale {
            cfg.allow_lan = true;
            cfg.allow_tailscale = true;
            changed = true;
        }
        if cfg.session_secret.trim().is_empty() {
            cfg.session_secret = random_token(40);
            changed = true;
        }
        if cfg.password_enabled && cfg.password_hash.trim().is_empty() {
            let pw = format!("vlx_{}", random_token(18));
            let salt = random_token(24);
            cfg.password_salt = salt.clone();
            cfg.password_hash = hash_password(&salt, &pw);
            generated_password = Some(pw);
            changed = true;
        }

        if changed || !config_path.exists() {
            save_config_file(&config_path, &cfg)?;
        }

        Ok((
            Self {
                config: RwLock::new(cfg),
                config_path,
                bootstrap_password: RwLock::new(generated_password.clone()),
                pending_oidc: RwLock::new(HashMap::new()),
            },
            generated_password,
        ))
    }

    pub fn snapshot(&self) -> ServerConfig {
        self.config.read().map(|g| g.clone()).unwrap_or_default()
    }

    pub fn save_config(&self, cfg: &ServerConfig) -> Result<(), String> {
        save_config_file(&self.config_path, cfg)?;
        if let Ok(mut g) = self.config.write() {
            *g = cfg.clone();
        }
        Ok(())
    }

    pub fn set_password(&self, new_password: &str) -> Result<(), String> {
        let trimmed = new_password.trim();
        if trimmed.len() < 8 {
            return Err("Server password must be at least 8 characters long".to_string());
        }
        let mut cfg = self.snapshot();
        let salt = random_token(24);
        cfg.password_enabled = true;
        cfg.password_salt = salt.clone();
        cfg.password_hash = hash_password(&salt, trimmed);
        self.save_config(&cfg)?;
        if let Ok(mut bp) = self.bootstrap_password.write() {
            *bp = None;
        }
        Ok(())
    }

    pub fn verify_password(&self, candidate: &str) -> bool {
        let cfg = self.snapshot();
        if !cfg.password_enabled || cfg.password_hash.is_empty() || cfg.password_salt.is_empty() {
            return false;
        }
        let computed = hash_password(&cfg.password_salt, candidate.trim());
        constant_time_eq(computed.as_bytes(), cfg.password_hash.as_bytes())
    }

    pub fn create_session_token(
        &self,
        login: &str,
        name: &str,
        email: Option<String>,
        method: &str,
    ) -> Result<String, String> {
        let cfg = self.snapshot();
        let now = now_unix_secs();
        let user = SessionUser {
            login: login.to_string(),
            name: if name.trim().is_empty() {
                login.to_string()
            } else {
                name.to_string()
            },
            email,
            method: method.to_string(),
            exp: now.saturating_add(cfg.session_ttl_secs.max(300)),
        };
        let json_bytes = serde_json::to_vec(&user)
            .map_err(|e| format!("Failed serializing session: {e}"))?;
        let payload_b64 = URL_SAFE_NO_PAD.encode(json_bytes);
        let sig = sign_hmac(&cfg.session_secret, payload_b64.as_bytes())?;
        Ok(format!("{payload_b64}.{sig}"))
    }

    pub fn verify_session_token(&self, token: &str) -> Option<SessionUser> {
        let (payload_b64, sig_b64) = token.trim().split_once('.')?;
        let cfg = self.snapshot();
        let expected_sig = sign_hmac(&cfg.session_secret, payload_b64.as_bytes()).ok()?;
        if !constant_time_eq(sig_b64.as_bytes(), expected_sig.as_bytes()) {
            return None;
        }
        let raw = URL_SAFE_NO_PAD.decode(payload_b64).ok()?;
        let user: SessionUser = serde_json::from_slice(&raw).ok()?;
        if user.exp < now_unix_secs() {
            return None;
        }
        Some(user)
    }

    pub fn store_pending_oidc(&self, state: String, entry: PendingOidcState) {
        let now = now_unix_secs();
        if let Ok(mut map) = self.pending_oidc.write() {
            map.retain(|_, v| now.saturating_sub(v.created_at) < 360);
            map.insert(state, entry);
        }
    }

    pub fn take_pending_oidc(&self, state: &str) -> Option<PendingOidcState> {
        let now = now_unix_secs();
        if let Ok(mut map) = self.pending_oidc.write() {
            let entry = map.remove(state)?;
            if now.saturating_sub(entry.created_at) < 360 {
                return Some(entry);
            }
        }
        None
    }
}

fn save_config_file(path: &Path, cfg: &ServerConfig) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        if !parent.as_os_str().is_empty() && !parent.exists() {
            fs::create_dir_all(parent)
                .map_err(|e| format!("Failed creating config dir {}: {e}", parent.display()))?;
        }
    }
    let body = serde_json::to_string_pretty(cfg)
        .map_err(|e| format!("Failed encoding config JSON: {e}"))?;
    fs::write(path, body.as_bytes())
        .map_err(|e| format!("Failed writing {}: {e}", path.display()))?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = fs::set_permissions(path, fs::Permissions::from_mode(0o600));
    }
    Ok(())
}

pub fn now_unix_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

pub fn random_token(len: usize) -> String {
    const CHARS: &[u8] = b"abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
    let mut bytes = vec![0u8; len];
    rand::thread_rng().fill_bytes(&mut bytes);
    bytes
        .into_iter()
        .map(|b| CHARS[(b as usize) % CHARS.len()] as char)
        .collect()
}

pub fn hash_password(salt: &str, password: &str) -> String {
    let mut digest = Sha256::new();
    digest.update(salt.as_bytes());
    digest.update(b":");
    digest.update(password.as_bytes());
    let mut state = digest.finalize();
    for _ in 0..25_000 {
        let mut h = Sha256::new();
        h.update(state);
        h.update(salt.as_bytes());
        state = h.finalize();
    }
    hex_encode(&state)
}

fn hex_encode(bytes: &[u8]) -> String {
    let mut out = String::with_capacity(bytes.len() * 2);
    for b in bytes {
        out.push_str(&format!("{b:02x}"));
    }
    out
}

fn sign_hmac(secret: &str, data: &[u8]) -> Result<String, String> {
    let mut mac =
        HmacSha256::new_from_slice(secret.as_bytes()).map_err(|e| format!("HMAC init failed: {e}"))?;
    mac.update(data);
    let result = mac.finalize().into_bytes();
    Ok(URL_SAFE_NO_PAD.encode(result))
}

fn constant_time_eq(a: &[u8], b: &[u8]) -> bool {
    if a.len() != b.len() {
        return false;
    }
    let mut diff: u8 = 0;
    for (&x, &y) in a.iter().zip(b.iter()) {
        diff |= x ^ y;
    }
    diff == 0
}

pub fn normalize_ip(ip: IpAddr) -> IpAddr {
    match ip {
        IpAddr::V4(v4) => IpAddr::V4(v4),
        IpAddr::V6(v6) => {
            if let Some(mapped) = v6.to_ipv4_mapped() {
                IpAddr::V4(mapped)
            } else {
                IpAddr::V6(v6)
            }
        }
    }
}

pub fn is_loopback_ip(ip: IpAddr) -> bool {
    match normalize_ip(ip) {
        IpAddr::V4(v4) => v4.is_loopback(),
        IpAddr::V6(v6) => v6.is_loopback(),
    }
}

/// Tailscale CGNAT IPv4 range: 100.64.0.0/10 (100.64.0.0 - 100.127.255.255)
/// Tailscale IPv6 ULA prefix: fd7a:115c:a1e0::/48
pub fn is_tailscale_ip(ip: IpAddr) -> bool {
    match normalize_ip(ip) {
        IpAddr::V4(v4) => {
            let [a, b, _, _] = v4.octets();
            a == 100 && (b & 0b1100_0000) == 64
        }
        IpAddr::V6(v6) => {
            let seg = v6.segments();
            seg[0] == 0xfd7a && seg[1] == 0x115c && seg[2] == 0xa1e0
        }
    }
}

/// Private LAN / Loopback / Link-Local ranges (RFC1918, RFC3927, RFC4193)
pub fn is_local_network_ip(ip: IpAddr) -> bool {
    if is_loopback_ip(ip) {
        return true;
    }
    match normalize_ip(ip) {
        IpAddr::V4(v4) => v4.is_private() || v4.is_link_local(),
        IpAddr::V6(v6) => {
            let seg0 = v6.segments()[0];
            let is_ula = (seg0 & 0xfe00) == 0xfc00 && !is_tailscale_ip(IpAddr::V6(v6));
            let is_link_local = (seg0 & 0xffc0) == 0xfe80;
            is_ula || is_link_local
        }
    }
}

#[derive(Clone, Debug)]
pub struct ClientAccessInfo {
    pub ip: IpAddr,
    pub network_label: &'static str, // "loopback" | "lan" | "tailscale"
    pub is_tailscale: bool,
    pub is_loopback: bool,
}

pub fn check_peer_network_access(
    peer: SocketAddr,
    headers_raw: Option<&str>,
    cfg: &ServerConfig,
) -> Result<ClientAccessInfo, String> {
    let socket_ip = normalize_ip(peer.ip());
    let socket_allowed = is_loopback_ip(socket_ip)
        || (cfg.allow_lan && is_local_network_ip(socket_ip))
        || (cfg.allow_tailscale && is_tailscale_ip(socket_ip));

    if !socket_allowed {
        return Err(format!(
            "Access denied for public IP {socket_ip}: Velox IDE Server only permits Local Network (LAN) and Tailscale."
        ));
    }

    // If traffic comes via local loopback proxy (e.g. Tailscale Serve or Nginx/Caddy),
    // also ensure forwarded client IP (if present) is strictly Local or Tailscale.
    if is_loopback_ip(socket_ip) {
        if let Some(hdrs) = headers_raw {
            if extract_header(hdrs, "Tailscale-User-Login").is_some() && cfg.allow_tailscale {
                return Ok(ClientAccessInfo {
                    ip: socket_ip,
                    network_label: "tailscale",
                    is_tailscale: true,
                    is_loopback: true,
                });
            }
            if let Some(fwd) = extract_header(hdrs, "X-Forwarded-For")
                .or_else(|| extract_header(hdrs, "X-Real-IP"))
            {
                if let Some(first) = fwd.split(',').next() {
                    if let Ok(parsed) = first.trim().parse::<IpAddr>() {
                        let fwd_ip = normalize_ip(parsed);
                        if cfg.allow_tailscale && is_tailscale_ip(fwd_ip) {
                            return Ok(ClientAccessInfo {
                                ip: fwd_ip,
                                network_label: "tailscale",
                                is_tailscale: true,
                                is_loopback: false,
                            });
                        }
                        if cfg.allow_lan && is_local_network_ip(fwd_ip) {
                            return Ok(ClientAccessInfo {
                                ip: fwd_ip,
                                network_label: if is_loopback_ip(fwd_ip) {
                                    "loopback"
                                } else {
                                    "lan"
                                },
                                is_tailscale: false,
                                is_loopback: is_loopback_ip(fwd_ip),
                            });
                        }
                        return Err(format!(
                            "Access denied for forwarded public IP {fwd_ip}: Local Network & Tailscale only."
                        ));
                    }
                }
            }
        }
    }

    if is_tailscale_ip(socket_ip) {
        return Ok(ClientAccessInfo {
            ip: socket_ip,
            network_label: "tailscale",
            is_tailscale: true,
            is_loopback: false,
        });
    }

    Ok(ClientAccessInfo {
        ip: socket_ip,
        network_label: if is_loopback_ip(socket_ip) {
            "loopback"
        } else {
            "lan"
        },
        is_tailscale: false,
        is_loopback: is_loopback_ip(socket_ip),
    })
}

pub fn detect_bind_ips(bind_mode: &str, allow_lan: bool, allow_tailscale: bool) -> Vec<IpAddr> {
    if bind_mode == "0.0.0.0" {
        return vec![IpAddr::V4(Ipv4Addr::UNSPECIFIED)];
    }

    let mut out: Vec<IpAddr> = vec![IpAddr::V4(Ipv4Addr::LOCALHOST)];
    let want_lan = match bind_mode {
        "tailscale" => false,
        "local" => true,
        _ => allow_lan,
    };
    let want_ts = match bind_mode {
        "local" => false,
        "tailscale" => true,
        _ => allow_tailscale,
    };

    for ip in collect_interface_ips() {
        let norm = normalize_ip(ip);
        if norm.is_unspecified() || is_loopback_ip(norm) {
            continue;
        }
        // Only bind private LAN or Tailscale interface IPs — never public WAN IPs!
        if want_ts && is_tailscale_ip(norm) && !out.contains(&norm) {
            out.push(norm);
        } else if want_lan && is_local_network_ip(norm) && !out.contains(&norm) {
            out.push(norm);
        }
    }

    out
}

fn collect_interface_ips() -> Vec<IpAddr> {
    let mut ips = Vec::new();

    #[cfg(unix)]
    {
        if let Ok(out) = Command::new("tailscale").args(["ip", "-4"]).output() {
            if out.status.success() {
                for line in String::from_utf8_lossy(&out.stdout).lines() {
                    if let Ok(ip) = line.trim().parse::<IpAddr>() {
                        ips.push(ip);
                    }
                }
            }
        }
        if let Ok(out) = Command::new("ip").args(["-4", "-o", "addr", "show"]).output() {
            if out.status.success() {
                for line in String::from_utf8_lossy(&out.stdout).lines() {
                    if let Some(idx) = line.find(" inet ") {
                        let rest = &line[idx + 6..];
                        if let Some(cidr) = rest.split_whitespace().next() {
                            if let Some((ip_str, _)) = cidr.split_once('/') {
                                if let Ok(ip) = ip_str.parse::<IpAddr>() {
                                    ips.push(ip);
                                }
                            }
                        }
                    }
                }
            }
        }
        if let Ok(out) = Command::new("hostname").arg("-I").output() {
            if out.status.success() {
                for tok in String::from_utf8_lossy(&out.stdout).split_whitespace() {
                    if let Ok(ip) = tok.parse::<IpAddr>() {
                        ips.push(ip);
                    }
                }
            }
        }
    }

    #[cfg(windows)]
    {
        if let Ok(sock) = std::net::UdpSocket::bind("0.0.0.0:0") {
            if sock.connect("10.255.255.254:80").is_ok() {
                if let Ok(addr) = sock.local_addr() {
                    ips.push(addr.ip());
                }
            }
        }
    }

    // Fallback check using Ipv6::LOCALHOST detection if nothing found
    if ips.is_empty() && cfg!(test) {
        ips.push(IpAddr::V6(Ipv6Addr::LOCALHOST));
    }

    ips
}

pub fn extract_header(headers_raw: &str, name: &str) -> Option<String> {
    let target = format!("{}:", name.to_ascii_lowercase());
    for line in headers_raw.lines() {
        let lower = line.to_ascii_lowercase();
        if lower.starts_with(&target) {
            let v = line[target.len()..].trim();
            if !v.is_empty() {
                return Some(v.to_string());
            }
        }
    }
    None
}

pub fn extract_cookie(headers_raw: &str, cookie_name: &str) -> Option<String> {
    for line in headers_raw.lines() {
        if line.to_ascii_lowercase().starts_with("cookie:") {
            let val = line[7..].trim();
            for part in val.split(';') {
                if let Some((k, v)) = part.trim().split_once('=') {
                    if k.trim() == cookie_name {
                        return Some(v.trim().to_string());
                    }
                }
            }
        }
    }
    None
}

pub fn authenticate_request(
    security: &ServerSecurity,
    path_and_query: &str,
    headers_raw: &str,
) -> Option<SessionUser> {
    let candidates = [
        extract_query_param(path_and_query, "token"),
        extract_bearer_token(headers_raw),
        extract_cookie(headers_raw, "velox_session"),
        extract_cookie(headers_raw, "velox_web_token"),
    ];
    for cand in candidates.into_iter().flatten() {
        if let Some(user) = security.verify_session_token(&cand) {
            return Some(user);
        }
    }
    None
}

pub fn verify_tailscale_sso(
    peer: &ClientAccessInfo,
    headers_raw: &str,
    cfg: &TailscaleSsoConfig,
) -> Result<(String, String, Option<String>), String> {
    if !cfg.enabled {
        return Err("Tailscale SSO is disabled in server configuration".to_string());
    }
    if !peer.is_tailscale {
        return Err("Tailscale SSO is only available when connecting over Tailscale.".to_string());
    }

    // 1) Local Tailscale Serve proxy (127.0.0.1 -> tailscaled adds verified Tailscale-User-* headers)
    if peer.is_loopback {
        if let Some(login) = extract_header(headers_raw, "Tailscale-User-Login") {
            let display = extract_header(headers_raw, "Tailscale-User-Name")
                .unwrap_or_else(|| login.clone());
            check_tailscale_allowed(&login, cfg)?;
            return Ok((login.clone(), display, Some(login)));
        }
    }

    // 2) Direct Tailscale peer IP (100.64.0.0/10 or fd7a:115c:a1e0::/48): verify via local `tailscale whois --json`
    let ip_str = peer.ip.to_string();
    let out = Command::new("tailscale")
        .args(["whois", "--json", &ip_str])
        .output()
        .map_err(|e| format!("Failed executing 'tailscale whois': {e}"))?;
    if !out.status.success() {
        let err = String::from_utf8_lossy(&out.stderr);
        return Err(format!("Tailscale peer verification failed for {ip_str}: {err}"));
    }

    let parsed: Value = serde_json::from_slice(&out.stdout)
        .map_err(|e| format!("Invalid tailscale whois JSON: {e}"))?;

    let login = parsed
        .pointer("/UserProfile/LoginName")
        .and_then(|v| v.as_str())
        .or_else(|| parsed.pointer("/Node/ComputedName").and_then(|v| v.as_str()))
        .unwrap_or("")
        .trim()
        .to_string();
    if login.is_empty() {
        return Err(format!("No Tailscale user identity found for {ip_str}"));
    }
    let display = parsed
        .pointer("/UserProfile/DisplayName")
        .and_then(|v| v.as_str())
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| login.clone());

    check_tailscale_allowed(&login, cfg)?;
    let email = if login.contains('@') {
        Some(login.clone())
    } else {
        None
    };
    Ok((login, display, email))
}

fn check_tailscale_allowed(login: &str, cfg: &TailscaleSsoConfig) -> Result<(), String> {
    if cfg.allowed_logins.is_empty() {
        return Ok(());
    }
    let lower = login.to_ascii_lowercase();
    if cfg
        .allowed_logins
        .iter()
        .any(|allowed| allowed.trim().eq_ignore_ascii_case(&lower))
    {
        Ok(())
    } else {
        Err(format!("Tailscale user '{login}' is not in allowedLogins"))
    }
}

pub fn verify_proxy_sso(
    peer: SocketAddr,
    headers_raw: &str,
    cfg: &ProxySsoConfig,
) -> Result<(String, String, Option<String>), String> {
    if !cfg.enabled {
        return Err("Trusted Proxy SSO is disabled".to_string());
    }
    let peer_ip = normalize_ip(peer.ip()).to_string();
    let trusted = cfg
        .trusted_proxies
        .iter()
        .any(|p| p.trim().eq_ignore_ascii_case(&peer_ip));
    if !trusted {
        return Err(format!("Proxy SSO rejected untrusted peer {peer_ip}"));
    }

    let user = extract_header(headers_raw, &cfg.user_header)
        .or_else(|| extract_header(headers_raw, "X-Auth-Request-User"))
        .or_else(|| extract_header(headers_raw, "X-Forwarded-User"))
        .or_else(|| extract_header(headers_raw, &cfg.email_header))
        .ok_or_else(|| format!("Missing SSO identity header '{}'", cfg.user_header))?;

    let email = extract_header(headers_raw, &cfg.email_header)
        .or_else(|| extract_header(headers_raw, "X-Auth-Request-Email"))
        .or_else(|| if user.contains('@') { Some(user.clone()) } else { None });

    if !cfg.allowed_users.is_empty() {
        let lower = user.to_ascii_lowercase();
        let email_lower = email.as_deref().unwrap_or("").to_ascii_lowercase();
        let allowed = cfg.allowed_users.iter().any(|u| {
            let clean = u.trim().to_ascii_lowercase();
            clean == lower || (!email_lower.is_empty() && clean == email_lower)
        });
        if !allowed {
            return Err(format!("User '{user}' is not in proxy.allowedUsers"));
        }
    }

    Ok((user.clone(), user, email))
}

pub async fn build_oidc_authorize_url(
    security: &ServerSecurity,
    host_header: &str,
    proto: &str,
) -> Result<String, String> {
    let cfg = security.snapshot().sso.oidc;
    if !cfg.enabled {
        return Err("OIDC SSO is disabled".to_string());
    }
    if cfg.client_id.trim().is_empty() {
        return Err("OIDC clientId is not configured".to_string());
    }

    let (mut auth_url, mut token_url, mut userinfo_url) = (
        cfg.auth_url.trim().to_string(),
        cfg.token_url.trim().to_string(),
        cfg.userinfo_url.trim().to_string(),
    );

    if (auth_url.is_empty() || token_url.is_empty()) && !cfg.issuer_url.trim().is_empty() {
        let base = cfg.issuer_url.trim().trim_end_matches('/');
        let disc_url = format!("{base}/.well-known/openid-configuration");
        let client = reqwest::Client::builder()
            .timeout(Duration::from_secs(12))
            .build()
            .map_err(|e| format!("HTTP client error: {e}"))?;
        let resp = client
            .get(&disc_url)
            .send()
            .await
            .map_err(|e| format!("Failed OIDC discovery '{disc_url}': {e}"))?;
        let doc: Value = resp
            .json()
            .await
            .map_err(|e| format!("Invalid OIDC discovery JSON: {e}"))?;
        if auth_url.is_empty() {
            auth_url = doc
                .get("authorization_endpoint")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
        }
        if token_url.is_empty() {
            token_url = doc
                .get("token_endpoint")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
        }
        if userinfo_url.is_empty() {
            userinfo_url = doc
                .get("userinfo_endpoint")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
        }
    }

    if auth_url.is_empty() || token_url.is_empty() {
        return Err("OIDC authUrl or tokenUrl missing (check issuerUrl)".to_string());
    }

    let redirect_uri = if !cfg.redirect_url.trim().is_empty() {
        cfg.redirect_url.trim().to_string()
    } else {
        format!("{proto}://{host_header}/api/velox/sso/callback")
    };

    let state = random_token(32);
    let code_verifier = random_token(48);
    let challenge = URL_SAFE_NO_PAD.encode(Sha256::digest(code_verifier.as_bytes()));

    security.store_pending_oidc(
        state.clone(),
        PendingOidcState {
            code_verifier,
            token_url,
            userinfo_url,
            redirect_uri: redirect_uri.clone(),
            created_at: now_unix_secs(),
        },
    );

    let sep = if auth_url.contains('?') { '&' } else { '?' };
    let url = format!(
        "{auth_url}{sep}response_type=code&client_id={}&redirect_uri={}&scope={}&state={}&code_challenge={}&code_challenge_method=S256",
        url_encode(&cfg.client_id),
        url_encode(&redirect_uri),
        url_encode(&cfg.scopes),
        url_encode(&state),
        url_encode(&challenge)
    );
    Ok(url)
}

pub async fn complete_oidc_callback(
    security: &ServerSecurity,
    code: &str,
    state: &str,
) -> Result<SessionUser, String> {
    let pending = security
        .take_pending_oidc(state)
        .ok_or_else(|| "Invalid or expired SSO state".to_string())?;
    let cfg = security.snapshot().sso.oidc;

    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(15))
        .build()
        .map_err(|e| format!("HTTP client error: {e}"))?;

    let mut form_params = vec![
        ("grant_type", "authorization_code".to_string()),
        ("code", code.to_string()),
        ("redirect_uri", pending.redirect_uri.clone()),
        ("client_id", cfg.client_id.clone()),
        ("code_verifier", pending.code_verifier),
    ];
    if !cfg.client_secret.trim().is_empty() {
        form_params.push(("client_secret", cfg.client_secret.clone()));
    }

    let body_encoded = form_params
        .iter()
        .map(|(k, v)| format!("{}={}", url_encode(k), url_encode(v)))
        .collect::<Vec<_>>()
        .join("&");

    let tok_resp = client
        .post(&pending.token_url)
        .header(CONTENT_TYPE, "application/x-www-form-urlencoded")
        .header(ACCEPT, "application/json")
        .header(USER_AGENT, "Velox-IDE-Server/1.0")
        .body(body_encoded)
        .send()
        .await
        .map_err(|e| format!("Token exchange failed: {e}"))?;

    let tok_status = tok_resp.status();
    let tok_json: Value = tok_resp
        .json()
        .await
        .map_err(|e| format!("Token response parse error ({tok_status}): {e}"))?;

    if !tok_status.is_success() {
        return Err(format!("SSO token error ({tok_status}): {tok_json}"));
    }

    let access_token = tok_json
        .get("access_token")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();

    let mut claims = json!({});
    if let Some(id_tok) = tok_json.get("id_token").and_then(|v| v.as_str()) {
        if let Some(decoded) = decode_jwt_payload(id_tok) {
            claims = decoded;
        }
    }

    if !pending.userinfo_url.is_empty() && !access_token.is_empty() {
        if let Ok(ui_resp) = client
            .get(&pending.userinfo_url)
            .header(AUTHORIZATION, format!("Bearer {access_token}"))
            .header(ACCEPT, "application/json")
            .header(USER_AGENT, "Velox-IDE-Server/1.0")
            .send()
            .await
        {
            if let Ok(ui_json) = ui_resp.json::<Value>().await {
                if let (Some(dst), Some(src)) = (claims.as_object_mut(), ui_json.as_object()) {
                    for (k, v) in src {
                        dst.insert(k.clone(), v.clone());
                    }
                }
            }
        }
    }

    let sub = claims
        .get("sub")
        .or_else(|| claims.get("id"))
        .and_then(|v| {
            v.as_str()
                .map(|s| s.to_string())
                .or_else(|| v.as_u64().map(|n| n.to_string()))
        })
        .unwrap_or_default();
    let email = claims
        .get("email")
        .and_then(|v| v.as_str())
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());
    let login = claims
        .get("preferred_username")
        .or_else(|| claims.get("login"))
        .or_else(|| claims.get("email"))
        .and_then(|v| v.as_str())
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| {
            if sub.is_empty() {
                "sso-user".to_string()
            } else {
                sub.clone()
            }
        });
    let name = claims
        .get("name")
        .and_then(|v| v.as_str())
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| login.clone());

    if !cfg.allowed_subjects.is_empty()
        && !cfg
            .allowed_subjects
            .iter()
            .any(|s| s.trim().eq_ignore_ascii_case(&sub))
    {
        return Err(format!("SSO subject '{sub}' is not authorized"));
    }

    if !cfg.allowed_emails.is_empty() {
        let em = email.as_deref().unwrap_or("").to_ascii_lowercase();
        let allowed = !em.is_empty()
            && cfg
                .allowed_emails
                .iter()
                .any(|a| a.trim().eq_ignore_ascii_case(&em));
        if !allowed {
            return Err(format!("SSO email '{em}' is not in oidc.allowedEmails"));
        }
    }

    if !cfg.allowed_domains.is_empty() {
        let domain = email
            .as_deref()
            .and_then(|e| e.split_once('@'))
            .map(|(_, d)| d.to_ascii_lowercase())
            .unwrap_or_default();
        let allowed = !domain.is_empty()
            && cfg
                .allowed_domains
                .iter()
                .any(|d| d.trim().eq_ignore_ascii_case(&domain));
        if !allowed {
            return Err(format!("SSO domain '{domain}' is not in oidc.allowedDomains"));
        }
    }

    Ok(SessionUser {
        login,
        name,
        email,
        method: cfg.provider_name.clone(),
        exp: 0,
    })
}

fn decode_jwt_payload(jwt: &str) -> Option<Value> {
    let mut parts = jwt.split('.');
    let _header = parts.next()?;
    let payload_b64 = parts.next()?;
    let decoded = URL_SAFE_NO_PAD.decode(payload_b64).ok()?;
    serde_json::from_slice(&decoded).ok()
}

pub fn extract_query_param(path_and_query: &str, key: &str) -> Option<String> {
    let (_, query) = path_and_query.split_once('?')?;
    for pair in query.split('&') {
        if let Some((k, v)) = pair.split_once('=') {
            if k == key {
                return Some(url_decode(v));
            }
        }
    }
    None
}

pub fn extract_bearer_token(headers_raw: &str) -> Option<String> {
    for line in headers_raw.lines() {
        if line.to_ascii_lowercase().starts_with("authorization:") {
            let val = line[14..].trim();
            if let Some(tok) = val
                .strip_prefix("Bearer ")
                .or_else(|| val.strip_prefix("bearer "))
            {
                return Some(tok.trim().to_string());
            }
        }
    }
    None
}

pub fn url_decode(raw: &str) -> String {
    let bytes = raw.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let Ok(hex) = std::str::from_utf8(&bytes[i + 1..i + 3]) {
                if let Ok(val) = u8::from_str_radix(hex, 16) {
                    out.push(val);
                    i += 3;
                    continue;
                }
            }
        } else if bytes[i] == b'+' {
            out.push(b' ');
            i += 1;
            continue;
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

pub fn url_encode(raw: &str) -> String {
    let mut out = String::with_capacity(raw.len());
    for b in raw.bytes() {
        if b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.' | b'~') {
            out.push(b as char);
        } else {
            out.push_str(&format!("%{b:02X}"));
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validates_local_and_tailscale_ips() {
        assert!(is_local_network_ip("127.0.0.1".parse().unwrap()));
        assert!(is_local_network_ip("192.168.1.42".parse().unwrap()));
        assert!(is_local_network_ip("10.0.0.5".parse().unwrap()));
        assert!(is_local_network_ip("172.20.0.1".parse().unwrap()));
        assert!(is_tailscale_ip("100.64.0.1".parse().unwrap()));
        assert!(is_tailscale_ip("100.127.255.254".parse().unwrap()));
        assert!(is_tailscale_ip("fd7a:115c:a1e0::1".parse().unwrap()));
        // Must reject public IPs
        assert!(!is_local_network_ip("8.8.8.8".parse().unwrap()));
        assert!(!is_tailscale_ip("8.8.8.8".parse().unwrap()));
        assert!(!is_tailscale_ip("100.128.0.1".parse().unwrap()));
    }
}
