use ignore::WalkBuilder;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::{BTreeMap, HashMap, HashSet};
use std::fs;
use std::path::Path;
use std::sync::{Arc, Mutex};
use std::time::{SystemTime, UNIX_EPOCH};
use crate::rt::State;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;
use tokio::sync::watch;

#[cfg(windows)]
use std::os::windows::process::CommandExt;

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DetectedWorkspaceMode {
    pub mode: String,
    pub confidence: f32,
    pub reason_ru: String,
    pub reason_en: String,
    pub detected_stack: Vec<String>,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ArchNode {
    pub id: String,
    pub label: String,
    pub rel_path: String,
    pub abs_path: String,
    pub ext: String,
    pub layer: String,
    pub group_name: String,
    pub lines: usize,
    pub size_bytes: u64,
    pub symbols: Vec<String>,
    pub imports_raw: Vec<String>,
    pub x: i32,
    pub y: i32,
    pub width: i32,
    pub height: i32,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ArchEdge {
    pub id: String,
    pub from: String,
    pub to: String,
    pub label: String,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectArchitectureGraph {
    pub workspace_name: String,
    pub root_path: String,
    pub total_files: usize,
    pub total_edges: usize,
    pub total_lines: usize,
    pub layers: BTreeMap<String, usize>,
    pub languages: BTreeMap<String, usize>,
    pub nodes: Vec<ArchNode>,
    pub edges: Vec<ArchEdge>,
    pub obsidian_canvas_json: String,
    pub markdown_summary: String,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RuntimeTraceSpan {
    pub id: String,
    pub source_module: String,
    pub target_module: String,
    pub kind: String,
    pub method: String,
    pub route_or_op: String,
    pub status: u16,
    pub latency_ms: u64,
    pub payload_bytes: u64,
    pub error: Option<String>,
    pub timestamp_ms: u64,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RuntimeProcessInfo {
    pub pid: u32,
    pub name: String,
    pub cpu_or_mem: String,
    pub command_line: String,
    pub ports: Vec<u16>,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RuntimeModuleStats {
    pub module_id: String,
    pub label: String,
    pub active: bool,
    pub requests: u64,
    pub errors: u64,
    pub avg_latency_ms: u64,
    pub max_latency_ms: u64,
    pub hotspot: bool,
    pub last_op: String,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RuntimeTwinSnapshot {
    pub collector_running: bool,
    pub collector_url: Option<String>,
    pub port: Option<u16>,
    pub processes: Vec<RuntimeProcessInfo>,
    pub modules: Vec<RuntimeModuleStats>,
    pub recent_spans: Vec<RuntimeTraceSpan>,
    pub active_edge_keys: Vec<String>,
}

pub struct ExperimentalRuntimeState {
    collector_running: Mutex<bool>,
    port: Mutex<Option<u16>>,
    shutdown_tx: Mutex<Option<watch::Sender<bool>>>,
    spans: Arc<Mutex<Vec<RuntimeTraceSpan>>>,
    cached_processes: Mutex<(u64, Vec<RuntimeProcessInfo>)>,
}

impl ExperimentalRuntimeState {
    pub fn new() -> Self {
        Self {
            collector_running: Mutex::new(false),
            port: Mutex::new(None),
            shutdown_tx: Mutex::new(None),
            spans: Arc::new(Mutex::new(Vec::new())),
            cached_processes: Mutex::new((0, Vec::new())),
        }
    }
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn normalize_sep(p: &Path) -> String {
    p.to_string_lossy().replace('\\', "/")
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub fn exp_detect_workspace_mode(root_path: String) -> Result<DetectedWorkspaceMode, String> {
    let root = Path::new(&root_path);
    if !root.is_dir() {
        return Err("Workspace path does not exist".to_string());
    }

    let mut has_pom = root.join("pom.xml").is_file();
    let mut has_gradle = root.join("build.gradle").is_file() || root.join("build.gradle.kts").is_file();
    let mut has_android_manifest = root.join("AndroidManifest.xml").is_file()
        || root.join("app/src/main/AndroidManifest.xml").is_file()
        || root.join("src/main/AndroidManifest.xml").is_file();
    let mut has_android_gradle = false;
    let mut has_mc_marker = root.join("src/main/resources/plugin.yml").is_file()
        || root.join("src/main/resources/paper-plugin.yml").is_file()
        || root.join("src/main/resources/bungee.yml").is_file()
        || root.join("src/main/resources/velocity-plugin.json").is_file()
        || root.join("src/main/resources/fabric.mod.json").is_file()
        || root.join("src/main/resources/META-INF/mods.toml").is_file()
        || root.join("src/main/resources/META-INF/neoforge.mods.toml").is_file();

    let mut has_py_manifest = root.join("pyproject.toml").is_file()
        || root.join("requirements.txt").is_file()
        || root.join("manage.py").is_file()
        || root.join("setup.py").is_file()
        || root.join("Pipfile").is_file();

    let mut has_pkg_json = root.join("package.json").is_file();
    let mut has_cargo = root.join("Cargo.toml").is_file();

    for cand in ["build.gradle", "build.gradle.kts", "app/build.gradle", "app/build.gradle.kts"] {
        let p = root.join(cand);
        if p.is_file() {
            has_gradle = true;
            if let Ok(txt) = fs::read_to_string(&p) {
                if txt.contains("com.android.application") || txt.contains("com.android.library") || txt.contains("android {") {
                    has_android_gradle = true;
                }
                if txt.contains("fabric-loom") || txt.contains("net.neoforged") || txt.contains("net.minecraftforge") || txt.contains("papermc") {
                    has_mc_marker = true;
                }
            }
        }
    }

    if let Ok(pom_txt) = fs::read_to_string(root.join("pom.xml")) {
        has_pom = true;
        if pom_txt.contains("paper-api") || pom_txt.contains("spigot-api") || pom_txt.contains("purpur") || pom_txt.contains("velocity-api") || pom_txt.contains("bungeecord") {
            has_mc_marker = true;
        }
    }

    let mut java_count = 0usize;
    let mut py_count = 0usize;
    let mut web_count = 0usize;
    let mut rust_count = 0usize;
    let mut kt_count = 0usize;

    let walker = WalkBuilder::new(root)
        .max_depth(Some(3))
        .filter_entry(|e| {
            let name = e.file_name().to_string_lossy();
            !matches!(
                name.as_ref(),
                "node_modules" | ".git" | "target" | "dist" | "build" | ".gradle" | ".venv" | "__pycache__"
            )
        })
        .build();

    for dent in walker.flatten() {
        let p = dent.path();
        if !p.is_file() {
            continue;
        }
        let fname = p.file_name().and_then(|s| s.to_str()).unwrap_or("");
        if fname == "AndroidManifest.xml" {
            has_android_manifest = true;
        } else if matches!(fname, "plugin.yml" | "fabric.mod.json" | "bungee.yml" | "velocity-plugin.json") {
            has_mc_marker = true;
        } else if fname == "package.json" {
            has_pkg_json = true;
        } else if fname == "Cargo.toml" {
            has_cargo = true;
        } else if fname == "requirements.txt" || fname == "pyproject.toml" {
            has_py_manifest = true;
        }

        match p.extension().and_then(|s| s.to_str()).map(|s| s.to_lowercase()).as_deref() {
            Some("java") => java_count += 1,
            Some("py") => py_count += 1,
            Some("kt" | "kts") => kt_count += 1,
            Some("rs") => rust_count += 1,
            Some("ts" | "tsx" | "js" | "jsx" | "html" | "css") => web_count += 1,
            _ => {}
        }
    }

    let mut stack = Vec::new();
    if has_mc_marker {
        stack.push("Minecraft".to_string());
    }
    if has_pom {
        stack.push("Maven".to_string());
    }
    if has_gradle {
        stack.push("Gradle".to_string());
    }
    if has_android_manifest || has_android_gradle {
        stack.push("Android SDK".to_string());
    }
    if has_py_manifest || py_count > 0 {
        stack.push("Python".to_string());
    }
    if has_pkg_json || web_count > 0 {
        stack.push("JS/TS/Web".to_string());
    }
    if has_cargo || rust_count > 0 {
        stack.push("Rust".to_string());
    }

    if has_android_manifest || has_android_gradle {
        return Ok(DetectedWorkspaceMode {
            mode: "android".to_string(),
            confidence: 0.96,
            reason_ru: "Обнаружен Android-проект (AndroidManifest.xml / Android Gradle)".to_string(),
            reason_en: "Detected Android project (AndroidManifest.xml / Android Gradle)".to_string(),
            detected_stack: stack,
        });
    }

    if has_mc_marker || has_pom || (has_gradle && (java_count > 0 || !has_pkg_json)) || (java_count >= 2 && java_count >= py_count && java_count >= web_count) {
        let desc_ru = if has_mc_marker {
            "Обнаружен Minecraft (Plugin / Mod / Proxy) Java-проект"
        } else if has_pom {
            "Обнаружен Java Maven проект (pom.xml)"
        } else if has_gradle {
            "Обнаружен Java Gradle проект (build.gradle)"
        } else {
            "Обнаружен Java-проект (*.java)"
        };
        let desc_en = if has_mc_marker {
            "Detected Minecraft (Plugin / Mod / Proxy) Java project"
        } else if has_pom {
            "Detected Java Maven project (pom.xml)"
        } else if has_gradle {
            "Detected Java Gradle project (build.gradle)"
        } else {
            "Detected Java codebase (*.java)"
        };
        return Ok(DetectedWorkspaceMode {
            mode: "idea".to_string(),
            confidence: if has_mc_marker { 0.98 } else { 0.9 },
            reason_ru: desc_ru.to_string(),
            reason_en: desc_en.to_string(),
            detected_stack: stack,
        });
    }

    if has_py_manifest || (py_count >= 2 && py_count > web_count && py_count > java_count && py_count > kt_count) {
        return Ok(DetectedWorkspaceMode {
            mode: "pycharm".to_string(),
            confidence: if has_py_manifest { 0.94 } else { 0.82 },
            reason_ru: if has_py_manifest {
                "Обнаружен Python-проект (pyproject.toml / requirements.txt / manage.py)".to_string()
            } else {
                "Обнаружен Python-код (*.py)".to_string()
            },
            reason_en: if has_py_manifest {
                "Detected Python project (pyproject.toml / requirements.txt)".to_string()
            } else {
                "Detected Python source files (*.py)".to_string()
            },
            detected_stack: stack,
        });
    }

    Ok(DetectedWorkspaceMode {
        mode: "standard".to_string(),
        confidence: 0.85,
        reason_ru: if has_pkg_json || has_cargo {
            "Обнаружен Web / Node / Rust проект — оптимален Обычный режим".to_string()
        } else {
            "Смешанный или общий проект — Обычный режим".to_string()
        },
        reason_en: if has_pkg_json || has_cargo {
            "Detected Web / Node / Rust project — Standard mode".to_string()
        } else {
            "General workspace — Standard mode".to_string()
        },
        detected_stack: stack,
    })
}

fn classify_file_layer(rel_path: &str, ext: &str) -> (&'static str, &'static str) {
    let lower = rel_path.to_lowercase();
    match ext {
        "css" | "scss" | "sass" | "less" => ("styles", "Styles"),
        "html" | "htm" | "vue" | "svelte" => ("frontend", "Frontend UI"),
        "tsx" | "jsx" => ("frontend", "Frontend UI"),
        "rs" => ("backend", "Rust Backend"),
        "java" => {
            if lower.contains("command") || lower.contains("listener") || lower.contains("handler") {
                ("controllers", "Handlers / Commands")
            } else {
                ("backend", "Java Core")
            }
        }
        "py" => ("backend", "Python Backend"),
        "go" | "c" | "cpp" | "cc" | "h" => ("backend", "Native / Backend"),
        "ts" | "js" | "mjs" | "cjs" => {
            if lower.contains("api") || lower.contains("server") || lower.contains("route") || lower.contains("service") || lower.contains("store") || lower.contains("utils") {
                ("services", "Services & Utils")
            } else if lower.contains("component") || lower.contains("view") || lower.contains("page") || lower.contains("modal") {
                ("frontend", "Frontend UI")
            } else {
                ("services", "Scripts & Modules")
            }
        }
        "json" | "toml" | "yml" | "yaml" | "xml" | "gradle" | "kts" | "properties" => ("config", "Config & Build"),
        "md" | "txt" | "canvas" => ("docs", "Documentation"),
        _ => ("other", "Resources"),
    }
}

fn extract_symbols_and_imports(content: &str, ext: &str) -> (Vec<String>, Vec<String>) {
    let mut symbols = Vec::new();
    let mut imports = Vec::new();
    let mut seen_sym = HashSet::new();
    let mut seen_imp = HashSet::new();

    for line in content.lines().take(1800) {
        let trimmed = line.trim();
        if trimmed.is_empty() || trimmed.starts_with("//") || trimmed.starts_with('#') || trimmed.starts_with("/*") {
            continue;
        }

        // Imports detection
        if matches!(ext, "ts" | "tsx" | "js" | "jsx" | "mjs" | "cjs" | "vue" | "svelte") {
            if let Some(pos) = trimmed.find("from ") {
                let rest = trimmed[pos + 5..].trim();
                if let Some(q) = rest.strip_prefix('"').or_else(|| rest.strip_prefix('\'')) {
                    if let Some(end) = q.find('"').or_else(|| q.find('\'')) {
                        let target = q[..end].trim().to_string();
                        if !target.is_empty() && seen_imp.insert(target.clone()) {
                            imports.push(target);
                        }
                    }
                }
            } else if let Some(pos) = trimmed.find("require(") {
                let rest = trimmed[pos + 8..].trim();
                if let Some(q) = rest.strip_prefix('"').or_else(|| rest.strip_prefix('\'')) {
                    if let Some(end) = q.find('"').or_else(|| q.find('\'')) {
                        let target = q[..end].trim().to_string();
                        if !target.is_empty() && seen_imp.insert(target.clone()) {
                            imports.push(target);
                        }
                    }
                }
            }
        } else if ext == "rs" {
            if let Some(rest) = trimmed.strip_prefix("use ") {
                let clean = rest.trim_end_matches(';').trim().to_string();
                if (clean.starts_with("crate::") || clean.starts_with("super::")) && seen_imp.insert(clean.clone()) {
                    imports.push(clean);
                }
            } else if let Some(rest) = trimmed.strip_prefix("mod ") {
                let clean = rest.trim_end_matches(';').trim().to_string();
                if !clean.is_empty() && !clean.contains('{') && seen_imp.insert(clean.clone()) {
                    imports.push(clean);
                }
            }
        } else if ext == "java" || ext == "kt" {
            if let Some(rest) = trimmed.strip_prefix("import ") {
                let clean = rest.trim_end_matches(';').trim().to_string();
                if !clean.starts_with("java.") && !clean.starts_with("javax.") && seen_imp.insert(clean.clone()) {
                    imports.push(clean);
                }
            }
        } else if ext == "py" {
            if let Some(rest) = trimmed.strip_prefix("from ") {
                if let Some(mod_name) = rest.split_whitespace().next() {
                    let clean = mod_name.to_string();
                    if seen_imp.insert(clean.clone()) {
                        imports.push(clean);
                    }
                }
            } else if let Some(rest) = trimmed.strip_prefix("import ") {
                if let Some(mod_name) = rest.split(',').next().and_then(|s| s.split_whitespace().next()) {
                    let clean = mod_name.to_string();
                    if seen_imp.insert(clean.clone()) {
                        imports.push(clean);
                    }
                }
            }
        } else if ext == "html" || ext == "htm" {
            for attr in ["src=\"", "href=\""] {
                if let Some(pos) = trimmed.find(attr) {
                    let rest = &trimmed[pos + attr.len()..];
                    if let Some(end) = rest.find('"') {
                        let val = rest[..end].trim().to_string();
                        if !val.starts_with("http") && !val.starts_with('#') && !val.is_empty() && seen_imp.insert(val.clone()) {
                            imports.push(val);
                        }
                    }
                }
            }
        }

        // Symbols extraction (max 8 per node)
        if symbols.len() < 8 {
            let sym_candidate: Option<String> = if matches!(ext, "ts" | "tsx" | "js" | "jsx") {
                for kw in ["export async function ", "export function ", "async function ", "function ", "export class ", "class ", "export interface ", "interface ", "export const "] {
                    if let Some(rest) = trimmed.strip_prefix(kw) {
                        let name: String = rest.chars().take_while(|c| c.is_ascii_alphanumeric() || *c == '_').collect();
                        if !name.is_empty() && seen_sym.insert(name.clone()) {
                            symbols.push(name);
                        }
                        break;
                    }
                }
                None
            } else if ext == "rs" {
                for kw in ["pub async fn ", "pub fn ", "async fn ", "fn ", "pub struct ", "struct ", "pub enum "] {
                    if let Some(rest) = trimmed.strip_prefix(kw) {
                        let name: String = rest.chars().take_while(|c| c.is_ascii_alphanumeric() || *c == '_').collect();
                        if !name.is_empty() && seen_sym.insert(name.clone()) {
                            symbols.push(name);
                        }
                        break;
                    }
                }
                None
            } else if ext == "java" || ext == "kt" {
                for kw in ["public class ", "public interface ", "public enum ", "class ", "interface ", "fun ", "public void ", "public static "] {
                    if let Some(rest) = trimmed.strip_prefix(kw) {
                        let name: String = rest.chars().take_while(|c| c.is_ascii_alphanumeric() || *c == '_').collect();
                        if !name.is_empty() && seen_sym.insert(name.clone()) {
                            symbols.push(name);
                        }
                        break;
                    }
                }
                None
            } else if ext == "py" {
                for kw in ["async def ", "def ", "class "] {
                    if let Some(rest) = trimmed.strip_prefix(kw) {
                        let name: String = rest.chars().take_while(|c| c.is_ascii_alphanumeric() || *c == '_').collect();
                        if !name.is_empty() && seen_sym.insert(name.clone()) {
                            symbols.push(name);
                        }
                        break;
                    }
                }
                None
            } else {
                None
            };
            let _ = sym_candidate;
        }
    }

    (symbols, imports)
}

fn resolve_import_to_node<'a>(
    source_rel: &str,
    raw_import: &str,
    nodes_by_rel: &'a HashMap<String, usize>,
    nodes: &[ArchNode],
) -> Option<usize> {
    let imp = raw_import.trim();
    if imp.is_empty() {
        return None;
    }

    // Relative JS/TS/HTML paths
    if imp.starts_with("./") || imp.starts_with("../") {
        let base_dir = Path::new(source_rel).parent().unwrap_or_else(|| Path::new(""));
        let joined = base_dir.join(imp);
        let mut norm_parts: Vec<String> = Vec::new();
        for comp in joined.components() {
            match comp {
                std::path::Component::ParentDir => {
                    norm_parts.pop();
                }
                std::path::Component::Normal(os) => {
                    norm_parts.push(os.to_string_lossy().to_string());
                }
                _ => {}
            }
        }
        let base_rel = norm_parts.join("/");
        for cand in [
            base_rel.clone(),
            format!("{base_rel}.ts"),
            format!("{base_rel}.tsx"),
            format!("{base_rel}.js"),
            format!("{base_rel}.jsx"),
            format!("{base_rel}.css"),
            format!("{base_rel}/index.ts"),
            format!("{base_rel}/index.tsx"),
            format!("{base_rel}/index.js"),
        ] {
            if let Some(&idx) = nodes_by_rel.get(&cand) {
                return Some(idx);
            }
        }
    }

    // Rust crate::foo or mod foo
    if let Some(rest) = imp.strip_prefix("crate::") {
        let mod_seg = rest.split("::").next().unwrap_or("");
        for (idx, n) in nodes.iter().enumerate() {
            if n.ext == "rs" && (n.label == format!("{mod_seg}.rs") || n.rel_path.ends_with(&format!("/{mod_seg}/mod.rs"))) {
                return Some(idx);
            }
        }
    }

    // Direct filename / Java class / Python module match
    let last_token = imp
        .trim_start_matches('.')
        .rsplit(['/', '.', ':'])
        .next()
        .unwrap_or("");
    if !last_token.is_empty() && last_token != "*" {
        for (idx, n) in nodes.iter().enumerate() {
            let stem = Path::new(&n.label)
                .file_stem()
                .and_then(|s| s.to_str())
                .unwrap_or("");
            if stem == last_token && n.rel_path != source_rel {
                return Some(idx);
            }
        }
    }

    None
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub fn exp_analyze_project_graph(root_path: String) -> Result<ProjectArchitectureGraph, String> {
    let root = Path::new(&root_path);
    if !root.is_dir() {
        return Err("Workspace folder does not exist".to_string());
    }

    let workspace_name = root
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("Project")
        .to_string();

    let mut nodes: Vec<ArchNode> = Vec::new();
    let mut layers: BTreeMap<String, usize> = BTreeMap::new();
    let mut languages: BTreeMap<String, usize> = BTreeMap::new();
    let mut total_lines = 0usize;

    let walker = WalkBuilder::new(root)
        .filter_entry(|e| {
            let name = e.file_name().to_string_lossy();
            !matches!(
                name.as_ref(),
                "node_modules" | ".git" | "target" | "dist" | "build" | ".next" | ".gradle" | ".venv" | "__pycache__" | ".idea"
            )
        })
        .build();

    for dent in walker.flatten() {
        if nodes.len() >= 220 {
            break;
        }
        let path = dent.path();
        if !path.is_file() {
            continue;
        }
        let ext = path
            .extension()
            .and_then(|s| s.to_str())
            .map(|s| s.to_lowercase())
            .unwrap_or_default();
        if !matches!(
            ext.as_str(),
            "ts" | "tsx" | "js" | "jsx" | "mjs" | "cjs" | "rs" | "java" | "kt" | "kts" | "py" | "go" | "html" | "htm" | "css" | "scss" | "json" | "toml" | "yml" | "yaml" | "md"
        ) {
            continue;
        }

        let rel_path = path
            .strip_prefix(root)
            .map(normalize_sep)
            .unwrap_or_else(|_| normalize_sep(path));
        let label = path
            .file_name()
            .and_then(|s| s.to_str())
            .unwrap_or(&rel_path)
            .to_string();
        let meta = fs::metadata(path).ok();
        let size_bytes = meta.map(|m| m.len()).unwrap_or(0);
        if size_bytes > 512_000 {
            continue;
        }

        let content = fs::read_to_string(path).unwrap_or_default();
        let lines = content.lines().count();
        total_lines += lines;

        let (layer, group_name) = classify_file_layer(&rel_path, &ext);
        let (symbols, imports_raw) = extract_symbols_and_imports(&content, &ext);

        *layers.entry(layer.to_string()).or_insert(0) += 1;
        *languages.entry(if ext.is_empty() { "other".to_string() } else { ext.clone() }).or_insert(0) += 1;

        let id = format!("n{}", nodes.len() + 1);
        nodes.push(ArchNode {
            id,
            label,
            rel_path,
            abs_path: normalize_sep(path),
            ext,
            layer: layer.to_string(),
            group_name: group_name.to_string(),
            lines,
            size_bytes,
            symbols,
            imports_raw,
            x: 0,
            y: 0,
            width: 280,
            height: 120,
        });
    }

    // Layered multi-column grid coordinates for clean Obsidian & IDE canvas rendering
    let layer_order = ["frontend", "controllers", "services", "backend", "styles", "config", "docs", "other"];
    let mut per_layer_indices: HashMap<String, Vec<usize>> = HashMap::new();
    for (idx, n) in nodes.iter().enumerate() {
        per_layer_indices.entry(n.layer.clone()).or_default().push(idx);
    }

    let mut cursor_x = 0i32;
    let mut obsidian_nodes: Vec<Value> = Vec::new();
    let layer_color = |l: &str| match l {
        "frontend" => "4",
        "controllers" => "2",
        "services" => "5",
        "backend" => "1",
        "styles" => "6",
        "config" => "3",
        _ => "5",
    };

    let node_w: i32 = 300;
    let node_h: i32 = 136;
    let cell_w: i32 = 345;
    let cell_h: i32 = 178;
    let pad_x: i32 = 30;
    let pad_top: i32 = 64;
    let pad_bottom: i32 = 30;

    for l in layer_order {
        if let Some(indices) = per_layer_indices.get(l) {
            if indices.is_empty() {
                continue;
            }
            let count = indices.len();
            let sub_cols: usize = if count >= 10 {
                3
            } else if count >= 5 {
                2
            } else {
                1
            };
            let rows = (count + sub_cols - 1) / sub_cols;
            let group_w = pad_x * 2 + ((sub_cols as i32) - 1) * cell_w + node_w;
            let group_h = pad_top + pad_bottom + ((rows as i32) - 1) * cell_h + node_h;
            let group_label = nodes[indices[0]].group_name.clone();

            obsidian_nodes.push(json!({
                "id": format!("group_{l}"),
                "type": "group",
                "x": cursor_x,
                "y": 0,
                "width": group_w,
                "height": group_h,
                "color": layer_color(l),
                "label": group_label
            }));

            for (pos, &node_idx) in indices.iter().enumerate() {
                let col = (pos % sub_cols) as i32;
                let row = (pos / sub_cols) as i32;
                let nx = cursor_x + pad_x + col * cell_w;
                let ny = pad_top + row * cell_h;
                nodes[node_idx].x = nx;
                nodes[node_idx].y = ny;
                nodes[node_idx].width = node_w;
                nodes[node_idx].height = node_h;

                let n = &nodes[node_idx];
                let syms_preview = if n.symbols.is_empty() {
                    String::from("—")
                } else {
                    n.symbols.iter().take(3).cloned().collect::<Vec<_>>().join(", ")
                };
                obsidian_nodes.push(json!({
                    "id": n.id,
                    "type": "text",
                    "x": nx,
                    "y": ny,
                    "width": node_w,
                    "height": node_h,
                    "color": layer_color(&n.layer),
                    "text": format!("### {}\n`{}` ({} L)\n{}", n.label, n.rel_path, n.lines, syms_preview)
                }));
            }
            cursor_x += group_w + 170;
        }
    }

    let nodes_by_rel: HashMap<String, usize> = nodes
        .iter()
        .enumerate()
        .map(|(i, n)| (n.rel_path.clone(), i))
        .collect();

    let mut edges: Vec<ArchEdge> = Vec::new();
    let mut obsidian_edges: Vec<Value> = Vec::new();
    let mut seen_edges = HashSet::new();

    for src_idx in 0..nodes.len() {
        let src_rel = nodes[src_idx].rel_path.clone();
        let src_id = nodes[src_idx].id.clone();
        let raw_list = nodes[src_idx].imports_raw.clone();
        for imp in raw_list {
            if let Some(dst_idx) = resolve_import_to_node(&src_rel, &imp, &nodes_by_rel, &nodes) {
                let dst_id = nodes[dst_idx].id.clone();
                if src_id != dst_id && seen_edges.insert((src_id.clone(), dst_id.clone())) {
                    let edge_id = format!("e{}", edges.len() + 1);
                    let src_n = &nodes[src_idx];
                    let dst_n = &nodes[dst_idx];
                    let (from_side, to_side) = if dst_n.x > src_n.x + src_n.width / 2 {
                        ("right", "left")
                    } else if dst_n.x + dst_n.width / 2 < src_n.x {
                        ("left", "right")
                    } else if dst_n.y >= src_n.y {
                        ("bottom", "top")
                    } else {
                        ("top", "bottom")
                    };
                    obsidian_edges.push(json!({
                        "id": edge_id,
                        "fromNode": src_id,
                        "fromSide": from_side,
                        "toNode": dst_id,
                        "toSide": to_side
                    }));
                    edges.push(ArchEdge {
                        id: edge_id,
                        from: src_id.clone(),
                        to: dst_id,
                        label: imp,
                    });
                }
            }
        }
    }

    let canvas_doc = json!({
        "nodes": obsidian_nodes,
        "edges": obsidian_edges
    });
    let obsidian_canvas_json =
        serde_json::to_string_pretty(&canvas_doc).unwrap_or_else(|_| "{}".to_string());

    let mut md = format!(
        "# {} — Цифровая модель архитектуры\n\n- Файлов: **{}**\n- Связей: **{}**\n- Строк кода: **{}**\n\n## Слои\n",
        workspace_name,
        nodes.len(),
        edges.len(),
        total_lines
    );
    for (k, v) in &layers {
        md.push_str(&format!("- **{}**: {} файлов\n", k, v));
    }
    md.push_str("\n## Ключевые модули\n");
    for n in nodes.iter().take(40) {
        md.push_str(&format!(
            "- `{}` ({}, {} строк) {}\n",
            n.rel_path,
            n.group_name,
            n.lines,
            if n.symbols.is_empty() {
                String::new()
            } else {
                format!("— `[{}]`", n.symbols.join(", "))
            }
        ));
    }

    Ok(ProjectArchitectureGraph {
        workspace_name,
        root_path: normalize_sep(root),
        total_files: nodes.len(),
        total_edges: edges.len(),
        total_lines,
        layers,
        languages,
        nodes,
        edges,
        obsidian_canvas_json,
        markdown_summary: md,
    })
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub fn exp_export_obsidian_canvas(
    root_path: String,
    target_path: Option<String>,
) -> Result<String, String> {
    let graph = exp_analyze_project_graph(root_path.clone())?;
    let out_path = match target_path {
        Some(p) if !p.trim().is_empty() => Path::new(p.trim()).to_path_buf(),
        _ => Path::new(&root_path).join(".velox").join("architecture.canvas"),
    };
    if let Some(parent) = out_path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Failed to create folder: {e}"))?;
    }
    fs::write(&out_path, graph.obsidian_canvas_json)
        .map_err(|e| format!("Failed to save Obsidian .canvas: {e}"))?;
    Ok(normalize_sep(&out_path))
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub async fn exp_runtime_start(state: State<'_, ExperimentalRuntimeState>) -> Result<u16, String> {
    if let Ok(running) = state.collector_running.lock() {
        if *running {
            if let Ok(p) = state.port.lock() {
                if let Some(port) = *p {
                    return Ok(port);
                }
            }
        }
    }

    let listener = TcpListener::bind("127.0.0.1:0")
        .await
        .map_err(|e| format!("Failed to bind telemetry collector: {e}"))?;
    let port = listener
        .local_addr()
        .map_err(|e| e.to_string())?
        .port();

    let (tx, mut rx) = watch::channel(false);
    let spans = Arc::clone(&state.spans);

    if let Ok(mut guard) = state.shutdown_tx.lock() {
        *guard = Some(tx);
    }
    if let Ok(mut guard) = state.port.lock() {
        *guard = Some(port);
    }
    if let Ok(mut guard) = state.collector_running.lock() {
        *guard = true;
    }

    tokio::spawn(async move {
        loop {
            tokio::select! {
                _ = rx.changed() => {
                    if *rx.borrow() {
                        break;
                    }
                }
                accept_res = listener.accept() => {
                    if let Ok((mut stream, _)) = accept_res {
                        let spans_ref = Arc::clone(&spans);
                        tokio::spawn(async move {
                            let mut buf = vec![0u8; 32768];
                            if let Ok(n) = stream.read(&mut buf).await {
                                if n > 0 {
                                    let req = String::from_utf8_lossy(&buf[..n]);
                                    if req.starts_with("OPTIONS ") {
                                        let resp = "HTTP/1.1 204 No Content\r\nAccess-Control-Allow-Origin: *\r\nAccess-Control-Allow-Methods: POST, GET, OPTIONS\r\nAccess-Control-Allow-Headers: Content-Type\r\nConnection: close\r\n\r\n";
                                        let _ = stream.write_all(resp.as_bytes()).await;
                                        return;
                                    }
                                    if let Some((_, body)) = req.split_once("\r\n\r\n") {
                                        let trimmed = body.trim().trim_matches('\0');
                                        if let Ok(val) = serde_json::from_str::<Value>(trimmed) {
                                            let items: Vec<Value> = if let Some(arr) = val.as_array() {
                                                arr.clone()
                                            } else {
                                                vec![val]
                                            };
                                            if let Ok(mut guard) = spans_ref.lock() {
                                                for item in items {
                                                    let span = RuntimeTraceSpan {
                                                        id: format!("sp_{}_{}", now_ms(), guard.len()),
                                                        source_module: item.get("sourceModule").or_else(|| item.get("module")).and_then(|v| v.as_str()).unwrap_or("App").to_string(),
                                                        target_module: item.get("targetModule").or_else(|| item.get("target")).and_then(|v| v.as_str()).unwrap_or("Service").to_string(),
                                                        kind: item.get("kind").and_then(|v| v.as_str()).unwrap_or("http").to_string(),
                                                        method: item.get("method").and_then(|v| v.as_str()).unwrap_or("CALL").to_string(),
                                                        route_or_op: item.get("routeOrOp").or_else(|| item.get("path")).and_then(|v| v.as_str()).unwrap_or("/").to_string(),
                                                        status: item.get("status").and_then(|v| v.as_u64()).unwrap_or(200) as u16,
                                                        latency_ms: item.get("latencyMs").and_then(|v| v.as_u64()).unwrap_or(12),
                                                        payload_bytes: item.get("payloadBytes").and_then(|v| v.as_u64()).unwrap_or(512),
                                                        error: item.get("error").and_then(|v| v.as_str()).map(|s| s.to_string()),
                                                        timestamp_ms: now_ms(),
                                                    };
                                                    guard.push(span);
                                                }
                                                let len = guard.len();
                                                if len > 250 {
                                                    guard.drain(0..(len - 250));
                                                }
                                            }
                                        }
                                    }
                                    let resp = "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nAccess-Control-Allow-Origin: *\r\nConnection: close\r\n\r\n{\"ok\":true}";
                                    let _ = stream.write_all(resp.as_bytes()).await;
                                }
                            }
                        });
                    }
                }
            }
        }
    });

    Ok(port)
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub fn exp_runtime_stop(state: State<'_, ExperimentalRuntimeState>) -> Result<(), String> {
    if let Ok(mut guard) = state.shutdown_tx.lock() {
        if let Some(tx) = guard.take() {
            let _ = tx.send(true);
        }
    }
    if let Ok(mut guard) = state.collector_running.lock() {
        *guard = false;
    }
    if let Ok(mut guard) = state.port.lock() {
        *guard = None;
    }
    Ok(())
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub fn exp_runtime_clear(state: State<'_, ExperimentalRuntimeState>) -> Result<(), String> {
    if let Ok(mut guard) = state.spans.lock() {
        guard.clear();
    }
    Ok(())
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub fn exp_runtime_emit_demo(
    state: State<'_, ExperimentalRuntimeState>,
    modules: Option<Vec<String>>,
) -> Result<usize, String> {
    let base_names: Vec<String> = modules
        .filter(|v| !v.is_empty())
        .unwrap_or_else(|| {
            vec![
                "API Gateway".to_string(),
                "AuthService".to_string(),
                "BusinessLogic".to_string(),
                "Database".to_string(),
                "CacheRedis".to_string(),
            ]
        });

    let ts = now_ms();
    let sample_ops = [
        ("POST", "/api/auth/login", "http", 200u16, 38u64, None),
        ("GET", "/api/projects/graph", "http", 200u16, 84u64, None),
        ("SQL", "SELECT * FROM sessions", "db", 200u16, 215u64, None),
        ("GET", "/api/ai/stream", "ipc", 200u16, 340u64, Some("High upstream latency".to_string())),
        ("PUT", "/api/workspace/sync", "ws", 200u16, 19u64, None),
        ("GET", "/api/users/me", "http", 401u16, 14u64, Some("Unauthorized token".to_string())),
    ];

    let mut added = 0usize;
    if let Ok(mut guard) = state.spans.lock() {
        for i in 0..4 {
            let src = base_names[i % base_names.len()].clone();
            let dst = base_names[(i + 1) % base_names.len()].clone();
            let idx = ((ts as usize) + i) % sample_ops.len();
            let (method, route, kind, status, lat, err) = &sample_ops[idx];
            let span_id = format!("demo_{}_{}", ts, guard.len());
            guard.push(RuntimeTraceSpan {
                id: span_id,
                source_module: src,
                target_module: dst,
                kind: (*kind).to_string(),
                method: (*method).to_string(),
                route_or_op: (*route).to_string(),
                status: *status,
                latency_ms: *lat + ((ts % 25) * (i as u64 + 1)),
                payload_bytes: 640 + ((i as u64) * 420),
                error: err.clone(),
                timestamp_ms: ts + (i as u64),
            });
            added += 1;
        }
        let len = guard.len();
        if len > 250 {
            guard.drain(0..(len - 250));
        }
    }
    Ok(added)
}

fn inspect_pc_processes(root_path: &str) -> Vec<RuntimeProcessInfo> {
    let mut results = Vec::new();
    let lower_root = root_path.replace('\\', "/").to_lowercase();

    #[cfg(target_os = "windows")]
    {
        let ps_cmd = "Get-CimInstance Win32_Process | Where-Object { $_.Name -match 'node|java|javaw|python|cargo|rustc|vite|deno|bun' } | Select-Object -First 16 ProcessId,Name,WorkingSetSize,CommandLine | ConvertTo-Json -Compress";
        let mut cmd = std::process::Command::new("powershell");
        cmd.args(["-NoProfile", "-Command", ps_cmd]);
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        cmd.creation_flags(CREATE_NO_WINDOW);
        if let Ok(out) = cmd.output() {
            if out.status.success() {
                let txt = String::from_utf8_lossy(&out.stdout);
                if let Ok(val) = serde_json::from_str::<Value>(txt.trim()) {
                    let arr = if let Some(a) = val.as_array() {
                        a.clone()
                    } else if val.is_object() {
                        vec![val]
                    } else {
                        Vec::new()
                    };
                    for item in arr {
                        let pid = item.get("ProcessId").and_then(|v| v.as_u64()).unwrap_or(0) as u32;
                        let name = item.get("Name").and_then(|v| v.as_str()).unwrap_or("").to_string();
                        let ws = item.get("WorkingSetSize").and_then(|v| v.as_u64()).unwrap_or(0);
                        let cmdline = item.get("CommandLine").and_then(|v| v.as_str()).unwrap_or("").to_string();
                        let mb = ws / (1024 * 1024);
                        if !lower_root.is_empty() && !cmdline.replace('\\', "/").to_lowercase().contains(&lower_root) && results.len() >= 8 {
                            continue;
                        }
                        results.push(RuntimeProcessInfo {
                            pid,
                            name,
                            cpu_or_mem: format!("{mb} MB RAM"),
                            command_line: cmdline.chars().take(180).collect(),
                            ports: Vec::new(),
                        });
                    }
                }
            }
        }
    }

    #[cfg(all(unix, not(target_os = "android")))]
    {
        if let Ok(out) = std::process::Command::new("ps")
            .args(["-eo", "pid,rss,comm,args", "--no-headers"])
            .output()
        {
            if out.status.success() {
                let txt = String::from_utf8_lossy(&out.stdout);
                for line in txt.lines() {
                    let parts: Vec<&str> = line.trim().splitn(4, char::is_whitespace).collect();
                    if parts.len() >= 4 {
                        let name = parts[2].trim();
                        let cmdline = parts[3].trim();
                        if !matches!(name, "node" | "java" | "python" | "python3" | "cargo" | "rustc" | "uvicorn" | "deno" | "bun")
                            && (lower_root.is_empty() || !cmdline.to_lowercase().contains(&lower_root))
                        {
                            continue;
                        }
                        let pid = parts[0].trim().parse::<u32>().unwrap_or(0);
                        let kb = parts[1].trim().parse::<u64>().unwrap_or(0);
                        results.push(RuntimeProcessInfo {
                            pid,
                            name: name.to_string(),
                            cpu_or_mem: format!("{} MB RAM", kb / 1024),
                            command_line: cmdline.chars().take(180).collect(),
                            ports: Vec::new(),
                        });
                        if results.len() >= 12 {
                            break;
                        }
                    }
                }
            }
        }
    }

    #[cfg(target_os = "android")]
    {
        let _ = lower_root;
    }

    results
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub async fn exp_runtime_poll(
    state: State<'_, ExperimentalRuntimeState>,
    root_path: Option<String>,
) -> Result<RuntimeTwinSnapshot, String> {
    let collector_running = *state.collector_running.lock().map_err(|e| e.to_string())?;
    let port = *state.port.lock().map_err(|e| e.to_string())?;
    let spans = state.spans.lock().map_err(|e| e.to_string())?.clone();

    let mut mod_map: HashMap<String, (u64, u64, u64, u64, String, u64)> = HashMap::new();
    let mut active_edges = HashSet::new();
    let current = now_ms();

    for sp in &spans {
        let is_recent = current.saturating_sub(sp.timestamp_ms) <= 15_000;
        if is_recent {
            active_edges.insert(format!("{}->{}", sp.source_module, sp.target_module));
        }
        for module_name in [&sp.source_module, &sp.target_module] {
            let entry = mod_map.entry(module_name.clone()).or_insert((0, 0, 0, 0, String::new(), 0));
            entry.0 += 1;
            if sp.status >= 400 || sp.error.is_some() {
                entry.1 += 1;
            }
            entry.2 += sp.latency_ms;
            if sp.latency_ms > entry.3 {
                entry.3 = sp.latency_ms;
            }
            entry.4 = format!("{} {}", sp.method, sp.route_or_op);
            if sp.timestamp_ms > entry.5 {
                entry.5 = sp.timestamp_ms;
            }
        }
    }

    let mut modules: Vec<RuntimeModuleStats> = mod_map
        .into_iter()
        .map(|(name, (reqs, errs, sum_lat, max_lat, last_op, last_ts))| {
            let avg = if reqs > 0 { sum_lat / reqs } else { 0 };
            RuntimeModuleStats {
                module_id: name.clone(),
                label: name,
                active: current.saturating_sub(last_ts) <= 12_000,
                requests: reqs,
                errors: errs,
                avg_latency_ms: avg,
                max_latency_ms: max_lat,
                hotspot: avg >= 150 || max_lat >= 250 || errs > 0,
                last_op,
            }
        })
        .collect();
    modules.sort_by(|a, b| b.requests.cmp(&a.requests));

    let processes = if !collector_running {
        Vec::new()
    } else {
        let cached = state
            .cached_processes
            .lock()
            .ok()
            .and_then(|g| {
                if current.saturating_sub(g.0) < 3000 {
                    Some(g.1.clone())
                } else {
                    None
                }
            });
        if let Some(hit) = cached {
            hit
        } else {
            let rp = root_path.unwrap_or_default();
            let fresh = tokio::task::spawn_blocking(move || inspect_pc_processes(&rp))
                .await
                .unwrap_or_default();
            if let Ok(mut g) = state.cached_processes.lock() {
                *g = (now_ms(), fresh.clone());
            }
            fresh
        }
    };

    let recent_spans: Vec<RuntimeTraceSpan> = spans.into_iter().rev().take(60).collect();

    Ok(RuntimeTwinSnapshot {
        collector_running,
        collector_url: port.map(|p| format!("http://127.0.0.1:{p}/velox-trace")),
        port,
        processes,
        modules,
        recent_spans,
        active_edge_keys: active_edges.into_iter().collect(),
    })
}
