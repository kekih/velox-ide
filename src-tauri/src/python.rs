use ignore::WalkBuilder;
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::io::{BufRead, BufReader};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::{Arc, Mutex};
use crate::rt::{AppHandle, Emitter, State};

#[cfg(windows)]
use std::os::windows::process::CommandExt;

pub struct PythonRunState {
    processes: Arc<Mutex<HashMap<String, Arc<Mutex<Child>>>>>,
}

impl PythonRunState {
    pub fn new() -> Self {
        Self {
            processes: Arc::new(Mutex::new(HashMap::new())),
        }
    }
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PythonEntryPoint {
    pub name: String,
    pub module_path: String,
    pub file_path: String,
    pub line: usize,
    pub kind: String,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PythonPackageItem {
    pub name: String,
    pub version: String,
    pub source: String,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PythonProjectInfo {
    pub python_version: Option<String>,
    pub python_path: Option<String>,
    pub venv_path: Option<String>,
    pub venv_active: bool,
    pub pip_version: Option<String>,
    pub pytest_available: bool,
    pub ruff_available: bool,
    pub black_available: bool,
    pub pyright_available: bool,
    pub framework: String,
    pub project_name: String,
    pub requirements_files: Vec<String>,
    pub has_pyproject: bool,
    pub entry_points: Vec<PythonEntryPoint>,
    pub test_files: Vec<PythonEntryPoint>,
    pub packages: Vec<PythonPackageItem>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct PythonRunOutputEvent {
    run_id: String,
    stream: String,
    line: String,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct PythonRunExitEvent {
    run_id: String,
    exit_code: i32,
    success: bool,
}

#[derive(Deserialize)]
struct ProbePayload {
    ver: String,
    exe: String,
    #[serde(default)]
    pip_ver: Option<String>,
    #[serde(default)]
    mods: HashMap<String, bool>,
    #[serde(default)]
    pkgs: Vec<ProbePkg>,
}

#[derive(Deserialize)]
struct ProbePkg {
    name: String,
    version: String,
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

fn venv_python_in(venv_dir: &Path) -> Option<PathBuf> {
    if cfg!(windows) {
        let p = venv_dir.join("Scripts").join("python.exe");
        if p.is_file() {
            return Some(p);
        }
    } else {
        for cand in ["bin/python3", "bin/python"] {
            let p = venv_dir.join(cand);
            if p.is_file() {
                return Some(p);
            }
        }
    }
    None
}

fn find_workspace_venv(ws: &Path) -> Option<(PathBuf, PathBuf)> {
    for name in [".venv", "venv", ".env", "env"] {
        let dir = ws.join(name);
        if dir.is_dir() {
            if let Some(py) = venv_python_in(&dir) {
                return Some((dir, py));
            }
        }
    }
    None
}

fn find_system_python() -> Option<String> {
    let candidates: &[&str] = if cfg!(windows) {
        &["python", "py", "python3"]
    } else {
        &["python3", "python"]
    };
    for bin in candidates {
        let mut cmd = Command::new(bin);
        if *bin == "py" {
            cmd.args(["-3", "--version"]);
        } else {
            cmd.arg("--version");
        }
        apply_hidden_window(&mut cmd);
        if let Ok(out) = cmd.output() {
            if out.status.success() {
                return Some((*bin).to_string());
            }
        }
    }
    None
}

fn resolve_python(
    ws: Option<&Path>,
    python_override: Option<&str>,
) -> (Option<String>, Option<String>, bool) {
    if let Some(ov) = python_override {
        let trimmed = ov.trim();
        if !trimmed.is_empty() {
            let p = Path::new(trimmed);
            if p.is_file() {
                return (Some(trimmed.to_string()), None, false);
            }
            if p.is_dir() {
                if let Some(vpy) = venv_python_in(p) {
                    return (
                        Some(normalize_path(&vpy)),
                        Some(normalize_path(p)),
                        true,
                    );
                }
            }
            return (Some(trimmed.to_string()), None, false);
        }
    }

    if let Some(ws_dir) = ws {
        if let Some((venv_dir, vpy)) = find_workspace_venv(ws_dir) {
            return (
                Some(normalize_path(&vpy)),
                Some(normalize_path(&venv_dir)),
                true,
            );
        }
    }

    (find_system_python(), None, false)
}

fn build_python_cmd(bin: &str) -> Command {
    let mut cmd = Command::new(bin);
    if bin == "py" {
        cmd.arg("-3");
    }
    apply_hidden_window(&mut cmd);
    cmd
}

fn probe_python_env(bin: &str) -> Option<ProbePayload> {
    let script = r#"import sys, json, importlib.util, importlib.metadata as md
mods = {m: importlib.util.find_spec(m) is not None for m in ['pytest','ruff','black','pyright']}
pkgs = []
pip_ver = None
try:
    for d in sorted(md.distributions(), key=lambda x: (x.metadata.get('Name') or '').lower()):
        n = d.metadata.get('Name')
        if n:
            if n.lower() == 'pip':
                pip_ver = d.version
            pkgs.append({'name': n, 'version': d.version or ''})
            if len(pkgs) >= 80:
                break
except Exception:
    pass
if not pip_ver:
    try:
        pip_ver = md.version('pip')
    except Exception:
        try:
            import pip as _pip
            pip_ver = getattr(_pip, '__version__', 'installed')
        except Exception:
            pip_ver = None
print(json.dumps({
    'ver': f'{sys.version_info.major}.{sys.version_info.minor}.{sys.version_info.micro}',
    'exe': sys.executable,
    'pip_ver': pip_ver,
    'mods': mods,
    'pkgs': pkgs
}))"#;
    let mut cmd = build_python_cmd(bin);
    cmd.args(["-c", script]);
    let out = cmd.output().ok()?;
    if !out.status.success() {
        return None;
    }
    let text = String::from_utf8_lossy(&out.stdout);
    serde_json::from_str::<ProbePayload>(text.trim()).ok()
}

fn parse_requirements_file(path: &Path) -> Vec<PythonPackageItem> {
    let Ok(content) = fs::read_to_string(path) else {
        return Vec::new();
    };
    let mut out = Vec::new();
    for raw in content.lines() {
        let line = raw.split('#').next().unwrap_or("").trim();
        if line.is_empty() || line.starts_with('-') {
            continue;
        }
        let mut name = line.to_string();
        let mut version = String::new();
        for sep in ["==", ">=", "<=", "~=", "!="] {
            if let Some(idx) = line.find(sep) {
                name = line[..idx].trim().to_string();
                version = line[idx..].trim().to_string();
                break;
            }
        }
        if !name.is_empty() {
            out.push(PythonPackageItem {
                name,
                version,
                source: "requirements".to_string(),
            });
        }
    }
    out
}

fn parse_pyproject_dependencies(ws: &Path) -> (bool, Option<String>, Vec<PythonPackageItem>) {
    let pyproj = ws.join("pyproject.toml");
    let Ok(text) = fs::read_to_string(&pyproj) else {
        return (false, None, Vec::new());
    };
    let mut proj_name: Option<String> = None;
    let mut deps = Vec::new();
    let mut in_deps = false;
    for raw in text.lines() {
        let line = raw.trim();
        if proj_name.is_none() && line.starts_with("name") && line.contains('=') {
            if let Some((_, rhs)) = line.split_once('=') {
                let cleaned = rhs.trim().trim_matches(|c| c == '"' || c == '\'');
                if !cleaned.is_empty() {
                    proj_name = Some(cleaned.to_string());
                }
            }
        }
        if line.starts_with("dependencies") && line.contains('[') {
            in_deps = true;
            if let Some((_, after)) = line.split_once('[') {
                for tok in after.trim_end_matches(']').split(',') {
                    let s = tok.trim().trim_matches(|c| c == '"' || c == '\'');
                    if !s.is_empty() {
                        deps.push(PythonPackageItem {
                            name: s.to_string(),
                            version: String::new(),
                            source: "pyproject".to_string(),
                        });
                    }
                }
                if line.contains(']') {
                    in_deps = false;
                }
            }
            continue;
        }
        if in_deps {
            if line.starts_with(']') {
                in_deps = false;
                continue;
            }
            let s = line
                .trim_end_matches(',')
                .trim()
                .trim_matches(|c| c == '"' || c == '\'');
            if !s.is_empty() {
                deps.push(PythonPackageItem {
                    name: s.to_string(),
                    version: String::new(),
                    source: "pyproject".to_string(),
                });
            }
        }
    }
    (true, proj_name, deps)
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub fn python_inspect_project(
    workspace_path: Option<String>,
    python_path_override: Option<String>,
) -> PythonProjectInfo {
    let ws_buf = workspace_path
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(PathBuf::from);
    let ws = ws_buf.as_deref().filter(|p| p.is_dir());

    let (resolved_bin, venv_path, venv_active) =
        resolve_python(ws, python_path_override.as_deref());

    let probe = resolved_bin.as_deref().and_then(probe_python_env);
    let (python_version, python_path, pip_version, mods, installed_pkgs) = match probe {
        Some(p) => (
            Some(p.ver),
            Some(p.exe.replace('\\', "/")),
            p.pip_ver,
            p.mods,
            p.pkgs,
        ),
        None => (None, resolved_bin, None, HashMap::new(), Vec::new()),
    };

    let pytest_available = *mods.get("pytest").unwrap_or(&false);
    let ruff_available = *mods.get("ruff").unwrap_or(&false);
    let black_available = *mods.get("black").unwrap_or(&false);
    let pyright_available = *mods.get("pyright").unwrap_or(&false);

    let mut project_name = ws
        .and_then(|p| p.file_name())
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_else(|| "Python Workspace".to_string());
    let mut framework = "python".to_string();
    let mut requirements_files = Vec::new();
    let mut packages = Vec::new();
    let mut has_pyproject = false;
    let mut entry_points = Vec::new();
    let mut test_files = Vec::new();

    if let Some(ws_dir) = ws {
        let (has_pp, pp_name, pp_deps) = parse_pyproject_dependencies(ws_dir);
        has_pyproject = has_pp;
        if let Some(n) = pp_name {
            project_name = n;
        }
        packages.extend(pp_deps);

        for req_name in ["requirements.txt", "requirements-dev.txt", "dev-requirements.txt"] {
            let p = ws_dir.join(req_name);
            if p.is_file() {
                requirements_files.push(req_name.to_string());
                packages.extend(parse_requirements_file(&p));
            }
        }

        if ws_dir.join("manage.py").is_file() {
            framework = "django".to_string();
        }

        let mut seen_pkg_names: HashSet<String> = packages
            .iter()
            .map(|p| p.name.to_lowercase())
            .collect();
        for inst in installed_pkgs {
            if seen_pkg_names.insert(inst.name.to_lowercase()) {
                packages.push(PythonPackageItem {
                    name: inst.name,
                    version: inst.version,
                    source: "installed".to_string(),
                });
            }
        }

        let mut walker = WalkBuilder::new(ws_dir);
        walker
            .hidden(false)
            .git_ignore(true)
            .filter_entry(|e| {
                let name = e.file_name().to_string_lossy();
                !matches!(
                    name.as_ref(),
                    ".git" | ".venv" | "venv" | "env" | "__pycache__" | "node_modules" | "target" | "dist" | "build"
                )
            });

        let mut scanned = 0usize;
        for dent in walker.build().flatten() {
            if !dent.file_type().map(|t| t.is_file()).unwrap_or(false) {
                continue;
            }
            let p = dent.path();
            if p.extension().and_then(|e| e.to_str()) != Some("py") {
                continue;
            }
            scanned += 1;
            if scanned > 300 {
                break;
            }

            let file_name = p
                .file_name()
                .map(|n| n.to_string_lossy().to_string())
                .unwrap_or_default();
            let rel = p
                .strip_prefix(ws_dir)
                .map(normalize_path)
                .unwrap_or_else(|_| normalize_path(p));
            let module_path = rel
                .trim_end_matches(".py")
                .replace('/', ".")
                .trim_end_matches(".__init__")
                .to_string();
            let full_path = normalize_path(p);

            let Ok(text) = fs::read_to_string(p) else {
                continue;
            };

            let is_test_name =
                file_name.starts_with("test_") || file_name.ends_with("_test.py");
            let mut has_main = false;
            let mut main_line = 1usize;
            let mut has_fastapi = false;
            let mut fastapi_line = 1usize;
            let mut has_flask = false;
            let mut flask_line = 1usize;
            let mut first_test_line = 1usize;
            let mut has_test_fn = false;

            for (idx, line) in text.lines().enumerate() {
                let ln = idx + 1;
                let t = line.trim();
                if t.starts_with("if __name__") && t.contains("__main__") {
                    has_main = true;
                    main_line = ln;
                }
                if t.contains("FastAPI(") {
                    has_fastapi = true;
                    fastapi_line = ln;
                }
                if t.contains("Flask(") {
                    has_flask = true;
                    flask_line = ln;
                }
                if t.starts_with("def test_") || t.starts_with("async def test_") {
                    if !has_test_fn {
                        first_test_line = ln;
                    }
                    has_test_fn = true;
                }
            }

            if is_test_name || has_test_fn {
                test_files.push(PythonEntryPoint {
                    name: file_name.clone(),
                    module_path: module_path.clone(),
                    file_path: full_path.clone(),
                    line: first_test_line,
                    kind: "test".to_string(),
                });
            }
            if has_fastapi {
                if framework == "python" {
                    framework = "fastapi".to_string();
                }
                entry_points.push(PythonEntryPoint {
                    name: format!("{file_name} (FastAPI)"),
                    module_path: module_path.clone(),
                    file_path: full_path.clone(),
                    line: fastapi_line,
                    kind: "fastapi".to_string(),
                });
            } else if has_flask {
                if framework == "python" {
                    framework = "flask".to_string();
                }
                entry_points.push(PythonEntryPoint {
                    name: format!("{file_name} (Flask)"),
                    module_path: module_path.clone(),
                    file_path: full_path.clone(),
                    line: flask_line,
                    kind: "flask".to_string(),
                });
            } else if has_main || file_name == "manage.py" || file_name == "main.py" {
                entry_points.push(PythonEntryPoint {
                    name: file_name,
                    module_path,
                    file_path: full_path,
                    line: main_line,
                    kind: if rel == "manage.py" {
                        "django".to_string()
                    } else {
                        "script".to_string()
                    },
                });
            }
        }

        if framework == "python" && (pytest_available || !test_files.is_empty()) {
            framework = "pytest".to_string();
        }
    }

    PythonProjectInfo {
        python_version,
        python_path,
        venv_path,
        venv_active,
        pip_version,
        pytest_available,
        ruff_available,
        black_available,
        pyright_available,
        framework,
        project_name,
        requirements_files,
        has_pyproject,
        entry_points,
        test_files,
        packages,
    }
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub fn python_create_project(
    parent_dir: String,
    project_name: String,
    template: String,
    create_venv: bool,
    python_path_override: Option<String>,
) -> Result<String, String> {
    let trimmed = project_name.trim();
    if trimmed.is_empty() {
        return Err("Project name cannot be empty.".to_string());
    }
    let root = Path::new(parent_dir.trim()).join(trimmed);
    fs::create_dir_all(&root).map_err(|e| format!("Failed to create directory: {e}"))?;

    let gitignore = ".venv/\nvenv/\n__pycache__/\n*.py[cod]\n.pytest_cache/\n.ruff_cache/\ndist/\n*.egg-info/\n";
    let _ = fs::write(root.join(".gitignore"), gitignore);
    let _ = fs::write(
        root.join("README.md"),
        format!("# {trimmed}\n\nCreated in Velox IDE (PyCharm Mode).\n"),
    );

    match template.as_str() {
        "fastapi" => {
            fs::create_dir_all(root.join("app")).map_err(|e| e.to_string())?;
            fs::create_dir_all(root.join("tests")).map_err(|e| e.to_string())?;
            fs::write(root.join("app/__init__.py"), "").map_err(|e| e.to_string())?;
            fs::write(
                root.join("app/main.py"),
                format!(
                    "from fastapi import FastAPI\n\n\napp = FastAPI(title=\"{trimmed}\")\n\n\n@app.get(\"/\")\ndef read_root() -> dict[str, str]:\n    return {{\"message\": \"Hello from {trimmed}\"}}\n\n\nif __name__ == \"__main__\":\n    import uvicorn\n\n    uvicorn.run(\"app.main:app\", host=\"127.0.0.1\", port=8000, reload=True)\n"
                ),
            )
            .map_err(|e| e.to_string())?;
            fs::write(
                root.join("tests/test_api.py"),
                "def test_health() -> None:\n    assert 200 == 200\n",
            )
            .map_err(|e| e.to_string())?;
            fs::write(
                root.join("requirements.txt"),
                "fastapi>=0.115.0\nuvicorn[standard]>=0.32.0\npytest>=8.0.0\n",
            )
            .map_err(|e| e.to_string())?;
        }
        "flask" => {
            fs::create_dir_all(root.join("tests")).map_err(|e| e.to_string())?;
            fs::write(
                root.join("app.py"),
                format!(
                    "from flask import Flask, jsonify\n\napp = Flask(__name__)\n\n\n@app.get(\"/\")\ndef index():\n    return jsonify({{\"app\": \"{trimmed}\", \"status\": \"ok\"}})\n\n\nif __name__ == \"__main__\":\n    app.run(debug=True, port=5000)\n"
                ),
            )
            .map_err(|e| e.to_string())?;
            fs::write(
                root.join("tests/test_app.py"),
                "from app import app\n\n\ndef test_index() -> None:\n    client = app.test_client()\n    resp = client.get(\"/\")\n    assert resp.status_code == 200\n",
            )
            .map_err(|e| e.to_string())?;
            fs::write(
                root.join("requirements.txt"),
                "flask>=3.0.0\npytest>=8.0.0\n",
            )
            .map_err(|e| e.to_string())?;
        }
        "pytest" => {
            let pkg_name: String = trimmed
                .chars()
                .map(|c| if c.is_ascii_alphanumeric() { c.to_ascii_lowercase() } else { '_' })
                .collect();
            let src_pkg = root.join("src").join(&pkg_name);
            fs::create_dir_all(&src_pkg).map_err(|e| e.to_string())?;
            fs::create_dir_all(root.join("tests")).map_err(|e| e.to_string())?;
            fs::write(src_pkg.join("__init__.py"), "").map_err(|e| e.to_string())?;
            fs::write(
                src_pkg.join("main.py"),
                "def greet(name: str) -> str:\n    return f\"Hello, {name}!\"\n\n\nif __name__ == \"__main__\":\n    print(greet(\"Velox PyCharm\"))\n",
            )
            .map_err(|e| e.to_string())?;
            fs::write(
                root.join("tests/test_main.py"),
                "import sys\nfrom pathlib import Path\n\nsys.path.insert(0, str(Path(__file__).resolve().parents[1] / \"src\"))\n\n"
                    .to_string()
                    + &format!(
                        "from {pkg_name}.main import greet\n\n\ndef test_greet() -> None:\n    assert greet(\"Python\") == \"Hello, Python!\"\n"
                    ),
            )
            .map_err(|e| e.to_string())?;
            fs::write(
                root.join("pyproject.toml"),
                format!(
                    "[project]\nname = \"{trimmed}\"\nversion = \"0.1.0\"\ndependencies = []\n\n[tool.pytest.ini_options]\ntestpaths = [\"tests\"]\n"
                ),
            )
            .map_err(|e| e.to_string())?;
            fs::write(root.join("requirements.txt"), "pytest>=8.0.0\n")
                .map_err(|e| e.to_string())?;
        }
        _ => {
            fs::create_dir_all(root.join("tests")).map_err(|e| e.to_string())?;
            fs::write(
                root.join("main.py"),
                "def main() -> None:\n    print(\"Hello from Velox PyCharm Mode!\")\n\n\nif __name__ == \"__main__\":\n    main()\n",
            )
            .map_err(|e| e.to_string())?;
            fs::write(
                root.join("tests/test_main.py"),
                "def test_sanity() -> None:\n    assert 1 + 1 == 2\n",
            )
            .map_err(|e| e.to_string())?;
            fs::write(root.join("requirements.txt"), "pytest>=8.0.0\n")
                .map_err(|e| e.to_string())?;
        }
    }

    if create_venv {
        let (py_bin, _, _) = resolve_python(None, python_path_override.as_deref());
        if let Some(bin) = py_bin {
            let mut cmd = build_python_cmd(&bin);
            cmd.current_dir(&root).args(["-m", "venv", ".venv"]);
            let _ = cmd.output();
        }
    }

    Ok(normalize_path(&root))
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub fn python_run_action(
    app: AppHandle,
    state: State<'_, PythonRunState>,
    run_id: String,
    workspace_path: String,
    action_kind: String,
    target: Option<String>,
    extra_args: Option<String>,
    python_path_override: Option<String>,
) -> Result<String, String> {
    let ws = Path::new(workspace_path.trim());
    if !ws.is_dir() {
        return Err("Open a valid Python workspace directory first.".to_string());
    }

    let (resolved_bin, _, _) = resolve_python(Some(ws), python_path_override.as_deref());
    let bin = resolved_bin.ok_or_else(|| {
        "Python interpreter was not found. Install Python 3 or set Custom Python Path in Settings."
            .to_string()
    })?;

    let mut command = if action_kind == "create_venv" {
        let sys_bin = find_system_python().unwrap_or_else(|| bin.clone());
        build_python_cmd(&sys_bin)
    } else {
        build_python_cmd(&bin)
    };
    command.current_dir(ws);

    let mut args: Vec<String> = Vec::new();
    match action_kind.as_str() {
        "run_file" => {
            let file_target = target
                .as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .ok_or_else(|| "Select a .py file to run.".to_string())?;
            args.push("-u".to_string());
            args.push(file_target.to_string());
        }
        "run_module" => {
            let mod_target = target
                .as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .ok_or_else(|| "Specify a Python module name.".to_string())?;
            args.push("-u".to_string());
            args.push("-m".to_string());
            args.push(mod_target.to_string());
        }
        "test" => {
            let probe = probe_python_env(&bin);
            let has_pytest = probe
                .as_ref()
                .and_then(|p| p.mods.get("pytest"))
                .copied()
                .unwrap_or(false);
            if has_pytest {
                args.push("-m".to_string());
                args.push("pytest".to_string());
                args.push("-v".to_string());
                if let Some(t) = target.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
                    args.push(t.to_string());
                }
            } else {
                args.push("-m".to_string());
                args.push("unittest".to_string());
                args.push("discover".to_string());
                args.push("-v".to_string());
            }
        }
        "create_venv" => {
            args.push("-m".to_string());
            args.push("venv".to_string());
            args.push(".venv".to_string());
        }
        "pip_install" => {
            let pkg = target
                .as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .ok_or_else(|| "Enter package name(s) to install via pip.".to_string())?;
            args.push("-m".to_string());
            args.push("pip".to_string());
            args.push("install".to_string());
            for part in pkg.split_whitespace() {
                args.push(part.to_string());
            }
        }
        "pip_install_requirements" => {
            let req = target
                .as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .unwrap_or("requirements.txt");
            args.push("-m".to_string());
            args.push("pip".to_string());
            args.push("install".to_string());
            args.push("-r".to_string());
            args.push(req.to_string());
        }
        "pip_uninstall" => {
            let pkg = target
                .as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .ok_or_else(|| "Specify a package name to uninstall.".to_string())?;
            args.push("-m".to_string());
            args.push("pip".to_string());
            args.push("uninstall".to_string());
            args.push("-y".to_string());
            args.push(pkg.to_string());
        }
        "pip_freeze" => {
            args.push("-m".to_string());
            args.push("pip".to_string());
            args.push("freeze".to_string());
        }
        "lint_ruff" => {
            let probe = probe_python_env(&bin);
            let has_ruff = probe
                .as_ref()
                .and_then(|p| p.mods.get("ruff"))
                .copied()
                .unwrap_or(false);
            if has_ruff {
                args.push("-m".to_string());
                args.push("ruff".to_string());
                args.push("check".to_string());
                args.push(target.unwrap_or_else(|| ".".to_string()));
            } else {
                args.push("-m".to_string());
                args.push("compileall".to_string());
                args.push("-q".to_string());
                args.push(".".to_string());
            }
        }
        "format_black" => {
            let probe = probe_python_env(&bin);
            let has_black = probe
                .as_ref()
                .and_then(|p| p.mods.get("black"))
                .copied()
                .unwrap_or(false);
            let has_ruff = probe
                .as_ref()
                .and_then(|p| p.mods.get("ruff"))
                .copied()
                .unwrap_or(false);
            if has_ruff {
                args.push("-m".to_string());
                args.push("ruff".to_string());
                args.push("format".to_string());
                args.push(target.unwrap_or_else(|| ".".to_string()));
            } else if has_black {
                args.push("-m".to_string());
                args.push("black".to_string());
                args.push(target.unwrap_or_else(|| ".".to_string()));
            } else {
                return Err("Install 'ruff' or 'black' via Packages panel to run external formatter (Ctrl+Alt+L uses built-in PEP 8 formatter).".to_string());
            }
        }
        other => return Err(format!("Unsupported Python action: {other}")),
    }

    if let Some(extra) = extra_args {
        for part in extra.split_whitespace() {
            args.push(part.to_string());
        }
    }

    let cmd_preview = format!("{} {}", bin, args.join(" "));
    command.args(&args);
    command.env("PYTHONUNBUFFERED", "1");
    command.env("PYTHONIOENCODING", "utf-8");
    command.stdout(Stdio::piped()).stderr(Stdio::piped());

    let _ = app.emit(
        "python-run-output",
        PythonRunOutputEvent {
            run_id: run_id.clone(),
            stream: "system".to_string(),
            line: format!("$ {cmd_preview}"),
        },
    );

    let mut child = command
        .spawn()
        .map_err(|e| format!("Failed to start Python command: {e}"))?;

    let stdout = child.stdout.take();
    let stderr = child.stderr.take();
    let child_arc = Arc::new(Mutex::new(child));
    if let Ok(mut map) = state.processes.lock() {
        map.insert(run_id.clone(), Arc::clone(&child_arc));
    }

    let processes_ref = Arc::clone(&state.processes);
    let run_id_clone = run_id.clone();

    if let Some(out) = stdout {
        let app_out = app.clone();
        let rid = run_id.clone();
        std::thread::spawn(move || {
            let reader = BufReader::new(out);
            for line in reader.lines().map_while(Result::ok) {
                let _ = app_out.emit(
                    "python-run-output",
                    PythonRunOutputEvent {
                        run_id: rid.clone(),
                        stream: "stdout".to_string(),
                        line,
                    },
                );
            }
        });
    }

    if let Some(err) = stderr {
        let app_err = app.clone();
        let rid = run_id.clone();
        std::thread::spawn(move || {
            let reader = BufReader::new(err);
            for line in reader.lines().map_while(Result::ok) {
                let _ = app_err.emit(
                    "python-run-output",
                    PythonRunOutputEvent {
                        run_id: rid.clone(),
                        stream: "stderr".to_string(),
                        line,
                    },
                );
            }
        });
    }

    std::thread::spawn(move || {
        let status = loop {
            std::thread::sleep(std::time::Duration::from_millis(80));
            let res = {
                let mut guard = match child_arc.lock() {
                    Ok(g) => g,
                    Err(_) => break None,
                };
                guard.try_wait()
            };
            match res {
                Ok(Some(st)) => break Some(st),
                Ok(None) => continue,
                Err(_) => break None,
            }
        };

        if let Ok(mut map) = processes_ref.lock() {
            map.remove(&run_id_clone);
        }

        let code = status.and_then(|s| s.code()).unwrap_or(-1);
        let _ = app.emit(
            "python-run-exit",
            PythonRunExitEvent {
                run_id: run_id_clone,
                exit_code: code,
                success: code == 0,
            },
        );
    });

    Ok(cmd_preview)
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub fn python_stop_run(state: State<'_, PythonRunState>, run_id: String) -> Result<(), String> {
    if let Ok(mut map) = state.processes.lock() {
        if let Some(child_arc) = map.remove(&run_id) {
            if let Ok(mut child) = child_arc.lock() {
                let _ = child.kill();
            }
        }
    }
    Ok(())
}
