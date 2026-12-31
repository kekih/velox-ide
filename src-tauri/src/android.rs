use ignore::WalkBuilder;
use serde::Serialize;
use std::collections::{HashMap, HashSet};
use std::fs;
use std::io::{BufRead, BufReader};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::{Arc, Mutex};
use crate::rt::{AppHandle, Emitter, State};

#[cfg(windows)]
use std::os::windows::process::CommandExt;

pub struct AndroidRunState {
    processes: Arc<Mutex<HashMap<String, Arc<Mutex<Child>>>>>,
}

impl AndroidRunState {
    pub fn new() -> Self {
        Self {
            processes: Arc::new(Mutex::new(HashMap::new())),
        }
    }
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AndroidDeviceInfo {
    pub serial: String,
    pub model: String,
    pub product: String,
    pub state: String,
    pub android_version: Option<String>,
    pub is_emulator: bool,
    pub transport: String,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AndroidManifestComponent {
    pub kind: String,
    pub name: String,
    pub exported: Option<String>,
    pub intent_actions: Vec<String>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AndroidDependencyItem {
    pub config: String,
    pub notation: String,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AndroidProjectInfo {
    pub sdk_path: Option<String>,
    pub adb_path: Option<String>,
    pub emulator_path: Option<String>,
    pub gradle_version: Option<String>,
    pub java_version: Option<String>,
    pub project_name: String,
    pub application_id: Option<String>,
    pub namespace: Option<String>,
    pub compile_sdk: Option<String>,
    pub min_sdk: Option<String>,
    pub target_sdk: Option<String>,
    pub version_name: Option<String>,
    pub version_code: Option<String>,
    pub ui_toolkit: String,
    pub is_android_project: bool,
    pub has_gradlew: bool,
    pub modules: Vec<String>,
    pub gradle_tasks: Vec<String>,
    pub avds: Vec<String>,
    pub devices: Vec<AndroidDeviceInfo>,
    pub manifest_components: Vec<AndroidManifestComponent>,
    pub dependencies: Vec<AndroidDependencyItem>,
    pub main_activity: Option<String>,
    pub layout_files: Vec<String>,
    pub compose_files: Vec<String>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct AndroidRunOutputEvent {
    run_id: String,
    stream: String,
    line: String,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct AndroidRunExitEvent {
    run_id: String,
    exit_code: i32,
    success: bool,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct AndroidLogcatLineEvent {
    run_id: String,
    timestamp: String,
    pid: String,
    level: String,
    tag: String,
    message: String,
    raw: String,
}

fn normalize_path(path: &Path) -> String {
    path.to_string_lossy().replace('\\', "/")
}

fn apply_hidden_window(_cmd: &mut Command) {
    #[cfg(windows)]
    {
        _cmd.creation_flags(0x0800_0000);
    }
}

fn resolve_android_sdk(override_path: Option<&str>) -> Option<PathBuf> {
    if let Some(ov) = override_path {
        let trimmed = ov.trim();
        if !trimmed.is_empty() {
            let p = PathBuf::from(trimmed);
            if p.is_dir() {
                return Some(p);
            }
        }
    }
    for env_key in ["ANDROID_SDK_ROOT", "ANDROID_HOME"] {
        if let Ok(val) = std::env::var(env_key) {
            let p = PathBuf::from(val.trim());
            if p.is_dir() {
                return Some(p);
            }
        }
    }
    let mut candidates: Vec<PathBuf> = Vec::new();
    if cfg!(windows) {
        if let Ok(local) = std::env::var("LOCALAPPDATA") {
            candidates.push(PathBuf::from(local).join("Android").join("Sdk"));
        }
        if let Ok(prof) = std::env::var("USERPROFILE") {
            candidates.push(PathBuf::from(prof).join("AppData").join("Local").join("Android").join("Sdk"));
        }
    } else if let Ok(home) = std::env::var("HOME") {
        candidates.push(PathBuf::from(&home).join("Android").join("Sdk"));
        candidates.push(PathBuf::from(&home).join("Library").join("Android").join("sdk"));
    }
    candidates.into_iter().find(|p| p.is_dir())
}

fn resolve_adb(sdk: Option<&PathBuf>) -> Option<String> {
    let exe_name = if cfg!(windows) { "adb.exe" } else { "adb" };
    if let Some(sdk_dir) = sdk {
        let p = sdk_dir.join("platform-tools").join(exe_name);
        if p.is_file() {
            return Some(normalize_path(&p));
        }
    }
    let mut probe = Command::new(exe_name);
    probe.arg("version");
    apply_hidden_window(&mut probe);
    if probe.output().map(|o| o.status.success()).unwrap_or(false) {
        return Some(exe_name.to_string());
    }
    None
}

fn resolve_emulator(sdk: Option<&PathBuf>) -> Option<String> {
    let exe_name = if cfg!(windows) { "emulator.exe" } else { "emulator" };
    if let Some(sdk_dir) = sdk {
        let p = sdk_dir.join("emulator").join(exe_name);
        if p.is_file() {
            return Some(normalize_path(&p));
        }
    }
    let mut probe = Command::new(exe_name);
    probe.arg("-version");
    apply_hidden_window(&mut probe);
    if probe.output().map(|o| o.status.success()).unwrap_or(false) {
        return Some(exe_name.to_string());
    }
    None
}

fn run_version_probe(program: &str, args: &[&str]) -> Option<String> {
    let mut cmd = Command::new(program);
    cmd.args(args);
    apply_hidden_window(&mut cmd);
    let out = cmd.output().ok()?;
    let merged = format!(
        "{}\n{}",
        String::from_utf8_lossy(&out.stdout),
        String::from_utf8_lossy(&out.stderr)
    );
    merged
        .lines()
        .map(str::trim)
        .find(|l| !l.is_empty())
        .map(|s| s.to_string())
}

fn list_adb_devices(adb: Option<&str>) -> Vec<AndroidDeviceInfo> {
    let Some(adb_bin) = adb else {
        return Vec::new();
    };
    let mut cmd = Command::new(adb_bin);
    cmd.args(["devices", "-l"]);
    apply_hidden_window(&mut cmd);
    let Ok(out) = cmd.output() else {
        return Vec::new();
    };
    if !out.status.success() {
        return Vec::new();
    }
    let text = String::from_utf8_lossy(&out.stdout);
    let mut devices = Vec::new();
    for line in text.lines().skip(1) {
        let trimmed = line.trim();
        if trimmed.is_empty() || trimmed.starts_with('*') {
            continue;
        }
        let mut parts = trimmed.split_whitespace();
        let Some(serial) = parts.next() else {
            continue;
        };
        let state = parts.next().unwrap_or("unknown").to_string();
        let mut model = serial.to_string();
        let mut product = String::new();
        let mut transport = if serial.contains(':') { "wifi" } else { "usb" }.to_string();
        for kv in parts {
            if let Some(v) = kv.strip_prefix("model:") {
                model = v.replace('_', " ");
            } else if let Some(v) = kv.strip_prefix("product:") {
                product = v.to_string();
            } else if let Some(v) = kv.strip_prefix("transport_id:") {
                let _ = v;
            }
        }
        let is_emulator = serial.starts_with("emulator-");
        if is_emulator {
            transport = "emulator".to_string();
        }
        let android_version = if state == "device" {
            let mut prop_cmd = Command::new(adb_bin);
            prop_cmd.args(["-s", serial, "shell", "getprop", "ro.build.version.release"]);
            apply_hidden_window(&mut prop_cmd);
            prop_cmd
                .output()
                .ok()
                .filter(|o| o.status.success())
                .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
                .filter(|s| !s.is_empty())
        } else {
            None
        };
        devices.push(AndroidDeviceInfo {
            serial: serial.to_string(),
            model,
            product,
            state,
            android_version,
            is_emulator,
            transport,
        });
    }
    devices
}

fn list_avds(emulator_bin: Option<&str>) -> Vec<String> {
    let Some(bin) = emulator_bin else {
        return Vec::new();
    };
    let mut cmd = Command::new(bin);
    cmd.arg("-list-avds");
    apply_hidden_window(&mut cmd);
    let Ok(out) = cmd.output() else {
        return Vec::new();
    };
    if !out.status.success() {
        return Vec::new();
    }
    String::from_utf8_lossy(&out.stdout)
        .lines()
        .map(str::trim)
        .filter(|l| !l.is_empty())
        .map(|l| l.to_string())
        .collect()
}

fn extract_gradle_str_field(content: &str, keys: &[&str]) -> Option<String> {
    for line in content.lines() {
        let t = line.trim();
        for key in keys {
            if let Some(rest) = t.strip_prefix(key) {
                let after = rest.trim_start();
                if after.starts_with('=') || after.starts_with(' ') || after.starts_with('(') {
                    let cleaned = after
                        .trim_start_matches(['=', '(', ' '])
                        .trim_end_matches([')', ',', ';', ' '])
                        .trim();
                    let unquoted = cleaned.trim_matches(['"', '\'']);
                    if !unquoted.is_empty() && !unquoted.contains('{') {
                        return Some(unquoted.to_string());
                    }
                }
            }
        }
    }
    None
}

fn parse_dependencies_from_gradle(content: &str) -> Vec<AndroidDependencyItem> {
    let configs = [
        "implementation",
        "api",
        "ksp",
        "kapt",
        "compileOnly",
        "runtimeOnly",
        "testImplementation",
        "androidTestImplementation",
        "debugImplementation",
    ];
    let mut deps = Vec::new();
    for line in content.lines() {
        let t = line.trim();
        if t.starts_with("//") || t.starts_with("/*") {
            continue;
        }
        for cfg in configs {
            if let Some(rest) = t.strip_prefix(cfg) {
                if rest.starts_with('(') || rest.starts_with(' ') {
                    let inner = rest
                        .trim()
                        .trim_start_matches('(')
                        .trim_end_matches(')')
                        .trim()
                        .trim_matches(['"', '\'']);
                    if !inner.is_empty() {
                        deps.push(AndroidDependencyItem {
                            config: cfg.to_string(),
                            notation: inner.to_string(),
                        });
                    }
                    break;
                }
            }
        }
    }
    deps
}

fn extract_xml_attr(tag_chunk: &str, attr: &str) -> Option<String> {
    let needle = format!("{attr}=");
    let idx = tag_chunk.find(&needle)?;
    let after = &tag_chunk[idx + needle.len()..];
    let quote = after.chars().next()?;
    if quote != '"' && quote != '\'' {
        return None;
    }
    let rest = &after[1..];
    let end = rest.find(quote)?;
    Some(rest[..end].to_string())
}

fn parse_manifest(manifest_text: &str) -> (Option<String>, Vec<AndroidManifestComponent>, Option<String>) {
    let pkg = extract_xml_attr(manifest_text, "package");
    let mut components = Vec::new();
    let mut main_activity: Option<String> = None;

    for kind in ["activity", "service", "receiver", "provider"] {
        let open_pat = format!("<{kind}");
        let close_pat = format!("</{kind}>");
        let mut cursor = 0usize;
        while let Some(rel_idx) = manifest_text[cursor..].find(&open_pat) {
            let start = cursor + rel_idx;
            let next_ch = manifest_text[start + open_pat.len()..].chars().next();
            if next_ch.map(|c| !c.is_whitespace() && c != '>').unwrap_or(false) {
                cursor = start + open_pat.len();
                continue;
            }
            let block_end = if let Some(self_close) = manifest_text[start..].find("/>") {
                if let Some(gt) = manifest_text[start..].find('>') {
                    if self_close < gt + 2 && !manifest_text[start..start + self_close].contains('>') {
                        start + self_close + 2
                    } else if let Some(c_idx) = manifest_text[start..].find(&close_pat) {
                        start + c_idx + close_pat.len()
                    } else {
                        start + gt + 1
                    }
                } else {
                    start + self_close + 2
                }
            } else if let Some(c_idx) = manifest_text[start..].find(&close_pat) {
                start + c_idx + close_pat.len()
            } else {
                start + open_pat.len()
            };

            let block = &manifest_text[start..block_end.min(manifest_text.len())];
            let name = extract_xml_attr(block, "android:name").unwrap_or_default();
            let exported = extract_xml_attr(block, "android:exported");
            let mut intent_actions = Vec::new();
            let mut act_cur = 0usize;
            while let Some(a_rel) = block[act_cur..].find("<action") {
                let a_start = act_cur + a_rel;
                if let Some(a_end) = block[a_start..].find('>') {
                    if let Some(aname) = extract_xml_attr(&block[a_start..a_start + a_end], "android:name") {
                        intent_actions.push(aname);
                    }
                    act_cur = a_start + a_end + 1;
                } else {
                    break;
                }
            }
            if !name.is_empty() {
                if kind == "activity"
                    && (main_activity.is_none()
                        || intent_actions.iter().any(|a| a == "android.intent.action.MAIN"))
                {
                    main_activity = Some(name.clone());
                }
                components.push(AndroidManifestComponent {
                    kind: kind.to_string(),
                    name,
                    exported,
                    intent_actions,
                });
            }
            cursor = block_end.max(start + open_pat.len());
        }
    }

    (pkg, components, main_activity)
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub async fn android_inspect_project(
    workspace_path: Option<String>,
    android_sdk_override: Option<String>,
) -> Result<AndroidProjectInfo, String> {
    tokio::task::spawn_blocking(move || {
        let sdk = resolve_android_sdk(android_sdk_override.as_deref());
        let adb = resolve_adb(sdk.as_ref());
        let emulator = resolve_emulator(sdk.as_ref());
        let java_version = run_version_probe("java", &["-version"]);
        let gradle_version = run_version_probe("gradle", &["--version"]);
        let devices = list_adb_devices(adb.as_deref());
        let avds = list_avds(emulator.as_deref());

        let mut info = AndroidProjectInfo {
            sdk_path: sdk.as_ref().map(|p| normalize_path(p)),
            adb_path: adb,
            emulator_path: emulator,
            gradle_version,
            java_version,
            project_name: "Android App".to_string(),
            application_id: None,
            namespace: None,
            compile_sdk: None,
            min_sdk: None,
            target_sdk: None,
            version_name: None,
            version_code: None,
            ui_toolkit: "none".to_string(),
            is_android_project: false,
            has_gradlew: false,
            modules: Vec::new(),
            gradle_tasks: vec![
                "assembleDebug".to_string(),
                "installDebug".to_string(),
                "assembleRelease".to_string(),
                "testDebugUnitTest".to_string(),
                "connectedDebugAndroidTest".to_string(),
                "lintDebug".to_string(),
                "clean".to_string(),
            ],
            avds,
            devices,
            manifest_components: Vec::new(),
            dependencies: Vec::new(),
            main_activity: None,
            layout_files: Vec::new(),
            compose_files: Vec::new(),
        };

        let Some(ws) = workspace_path else {
            return Ok(info);
        };
        let ws_path = PathBuf::from(&ws);
        if !ws_path.is_dir() {
            return Ok(info);
        }

        if let Some(name) = ws_path.file_name().and_then(|n| n.to_str()) {
            info.project_name = name.to_string();
        }
        info.has_gradlew = ws_path.join(if cfg!(windows) { "gradlew.bat" } else { "gradlew" }).is_file();

        // Parse settings.gradle / settings.gradle.kts for modules & rootProject.name
        for sf in ["settings.gradle.kts", "settings.gradle"] {
            let p = ws_path.join(sf);
            if let Ok(txt) = fs::read_to_string(&p) {
                if let Some(rname) = extract_gradle_str_field(&txt, &["rootProject.name"]) {
                    info.project_name = rname;
                }
                for line in txt.lines() {
                    let t = line.trim();
                    if t.starts_with("include") {
                        for seg in t.split(['"', '\'']).skip(1).step_by(2) {
                            let clean = seg.trim();
                            if !clean.is_empty() && !info.modules.contains(&clean.to_string()) {
                                info.modules.push(clean.to_string());
                            }
                        }
                    }
                }
                break;
            }
        }
        if info.modules.is_empty() && ws_path.join("app").is_dir() {
            info.modules.push(":app".to_string());
        }

        // Parse app/build.gradle(.kts) or build.gradle(.kts)
        let mut saw_compose = false;
        let mut saw_views = false;
        for bg in [
            "app/build.gradle.kts",
            "app/build.gradle",
            "build.gradle.kts",
            "build.gradle",
        ] {
            let p = ws_path.join(bg);
            if let Ok(txt) = fs::read_to_string(&p) {
                if txt.contains("com.android.application") || txt.contains("com.android.library") || txt.contains("android {") {
                    info.is_android_project = true;
                }
                if info.namespace.is_none() {
                    info.namespace = extract_gradle_str_field(&txt, &["namespace"]);
                }
                if info.application_id.is_none() {
                    info.application_id = extract_gradle_str_field(&txt, &["applicationId"]);
                }
                if info.compile_sdk.is_none() {
                    info.compile_sdk = extract_gradle_str_field(&txt, &["compileSdk", "compileSdkVersion"]);
                }
                if info.min_sdk.is_none() {
                    info.min_sdk = extract_gradle_str_field(&txt, &["minSdk", "minSdkVersion"]);
                }
                if info.target_sdk.is_none() {
                    info.target_sdk = extract_gradle_str_field(&txt, &["targetSdk", "targetSdkVersion"]);
                }
                if info.version_name.is_none() {
                    info.version_name = extract_gradle_str_field(&txt, &["versionName"]);
                }
                if info.version_code.is_none() {
                    info.version_code = extract_gradle_str_field(&txt, &["versionCode"]);
                }
                if txt.contains("compose = true") || txt.contains("androidx.compose") {
                    saw_compose = true;
                }
                info.dependencies.extend(parse_dependencies_from_gradle(&txt));
            }
        }

        // Parse AndroidManifest.xml
        for mf in ["app/src/main/AndroidManifest.xml", "src/main/AndroidManifest.xml", "AndroidManifest.xml"] {
            let p = ws_path.join(mf);
            if let Ok(mtxt) = fs::read_to_string(&p) {
                info.is_android_project = true;
                let (pkg, comps, main_act) = parse_manifest(&mtxt);
                if info.application_id.is_none() {
                    info.application_id = info.namespace.clone().or(pkg);
                }
                info.manifest_components = comps;
                if info.main_activity.is_none() {
                    info.main_activity = main_act;
                }
                break;
            }
        }

        // Scan workspace for res/layout/*.xml and @Composable .kt files
        let mut seen_layouts = HashSet::new();
        let mut seen_compose = HashSet::new();
        let walker = WalkBuilder::new(&ws_path)
            .max_depth(Some(8))
            .hidden(true)
            .git_ignore(true)
            .build();

        for entry in walker.flatten() {
            if !entry.file_type().map(|t| t.is_file()).unwrap_or(false) {
                continue;
            }
            let p = entry.path();
            let norm = normalize_path(p);
            if norm.contains("/res/layout") && norm.ends_with(".xml") {
                saw_views = true;
                if seen_layouts.insert(norm.clone()) {
                    info.layout_files.push(norm);
                }
            } else if norm.ends_with(".kt") {
                if let Ok(src) = fs::read_to_string(p) {
                    if src.contains("@Composable") || src.contains("@Preview") {
                        saw_compose = true;
                        if seen_compose.insert(norm.clone()) {
                            info.compose_files.push(norm);
                        }
                    }
                }
            }
            if info.layout_files.len() >= 40 && info.compose_files.len() >= 40 {
                break;
            }
        }

        info.ui_toolkit = match (saw_compose, saw_views) {
            (true, true) => "hybrid".to_string(),
            (true, false) => "compose".to_string(),
            (false, true) => "views".to_string(),
            _ => "none".to_string(),
        };

        Ok(info)
    })
    .await
    .map_err(|e| format!("Failed inspecting Android project: {e}"))?
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub async fn android_create_project(
    parent_dir: String,
    project_name: String,
    package_name: String,
    template: String,
    min_sdk: u32,
) -> Result<String, String> {
    tokio::task::spawn_blocking(move || {
        let base = PathBuf::from(parent_dir.trim());
        if !base.is_dir() {
            return Err("Parent directory does not exist".to_string());
        }
        let clean_name = project_name.trim();
        if clean_name.is_empty() {
            return Err("Project name cannot be empty".to_string());
        }
        let pkg = if package_name.trim().is_empty() {
            "com.example.veloxapp".to_string()
        } else {
            package_name.trim().to_string()
        };
        let pkg_rel = pkg.replace('.', "/");
        let root = base.join(clean_name);
        let app_dir = root.join("app");
        let is_java = template == "views_java";
        let src_dir = app_dir
            .join("src")
            .join("main")
            .join(if is_java { "java" } else { "kotlin" })
            .join(&pkg_rel);
        let res_dir = app_dir.join("src").join("main").join("res");

        fs::create_dir_all(&src_dir).map_err(|e| format!("Create source dir error: {e}"))?;
        fs::create_dir_all(res_dir.join("values")).map_err(|e| format!("Create values dir error: {e}"))?;

        let settings_kts = format!(
            "pluginManagement {{\n    repositories {{\n        google()\n        mavenCentral()\n        gradlePluginPortal()\n    }}\n}}\ndependencyResolutionManagement {{\n    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)\n    repositories {{\n        google()\n        mavenCentral()\n    }}\n}}\nrootProject.name = \"{clean_name}\"\ninclude(\":app\")\n"
        );
        fs::write(root.join("settings.gradle.kts"), settings_kts)
            .map_err(|e| format!("Write settings.gradle.kts: {e}"))?;

        let root_build = if is_java {
            "plugins {\n    id(\"com.android.application\") version \"8.5.2\" apply false\n}\n"
        } else {
            "plugins {\n    id(\"com.android.application\") version \"8.5.2\" apply false\n    id(\"org.jetbrains.kotlin.android\") version \"2.0.21\" apply false\n}\n"
        };
        fs::write(root.join("build.gradle.kts"), root_build)
            .map_err(|e| format!("Write build.gradle.kts: {e}"))?;

        fs::write(
            root.join("gradle.properties"),
            "org.gradle.jvmargs=-Xmx2048m -Dfile.encoding=UTF-8\nandroid.useAndroidX=true\nkotlin.code.style=official\nandroid.nonTransitiveRClass=true\n",
        )
        .map_err(|e| format!("Write gradle.properties: {e}"))?;

        let use_compose = template == "compose" || template == "bottom_nav";
        let app_gradle = if use_compose {
            format!(
                "plugins {{\n    id(\"com.android.application\")\n    id(\"org.jetbrains.kotlin.android\")\n    id(\"org.jetbrains.kotlin.plugin.compose\")\n}}\n\nandroid {{\n    namespace = \"{pkg}\"\n    compileSdk = 35\n\n    defaultConfig {{\n        applicationId = \"{pkg}\"\n        minSdk = {min_sdk}\n        targetSdk = 35\n        versionCode = 1\n        versionName = \"1.0\"\n    }}\n\n    buildFeatures {{\n        compose = true\n    }}\n\n    compileOptions {{\n        sourceCompatibility = JavaVersion.VERSION_17\n        targetCompatibility = JavaVersion.VERSION_17\n    }}\n    kotlinOptions {{\n        jvmTarget = \"17\"\n    }}\n}}\n\ndependencies {{\n    implementation(\"androidx.core:core-ktx:1.15.0\")\n    implementation(\"androidx.lifecycle:lifecycle-runtime-ktx:2.8.7\")\n    implementation(\"androidx.activity:activity-compose:1.9.3\")\n    implementation(platform(\"androidx.compose:compose-bom:2024.10.01\"))\n    implementation(\"androidx.compose.ui:ui\")\n    implementation(\"androidx.compose.material3:material3\")\n    implementation(\"androidx.compose.ui:ui-tooling-preview\")\n    testImplementation(\"junit:junit:4.13.2\")\n}}\n"
            )
        } else if template == "views_java" {
            format!(
                "plugins {{\n    id(\"com.android.application\")\n}}\n\nandroid {{\n    namespace = \"{pkg}\"\n    compileSdk = 35\n\n    defaultConfig {{\n        applicationId = \"{pkg}\"\n        minSdk = {min_sdk}\n        targetSdk = 35\n        versionCode = 1\n        versionName = \"1.0\"\n    }}\n\n    compileOptions {{\n        sourceCompatibility = JavaVersion.VERSION_17\n        targetCompatibility = JavaVersion.VERSION_17\n    }}\n}}\n\ndependencies {{\n    implementation(\"androidx.appcompat:appcompat:1.7.0\")\n    implementation(\"com.google.android.material:material:1.12.0\")\n    implementation(\"androidx.constraintlayout:constraintlayout:2.2.0\")\n    testImplementation(\"junit:junit:4.13.2\")\n}}\n"
            )
        } else {
            format!(
                "plugins {{\n    id(\"com.android.application\")\n    id(\"org.jetbrains.kotlin.android\")\n}}\n\nandroid {{\n    namespace = \"{pkg}\"\n    compileSdk = 35\n\n    defaultConfig {{\n        applicationId = \"{pkg}\"\n        minSdk = {min_sdk}\n        targetSdk = 35\n        versionCode = 1\n        versionName = \"1.0\"\n    }}\n\n    compileOptions {{\n        sourceCompatibility = JavaVersion.VERSION_17\n        targetCompatibility = JavaVersion.VERSION_17\n    }}\n    kotlinOptions {{\n        jvmTarget = \"17\"\n    }}\n}}\n\ndependencies {{\n    implementation(\"androidx.core:core-ktx:1.15.0\")\n    implementation(\"androidx.appcompat:appcompat:1.7.0\")\n    implementation(\"com.google.android.material:material:1.12.0\")\n    implementation(\"androidx.constraintlayout:constraintlayout:2.2.0\")\n    testImplementation(\"junit:junit:4.13.2\")\n}}\n"
            )
        };
        fs::write(app_dir.join("build.gradle.kts"), app_gradle)
            .map_err(|e| format!("Write app/build.gradle.kts: {e}"))?;

        let manifest = format!(
            "<?xml version=\"1.0\" encoding=\"utf-8\"?>\n<manifest xmlns:android=\"http://schemas.android.com/apk/res/android\">\n    <uses-permission android:name=\"android.permission.INTERNET\" />\n    <application\n        android:allowBackup=\"true\"\n        android:label=\"@string/app_name\"\n        android:theme=\"@style/Theme.VeloxApp\">\n        <activity\n            android:name=\".MainActivity\"\n            android:exported=\"true\">\n            <intent-filter>\n                <action android:name=\"android.intent.action.MAIN\" />\n                <category android:name=\"android.intent.category.LAUNCHER\" />\n            </intent-filter>\n        </activity>\n    </application>\n</manifest>\n"
        );
        fs::write(app_dir.join("src").join("main").join("AndroidManifest.xml"), manifest)
            .map_err(|e| format!("Write AndroidManifest.xml: {e}"))?;

        fs::write(
            res_dir.join("values").join("strings.xml"),
            format!("<resources>\n    <string name=\"app_name\">{clean_name}</string>\n</resources>\n"),
        )
        .ok();
        fs::write(
            res_dir.join("values").join("themes.xml"),
            "<resources>\n    <style name=\"Theme.VeloxApp\" parent=\"android:Theme.Material.Light.NoActionBar\" />\n</resources>\n",
        )
        .ok();

        if use_compose {
            let main_kt = if template == "bottom_nav" {
                format!(
                    "package {pkg}\n\nimport android.os.Bundle\nimport androidx.activity.ComponentActivity\nimport androidx.activity.compose.setContent\nimport androidx.compose.foundation.layout.*\nimport androidx.compose.material3.*\nimport androidx.compose.runtime.*\nimport androidx.compose.ui.Modifier\nimport androidx.compose.ui.tooling.preview.Preview\nimport androidx.compose.ui.unit.dp\n\nclass MainActivity : ComponentActivity() {{\n    override fun onCreate(savedInstanceState: Bundle?) {{\n        super.onCreate(savedInstanceState)\n        setContent {{\n            MaterialTheme {{\n                VeloxMainApp()\n            }}\n        }}\n    }}\n}}\n\n@Composable\nfun VeloxMainApp() {{\n    var tab by remember {{ mutableIntStateOf(0) }}\n    Scaffold(\n        topBar = {{ TopAppBar(title = {{ Text(\"{clean_name}\") }}) }},\n        bottomBar = {{\n            NavigationBar {{\n                NavigationBarItem(selected = tab == 0, onClick = {{ tab = 0 }}, icon = {{}}, label = {{ Text(\"Home\") }})\n                NavigationBarItem(selected = tab == 1, onClick = {{ tab = 1 }}, icon = {{}}, label = {{ Text(\"Feed\") }})\n                NavigationBarItem(selected = tab == 2, onClick = {{ tab = 2 }}, icon = {{}}, label = {{ Text(\"Profile\") }})\n            }}\n        }}\n    ) {{ padding ->\n        Column(modifier = Modifier.padding(padding).padding(16.dp)) {{\n            Text(\"Active Tab: $tab\")\n            Button(onClick = {{ tab = (tab + 1) % 3 }}) {{\n                Text(\"Switch Section\")\n            }}\n        }}\n    }}\n}}\n\n@Preview(showBackground = true)\n@Composable\nfun VeloxMainAppPreview() {{\n    MaterialTheme {{ VeloxMainApp() }}\n}}\n"
                )
            } else {
                format!(
                    "package {pkg}\n\nimport android.os.Bundle\nimport androidx.activity.ComponentActivity\nimport androidx.activity.compose.setContent\nimport androidx.compose.foundation.layout.*\nimport androidx.compose.material3.*\nimport androidx.compose.runtime.*\nimport androidx.compose.ui.Modifier\nimport androidx.compose.ui.tooling.preview.Preview\nimport androidx.compose.ui.unit.dp\n\nclass MainActivity : ComponentActivity() {{\n    override fun onCreate(savedInstanceState: Bundle?) {{\n        super.onCreate(savedInstanceState)\n        setContent {{\n            MaterialTheme {{\n                HomeScreen()\n            }}\n        }}\n    }}\n}}\n\n@Composable\nfun HomeScreen() {{\n    var count by remember {{ mutableIntStateOf(0) }}\n    Scaffold(\n        topBar = {{ TopAppBar(title = {{ Text(\"{clean_name}\") }}) }}\n    ) {{ padding ->\n        Column(modifier = Modifier.padding(padding).padding(20.dp)) {{\n            Text(\"Welcome to Android Studio Mode!\")\n            Text(\"Clicks: $count\")\n            Button(onClick = {{ count++ }}) {{\n                Text(\"Tap Me\")\n            }}\n        }}\n    }}\n}}\n\n@Preview(showBackground = true)\n@Composable\nfun HomeScreenPreview() {{\n    MaterialTheme {{ HomeScreen() }}\n}}\n"
                )
            };
            fs::write(src_dir.join("MainActivity.kt"), main_kt)
                .map_err(|e| format!("Write MainActivity.kt: {e}"))?;
        } else {
            fs::create_dir_all(res_dir.join("layout")).ok();
            let layout_xml = format!(
                "<?xml version=\"1.0\" encoding=\"utf-8\"?>\n<LinearLayout xmlns:android=\"http://schemas.android.com/apk/res/android\"\n    android:layout_width=\"match_parent\"\n    android:layout_height=\"match_parent\"\n    android:orientation=\"vertical\"\n    android:padding=\"24dp\">\n\n    <TextView\n        android:id=\"@+id/titleText\"\n        android:layout_width=\"wrap_content\"\n        android:layout_height=\"wrap_content\"\n        android:text=\"{clean_name}\"\n        android:textSize=\"22sp\" />\n\n    <Button\n        android:id=\"@+id/actionButton\"\n        android:layout_width=\"match_parent\"\n        android:layout_height=\"wrap_content\"\n        android:text=\"Run Action\" />\n</LinearLayout>\n"
            );
            fs::write(res_dir.join("layout").join("activity_main.xml"), layout_xml).ok();

            if is_java {
                let main_java = format!(
                    "package {pkg};\n\nimport android.os.Bundle;\nimport android.util.Log;\nimport android.widget.Button;\nimport android.widget.TextView;\nimport androidx.appcompat.app.AppCompatActivity;\n\npublic class MainActivity extends AppCompatActivity {{\n    private int clicks = 0;\n\n    @Override\n    protected void onCreate(Bundle savedInstanceState) {{\n        super.onCreate(savedInstanceState);\n        setContentView(R.layout.activity_main);\n        TextView title = findViewById(R.id.titleText);\n        Button btn = findViewById(R.id.actionButton);\n        btn.setOnClickListener(v -> {{\n            clicks++;\n            title.setText(\"Clicks: \" + clicks);\n            Log.d(\"MainActivity\", \"Button tapped: \" + clicks);\n        }});\n    }}\n}}\n"
                );
                fs::write(src_dir.join("MainActivity.java"), main_java)
                    .map_err(|e| format!("Write MainActivity.java: {e}"))?;
            } else {
                let main_kt = format!(
                    "package {pkg}\n\nimport android.os.Bundle\nimport android.util.Log\nimport android.widget.Button\nimport android.widget.TextView\nimport androidx.appcompat.app.AppCompatActivity\n\nclass MainActivity : AppCompatActivity() {{\n    private var clicks = 0\n\n    override fun onCreate(savedInstanceState: Bundle?) {{\n        super.onCreate(savedInstanceState)\n        setContentView(R.layout.activity_main)\n        val title = findViewById<TextView>(R.id.titleText)\n        val btn = findViewById<Button>(R.id.actionButton)\n        btn.setOnClickListener {{\n            clicks++\n            title.text = \"Clicks: $clicks\"\n            Log.d(\"MainActivity\", \"Button tapped: $clicks\")\n        }}\n    }}\n}}\n"
                );
                fs::write(src_dir.join("MainActivity.kt"), main_kt)
                    .map_err(|e| format!("Write MainActivity.kt: {e}"))?;
            }
        }

        Ok(normalize_path(&root))
    })
    .await
    .map_err(|e| format!("Create Android project failed: {e}"))?
}

fn parse_logcat_line(raw: &str) -> (String, String, String, String, String) {
    // Expected adb logcat -v time format: "12-23 16:40:12.345 D/TagName( 1234): Message"
    let trimmed = raw.trim();
    if trimmed.len() > 20 {
        if let Some(slash_idx) = trimmed[18..].find('/') {
            let abs_slash = 18 + slash_idx;
            let level = trimmed[abs_slash - 1..abs_slash].to_string();
            if ["V", "D", "I", "W", "E", "F", "A"].contains(&level.as_str()) {
                let timestamp = trimmed[..18].trim().to_string();
                let after_slash = &trimmed[abs_slash + 1..];
                if let Some(colon_idx) = after_slash.find("):") {
                    let head = &after_slash[..colon_idx];
                    let msg = after_slash[colon_idx + 2..].trim_start().to_string();
                    if let Some(paren_idx) = head.rfind('(') {
                        let tag = head[..paren_idx].trim().to_string();
                        let pid = head[paren_idx + 1..].trim().to_string();
                        return (timestamp, pid, level, tag, msg);
                    }
                } else if let Some(colon_idx) = after_slash.find(':') {
                    let tag = after_slash[..colon_idx].trim().to_string();
                    let msg = after_slash[colon_idx + 1..].trim_start().to_string();
                    return (timestamp, String::new(), level, tag, msg);
                }
            }
        }
    }
    (
        String::new(),
        String::new(),
        "I".to_string(),
        "logcat".to_string(),
        trimmed.to_string(),
    )
}

fn build_gradle_command(ws: &Path, args: &[String], device_serial: Option<&str>) -> Command {
    let gradlew = ws.join(if cfg!(windows) { "gradlew.bat" } else { "gradlew" });
    let mut cmd = if gradlew.is_file() {
        if cfg!(windows) {
            let mut c = Command::new("cmd");
            c.arg("/C").arg(&gradlew);
            c
        } else {
            Command::new(&gradlew)
        }
    } else {
        Command::new("gradle")
    };
    cmd.current_dir(ws).args(args);
    if let Some(serial) = device_serial {
        if !serial.trim().is_empty() {
            cmd.env("ANDROID_SERIAL", serial.trim());
        }
    }
    apply_hidden_window(&mut cmd);
    cmd
}

fn spawn_streamed_child(
    app: AppHandle,
    processes: Arc<Mutex<HashMap<String, Arc<Mutex<Child>>>>>,
    run_id: String,
    mut cmd: Command,
    is_logcat: bool,
    on_success_followup: Option<Box<dyn FnOnce(&AppHandle, &str) + Send>>,
) -> Result<String, String> {
    cmd.stdout(Stdio::piped()).stderr(Stdio::piped());
    let mut child = cmd
        .spawn()
        .map_err(|e| format!("Failed starting process: {e}"))?;
    let stdout = child.stdout.take();
    let stderr = child.stderr.take();
    let arc_child = Arc::new(Mutex::new(child));
    if let Ok(mut map) = processes.lock() {
        map.insert(run_id.clone(), arc_child.clone());
    }

    let rid_out = run_id.clone();
    let app_out = app.clone();
    let out_handle = std::thread::spawn(move || {
        if let Some(so) = stdout {
            let reader = BufReader::new(so);
            for line in reader.lines().map_while(Result::ok) {
                if is_logcat {
                    let (timestamp, pid, level, tag, message) = parse_logcat_line(&line);
                    let _ = app_out.emit(
                        "android-logcat-line",
                        AndroidLogcatLineEvent {
                            run_id: rid_out.clone(),
                            timestamp,
                            pid,
                            level,
                            tag,
                            message,
                            raw: line,
                        },
                    );
                } else {
                    let _ = app_out.emit(
                        "android-run-output",
                        AndroidRunOutputEvent {
                            run_id: rid_out.clone(),
                            stream: "stdout".to_string(),
                            line,
                        },
                    );
                }
            }
        }
    });

    let rid_err = run_id.clone();
    let app_err = app.clone();
    let err_handle = std::thread::spawn(move || {
        if let Some(se) = stderr {
            let reader = BufReader::new(se);
            for line in reader.lines().map_while(Result::ok) {
                let _ = app_err.emit(
                    "android-run-output",
                    AndroidRunOutputEvent {
                        run_id: rid_err.clone(),
                        stream: "stderr".to_string(),
                        line,
                    },
                );
            }
        }
    });

    let rid_wait = run_id.clone();
    std::thread::spawn(move || {
        let code = if let Ok(mut guard) = arc_child.lock() {
            guard.wait().map(|s| s.code().unwrap_or(-1)).unwrap_or(-1)
        } else {
            -1
        };
        let _ = out_handle.join();
        let _ = err_handle.join();
        if code == 0 {
            if let Some(followup) = on_success_followup {
                followup(&app, &rid_wait);
            }
        }
        if let Ok(mut map) = processes.lock() {
            map.remove(&rid_wait);
        }
        let _ = app.emit(
            "android-run-exit",
            AndroidRunExitEvent {
                run_id: rid_wait,
                exit_code: code,
                success: code == 0,
            },
        );
    });

    Ok(run_id)
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub async fn android_run_action(
    app: AppHandle,
    state: State<'_, AndroidRunState>,
    run_id: String,
    workspace_path: Option<String>,
    action_kind: String,
    target: Option<String>,
    device_serial: Option<String>,
    extra_args: Option<String>,
    android_sdk_override: Option<String>,
) -> Result<String, String> {
    let sdk = resolve_android_sdk(android_sdk_override.as_deref());
    let adb = resolve_adb(sdk.as_ref());
    let emulator = resolve_emulator(sdk.as_ref());
    let processes = state.processes.clone();

    match action_kind.as_str() {
        "launch_avd" => {
            let avd_name = target.unwrap_or_default().trim().to_string();
            if avd_name.is_empty() {
                return Err("No AVD name provided".to_string());
            }
            let emu_bin = emulator.ok_or("Android Emulator binary not found in SDK.")?;
            let mut cmd = Command::new(&emu_bin);
            cmd.args(["-avd", &avd_name]);
            apply_hidden_window(&mut cmd);
            cmd.spawn()
                .map_err(|e| format!("Failed launching AVD '{avd_name}': {e}"))?;
            let _ = app.emit(
                "android-run-output",
                AndroidRunOutputEvent {
                    run_id: run_id.clone(),
                    stream: "system".to_string(),
                    line: format!("Booting Android Virtual Device: {avd_name}..."),
                },
            );
            let _ = app.emit(
                "android-run-exit",
                AndroidRunExitEvent {
                    run_id: run_id.clone(),
                    exit_code: 0,
                    success: true,
                },
            );
            return Ok(run_id);
        }
        "logcat_start" => {
            let adb_bin = adb.ok_or("ADB not found. Install Android SDK Platform-Tools or set SDK path in Settings.")?;
            let mut cmd = Command::new(&adb_bin);
            if let Some(ref ser) = device_serial {
                if !ser.trim().is_empty() {
                    cmd.args(["-s", ser.trim()]);
                }
            }
            cmd.args(["logcat", "-v", "time"]);
            apply_hidden_window(&mut cmd);
            return spawn_streamed_child(app, processes, run_id, cmd, true, None);
        }
        "logcat_clear" => {
            let adb_bin = adb.ok_or("ADB not found")?;
            let mut cmd = Command::new(&adb_bin);
            if let Some(ref ser) = device_serial {
                if !ser.trim().is_empty() {
                    cmd.args(["-s", ser.trim()]);
                }
            }
            cmd.args(["logcat", "-c"]);
            apply_hidden_window(&mut cmd);
            cmd.output()
                .map_err(|e| format!("Failed clearing logcat: {e}"))?;
            return Ok(run_id);
        }
        "adb_screenshot" => {
            let adb_bin = adb.ok_or("ADB not found")?;
            let ws_str = workspace_path.ok_or("Open a project folder first to save screenshots.")?;
            let ws = PathBuf::from(&ws_str);
            let mut cmd = Command::new(&adb_bin);
            if let Some(ref ser) = device_serial {
                if !ser.trim().is_empty() {
                    cmd.args(["-s", ser.trim()]);
                }
            }
            cmd.args(["exec-out", "screencap", "-p"]);
            apply_hidden_window(&mut cmd);
            let out = cmd.output().map_err(|e| format!("Screenshot capture failed: {e}"))?;
            if !out.status.success() || out.stdout.is_empty() {
                return Err(String::from_utf8_lossy(&out.stderr).to_string());
            }
            let ts = std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map(|d| d.as_secs())
                .unwrap_or(0);
            let file_path = ws.join(format!("android-screenshot-{ts}.png"));
            fs::write(&file_path, &out.stdout)
                .map_err(|e| format!("Failed saving screenshot: {e}"))?;
            let norm = normalize_path(&file_path);
            let _ = app.emit(
                "android-run-output",
                AndroidRunOutputEvent {
                    run_id: run_id.clone(),
                    stream: "system".to_string(),
                    line: format!("Saved device screenshot -> {norm}"),
                },
            );
            let _ = app.emit(
                "android-run-exit",
                AndroidRunExitEvent {
                    run_id: run_id.clone(),
                    exit_code: 0,
                    success: true,
                },
            );
            return Ok(norm);
        }
        "adb_install_apk" | "adb_uninstall" | "adb_reverse" | "adb_wifi_connect" => {
            let adb_bin = adb.ok_or("ADB not found")?;
            let mut cmd = Command::new(&adb_bin);
            if action_kind != "adb_wifi_connect" {
                if let Some(ref ser) = device_serial {
                    if !ser.trim().is_empty() {
                        cmd.args(["-s", ser.trim()]);
                    }
                }
            }
            let tgt = target.unwrap_or_default();
            match action_kind.as_str() {
                "adb_install_apk" => {
                    cmd.args(["install", "-r", tgt.trim()]);
                }
                "adb_uninstall" => {
                    cmd.args(["uninstall", tgt.trim()]);
                }
                "adb_reverse" => {
                    let port = if tgt.trim().is_empty() { "tcp:8080" } else { tgt.trim() };
                    let rhs = extra_args.unwrap_or_else(|| port.to_string());
                    cmd.args(["reverse", port, rhs.trim()]);
                }
                _ => {
                    cmd.args(["connect", tgt.trim()]);
                }
            }
            apply_hidden_window(&mut cmd);
            return spawn_streamed_child(app, processes, run_id, cmd, false, None);
        }
        _ => {}
    }

    let ws_str = workspace_path.ok_or("Open an Android project folder first.")?;
    let ws = PathBuf::from(&ws_str);

    let mut gradle_args: Vec<String> = Vec::new();
    let mut launch_after_install: Option<(String, Option<String>, Option<String>)> = None;

    match action_kind.as_str() {
        "install_run" => {
            gradle_args.push("installDebug".to_string());
            if let Some(adb_bin) = adb.clone() {
                let comp = target.clone().unwrap_or_default();
                if !comp.trim().is_empty() {
                    launch_after_install = Some((adb_bin, device_serial.clone(), Some(comp)));
                }
            }
        }
        "build_debug" => gradle_args.push("assembleDebug".to_string()),
        "build_release" => gradle_args.push("assembleRelease".to_string()),
        "unit_test" => gradle_args.push("testDebugUnitTest".to_string()),
        "connected_test" => gradle_args.push("connectedDebugAndroidTest".to_string()),
        "lint" => gradle_args.push("lintDebug".to_string()),
        "clean" => gradle_args.push("clean".to_string()),
        "gradle_sync" => {
            gradle_args.push("help".to_string());
            gradle_args.push("--console=plain".to_string());
        }
        "gradle_task" => {
            let task = target.unwrap_or_else(|| "assembleDebug".to_string());
            gradle_args.extend(task.split_whitespace().map(|s| s.to_string()));
        }
        other => return Err(format!("Unknown Android action: {other}")),
    }

    if let Some(extra) = extra_args {
        gradle_args.extend(extra.split_whitespace().map(|s| s.to_string()));
    }

    let cmd = build_gradle_command(&ws, &gradle_args, device_serial.as_deref());
    let followup = launch_after_install.map(|(adb_bin, serial_opt, comp_opt)| {
        Box::new(move |app_handle: &AppHandle, rid: &str| {
            if let Some(comp) = comp_opt {
                let mut am_cmd = Command::new(&adb_bin);
                if let Some(ref s) = serial_opt {
                    if !s.trim().is_empty() {
                        am_cmd.args(["-s", s.trim()]);
                    }
                }
                am_cmd.args(["shell", "am", "start", "-n", comp.trim()]);
                apply_hidden_window(&mut am_cmd);
                let _ = app_handle.emit(
                    "android-run-output",
                    AndroidRunOutputEvent {
                        run_id: rid.to_string(),
                        stream: "system".to_string(),
                        line: format!("Launching Activity via ADB: {comp}"),
                    },
                );
                if let Ok(out) = am_cmd.output() {
                    let msg = String::from_utf8_lossy(&out.stdout).trim().to_string();
                    if !msg.is_empty() {
                        let _ = app_handle.emit(
                            "android-run-output",
                            AndroidRunOutputEvent {
                                run_id: rid.to_string(),
                                stream: if out.status.success() { "stdout" } else { "stderr" }.to_string(),
                                line: msg,
                            },
                        );
                    }
                }
            }
        }) as Box<dyn FnOnce(&AppHandle, &str) + Send>
    });

    spawn_streamed_child(app, processes, run_id, cmd, false, followup)
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub async fn android_stop_run(
    state: State<'_, AndroidRunState>,
    run_id: String,
) -> Result<(), String> {
    let maybe_child = state
        .processes
        .lock()
        .ok()
        .and_then(|mut map| map.remove(&run_id));
    if let Some(arc_child) = maybe_child {
        if let Ok(mut guard) = arc_child.lock() {
            let _ = guard.kill();
        }
    }
    Ok(())
}
