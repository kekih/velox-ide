import {
  Braces,
  Cog,
  Cpu,
  Database,
  File,
  FileArchive,
  FileAudio,
  FileCode2,
  FileImage,
  FileJson,
  FileSpreadsheet,
  FileTerminal,
  FileText,
  FileVideo,
  Folder,
  FolderCode,
  FolderCog,
  FolderGit2,
  FolderOpen,
  GitBranch,
  Globe,
  Lock,
  Package,
  Palette,
  Shield,
} from "lucide-react";
import type { IconPackId } from "../types";
import { detectLanguage } from "./language";

interface FileIconProps {
  name: string;
  isDir: boolean;
  expanded?: boolean;
  pack: IconPackId;
  size: "small" | "medium" | "large";
}

function getBadgeText(fileName: string): { text: string; bg: string } {
  const lower = fileName.toLowerCase();
  const ext = lower.includes(".") ? lower.split(".").pop() ?? "" : "";
  if (lower === "dockerfile") return { text: "DK", bg: "#0284c7" };
  if (lower === "package.json") return { text: "NP", bg: "#dc2626" };
  if (lower === "cargo.toml" || lower === "cargo.lock") return { text: "CG", bg: "#c2410c" };
  if (lower === "pom.xml") return { text: "MV", bg: "#ea580c" };
  if (lower.startsWith(".env")) return { text: "EN", bg: "#ca8a04" };
  if (lower.startsWith(".git")) return { text: "GT", bg: "#f97316" };

  switch (ext) {
    case "ts":
      return { text: "TS", bg: "#2563eb" };
    case "tsx":
      return { text: "TX", bg: "#0284c7" };
    case "js":
    case "mjs":
    case "cjs":
      return { text: "JS", bg: "#ca8a04" };
    case "jsx":
      return { text: "JX", bg: "#0891b2" };
    case "rs":
      return { text: "RS", bg: "#c2410c" };
    case "java":
      return { text: "JV", bg: "#ea580c" };
    case "kt":
    case "kts":
      return { text: "KT", bg: "#9333ea" };
    case "gradle":
      return { text: "GR", bg: "#0d9488" };
    case "xml":
      return { text: "XM", bg: "#d97706" };
    case "properties":
    case "ini":
    case "conf":
      return { text: "CF", bg: "#475569" };
    case "jar":
    case "zip":
    case "tar":
    case "gz":
    case "7z":
    case "rar":
      return { text: "AR", bg: "#b45309" };
    case "class":
      return { text: "CL", bg: "#64748b" };
    case "py":
      return { text: "PY", bg: "#2563eb" };
    case "go":
      return { text: "GO", bg: "#0d9488" };
    case "php":
      return { text: "PH", bg: "#4f46e5" };
    case "rb":
      return { text: "RB", bg: "#be123c" };
    case "lua":
      return { text: "LU", bg: "#1d4ed8" };
    case "swift":
      return { text: "SW", bg: "#ea580c" };
    case "dart":
      return { text: "DT", bg: "#0284c7" };
    case "cs":
      return { text: "C#", bg: "#7e22ce" };
    case "vue":
      return { text: "VU", bg: "#16a34a" };
    case "svelte":
      return { text: "SV", bg: "#ea580c" };
    case "json":
    case "jsonc":
      return { text: "{}", bg: "#a16207" };
    case "html":
    case "htm":
      return { text: "<>", bg: "#dc2626" };
    case "css":
    case "scss":
    case "sass":
      return { text: "#", bg: "#7c3aed" };
    case "md":
    case "mdx":
    case "txt":
      return { text: "MD", bg: "#475569" };
    case "yml":
    case "yaml":
    case "toml":
      return { text: "YM", bg: "#9333ea" };
    case "sql":
    case "db":
    case "sqlite":
      return { text: "DB", bg: "#0f766e" };
    case "sh":
    case "bash":
    case "ps1":
    case "bat":
    case "cmd":
      return { text: ">_", bg: "#15803d" };
    case "png":
    case "jpg":
    case "jpeg":
    case "webp":
    case "gif":
    case "svg":
    case "ico":
      return { text: "IM", bg: "#0891b2" };
    case "c":
    case "cpp":
    case "cc":
    case "h":
    case "hpp":
      return { text: "C+", bg: "#be185d" };
    case "lock":
      return { text: "LK", bg: "#64748b" };
    case "csv":
    case "xlsx":
      return { text: "TB", bg: "#15803d" };
    default:
      return { text: "FL", bg: "#475569" };
  }
}

