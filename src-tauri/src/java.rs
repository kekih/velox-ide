use ignore::WalkBuilder;
use serde::Serialize;
use std::collections::HashMap;
use std::fs;
use std::io::{BufRead, BufReader};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Emitter, State};

#[cfg(windows)]
use std::os::windows::process::CommandExt;

pub struct JavaRunState {
    processes: Arc<Mutex<HashMap<String, Arc<Mutex<Child>>>>>,
}

impl JavaRunState {
    pub fn new() -> Self {
        Self {
            processes: Arc::new(Mutex::new(HashMap::new())),
        }
    }
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct JavaEntryPoint {
    pub class_name: String,
    pub simple_name: String,
    pub package_name: String,
    pub file_path: String,
    pub line: usize,
    pub is_test: bool,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MavenDependency {
    pub group_id: String,
    pub artifact_id: String,
    pub version: String,
    pub scope: String,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct JavaProjectInfo {
    pub java_version: Option<String>,
    pub javac_version: Option<String>,
    pub maven_version: Option<String>,
    pub gradle_version: Option<String>,
    pub jdtls_available: bool,
    pub build_system: String,
    pub project_name: String,
    pub source_roots: Vec<String>,
    pub main_classes: Vec<JavaEntryPoint>,
    pub test_classes: Vec<JavaEntryPoint>,
    pub dependencies: Vec<MavenDependency>,
    pub gradle_tasks: Vec<String>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct JavaRunOutputEvent {
    run_id: String,
    stream: String,
    line: String,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct JavaRunExitEvent {
    run_id: String,
    exit_code: i32,
    success: bool,
}

fn normalize_path(path: &Path) -> String {
    path.to_string_lossy().replace('\\', "/")
}

fn resolve_tool(command: &str, java_home_override: Option<&str>) -> Option<PathBuf> {
    if let Some(jh) = java_home_override {
        let trimmed = jh.trim();
        if !trimmed.is_empty() {
            let exts: &[&str] = if cfg!(windows) {
                &[".exe", ".cmd", ".bat", ""]
            } else {
                &[""]
            };
            for ext in exts {
                let cand = Path::new(trimmed).join("bin").join(format!("{command}{ext}"));
                if cand.is_file() {
                    return Some(cand);
                }
            }
        }
    }

    if let Ok(jh) = std::env::var("JAVA_HOME") {
        let trimmed = jh.trim();
        if !trimmed.is_empty() {
            let exts: &[&str] = if cfg!(windows) {
                &[".exe", ".cmd", ".bat", ""]
            } else {
                &[""]
            };
            for ext in exts {
                let cand = Path::new(trimmed).join("bin").join(format!("{command}{ext}"));
                if cand.is_file() {
                    return Some(cand);
                }
            }
        }
    }

    if let Some(path_var) = std::env::var_os("PATH") {
        let exts: &[&str] = if cfg!(windows) {
            &["", ".exe", ".cmd", ".bat"]
        } else {
            &[""]
        };
        for dir in std::env::split_paths(&path_var) {
            for ext in exts {
                let cand = dir.join(format!("{command}{ext}"));
                if cand.is_file() {
                    return Some(cand);
                }
            }
        }
    }
    None
}

fn probe_version(cmd: &Path, args: &[&str], java_home_override: Option<&str>) -> Option<String> {
    let mut command = Command::new(cmd);
    command.args(args);
    if let Some(jh) = java_home_override {
        if !jh.trim().is_empty() {
            command.env("JAVA_HOME", jh.trim());
        }
    }
    #[cfg(windows)]
    {
        command.creation_flags(0x0800_0000);
    }
    let output = command.output().ok()?;
    let stdout = String::from_utf8_lossy(&output.stdout);
    let stderr = String::from_utf8_lossy(&output.stderr);
    let combined = if stdout.trim().is_empty() {
        stderr.to_string()
    } else {
        stdout.to_string()
    };
    combined
        .lines()
        .find(|l| !l.trim().is_empty())
        .map(|l| l.trim().to_string())
}

fn extract_xml_tag(block: &str, tag: &str) -> Option<String> {
    let open = format!("<{tag}>");
    let close = format!("</{tag}>");
    let start = block.find(&open)? + open.len();
    let end = block[start..].find(&close)? + start;
    let val = block[start..end].trim().to_string();
    if val.is_empty() {
        None
    } else {
        Some(val)
    }
}

fn parse_pom_dependencies(pom_text: &str) -> (Option<String>, Vec<MavenDependency>) {
    let artifact = extract_xml_tag(pom_text, "artifactId");
    let mut deps = Vec::new();
    let mut cursor = 0;
    while let Some(rel_start) = pom_text[cursor..].find("<dependency>") {
        let start = cursor + rel_start;
        let Some(rel_end) = pom_text[start..].find("</dependency>") else {
            break;
        };
        let end = start + rel_end + "</dependency>".len();
        let block = &pom_text[start..end];
        let g = extract_xml_tag(block, "groupId").unwrap_or_default();
        let a = extract_xml_tag(block, "artifactId").unwrap_or_default();
        let v = extract_xml_tag(block, "version").unwrap_or_else(|| "managed".to_string());
        let s = extract_xml_tag(block, "scope").unwrap_or_else(|| "compile".to_string());
        if !a.is_empty() {
            deps.push(MavenDependency {
                group_id: g,
                artifact_id: a,
                version: v,
                scope: s,
            });
        }
        cursor = end;
    }
    (artifact, deps)
}

fn parse_gradle_dependencies(text: &str) -> Vec<MavenDependency> {
    let mut deps = Vec::new();
    for line in text.lines() {
        let trimmed = line.trim();
        let scope = if trimmed.starts_with("testImplementation") {
            "test"
        } else if trimmed.starts_with("implementation") || trimmed.starts_with("api") {
            "compile"
        } else if trimmed.starts_with("runtimeOnly") {
            "runtime"
        } else {
            continue;
        };

        let quote_char = if trimmed.contains('\'') { '\'' } else { '"' };
        if let Some(first) = trimmed.find(quote_char) {
            if let Some(second) = trimmed[first + 1..].find(quote_char) {
                let coords = &trimmed[first + 1..first + 1 + second];
                let parts: Vec<&str> = coords.split(':').collect();
                if parts.len() >= 2 {
                    deps.push(MavenDependency {
                        group_id: parts[0].to_string(),
                        artifact_id: parts[1].to_string(),
                        version: parts.get(2).copied().unwrap_or("managed").to_string(),
                        scope: scope.to_string(),
                    });
                }
            }
        }
    }
    deps
}

#[tauri::command]
pub fn java_inspect_project(
    workspace_path: Option<String>,
    java_home_override: Option<String>,
) -> JavaProjectInfo {
    let jh = java_home_override.as_deref();
    let java_bin = resolve_tool("java", jh);
    let javac_bin = resolve_tool("javac", jh);
    let mvn_bin = resolve_tool("mvn", jh);
    let gradle_bin = resolve_tool("gradle", jh);
    let jdtls_available = resolve_tool("jdtls", jh).is_some();

    let java_version = java_bin.as_deref().and_then(|p| probe_version(p, &["-version"], jh));
    let javac_version = javac_bin.as_deref().and_then(|p| probe_version(p, &["-version"], jh));
    let maven_version = mvn_bin.as_deref().and_then(|p| probe_version(p, &["-version"], jh));
    let gradle_version = gradle_bin.as_deref().and_then(|p| probe_version(p, &["-version"], jh));

    let mut build_system = "none".to_string();
    let mut project_name = "Java Project".to_string();
    let mut source_roots = Vec::new();
    let mut main_classes = Vec::new();
    let mut test_classes = Vec::new();
    let mut dependencies = Vec::new();
    let mut gradle_tasks = Vec::new();

    let Some(ws) = workspace_path else {
        return JavaProjectInfo {
            java_version,
            javac_version,
            maven_version,
            gradle_version,
            jdtls_available,
            build_system,
            project_name,
            source_roots,
            main_classes,
            test_classes,
            dependencies,
            gradle_tasks,
        };
    };

    let root = Path::new(&ws);
    if !root.exists() {
        return JavaProjectInfo {
            java_version,
            javac_version,
            maven_version,
            gradle_version,
            jdtls_available,
            build_system,
            project_name,
            source_roots,
            main_classes,
            test_classes,
            dependencies,
            gradle_tasks,
        };
    }

    if let Some(name) = root.file_name().and_then(|n| n.to_str()) {
        project_name = name.to_string();
    }

    let pom_path = root.join("pom.xml");
    let gradle_path = root.join("build.gradle");
    let gradle_kts_path = root.join("build.gradle.kts");

    if pom_path.is_file() {
        build_system = "maven".to_string();
        if let Ok(pom_text) = fs::read_to_string(&pom_path) {
            let (artifact, deps) = parse_pom_dependencies(&pom_text);
            if let Some(art) = artifact {
                project_name = art;
            }
            dependencies = deps;
        }
    } else if gradle_path.is_file() || gradle_kts_path.is_file() {
        build_system = "gradle".to_string();
        let target_gradle = if gradle_path.is_file() {
            &gradle_path
        } else {
            &gradle_kts_path
        };
        if let Ok(g_text) = fs::read_to_string(target_gradle) {
            dependencies = parse_gradle_dependencies(&g_text);
        }
        gradle_tasks = vec![
            "build".to_string(),
            "run".to_string(),
            "test".to_string(),
            "clean".to_string(),
            "compileJava".to_string(),
            "jar".to_string(),
        ];
    }

    for candidate in ["src/main/java", "src/test/java", "src"] {
        let p = root.join(candidate);
        if p.is_dir() {
            source_roots.push(candidate.to_string());
        }
    }

    let mut java_file_count = 0usize;
    let walker = WalkBuilder::new(root)
        .hidden(true)
        .git_ignore(true)
        .max_depth(Some(10))
        .build();

    for res in walker.flatten() {
        let path = res.path();
        if !path.is_file() {
            continue;
        }
        let norm = normalize_path(path);
        if norm.contains("/target/")
            || norm.contains("/build/")
            || norm.contains("/.gradle/")
            || norm.contains("/.velox-out/")
        {
            continue;
        }
        if path.extension().and_then(|e| e.to_str()) != Some("java") {
            continue;
        }
        java_file_count += 1;
        if let Ok(content) = fs::read_to_string(path) {
            let mut pkg = String::new();
            let mut main_line = None;
            let mut test_line = None;
            for (idx, line) in content.lines().enumerate() {
                let t = line.trim();
                if pkg.is_empty() && t.starts_with("package ") && t.ends_with(';') {
                    pkg = t
                        .trim_start_matches("package ")
                        .trim_end_matches(';')
                        .trim()
                        .to_string();
                }
                if main_line.is_none()
                    && (t.contains("public static void main(")
                        || t.contains("static public void main(")
                        || t.contains("void main(String[]")
                        || t.contains("void main()"))
                {
                    main_line = Some(idx + 1);
                }
                if test_line.is_none() && (t == "@Test" || t.starts_with("@Test(") || t.starts_with("@ParameterizedTest")) {
                    test_line = Some(idx + 1);
                }
            }

            let simple = path
                .file_stem()
                .and_then(|s| s.to_str())
                .unwrap_or("Main")
                .to_string();
            let fqn = if pkg.is_empty() {
                simple.clone()
            } else {
                format!("{pkg}.{simple}")
            };

            if let Some(ln) = main_line {
                main_classes.push(JavaEntryPoint {
                    class_name: fqn.clone(),
                    simple_name: simple.clone(),
                    package_name: pkg.clone(),
                    file_path: norm.clone(),
                    line: ln,
                    is_test: false,
                });
            }
            if let Some(ln) = test_line {
                test_classes.push(JavaEntryPoint {
                    class_name: fqn,
                    simple_name: simple,
                    package_name: pkg,
                    file_path: norm,
                    line: ln,
                    is_test: true,
                });
            }
        }
        if java_file_count > 600 {
            break;
        }
    }

    if build_system == "none" && java_file_count > 0 {
        build_system = "javac".to_string();
    }

    main_classes.sort_by(|a, b| a.simple_name.cmp(&b.simple_name));
    test_classes.sort_by(|a, b| a.simple_name.cmp(&b.simple_name));

    JavaProjectInfo {
        java_version,
        javac_version,
        maven_version,
        gradle_version,
        jdtls_available,
        build_system,
        project_name,
        source_roots,
        main_classes,
        test_classes,
        dependencies,
        gradle_tasks,
    }
}

#[tauri::command]
pub fn java_create_project(
    parent_dir: String,
    project_name: String,
    group_id: String,
    template: String,
) -> Result<String, String> {
    let clean_name = project_name.trim();
    if clean_name.is_empty() {
        return Err("Project name cannot be empty".to_string());
    }
    let clean_group = if group_id.trim().is_empty() {
        "com.example".to_string()
    } else {
        group_id.trim().to_string()
    };
    let pkg_path = clean_group.replace('.', "/");
    let proj_dir = Path::new(&parent_dir).join(clean_name);
    fs::create_dir_all(&proj_dir).map_err(|e| format!("Failed to create project folder: {e}"))?;

    match template.as_str() {
        "maven" => {
            let main_dir = proj_dir.join("src/main/java").join(&pkg_path);
            let test_dir = proj_dir.join("src/test/java").join(&pkg_path);
            fs::create_dir_all(&main_dir).map_err(|e| e.to_string())?;
            fs::create_dir_all(&test_dir).map_err(|e| e.to_string())?;

            let pom = format!(
                r#"<project xmlns="http://maven.apache.org/POM/4.0.0"
         xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
         xsi:schemaLocation="http://maven.apache.org/POM/4.0.0 https://maven.apache.org/xsd/maven-4.0.0.xsd">
    <modelVersion>4.0.0</modelVersion>

    <groupId>{clean_group}</groupId>
    <artifactId>{clean_name}</artifactId>
    <version>1.0.0</version>

    <properties>
        <maven.compiler.source>21</maven.compiler.source>
        <maven.compiler.target>21</maven.compiler.target>
        <project.build.sourceEncoding>UTF-8</project.build.sourceEncoding>
    </properties>

    <dependencies>
        <dependency>
            <groupId>org.junit.jupiter</groupId>
            <artifactId>junit-jupiter</artifactId>
            <version>5.11.4</version>
            <scope>test</scope>
        </dependency>
    </dependencies>
</project>
"#
            );
            fs::write(proj_dir.join("pom.xml"), pom).map_err(|e| e.to_string())?;

            let main_java = format!(
                r#"package {clean_group};

public class Main {{
    public static void main(String[] args) {{
        System.out.println("Hello from {clean_name} (Velox IDEA Mode)!");
    }}
}}
"#
            );
            fs::write(main_dir.join("Main.java"), main_java).map_err(|e| e.to_string())?;

            let test_java = format!(
                r#"package {clean_group};

import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.assertEquals;

class MainTest {{
    @Test
    void sanityCheck() {{
        assertEquals(2, 1 + 1);
    }}
}}
"#
            );
            fs::write(test_dir.join("MainTest.java"), test_java).map_err(|e| e.to_string())?;
        }
        "gradle" => {
            let main_dir = proj_dir.join("src/main/java").join(&pkg_path);
            let test_dir = proj_dir.join("src/test/java").join(&pkg_path);
            fs::create_dir_all(&main_dir).map_err(|e| e.to_string())?;
            fs::create_dir_all(&test_dir).map_err(|e| e.to_string())?;

            fs::write(
                proj_dir.join("settings.gradle"),
                format!("rootProject.name = '{clean_name}'\n"),
            )
            .map_err(|e| e.to_string())?;

            let gradle = format!(
                r#"plugins {{
    id 'java'
    id 'application'
}}

group = '{clean_group}'
version = '1.0.0'

repositories {{
    mavenCentral()
}}

dependencies {{
    testImplementation platform('org.junit:junit-bom:5.11.4')
    testImplementation 'org.junit.jupiter:junit-jupiter'
}}

application {{
    mainClass = '{clean_group}.Main'
}}

test {{
    useJUnitPlatform()
}}
"#
            );
            fs::write(proj_dir.join("build.gradle"), gradle).map_err(|e| e.to_string())?;

            let main_java = format!(
                r#"package {clean_group};

public class Main {{
    public static void main(String[] args) {{
        System.out.println("Hello from {clean_name} (Gradle + Velox IDEA)!");
    }}
}}
"#
            );
            fs::write(main_dir.join("Main.java"), main_java).map_err(|e| e.to_string())?;

            let test_java = format!(
                r#"package {clean_group};

import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.assertTrue;

class MainTest {{
    @Test
    void appStarts() {{
        assertTrue(true);
    }}
}}
"#
            );
            fs::write(test_dir.join("MainTest.java"), test_java).map_err(|e| e.to_string())?;
        }
        _ => {
            let src_dir = proj_dir.join("src").join(&pkg_path);
            fs::create_dir_all(&src_dir).map_err(|e| e.to_string())?;
            let main_java = format!(
                r#"package {clean_group};

public class Main {{
    public static void main(String[] args) {{
        System.out.println("Hello from {clean_name}!");
    }}
}}
"#
            );
            fs::write(src_dir.join("Main.java"), main_java).map_err(|e| e.to_string())?;
        }
    }

    fs::write(
        proj_dir.join(".gitignore"),
        "target/\nbuild/\n.gradle/\n.velox-out/\n*.class\n",
    )
    .map_err(|e| e.to_string())?;

    Ok(normalize_path(&proj_dir))
}

fn collect_java_sources(root: &Path) -> Vec<String> {
    let mut files = Vec::new();
    let walker = WalkBuilder::new(root)
        .hidden(true)
        .git_ignore(true)
        .max_depth(Some(10))
        .build();
    for entry in walker.flatten() {
        let p = entry.path();
        if !p.is_file() {
            continue;
        }
        let norm = normalize_path(p);
        if norm.contains("/target/") || norm.contains("/build/") || norm.contains("/.velox-out/") {
            continue;
        }
        if p.extension().and_then(|e| e.to_str()) == Some("java") {
            files.push(norm);
        }
    }
    files
}

fn build_java_shell_command(
    workspace: &Path,
    action_kind: &str,
    target: Option<&str>,
    extra_args: Option<&str>,
) -> Result<String, String> {
    let has_pom = workspace.join("pom.xml").is_file();
    let has_gradle = workspace.join("build.gradle").is_file() || workspace.join("build.gradle.kts").is_file();
    let extra = extra_args.unwrap_or("").trim();

    let mvn_cmd = if cfg!(windows) && workspace.join("mvnw.cmd").is_file() {
        "mvnw.cmd"
    } else if !cfg!(windows) && workspace.join("mvnw").is_file() {
        "./mvnw"
    } else {
        "mvn"
    };

    let gradle_cmd = if cfg!(windows) && workspace.join("gradlew.bat").is_file() {
        "gradlew.bat"
    } else if !cfg!(windows) && workspace.join("gradlew").is_file() {
        "./gradlew"
    } else {
        "gradle"
    };

    let quote = |s: &str| format!("\"{}\"", s.replace('"', "\\\""));

    match action_kind {
        "build" => {
            if has_pom {
                Ok(format!("{mvn_cmd} compile {extra}").trim().to_string())
            } else if has_gradle {
                Ok(format!("{gradle_cmd} compileJava {extra}").trim().to_string())
            } else {
                let srcs = collect_java_sources(workspace);
                if srcs.is_empty() {
                    return Err("No .java files found in workspace".to_string());
                }
                let out_dir = workspace.join(".velox-out");
                let _ = fs::create_dir_all(&out_dir);
                let joined = srcs.iter().map(|s| quote(s)).collect::<Vec<_>>().join(" ");
                Ok(format!("javac -encoding UTF-8 -d .velox-out {joined}"))
            }
        }
        "run_file" => {
            let file_path = target.ok_or_else(|| "No active Java file selected".to_string())?;
            if has_pom {
                // Compile project and run class if it has package, else fallback to javac
                Ok(format!("java {}", quote(file_path)))
            } else {
                let srcs = collect_java_sources(workspace);
                if srcs.is_empty() {
                    Ok(format!("java {}", quote(file_path)))
                } else {
                    let out_dir = workspace.join(".velox-out");
                    let _ = fs::create_dir_all(&out_dir);
                    let joined = srcs.iter().map(|s| quote(s)).collect::<Vec<_>>().join(" ");
                    let sep = if cfg!(windows) { ";" } else { ":" };
                    let target_class = target.unwrap_or("Main");
                    let stem = Path::new(target_class)
                        .file_stem()
                        .and_then(|s| s.to_str())
                        .unwrap_or("Main");
                    let pkg = fs::read_to_string(file_path)
                        .ok()
                        .and_then(|txt| {
                            txt.lines()
                                .find(|l| l.trim().starts_with("package ") && l.trim().ends_with(';'))
                                .map(|l| {
                                    l.trim()
                                        .trim_start_matches("package ")
                                        .trim_end_matches(';')
                                        .trim()
                                        .to_string()
                                })
                        })
                        .unwrap_or_default();
                    let fqn = if pkg.is_empty() {
                        stem.to_string()
                    } else {
                        format!("{pkg}.{stem}")
                    };
                    if cfg!(windows) {
                        Ok(format!(
                            "javac -encoding UTF-8 -d .velox-out {joined} && java -cp \".velox-out{sep}.\" {fqn} {extra}"
                        )
                        .trim()
                        .to_string())
                    } else {
                        Ok(format!(
                            "javac -encoding UTF-8 -d .velox-out {joined} && java -cp '.velox-out{sep}.' {fqn} {extra}"
                        )
                        .trim()
                        .to_string())
                    }
                }
            }
        }
        "run_class" => {
            let main_cls = target.ok_or_else(|| "No Main class selected".to_string())?;
            if has_pom {
                if cfg!(windows) {
                    Ok(format!(
                        "{mvn_cmd} compile && java -cp target\\classes {main_cls} {extra}"
                    )
                    .trim()
                    .to_string())
                } else {
                    Ok(format!(
                        "{mvn_cmd} compile && java -cp target/classes {main_cls} {extra}"
                    )
                    .trim()
                    .to_string())
                }
            } else if has_gradle {
                Ok(format!("{gradle_cmd} run {extra}").trim().to_string())
            } else {
                let srcs = collect_java_sources(workspace);
                if srcs.is_empty() {
                    return Err("No .java sources found to compile".to_string());
                }
                let _ = fs::create_dir_all(workspace.join(".velox-out"));
                let joined = srcs.iter().map(|s| quote(s)).collect::<Vec<_>>().join(" ");
                Ok(format!(
                    "javac -encoding UTF-8 -d .velox-out {joined} && java -cp .velox-out {main_cls} {extra}"
                )
                .trim()
                .to_string())
            }
        }
        "test" => {
            if has_pom {
                if let Some(cls) = target.filter(|s| !s.trim().is_empty()) {
                    Ok(format!("{mvn_cmd} test -Dtest={cls} {extra}").trim().to_string())
                } else {
                    Ok(format!("{mvn_cmd} test {extra}").trim().to_string())
                }
            } else if has_gradle {
                if let Some(cls) = target.filter(|s| !s.trim().is_empty()) {
                    Ok(format!("{gradle_cmd} test --tests {cls} {extra}").trim().to_string())
                } else {
                    Ok(format!("{gradle_cmd} test {extra}").trim().to_string())
                }
            } else {
                Err("Testing requires pom.xml (Maven) or build.gradle (Gradle) in workspace".to_string())
            }
        }
        "maven_goal" => {
            let goal = target.unwrap_or("compile");
            Ok(format!("{mvn_cmd} {goal} {extra}").trim().to_string())
        }
        "gradle_task" => {
            let task = target.unwrap_or("build");
            Ok(format!("{gradle_cmd} {task} {extra}").trim().to_string())
        }
        "clean" => {
            if has_pom {
                Ok(format!("{mvn_cmd} clean"))
            } else if has_gradle {
                Ok(format!("{gradle_cmd} clean"))
            } else {
                let out_dir = workspace.join(".velox-out");
                if out_dir.exists() {
                    let _ = fs::remove_dir_all(&out_dir);
                }
                Ok("echo Cleaned .velox-out build directory".to_string())
            }
        }
        other => Err(format!("Unsupported Java action: {other}")),
    }
}

#[tauri::command]
pub fn java_run_action(
    app: AppHandle,
    state: State<'_, JavaRunState>,
    run_id: String,
    workspace_path: String,
    action_kind: String,
    target: Option<String>,
    extra_args: Option<String>,
    java_home_override: Option<String>,
) -> Result<String, String> {
    let ws = Path::new(&workspace_path);
    if !ws.exists() {
        return Err("Workspace folder does not exist".to_string());
    }

    let cmd_line = build_java_shell_command(
        ws,
        &action_kind,
        target.as_deref(),
        extra_args.as_deref(),
    )?;

    let _ = app.emit(
        "java-run-output",
        JavaRunOutputEvent {
            run_id: run_id.clone(),
            stream: "system".to_string(),
            line: format!("> {cmd_line}"),
        },
    );

    let mut command = if cfg!(windows) {
        let mut c = Command::new("cmd");
        c.args(["/C", &cmd_line]);
        c
    } else {
        let mut c = Command::new("sh");
        c.args(["-c", &cmd_line]);
        c
    };

    command.current_dir(ws);
    command.stdout(Stdio::piped());
    command.stderr(Stdio::piped());

    if let Some(jh) = java_home_override.as_deref() {
        let trimmed = jh.trim();
        if !trimmed.is_empty() {
            command.env("JAVA_HOME", trimmed);
            if let Some(old_path) = std::env::var_os("PATH") {
                let sep = if cfg!(windows) { ";" } else { ":" };
                let bin_dir = Path::new(trimmed).join("bin");
                command.env(
                    "PATH",
                    format!("{}{sep}{}", bin_dir.to_string_lossy(), old_path.to_string_lossy()),
                );
            }
        }
    }

    #[cfg(windows)]
    {
        command.creation_flags(0x0800_0000);
    }

    let mut child = command
        .spawn()
        .map_err(|e| format!("Failed to start command: {e}"))?;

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
                    "java-run-output",
                    JavaRunOutputEvent {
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
                    "java-run-output",
                    JavaRunOutputEvent {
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
            "java-run-exit",
            JavaRunExitEvent {
                run_id: run_id_clone,
                exit_code: code,
                success: code == 0,
            },
        );
    });

    Ok(cmd_line)
}

#[tauri::command]
pub fn java_stop_run(state: State<'_, JavaRunState>, run_id: String) -> Result<(), String> {
    if let Ok(mut map) = state.processes.lock() {
        if let Some(child_arc) = map.remove(&run_id) {
            if let Ok(mut child) = child_arc.lock() {
                let _ = child.kill();
            }
        }
    }
    Ok(())
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct JarDecompileResult {
    pub output_dir: String,
    pub engine_used: String,
    pub total_classes: usize,
    pub decompiled_files: usize,
    pub extracted_resources: usize,
    pub java_version: String,
    pub elapsed_ms: u64,
    pub sample_files: Vec<String>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct JarDecompileProgressEvent {
    stage: String,
    progress: u8,
    message: String,
}

#[tauri::command]
pub fn java_decompile_supported() -> bool {
    !cfg!(target_os = "android")
}

#[cfg(target_os = "android")]
#[tauri::command]
pub async fn java_decompile_jar(
    _app: AppHandle,
    _proxy: State<'_, crate::proxy::ProxyState>,
    _workspace_path: String,
    _jar_path: String,
    _output_dir: Option<String>,
    _engine: Option<String>,
    _extract_resources: Option<bool>,
    _java_home_override: Option<String>,
) -> Result<JarDecompileResult, String> {
    Err("Full .jar decompilation is only available on Desktop (PC).".to_string())
}

#[cfg(not(target_os = "android"))]
const VINEFLOWER_VERSION: &str = "1.12.0";
#[cfg(not(target_os = "android"))]
const VINEFLOWER_URL: &str =
    "https://github.com/Vineflower/vineflower/releases/download/1.12.0/vineflower-1.12.0.jar";
#[cfg(not(target_os = "android"))]
const CFR_VERSION: &str = "0.152";
#[cfg(not(target_os = "android"))]
const CFR_URL: &str =
    "https://github.com/leibnitz27/cfr/releases/download/0.152/cfr-0.152.jar";

#[cfg(not(target_os = "android"))]
fn parse_java_major_version(ver_text: &str) -> u32 {
    for token in ver_text.split(|c: char| c.is_whitespace() || c == '"') {
        let trimmed = token.trim();
        if trimmed.is_empty() {
            continue;
        }
        if let Some(first) = trimmed.split(|c: char| c == '.' || c == '-' || c == '_').next() {
            if let Ok(num) = first.parse::<u32>() {
                if num == 1 {
                    if let Some(second) = trimmed
                        .split(|c: char| c == '.' || c == '-' || c == '_')
                        .nth(1)
                    {
                        if let Ok(m) = second.parse::<u32>() {
                            return m;
                        }
                    }
                }
                if num >= 8 && num <= 99 {
                    return num;
                }
            }
        }
    }
    0
}

#[cfg(not(target_os = "android"))]
fn resolve_decompile_output_dir(
    workspace_path: &str,
    jar_path: &Path,
    output_dir: Option<&str>,
) -> Result<PathBuf, String> {
    let ws = Path::new(workspace_path);
    if !ws.is_dir() {
        return Err("Open a workspace folder before decompiling a .jar archive.".to_string());
    }
    let stem = jar_path
        .file_stem()
        .and_then(|s| s.to_str())
        .filter(|s| !s.trim().is_empty())
        .unwrap_or("decompiled-jar");

    let custom = output_dir.map(|s| s.trim()).unwrap_or("");
    let candidate = if custom.is_empty() {
        ws.join(format!("{stem}-sources"))
    } else {
        let p = Path::new(custom);
        if p.is_absolute() {
            p.to_path_buf()
        } else {
            ws.join(p)
        }
    };
    Ok(candidate)
}

#[cfg(not(target_os = "android"))]
async fn ensure_decompiler_jar(
    app: &AppHandle,
    proxy: &crate::proxy::ProxyState,
    use_vineflower: bool,
) -> Result<PathBuf, String> {
    use futures_util::StreamExt;
    use std::io::Write;
    use tauri::Manager;

    let app_data = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Failed to locate app data directory: {e}"))?;
    let tools_dir = app_data.join("tools");
    fs::create_dir_all(&tools_dir)
        .map_err(|e| format!("Failed to create tools directory: {e}"))?;

    let (file_name, url, label) = if use_vineflower {
        (
            format!("vineflower-{VINEFLOWER_VERSION}.jar"),
            VINEFLOWER_URL,
            format!("Vineflower {VINEFLOWER_VERSION}"),
        )
    } else {
        (
            format!("cfr-{CFR_VERSION}.jar"),
            CFR_URL,
            format!("CFR {CFR_VERSION}"),
        )
    };

    let dest = tools_dir.join(&file_name);
    if dest.is_file() && fs::metadata(&dest).map(|m| m.len() > 250_000).unwrap_or(false) {
        return Ok(dest);
    }

    let _ = app.emit(
        "jar-decompile-progress",
        JarDecompileProgressEvent {
            stage: "downloading".to_string(),
            progress: 12,
            message: format!("Downloading {label}..."),
        },
    );

    let client = proxy.build_client(
        crate::proxy::ProxyScope::Updater,
        std::time::Duration::from_secs(240),
    )?;
    let resp = client
        .get(url)
        .header("User-Agent", "velox-ide-decompiler")
        .send()
        .await
        .map_err(|e| format!("Failed to download {label}: {e}"))?;

    if !resp.status().is_success() {
        return Err(format!(
            "Failed to download {label}: HTTP {}",
            resp.status()
        ));
    }

    let total = resp.content_length().unwrap_or(0);
    let tmp = tools_dir.join(format!("{file_name}.part"));
    let mut file =
        fs::File::create(&tmp).map_err(|e| format!("Failed to create temp tool file: {e}"))?;

    let mut downloaded: u64 = 0;
    let mut last_pct: u8 = 0;
    let mut stream = resp.bytes_stream();
    while let Some(chunk_res) = stream.next().await {
        let chunk = chunk_res.map_err(|e| format!("Download interrupted: {e}"))?;
        file.write_all(&chunk)
            .map_err(|e| format!("Failed to write decompiler jar: {e}"))?;
        downloaded += chunk.len() as u64;
        if total > 0 {
            let raw_pct = ((downloaded as f64 / total as f64) * 35.0) as u8;
            let pct = 12u8.saturating_add(raw_pct.min(35));
            if pct >= last_pct + 4 || downloaded == total {
                last_pct = pct;
                let mb_done = downloaded as f64 / (1024.0 * 1024.0);
                let mb_tot = total as f64 / (1024.0 * 1024.0);
                let _ = app.emit(
                    "jar-decompile-progress",
                    JarDecompileProgressEvent {
                        stage: "downloading".to_string(),
                        progress: pct,
                        message: format!("Downloading {label}: {mb_done:.1} / {mb_tot:.1} MB"),
                    },
                );
            }
        }
    }
    file.flush()
        .map_err(|e| format!("Failed to flush decompiler jar: {e}"))?;
    drop(file);

    if dest.exists() {
        let _ = fs::remove_file(&dest);
    }
    fs::rename(&tmp, &dest).map_err(|e| format!("Failed to finalize decompiler jar: {e}"))?;
    Ok(dest)
}

#[cfg(not(target_os = "android"))]
#[tauri::command]
pub async fn java_decompile_jar(
    app: AppHandle,
    proxy: State<'_, crate::proxy::ProxyState>,
    workspace_path: String,
    jar_path: String,
    output_dir: Option<String>,
    engine: Option<String>,
    extract_resources: Option<bool>,
    java_home_override: Option<String>,
) -> Result<JarDecompileResult, String> {
    let started = std::time::Instant::now();
    let jar = PathBuf::from(jar_path.trim());
    if !jar.is_file() {
        return Err(format!("JAR file not found: {}", jar_path.trim()));
    }

    let out_dir = resolve_decompile_output_dir(&workspace_path, &jar, output_dir.as_deref())?;
    fs::create_dir_all(&out_dir)
        .map_err(|e| format!("Failed to create output folder {}: {e}", out_dir.display()))?;

    let java_bin = resolve_tool("java", java_home_override.as_deref()).ok_or_else(|| {
        "Java Runtime (java) was not found in PATH or JAVA_HOME. Install JDK 17+ or configure JAVA_HOME in Settings.".to_string()
    })?;
    let java_ver_raw = probe_version(&java_bin, &["-version"], java_home_override.as_deref())
        .ok_or_else(|| "Failed to query `java -version`.".to_string())?;
    let java_major = parse_java_major_version(&java_ver_raw);

    let requested_engine = engine
        .as_deref()
        .unwrap_or("auto")
        .trim()
        .to_lowercase();
    let use_vineflower = match requested_engine.as_str() {
        "cfr" => false,
        "vineflower" => {
            if java_major > 0 && java_major < 17 {
                return Err(format!(
                    "Vineflower {VINEFLOWER_VERSION} requires Java 17+, but detected Java {java_major}. Switch engine to CFR 0.152 or upgrade JDK."
                ));
            }
            true
        }
        _ => java_major == 0 || java_major >= 17,
    };

    let engine_label = if use_vineflower {
        format!("vineflower-{VINEFLOWER_VERSION}")
    } else {
        format!("cfr-{CFR_VERSION}")
    };

    let _ = app.emit(
        "jar-decompile-progress",
        JarDecompileProgressEvent {
            stage: "inspect".to_string(),
            progress: 5,
            message: format!(
                "Inspecting {}...",
                jar.file_name().and_then(|s| s.to_str()).unwrap_or("archive.jar")
            ),
        },
    );

    let do_extract_resources = extract_resources.unwrap_or(true);
    let jar_clone = jar.clone();
    let out_clone = out_dir.clone();
    let (total_classes, extracted_resources) = tokio::task::spawn_blocking(move || -> Result<(usize, usize), String> {
        let f = fs::File::open(&jar_clone)
            .map_err(|e| format!("Failed to open JAR archive: {e}"))?;
        let mut archive =
            zip::ZipArchive::new(f).map_err(|e| format!("Invalid JAR/ZIP archive: {e}"))?;

        let mut classes = 0usize;
        let mut resources = 0usize;
        for i in 0..archive.len() {
            let mut entry = archive
                .by_index(i)
                .map_err(|e| format!("Failed reading archive entry: {e}"))?;
            let Some(rel_path) = entry.enclosed_name().map(|p| p.to_path_buf()) else {
                continue;
            };
            let is_class = rel_path
                .extension()
                .and_then(|s| s.to_str())
                .map(|ext| ext.eq_ignore_ascii_case("class"))
                .unwrap_or(false);

            if entry.is_dir() {
                continue;
            }
            if is_class {
                classes += 1;
                continue;
            }
            if do_extract_resources {
                let target_file = out_clone.join(&rel_path);
                if let Some(parent) = target_file.parent() {
                    let _ = fs::create_dir_all(parent);
                }
                if let Ok(mut dest) = fs::File::create(&target_file) {
                    if std::io::copy(&mut entry, &mut dest).is_ok() {
                        resources += 1;
                    }
                }
            }
        }
        Ok((classes, resources))
    })
    .await
    .map_err(|e| format!("Archive inspection task failed: {e}"))??;

    let decompiler_jar = ensure_decompiler_jar(&app, &proxy, use_vineflower).await?;

    let _ = app.emit(
        "jar-decompile-progress",
        JarDecompileProgressEvent {
            stage: "decompiling".to_string(),
            progress: 52,
            message: format!(
                "Decompiling {total_classes} class(es) with {engine_label}..."
            ),
        },
    );

    let jar_exec = jar.clone();
    let out_exec = out_dir.clone();
    let decompiler_exec = decompiler_jar.clone();
    let jh_exec = java_home_override.clone();

    let (cmd_ok, stderr_tail) = tokio::task::spawn_blocking(move || -> Result<(bool, String), String> {
        let mut command = Command::new(&java_bin);
        if use_vineflower {
            command
                .arg("-Xmx2G")
                .arg("-jar")
                .arg(&decompiler_exec)
                .arg("--folder")
                .arg(&jar_exec)
                .arg(&out_exec);
        } else {
            command
                .arg("-Xmx2G")
                .arg("-jar")
                .arg(&decompiler_exec)
                .arg(&jar_exec)
                .arg("--outputdir")
                .arg(&out_exec)
                .arg("--silent")
                .arg("true");
        }

        if let Some(jh) = jh_exec.as_deref() {
            let trimmed = jh.trim();
            if !trimmed.is_empty() {
                command.env("JAVA_HOME", trimmed);
            }
        }

        #[cfg(windows)]
        {
            command.creation_flags(0x0800_0000);
        }

        let output = command
            .output()
            .map_err(|e| format!("Failed to start decompiler process: {e}"))?;
        let stderr_str = String::from_utf8_lossy(&output.stderr).trim().to_string();
        let stdout_str = String::from_utf8_lossy(&output.stdout).trim().to_string();
        let combined = if !stderr_str.is_empty() {
            stderr_str
        } else {
            stdout_str
        };
        Ok((output.status.success(), combined))
    })
    .await
    .map_err(|e| format!("Decompiler execution failed: {e}"))??;

    let _ = app.emit(
        "jar-decompile-progress",
        JarDecompileProgressEvent {
            stage: "collecting".to_string(),
            progress: 92,
            message: "Indexing decompiled sources...".to_string(),
        },
    );

    let out_walk = out_dir.clone();
    let (decompiled_files, sample_files) = tokio::task::spawn_blocking(move || {
        let mut java_count = 0usize;
        let mut samples = Vec::new();
        for entry in WalkBuilder::new(&out_walk)
            .hidden(false)
            .git_ignore(false)
            .git_global(false)
            .git_exclude(false)
            .build()
            .flatten()
        {
            let p = entry.path();
            if !p.is_file() {
                continue;
            }
            if p.extension()
                .and_then(|s| s.to_str())
                .map(|ext| ext.eq_ignore_ascii_case("java"))
                .unwrap_or(false)
            {
                java_count += 1;
                if samples.len() < 15 {
                    let norm = normalize_path(p);
                    samples.push(norm);
                }
            }
        }
        (java_count, samples)
    })
    .await
    .map_err(|e| format!("Source indexing failed: {e}"))?;

    if !cmd_ok && decompiled_files == 0 && total_classes > 0 {
        return Err(if stderr_tail.is_empty() {
            format!("{engine_label} exited with an error before producing .java files.")
        } else {
            format!("{engine_label} failed: {stderr_tail}")
        });
    }

    let elapsed_ms = started.elapsed().as_millis() as u64;
    let out_norm = normalize_path(&out_dir);

    let _ = app.emit(
        "jar-decompile-progress",
        JarDecompileProgressEvent {
            stage: "done".to_string(),
            progress: 100,
            message: format!(
                "Done in {:.1}s: {decompiled_files} .java, {extracted_resources} resources -> {out_norm}",
                elapsed_ms as f64 / 1000.0
            ),
        },
    );

    Ok(JarDecompileResult {
        output_dir: out_norm,
        engine_used: engine_label,
        total_classes,
        decompiled_files,
        extracted_resources,
        java_version: java_ver_raw,
        elapsed_ms,
        sample_files,
    })
}
