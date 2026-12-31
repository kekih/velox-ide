use reqwest::{Client, NoProxy, Proxy};
use serde::{Deserialize, Serialize};
use std::sync::RwLock;
use std::time::{Duration, Instant};
use crate::rt::State;

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProxyConfig {
    #[serde(default)]
    pub enabled: bool,
    #[serde(default = "default_protocol")]
    pub protocol: String,
    #[serde(default)]
    pub host: String,
    #[serde(default = "default_port")]
    pub port: u16,
    #[serde(default)]
    pub username: String,
    #[serde(default)]
    pub password: String,
    #[serde(default = "default_true")]
    pub bypass_local: bool,
    #[serde(default = "default_true")]
    pub scope_ai: bool,
    #[serde(default = "default_true")]
    pub scope_mcp: bool,
    #[serde(default = "default_true")]
    pub scope_updater: bool,
}

fn default_protocol() -> String {
    "socks5h".to_string()
}

fn default_port() -> u16 {
    10808
}

fn default_true() -> bool {
    true
}

impl Default for ProxyConfig {
    fn default() -> Self {
        Self {
            enabled: false,
            protocol: default_protocol(),
            host: "127.0.0.1".to_string(),
            port: default_port(),
            username: String::new(),
            password: String::new(),
            bypass_local: true,
            scope_ai: true,
            scope_mcp: true,
            scope_updater: true,
        }
    }
}

#[derive(Copy, Clone, Debug, PartialEq, Eq)]
pub enum ProxyScope {
    Ai,
    Mcp,
    Updater,
    Always,
}

pub struct ProxyState {
    config: RwLock<ProxyConfig>,
}

impl ProxyState {
    pub fn new() -> Self {
        Self {
            config: RwLock::new(ProxyConfig::default()),
        }
    }

    pub fn from_config(cfg: ProxyConfig) -> Self {
        Self {
            config: RwLock::new(cfg),
        }
    }

    pub fn get_config(&self) -> ProxyConfig {
        self.config
            .read()
            .map(|g| g.clone())
            .unwrap_or_default()
    }

    pub fn set_config(&self, cfg: ProxyConfig) {
        if let Ok(mut guard) = self.config.write() {
            *guard = cfg;
        }
    }

    pub fn build_client(&self, scope: ProxyScope, timeout: Duration) -> Result<Client, String> {
        let cfg = self.get_config();
        build_client_with_config(&cfg, scope, timeout)
    }
}

pub fn normalize_proxy_url(cfg: &ProxyConfig) -> Result<String, String> {
    let mut host = cfg.host.trim().to_string();
    for prefix in ["socks5h://", "socks5://", "https://", "http://"] {
        if host.to_lowercase().starts_with(prefix) {
            host = host[prefix.len()..].to_string();
            break;
        }
    }
    if let Some((h, _p)) = host.rsplit_once(':') {
        if !h.contains('[') && !h.is_empty() {
            host = h.to_string();
        }
    }
    host = host.trim_end_matches('/').to_string();
    if host.is_empty() {
        return Err("Proxy host is empty".to_string());
    }
    if cfg.port == 0 {
        return Err("Proxy port must be greater than 0".to_string());
    }

    let scheme = match cfg.protocol.trim().to_lowercase().as_str() {
        "http" => "http",
        "https" => "https",
        "socks5" => "socks5",
        _ => "socks5h",
    };

    Ok(format!("{scheme}://{host}:{}", cfg.port))
}

pub fn build_client_with_config(
    cfg: &ProxyConfig,
    scope: ProxyScope,
    timeout: Duration,
) -> Result<Client, String> {
    let mut builder = Client::builder().timeout(timeout);

    let scope_enabled = match scope {
        ProxyScope::Ai => cfg.scope_ai,
        ProxyScope::Mcp => cfg.scope_mcp,
        ProxyScope::Updater => cfg.scope_updater,
        ProxyScope::Always => true,
    };

    if cfg.enabled && scope_enabled && !cfg.host.trim().is_empty() && cfg.port > 0 {
        let proxy_url = normalize_proxy_url(cfg)?;
        let mut proxy = Proxy::all(&proxy_url)
            .map_err(|e| format!("Invalid proxy configuration ({proxy_url}): {e}"))?;

        if !cfg.username.trim().is_empty() {
            proxy = proxy.basic_auth(cfg.username.trim(), &cfg.password);
        }

        if cfg.bypass_local {
            proxy = proxy.no_proxy(NoProxy::from_string(
                "localhost,127.0.0.1,::1,.local",
            ));
        }

        builder = builder.proxy(proxy);
    }

    builder
        .build()
        .map_err(|e| format!("Failed creating HTTP client: {e}"))
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProxyTestResult {
    pub ok: bool,
    pub status: Option<u16>,
    pub latency_ms: u64,
    pub proxy_used: String,
    pub message: String,
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub fn proxy_apply_config(state: State<'_, ProxyState>, config: ProxyConfig) -> Result<(), String> {
    if config.enabled && !config.host.trim().is_empty() && config.port > 0 {
        let _ = normalize_proxy_url(&config)?;
    }
    state.set_config(config);
    Ok(())
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub async fn proxy_test_connection(
    config: ProxyConfig,
    test_url: Option<String>,
) -> Result<ProxyTestResult, String> {
    let target = test_url
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or("https://api.openai.com/v1/models")
        .to_string();

    let proxy_label = if config.enabled {
        normalize_proxy_url(&config)?
    } else {
        "Direct (no proxy)".to_string()
    };

    let client = build_client_with_config(&config, ProxyScope::Always, Duration::from_secs(12))?;
    let started = Instant::now();

    match client
        .get(&target)
        .header("User-Agent", "Velox-IDE-ProxyCheck")
        .send()
        .await
    {
        Ok(resp) => {
            let latency_ms = started.elapsed().as_millis() as u64;
            let status = resp.status().as_u16();
            Ok(ProxyTestResult {
                ok: true,
                status: Some(status),
                latency_ms,
                proxy_used: proxy_label,
                message: format!("Connected (HTTP {status}) in {latency_ms} ms"),
            })
        }
        Err(err) => {
            let latency_ms = started.elapsed().as_millis() as u64;
            Ok(ProxyTestResult {
                ok: false,
                status: None,
                latency_ms,
                proxy_used: proxy_label,
                message: format!("Connection failed: {err}"),
            })
        }
    }
}