function getPackPaletteColor(
  pack: IconPackId,
  baseColor: string,
  ext: string,
  isDir: boolean
): string {
  if (pack === "monochrome") return "#8b949e";
  if (pack === "catppuccin-icons") {
    if (isDir) return "#f9e2af";
    if (["ts", "tsx", "py", "go", "dart"].includes(ext)) return "#89b4fa";
    if (["js", "jsx", "json", "jsonc"].includes(ext)) return "#f9e2af";
    if (["rs", "java", "html", "kt", "svelte"].includes(ext)) return "#fab387";
    if (["css", "scss", "yml", "yaml", "toml"].includes(ext)) return "#cba6f7";
    if (["vue", "sh", "bat", "ps1", "sql", "csv"].includes(ext)) return "#a6e3a1";
    if (["png", "jpg", "jpeg", "svg", "webp", "gif"].includes(ext)) return "#94e2d5";
    return "#cdd6f4";
  }
  if (pack === "vscode-seti") {
    if (isDir) return "#90a4ae";
    if (["ts", "tsx"].includes(ext)) return "#519aba";
    if (["js", "jsx", "json"].includes(ext)) return "#cbcb41";
    if (["rs", "java", "html", "svg"].includes(ext)) return "#e37933";
    if (["css", "scss", "yaml", "yml"].includes(ext)) return "#a074c4";
    if (["vue", "sh", "md"].includes(ext)) return "#8dc149";
    return "#6d8086";
  }
  if (pack === "material-icons") {
    if (isDir) return "#42a5f5";
    if (["ts", "tsx", "py"].includes(ext)) return "#29b6f6";
    if (["js", "jsx", "json"].includes(ext)) return "#ffca28";
    if (["rs", "java", "html", "pdf"].includes(ext)) return "#ff7043";
    if (["css", "scss", "kt", "toml", "yaml", "yml"].includes(ext)) return "#ab47bc";
    if (["vue", "sh", "ps1", "csv", "gradle"].includes(ext)) return "#66bb6a";
    if (["png", "jpg", "jpeg", "svg", "webp"].includes(ext)) return "#26a69a";
    return baseColor;
  }
  if (pack === "neon-outline") {
    if (isDir) return "#38bdf8";
    if (["ts", "tsx", "go", "py"].includes(ext)) return "#00f0ff";
    if (["js", "jsx", "json"].includes(ext)) return "#facc15";
    if (["rs", "html", "java"].includes(ext)) return "#fb7185";
    if (["css", "scss", "yaml", "toml", "kt"].includes(ext)) return "#c084fc";
    if (["sh", "vue", "sql"].includes(ext)) return "#4ade80";
    return "#22d3ee";
  }
  return baseColor;
}

