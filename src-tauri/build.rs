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
    let out_dir = PathBuf::from(env::var("OUT_DIR").expect("OUT_DIR not set"));
    let dest = out_dir.join("embedded_dist.rs");
    let dist_dir = Path::new("../dist").canonicalize().ok();

    println!("cargo:rerun-if-changed=../dist");

    let mut entries: Vec<(String, String, String)> = Vec::new();
    if let Some(ref root) = dist_dir {
        if root.exists() {
            collect_files(root, root, &mut entries);
        }
    }

    let mut code = String::from(
        "pub fn get_embedded_asset(path: &str) -> Option<(&'static str, &'static [u8])> {\n    match path {\n",
    );
    for (rel, mime, abs) in &entries {
        let escaped_abs = abs.replace('\\', "\\\\").replace('"', "\\\"");
        code.push_str(&format!(
            "        \"{rel}\" => Some((\"{mime}\", include_bytes!(\"{escaped_abs}\"))),\n"
        ));
    }
    code.push_str("        _ => None,\n    }\n}\n");

    fs::write(&dest, code).expect("Failed generating embedded_dist.rs");
}

#[cfg(feature = "server")]
fn collect_files(root: &Path, dir: &Path, out: &mut Vec<(String, String, String)>) {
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
            out.push((rel, mime, abs));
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
