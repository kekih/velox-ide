use std::env;
use std::fs;
use std::path::{Path, PathBuf};

fn main() {
    #[cfg(feature = "desktop")]
    {
        tauri_build::build();
    }

    #[cfg(feature = "server")]
    {
        build_embedded_frontend();
    }
}

#[cfg(feature = "server")]
fn build_embedded_frontend() {
    use flate2::{write::GzEncoder, Compression};
    use std::io::Write;

    let out_dir = PathBuf::from(env::var("OUT_DIR").expect("OUT_DIR not set"));
    let dest = out_dir.join("embedded_dist.rs");
    let gz_dir = out_dir.join("embedded_gz");
    let _ = fs::create_dir_all(&gz_dir);
    let dist_dir = Path::new("../dist").canonicalize().ok();

    println!("cargo:rerun-if-changed=../dist");

    let mut entries: Vec<(String, String, String, Option<String>)> = Vec::new();
    if let Some(ref root) = dist_dir {
        if root.exists() {
            collect_files(root, root, &mut entries);
        }
    }

    for (idx, (rel, _, abs, gz_slot)) in entries.iter_mut().enumerate() {
        let lower = rel.to_ascii_lowercase();
        let should_gz = lower.ends_with(".html")
            || lower.ends_with(".js")
            || lower.ends_with(".mjs")
            || lower.ends_with(".css")
            || lower.ends_with(".svg")
            || lower.ends_with(".json")
            || lower.ends_with(".txt")
            || lower.ends_with(".md");
        if !should_gz {
            continue;
        }
        if let Ok(raw) = fs::read(abs) {
            if raw.len() >= 512 {
                let mut enc = GzEncoder::new(Vec::new(), Compression::best());
                if enc.write_all(&raw).is_ok() {
                    if let Ok(gz_bytes) = enc.finish() {
                        if gz_bytes.len() + 32 < raw.len() {
                            let gz_path = gz_dir.join(format!("asset_{idx}.gz"));
                            if fs::write(&gz_path, &gz_bytes).is_ok() {
                                *gz_slot = Some(gz_path.to_string_lossy().into_owned());
                            }
                        }
                    }
                }
            }
        }
    }

    let mut code = String::from(
        "pub fn get_embedded_asset(path: &str) -> Option<(&'static str, &'static [u8], Option<&'static [u8]>)> {\n    match path {\n",
    );
    for (rel, mime, abs, gz_opt) in &entries {
        let escaped_abs = abs.replace('\\', "\\\\").replace('"', "\\\"");
        let gz_expr = match gz_opt {
            Some(gz_p) => {
                let escaped_gz = gz_p.replace('\\', "\\\\").replace('"', "\\\"");
                format!("Some(include_bytes!(\"{escaped_gz}\"))")
            }
            None => "None".to_string(),
        };
        code.push_str(&format!(
            "        \"{rel}\" => Some((\"{mime}\", include_bytes!(\"{escaped_abs}\"), {gz_expr})),\n"
        ));
    }
    code.push_str("        _ => None,\n    }\n}\n");

    fs::write(&dest, code).expect("Failed generating embedded_dist.rs");
}

#[cfg(feature = "server")]
fn collect_files(root: &Path, dir: &Path, out: &mut Vec<(String, String, String, Option<String>)>) {
    let Ok(rd) = fs::read_dir(dir) else {
        return;
    };
    for entry in rd.flatten() {
        let p = entry.path();
        if p.is_dir() {
            collect_files(root, &p, out);
        } else if p.is_file() {
            let rel = p
                .strip_prefix(root)
                .unwrap_or(&p)
                .to_string_lossy()
                .replace('\\', "/");
            let mime = guess_mime(&p).to_string();
            let abs = p.to_string_lossy().into_owned();
            out.push((rel, mime, abs, None));
        }
    }
}

#[cfg(feature = "server")]
fn guess_mime(path: &Path) -> &'static str {
    match path
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_ascii_lowercase()
        .as_str()
    {
        "html" | "htm" => "text/html; charset=utf-8",
        "js" | "mjs" => "application/javascript; charset=utf-8",
        "css" => "text/css; charset=utf-8",
        "json" => "application/json; charset=utf-8",
        "svg" => "image/svg+xml",
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "webp" => "image/webp",
        "ico" => "image/x-icon",
        "woff" => "font/woff",
        "woff2" => "font/woff2",
        "ttf" => "font/ttf",
        "txt" | "md" => "text/plain; charset=utf-8",
        "wasm" => "application/wasm",
        _ => "application/octet-stream",
    }
}