export function FileIcon({
  name,
  isDir,
  expanded,
  pack,
  size,
}: FileIconProps) {
  if (pack === "minimal-text") {
    return null;
  }

  const px = size === "small" ? 13 : size === "large" ? 17 : 15;
  const lower = name.toLowerCase();
  const ext = lower.includes(".") ? lower.split(".").pop() ?? "" : "";

  if (isDir) {
    const baseDirColor = "#dcb67a";
    const folderColor = getPackPaletteColor(pack, baseDirColor, "", true);

    if (pack === "pixel-blocks") {
      return (
        <span
          className="vibrant-file-badge"
          style={{
            backgroundColor: "transparent",
            border: `1.5px solid ${folderColor}`,
            color: folderColor,
            width: `${px}px`,
            height: `${px}px`,
            borderRadius: "2px",
            fontSize: "8px",
          }}
        >
          {expanded ? "-" : "+"}
        </span>
      );
    }

    if (
      pack === "material-icons" ||
      pack === "catppuccin-icons" ||
      pack === "neon-outline"
    ) {
      if (lower === ".git" || lower === ".github") {
        return <FolderGit2 size={px} color="#f97316" />;
      }
      if (["src", "app", "components", "pages", "utils", "hooks"].includes(lower)) {
        return <FolderCode size={px} color={folderColor} />;
      }
      if ([".velox", ".vscode", "config", "configs", "settings"].includes(lower)) {
        return <FolderCog size={px} color={folderColor} />;
      }
    }

    return expanded ? (
      <FolderOpen size={px} color={folderColor} />
    ) : (
      <Folder size={px} color={folderColor} />
    );
  }

  if (pack === "vibrant-badges" || pack === "nerd-glyphs" || pack === "pixel-blocks") {
    const badge = getBadgeText(name);
    const boxSize = size === "small" ? 14 : size === "large" ? 18 : 16;
    if (pack === "nerd-glyphs") {
      return (
        <span
          className="vibrant-file-badge"
          style={{
            backgroundColor: `${badge.bg}26`,
            border: `1px solid ${badge.bg}`,
            color: "#f8fafc",
            width: `${boxSize + 3}px`,
            height: `${boxSize - 1}px`,
            borderRadius: "999px",
            fontSize: size === "small" ? "7px" : "8px",
          }}
        >
          {badge.text}
        </span>
      );
    }
    if (pack === "pixel-blocks") {
      return (
        <span
          className="vibrant-file-badge"
          style={{
            backgroundColor: badge.bg,
            width: `${boxSize}px`,
            height: `${boxSize}px`,
            borderRadius: "1px",
            boxShadow: "inset -1px -1px 0 rgba(0,0,0,0.35), inset 1px 1px 0 rgba(255,255,255,0.22)",
            fontSize: size === "small" ? "7.5px" : "8.5px",
          }}
        >
          {badge.text}
        </span>
      );
    }
    return (
      <span
        className="vibrant-file-badge"
        style={{
          backgroundColor: badge.bg,
          width: `${boxSize}px`,
          height: `${boxSize}px`,
          fontSize: size === "small" ? "7.5px" : "8.5px",
        }}
      >
        {badge.text}
      </span>
    );
  }

  const lang = detectLanguage(name);
  const color = getPackPaletteColor(pack, lang.badgeColor, ext, false);
  const iconStyle =
    pack === "neon-outline"
      ? { filter: `drop-shadow(0 0 3px ${color}88)` }
      : undefined;

  if (lower.startsWith(".git")) {
    return <GitBranch size={px - 1} color={pack === "monochrome" ? "#8b949e" : "#f97316"} style={iconStyle} />;
  }
  if (lower.startsWith(".env") || ext === "lock" || ext === "pem" || ext === "key") {
    return <Lock size={px - 1} color={pack === "monochrome" ? "#8b949e" : "#eab308"} style={iconStyle} />;
  }
  if (lower === "package.json" || lower === "cargo.toml" || lower === "pom.xml") {
    return <Package size={px - 1} color={color} style={iconStyle} />;
  }
  if (lower === "dockerfile" || ext === "html" || ext === "htm" || ext === "xml") {
    return <Globe size={px - 1} color={color} style={iconStyle} />;
  }
  if (["css", "scss", "sass", "less"].includes(ext)) {
    return <Palette size={px - 1} color={color} style={iconStyle} />;
  }
  if (["json", "jsonc"].includes(ext)) {
    return <FileJson size={px - 1} color={color} style={iconStyle} />;
  }
  if (["yaml", "yml", "toml", "ini", "conf", "properties", "cfg"].includes(ext)) {
    return <Cog size={px - 1} color={color} style={iconStyle} />;
  }
  if (["sql", "db", "sqlite", "sqlite3"].includes(ext)) {
    return <Database size={px - 1} color={color} style={iconStyle} />;
  }
  if (["csv", "tsv", "xlsx", "ods"].includes(ext)) {
    return <FileSpreadsheet size={px - 1} color={color} style={iconStyle} />;
  }
  if (["sh", "bash", "zsh", "ps1", "bat", "cmd"].includes(ext)) {
    return <FileTerminal size={px - 1} color={color} style={iconStyle} />;
  }
  if (["png", "jpg", "jpeg", "gif", "webp", "svg", "ico", "bmp"].includes(ext)) {
    return <FileImage size={px - 1} color={color} style={iconStyle} />;
  }
  if (["zip", "jar", "tar", "gz", "7z", "rar", "apk", "deb", "msi"].includes(ext)) {
    return <FileArchive size={px - 1} color={color} style={iconStyle} />;
  }
  if (["mp3", "wav", "ogg", "flac", "aac"].includes(ext)) {
    return <FileAudio size={px - 1} color={color} style={iconStyle} />;
  }
  if (["mp4", "webm", "mkv", "mov", "avi"].includes(ext)) {
    return <FileVideo size={px - 1} color={color} style={iconStyle} />;
  }
  if (["wasm", "bin", "exe", "dll", "so", "class"].includes(ext)) {
    return <Cpu size={px - 1} color={color} style={iconStyle} />;
  }
  if (["c", "cpp", "cc", "h", "hpp", "rs", "go", "java", "kt", "kts", "cs"].includes(ext)) {
    return <Braces size={px - 1} color={color} style={iconStyle} />;
  }
  if (["license", "security"].some((k) => lower.includes(k))) {
    return <Shield size={px - 1} color={color} style={iconStyle} />;
  }
  if (["md", "mdx", "txt", "log", "pdf"].includes(ext)) {
    return <FileText size={px - 1} color={color} style={iconStyle} />;
  }
  if (lang.label === "Plain Text") {
    return <File size={px - 1} color={color} style={iconStyle} />;
  }
  return <FileCode2 size={px - 1} color={color} style={iconStyle} />;
}
