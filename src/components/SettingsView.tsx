import { useEffect, useState } from "react";
import {
  Cpu,
  Download,
  FileJson,
  FlaskConical,
  FolderTree,
  Gamepad2,
  GitBranch,
  Globe,
  HardDrive,
  Image,
  Layout,
  Network,
  Paintbrush,
  Palette,
  RefreshCw,
  RotateCcw,
  Search,
  Server,
  ShieldCheck,
  Sparkles,
  Terminal,
  Type,
  Wand2,
} from "lucide-react";
import { antigravityApi, discordRpcApi, linuxApi, lspApi, pickBackgroundImageFile, proxyApi, settingsApi, webServerApi } from "../api/tauri";
import { isTauriRuntime } from "../api/bridge";
import { GithubSettingsTab } from "./GithubSettingsTab";
import { LinuxSettingsTab } from "./LinuxSettingsTab";
import { VeloxWebSettingsTab } from "./VeloxWebSettingsTab";
import {
  CUSTOM_CSS_PRESETS,
  THEME_PRESETS,
  WALLPAPER_PRESETS,
} from "../themes";
import type {
  AiProviderKind,
  AiReasoningEffort,
  AntigravityStatus,
  DiscordRpcSettings,
  DiscordRpcStatus,
  FolderArrowStyle,
  IconPackId,
  IdeMode,
  LspServerInfo,
  ProxyProtocol,
  ProxySettings,
  ProxyTestResult,
  SidebarPosition,
  TerminalCursorStyle,
  TerminalThemeId,
  ThemeId,
  UiDensity,
  UiLanguage,
  UpdateCheckResult,
  UpdaterProgressEvent,
  VeloxSettings,
} from "../types";
import { getStrings } from "../utils/i18n";
import { FileIcon } from "../utils/icons";
import { resetLspCache } from "../utils/lspClient";
import { DEFAULT_SETTINGS, mergeSettings } from "../utils/settingsStore";

interface SettingsViewProps {
  settings: VeloxSettings;
  workspacePath?: string | null;
  updateInfo: UpdateCheckResult | null;
  checkingUpdate: boolean;
  updateProgress: UpdaterProgressEvent | null;
  updateError: string | null;
  onCheckUpdates: () => void;
  onInstallUpdate: () => void;
  onUpdateSettings: (next: VeloxSettings) => void;
  onOpenWorkspace?: (path: string) => void;
  onOpenFile?: (path: string) => void;
  onOpenLinuxTerminal?: () => void;
  onWorkspaceChanged?: () => void;
  isDesktop?: boolean;
  onOpenExperimental?: (tool: "canvas" | "presets" | "alternatives" | "runtime") => void;
  onNotify: (msg: string) => void;
}

type SettingsCategory =
  | "appearance"
  | "css"
  | "editor"
  | "icons"
  | "layout"
  | "terminal"
  | "ai"
  | "proxy"
  | "github"
  | "veloxweb"
  | "linux"
  | "discord"
  | "lsp"
  | "experimental"
  | "updates"
  | "json";

const ACCENT_SWATCHES = [
  "#3b82f6",
  "#06b6d4",
  "#10b981",
  "#8b5cf6",
  "#ec4899",
  "#f59e0b",
  "#ef4444",
];

const EDITOR_FONT_PRESETS = [
  { label: "JetBrains Mono (Bundled, Ligatures)", value: "'JetBrains Mono', monospace" },
  { label: "Fira Code (Bundled, Ligatures)", value: "'Fira Code', monospace" },
  { label: "Cascadia Code (Bundled, Ligatures)", value: "'Cascadia Code', monospace" },
  { label: "IBM Plex Mono (Bundled)", value: "'IBM Plex Mono', monospace" },
  { label: "Geist Mono (Bundled)", value: "'Geist Mono', monospace" },
  { label: "Iosevka (Bundled, Narrow)", value: "'Iosevka', monospace" },
  { label: "Victor Mono (Bundled, Cursive Italics)", value: "'Victor Mono', monospace" },
  { label: "Martian Mono (Bundled, Cyrillic)", value: "'Martian Mono', monospace" },
  { label: "Source Code Pro (Bundled)", value: "'Source Code Pro', monospace" },
  { label: "Roboto Mono (Bundled)", value: "'Roboto Mono', monospace" },
  { label: "Ubuntu Mono (Bundled)", value: "'Ubuntu Mono', monospace" },
  { label: "Inconsolata (Bundled)", value: "'Inconsolata', monospace" },
  { label: "PT Mono (Bundled, Cyrillic)", value: "'PT Mono', monospace" },
  { label: "Red Hat Mono (Bundled)", value: "'Red Hat Mono', monospace" },
  { label: "Space Mono (Bundled)", value: "'Space Mono', monospace" },
  { label: "Consolas (System)", value: "Consolas, 'Courier New', monospace" },
  { label: "Monaco / Menlo (macOS / System)", value: "Menlo, Monaco, Consolas, monospace" },
  { label: "Courier New (Classic System)", value: "'Courier New', monospace" },
];

const UI_FONT_PRESETS = [
  {
    label: "Inter (Bundled)",
    value: "'Inter', 'Segoe UI', system-ui, -apple-system, sans-serif",
  },
  { label: "Geist Sans (Bundled)", value: "'Geist Sans', system-ui, sans-serif" },
  { label: "Manrope (Bundled)", value: "'Manrope', system-ui, sans-serif" },
  { label: "Plus Jakarta Sans (Bundled)", value: "'Plus Jakarta Sans', system-ui, sans-serif" },
  { label: "IBM Plex Sans (Bundled)", value: "'IBM Plex Sans', system-ui, sans-serif" },
  { label: "Rubik (Bundled, Cyrillic)", value: "'Rubik', system-ui, sans-serif" },
  { label: "Ubuntu (Bundled, Cyrillic)", value: "'Ubuntu', system-ui, sans-serif" },
  { label: "Roboto (Bundled)", value: "'Roboto', system-ui, sans-serif" },
  { label: "Open Sans (Bundled)", value: "'Open Sans', system-ui, sans-serif" },
  { label: "DM Sans (Bundled)", value: "'DM Sans', system-ui, sans-serif" },
  { label: "Nunito (Bundled, Rounded)", value: "'Nunito', system-ui, sans-serif" },
  { label: "Segoe UI / System", value: "'Segoe UI', system-ui, sans-serif" },
  { label: "JetBrains Mono UI", value: "'JetBrains Mono', monospace" },
  { label: "Geist Mono UI", value: "'Geist Mono', monospace" },
  { label: "IBM Plex Mono UI", value: "'IBM Plex Mono', monospace" },
];

const ICON_PACK_OPTIONS: Array<{
  id: IconPackId;
  label: string;
  descRu: string;
  descEn: string;
}> = [
  { id: "velox-color", label: "Velox Color", descRu: "Классические цветные контуры по языкам", descEn: "Semantic colored outline icons" },
  { id: "material-icons", label: "Material Icons", descRu: "Яркая палитра + умные папки src/git/config", descEn: "Vibrant Material palette + semantic folders" },
  { id: "vscode-seti", label: "VS Code Seti", descRu: "Стиль стандартных иконок VS Code", descEn: "Classic VS Code Seti color palette" },
  { id: "catppuccin-icons", label: "Catppuccin Pastel", descRu: "Мягкие пастельные тона Catppuccin Mocha", descEn: "Soft Catppuccin Mocha pastel colors" },
  { id: "vibrant-badges", label: "Vibrant Badges (TS/RS/PY)", descRu: "Квадратные цветные бейджи с кодом языка", descEn: "Bold square color extension badges" },
  { id: "neon-outline", label: "Neon Outline", descRu: "Киберпанк-неон со свечением", descEn: "Glowing neon outline icons" },
  { id: "nerd-glyphs", label: "Dev Pill Tags", descRu: "Аккуратные капсулы с расширением", descEn: "Compact pill extension tags" },
  { id: "pixel-blocks", label: "Pixel / Retro", descRu: "Ретро-пиксельные блочные значки", descEn: "Retro pixel block icons" },
  { id: "monochrome", label: "Minimal Monochrome", descRu: "Строгий минималистичный монохром", descEn: "Clean monochrome icons" },
  { id: "minimal-text", label: "No Icons (Text Only)", descRu: "Только названия файлов без значков", descEn: "Hide all file & folder icons" },
];

const AI_PRESETS: Array<{
  label: string;
  provider: AiProviderKind;
  baseUrl: string;
  model: string;
}> = [
  {
    label: "Antigravity (Аккаунт)",
    provider: "antigravity",
    baseUrl: "agy://local",
    model: "gemini-4-hydrogen",
  },
  {
    label: "OpenAI",
    provider: "openai",
    baseUrl: "https://api.openai.com/v1",
    model: "gpt-4o-mini",
  },
  {
    label: "Anthropic (Claude)",
    provider: "anthropic",
    baseUrl: "https://api.anthropic.com/v1",
    model: "claude-sonnet-4-20250514",
  },
  {
    label: "OpenRouter",
    provider: "openai",
    baseUrl: "https://openrouter.ai/api/v1",
    model: "anthropic/claude-3.5-sonnet",
  },
  {
    label: "DeepSeek",
    provider: "openai",
    baseUrl: "https://api.deepseek.com/v1",
    model: "deepseek-chat",
  },
  {
    label: "Groq",
    provider: "openai",
    baseUrl: "https://api.groq.com/openai/v1",
    model: "llama-3.3-70b-versatile",
  },
  {
    label: "Ollama (Local)",
    provider: "ollama",
    baseUrl: "http://localhost:11434/v1",
    model: "qwen2.5-coder:7b",
  },
];

export function SettingsView({
  settings,
  workspacePath,
  updateInfo,
  checkingUpdate,
  updateProgress,
  updateError,
  onCheckUpdates,
  onInstallUpdate,
  onUpdateSettings,
  onOpenWorkspace,
  onOpenFile,
  onOpenLinuxTerminal,
  onWorkspaceChanged,
  isDesktop = true,
  onOpenExperimental,
  onNotify,
}: SettingsViewProps) {
  const [category, setCategory] = useState<SettingsCategory>("appearance");
  const [filter, setFilter] = useState("");
  const [settingsPath, setSettingsPath] = useState<string>(
    "~/.velox-ide/settings.json"
  );
  const [jsonDraft, setJsonDraft] = useState(() =>
    JSON.stringify(settings, null, 2)
  );
  const [activeLsp, setActiveLsp] = useState<LspServerInfo[]>([]);
  const [proxyUriDraft, setProxyUriDraft] = useState("");
  const [proxyTestUrl, setProxyTestUrl] = useState("https://api.openai.com/v1/models");
  const [proxyTesting, setProxyTesting] = useState(false);
  const [proxyTestResult, setProxyTestResult] = useState<ProxyTestResult | null>(null);
  const [webSupported, setWebSupported] = useState(false);
  const [linuxSupported, setLinuxSupported] = useState(false);
  const [discordStatus, setDiscordStatus] = useState<DiscordRpcStatus | null>(null);
  const [agyStatus, setAgyStatus] = useState<AntigravityStatus | null>(null);
  const [agyBusy, setAgyBusy] = useState(false);

  useEffect(() => {
    setJsonDraft(JSON.stringify(settings, null, 2));
  }, [settings]);

  useEffect(() => {
    void settingsApi.getPath().then(setSettingsPath).catch(() => {});
    void lspApi.status().then(setActiveLsp).catch(() => {});
    if (isTauriRuntime()) {
      void webServerApi.isSupported().then(setWebSupported).catch(() => {});
      void linuxApi.isSupported().then(setLinuxSupported).catch(() => {});
      void discordRpcApi.status().then(setDiscordStatus).catch(() => {});
      void antigravityApi.getStatus(true).then(setAgyStatus).catch(() => {});
    }
  }, []);

  useEffect(() => {
    const onCat = (e: Event) => {
      const cat = (e as CustomEvent<{ category?: SettingsCategory }>).detail?.category;
      if (cat) setCategory(cat);
    };
    window.addEventListener("velox-open-settings-category", onCat);
    return () => window.removeEventListener("velox-open-settings-category", onCat);
  }, []);

  useEffect(() => {
    if (category !== "discord" || !isTauriRuntime()) return;
    const poll = () => {
      void discordRpcApi.status().then(setDiscordStatus).catch(() => {});
    };
    poll();
    const t = window.setInterval(poll, 2500);
    return () => window.clearInterval(t);
  }, [category]);

  useEffect(() => {
    if (category !== "ai" || !isTauriRuntime()) return;
    const refreshAgy = () => {
      void antigravityApi.getStatus(true).then(setAgyStatus).catch(() => {});
    };
    refreshAgy();
    window.addEventListener("focus", refreshAgy);
    return () => window.removeEventListener("focus", refreshAgy);
  }, [category]);

  const patchDiscord = <K extends keyof DiscordRpcSettings>(
    key: K,
    value: DiscordRpcSettings[K]
  ) => {
    onUpdateSettings({
      ...settings,
      discordRpc: {
        ...settings.discordRpc,
        [key]: value,
      },
    });
  };

  const patch = <K extends keyof VeloxSettings>(
    key: K,
    value: VeloxSettings[K]
  ) => {
    onUpdateSettings({ ...settings, [key]: value });
  };

  const patchProxy = <K extends keyof ProxySettings>(
    key: K,
    value: ProxySettings[K]
  ) => {
    onUpdateSettings({
      ...settings,
      proxy: {
        ...settings.proxy,
        [key]: value,
      },
    });
  };

  const applyProxyUri = (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) return;
    try {
      const normalized = /^[a-zA-Z0-9]+:\/\//.test(trimmed)
        ? trimmed
        : `socks5h://${trimmed}`;
      const u = new URL(normalized);
      const protoRaw = u.protocol.replace(":", "").toLowerCase();
      const protocol: ProxyProtocol =
        protoRaw === "http" || protoRaw === "https" || protoRaw === "socks5"
          ? protoRaw
          : "socks5h";
      const port = u.port
        ? Number(u.port)
        : protocol === "https"
        ? 443
        : protocol === "http"
        ? 8080
        : 1080;
      onUpdateSettings({
        ...settings,
        proxy: {
          ...settings.proxy,
          enabled: true,
          protocol,
          host: u.hostname,
          port,
          username: decodeURIComponent(u.username || ""),
          password: decodeURIComponent(u.password || ""),
        },
      });
      setProxyTestResult(null);
      onNotify(`Прокси применён: ${protocol}://${u.hostname}:${port}`);
    } catch {
      onNotify("Неверный формат URI прокси (пример: socks5h://127.0.0.1:10808)");
    }
  };

  const runProxyTest = async () => {
    setProxyTesting(true);
    setProxyTestResult(null);
    try {
      const res = await proxyApi.testConnection(settings.proxy, proxyTestUrl);
      setProxyTestResult(res);
    } catch (err) {
      setProxyTestResult({
        ok: false,
        status: null,
        latencyMs: 0,
        proxyUsed: "",
        message: String(err),
      });
    } finally {
      setProxyTesting(false);
    }
  };

  const applyJsonDraft = () => {
    try {
      const parsed = JSON.parse(jsonDraft) as Partial<VeloxSettings>;
      const merged = mergeSettings(parsed);
      onUpdateSettings(merged);
      onNotify("Applied settings.json");
    } catch (err) {
      onNotify(`Invalid JSON: ${String(err)}`);
    }
  };

  const resetAll = () => {
    if (!window.confirm("Reset all Velox IDE settings to defaults?")) return;
    onUpdateSettings({ ...DEFAULT_SETTINGS });
    onNotify("Settings reset to defaults");
  };

  const restartLsp = async () => {
    for (const srv of activeLsp) {
      await lspApi.stop(srv.serverKey).catch(() => {});
    }
    resetLspCache();
    const updated = await lspApi.status().catch(() => []);
    setActiveLsp(updated);
    onNotify("LSP servers cleared; they will auto-start when editing files.");
  };

  const q = filter.trim().toLowerCase();
  const matchesFilter = (...keywords: string[]) => {
    if (!q) return true;
    return keywords.some((k) => k.toLowerCase().includes(q));
  };

  const s = getStrings(settings.language);
  const categories: Array<{
    id: SettingsCategory;
    label: string;
    icon: React.ReactNode;
  }> = [
    { id: "appearance", label: s.catAppearance, icon: <Palette size={15} /> },
    { id: "css", label: s.catCss, icon: <Paintbrush size={15} /> },
    { id: "editor", label: s.catEditor, icon: <Type size={15} /> },
    { id: "icons", label: s.catIcons, icon: <FolderTree size={15} /> },
    { id: "layout", label: s.catLayout, icon: <Layout size={15} /> },
    { id: "terminal", label: s.catTerminal, icon: <Terminal size={15} /> },
    { id: "ai", label: s.catAi, icon: <Sparkles size={15} /> },
    { id: "proxy", label: s.catProxy, icon: <Globe size={15} /> },
    { id: "github", label: s.catGithub, icon: <GitBranch size={15} /> },
    ...(webSupported
      ? [{ id: "veloxweb" as const, label: s.catVeloxWeb, icon: <Server size={15} /> }]
      : []),
    ...(linuxSupported
      ? [{ id: "linux" as const, label: s.catLinux, icon: <HardDrive size={15} /> }]
      : []),
    ...(isDesktop
      ? [
          {
            id: "discord" as const,
            label: "Discord RPC",
            icon: <Gamepad2 size={15} color="#5865F2" />,
          },
          {
            id: "experimental" as const,
            label:
              settings.language === "ru"
                ? "Эксперименты (PC)"
                : "Experimental (PC)",
            icon: <FlaskConical size={15} color="#a855f7" />,
          },
        ]
      : []),
    { id: "lsp", label: s.catLsp, icon: <Cpu size={15} /> },
    { id: "updates", label: s.catUpdates, icon: <Download size={15} /> },
    { id: "json", label: s.catJson, icon: <FileJson size={15} /> },
  ];

  return (
    <div className="settings-page">
      <div className="settings-topbar">
        <div className="settings-title-block">
          <h2>{s.settingsTitle}</h2>
          <span className="settings-path-hint">{settingsPath}</span>
        </div>

        <div className="settings-topbar-actions">
          <div className="settings-search-box">
            <Search size={14} />
            <input
              type="text"
              placeholder={s.filterSettings}
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            />
          </div>
          <button className="secondary-btn" onClick={resetAll}>
            <RotateCcw size={13} />
            <span>{s.resetDefaults}</span>
          </button>
        </div>
      </div>

      <div className="settings-body">
        <nav className="settings-nav">
          {categories.map((c) => (
            <button
              key={c.id}
              className={`settings-nav-item ${
                !q && category === c.id ? "active" : ""
              }`}
              onClick={() => {
                setFilter("");
                setCategory(c.id);
              }}
            >
              {c.icon}
              <span>{c.label}</span>
            </button>
          ))}
        </nav>

        <div className="settings-content">
          {(q || category === "appearance") &&
            matchesFilter("theme", "color", "accent", "density", "radius") && (
              <section className="settings-section">
                <h3>Themes &amp; Appearance</h3>

                <div className="theme-grid">
                  {Object.values(THEME_PRESETS).map((preset) => (
                    <button
                      key={preset.id}
                      className={`theme-card ${
                        settings.theme === preset.id ? "selected" : ""
                      }`}
                      onClick={() => patch("theme", preset.id as ThemeId)}
                    >
                      <div
                        className="theme-preview"
                        style={{
                          background: preset.bgEditor,
                          borderColor: preset.borderStrong,
                        }}
                      >
                        <div
                          className="theme-preview-sidebar"
                          style={{ background: preset.bgPanel }}
                        />
                        <div className="theme-preview-code">
                          <span style={{ color: preset.syntax.keyword }}>fn</span>{" "}
                          <span style={{ color: preset.syntax.func }}>velox</span>
                          <span style={{ color: preset.syntax.operator }}>()</span>
                        </div>
                      </div>
                      <span className="theme-card-name">{preset.name}</span>
                    </button>
                  ))}
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">Accent Color</div>
                    <div className="setting-desc">
                      Primary highlight color for tabs, buttons, cursor, and active borders.
                    </div>
                  </div>
                  <div className="swatch-row">
                    {ACCENT_SWATCHES.map((hex) => (
                      <button
                        key={hex}
                        className={`accent-swatch ${
                          settings.accentColor.toLowerCase() === hex ? "active" : ""
                        }`}
                        style={{ backgroundColor: hex }}
                        onClick={() => patch("accentColor", hex)}
                        title={hex}
                      />
                    ))}
                    <input
                      type="color"
                      className="color-picker"
                      value={settings.accentColor}
                      onChange={(e) => patch("accentColor", e.target.value)}
                      title="Custom hex color"
                    />
                  </div>
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">UI Density</div>
                    <div className="setting-desc">
                      Controls row spacing in file explorer, search, and sidebars.
                    </div>
                  </div>
                  <select
                    className="select-input"
                    value={settings.uiDensity}
                    onChange={(e) =>
                      patch("uiDensity", e.target.value as UiDensity)
                    }
                  >
                    <option value="compact">Compact</option>
                    <option value="comfortable">Comfortable</option>
                    <option value="spacious">Spacious</option>
                  </select>
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">
                      Corner Radius ({settings.uiBorderRadius}px)
                    </div>
                    <div className="setting-desc">
                      Roundness of panels, buttons, inputs, and modals.
                    </div>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={14}
                    step={1}
                    value={settings.uiBorderRadius}
                    onChange={(e) =>
                      patch("uiBorderRadius", Number(e.target.value))
                    }
                  />
                </div>

                <h3 style={{ marginTop: 26 }}>
                  <Image size={15} style={{ verticalAlign: "-2px", marginRight: 6 }} />
                  Background Image &amp; Glassmorphism
                </h3>

                <div className="wallpaper-preset-row">
                  {WALLPAPER_PRESETS.map((wp) => (
                    <button
                      key={wp.id || "none"}
                      className={`wallpaper-preset-card ${
                        settings.backgroundImage === wp.id ? "selected" : ""
                      }`}
                      onClick={() => patch("backgroundImage", wp.id)}
                    >
                      <div
                        className="wallpaper-thumb"
                        style={{
                          background: wp.cssBackground === "none" ? "var(--bg-elevated)" : wp.cssBackground,
                        }}
                      />
                      <span>{wp.label}</span>
                    </button>
                  ))}
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">Custom Wallpaper Image</div>
                    <div className="setting-desc">
                      Choose a local image (PNG, JPG, WebP, GIF, SVG) or paste an image URL.
                    </div>
                  </div>
                  <div className="setting-stack">
                    <div className="wallpaper-btn-row">
                      <button
                        className="primary-btn"
                        onClick={() => {
                          void pickBackgroundImageFile().then((file) => {
                            if (file) {
                              patch("backgroundImage", file);
                              onNotify("Wallpaper updated");
                            }
                          });
                        }}
                      >
                        Choose Image...
                      </button>
                      {settings.backgroundImage && (
                        <button
                          className="secondary-btn"
                          onClick={() => patch("backgroundImage", "")}
                        >
                          Clear
                        </button>
                      )}
                    </div>
                    <input
                      type="text"
                      className="setting-text-input"
                      placeholder="File path, https://... URL, or preset:aurora"
                      value={settings.backgroundImage}
                      onChange={(e) => patch("backgroundImage", e.target.value)}
                    />
                  </div>
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">Background Fit</div>
                    <div className="setting-desc">
                      How the wallpaper scales inside the IDE window.
                    </div>
                  </div>
                  <select
                    className="select-input"
                    value={settings.backgroundSize}
                    onChange={(e) =>
                      patch(
                        "backgroundSize",
                        e.target.value as "cover" | "contain" | "auto"
                      )
                    }
                  >
                    <option value="cover">Cover (Fill Screen)</option>
                    <option value="contain">Contain (Fit Inside)</option>
                    <option value="auto">Original Size</option>
                  </select>
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">
                      Panel Opacity ({Math.round(settings.surfaceOpacity * 100)}%)
                    </div>
                    <div className="setting-desc">
                      Controls transparency of editor, sidebar, and terminal over your wallpaper.
                    </div>
                  </div>
                  <input
                    type="range"
                    min={0.45}
                    max={1}
                    step={0.02}
                    value={settings.surfaceOpacity}
                    onChange={(e) =>
                      patch("surfaceOpacity", Number(e.target.value))
                    }
                  />
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">
                      Glass Backdrop Blur ({settings.panelBlur}px)
                    </div>
                    <div className="setting-desc">
                      Frosted glass blur behind panels and sidebars.
                    </div>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={24}
                    step={1}
                    value={settings.panelBlur}
                    onChange={(e) => patch("panelBlur", Number(e.target.value))}
                  />
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">
                      Wallpaper Blur ({settings.backgroundBlur}px)
                    </div>
                    <div className="setting-desc">
                      Softens the background image itself for cleaner code readability.
                    </div>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={24}
                    step={1}
                    value={settings.backgroundBlur}
                    onChange={(e) =>
                      patch("backgroundBlur", Number(e.target.value))
                    }
                  />
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">
                      Wallpaper Brightness ({Math.round(settings.backgroundBrightness * 100)}%)
                    </div>
                    <div className="setting-desc">
                      Dim or brighten the background image.
                    </div>
                  </div>
                  <input
                    type="range"
                    min={0.2}
                    max={1.4}
                    step={0.05}
                    value={settings.backgroundBrightness}
                    onChange={(e) =>
                      patch("backgroundBrightness", Number(e.target.value))
                    }
                  />
                </div>
              </section>
            )}

          {(q || category === "css") &&
            matchesFilter("css", "style", "custom", "design", "preset", "glass") && (
              <section className="settings-section">
                <div className="settings-section-head">
                  <h3>Custom CSS Design Engine</h3>
                  <label className="inline-check">
                    <input
                      type="checkbox"
                      checked={settings.customCssEnabled}
                      onChange={(e) =>
                        patch("customCssEnabled", e.target.checked)
                      }
                    />
                    <span>Enable Custom CSS</span>
                  </label>
                </div>

                <p className="setting-desc" style={{ maxWidth: "none", marginBottom: 14 }}>
                  Override any CSS variable or component style in real time to completely redesign Velox IDE.
                </p>

                {isDesktop && (
                  <div className="css-layout-switcher">
                    <div>
                      <strong>
                        {settings.language === "ru"
                          ? "Расположение панелей (Только ПК)"
                          : "Desktop Panel Layout (PC Only)"}
                      </strong>
                      <div className="setting-desc" style={{ maxWidth: "none" }}>
                        {settings.language === "ru"
                          ? "Переключение между новым дизайном macOS Dock (док снизу + статус сверху) и классическим видом."
                          : "Switch between macOS Dock (bottom taskbar + top status strip) and Classic left-rail layout."}
                      </div>
                    </div>
                    <div className="css-layout-pills">
                      <button
                        type="button"
                        className={`css-layout-pill ${(settings.pcLayoutStyle ?? "macos-dock") === "macos-dock" ? "active" : ""}`}
                        onClick={() =>
                          onUpdateSettings({
                            ...settings,
                            pcLayoutStyle: "macos-dock",
                          })
                        }
                      >
                        {settings.language === "ru"
                          ? "macOS Dock (Снизу + Верх)"
                          : "macOS Dock (Bottom + Top)"}
                      </button>
                      <button
                        type="button"
                        className={`css-layout-pill ${(settings.pcLayoutStyle ?? "macos-dock") === "classic" ? "active" : ""}`}
                        onClick={() =>
                          onUpdateSettings({
                            ...settings,
                            pcLayoutStyle: "classic",
                          })
                        }
                      >
                        {settings.language === "ru"
                          ? "Классический (Слева + Низ)"
                          : "Classic (Left + Bottom)"}
                      </button>
                    </div>
                  </div>
                )}

                <div className="css-presets-grid">
                  {CUSTOM_CSS_PRESETS.map((preset) => {
                    const layoutMatches = preset.layoutStyle
                      ? (settings.pcLayoutStyle ?? "macos-dock") === preset.layoutStyle
                      : true;
                    const isActivePreset =
                      preset.id === "classic-velox"
                        ? !settings.customCssEnabled &&
                          (settings.pcLayoutStyle ?? "macos-dock") === "classic"
                        : settings.customCssEnabled &&
                          settings.customCss === preset.css &&
                          layoutMatches;

                    return (
                      <button
                        key={preset.id}
                        className={`css-preset-card ${isActivePreset ? "active" : ""}`}
                        onClick={() => {
                          if (preset.id === "vscode-dark-modern") {
                            onUpdateSettings({
                              ...settings,
                              pcLayoutStyle: "classic",
                              theme: "vscode-dark-modern",
                              accentColor: "#0078d4",
                              uiBorderRadius: 2,
                              uiDensity: "compact",
                              backgroundImage: "",
                              panelBlur: 0,
                              customCssEnabled: true,
                              customCss: preset.css,
                            });
                          } else if (preset.id === "classic-velox") {
                            onUpdateSettings({
                              ...settings,
                              pcLayoutStyle: "classic",
                              customCssEnabled: false,
                              customCss: "",
                            });
                          } else {
                            onUpdateSettings({
                              ...settings,
                              ...(preset.layoutStyle
                                ? { pcLayoutStyle: preset.layoutStyle }
                                : {}),
                              customCssEnabled: true,
                              customCss: preset.css,
                            });
                          }
                        }}
                      >
                        <strong>{preset.label}</strong>
                        <span>{preset.description}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="css-toolbar">
                  <button
                    className="secondary-btn"
                    onClick={() => {
                      const input = document.createElement("input");
                      input.type = "file";
                      input.accept = ".css,text/css";
                      input.onchange = async () => {
                        const file = input.files?.[0];
                        if (!file) return;
                        const text = await file.text();
                        onUpdateSettings({
                          ...settings,
                          customCssEnabled: true,
                          customCss: text,
                        });
                        onNotify(`Imported ${file.name}`);
                      };
                      input.click();
                    }}
                  >
                    Import .css File
                  </button>
                  <button
                    className="secondary-btn"
                    onClick={() =>
                      onUpdateSettings({
                        ...settings,
                        customCssEnabled: false,
                        customCss: "",
                      })
                    }
                  >
                    Clear Custom CSS
                  </button>
                </div>

                <textarea
                  className="json-settings-editor"
                  style={{ height: 300 }}
                  placeholder="/* Write any CSS to restyle Velox IDE live... */"
                  value={settings.customCss}
                  onChange={(e) =>
                    onUpdateSettings({
                      ...settings,
                      customCssEnabled: true,
                      customCss: e.target.value,
                    })
                  }
                  spellCheck={false}
                />

                <div className="css-cheatsheet">
                  <strong>Available CSS Variables &amp; Selectors:</strong>
                  <code>
                    --bg-root, --bg-panel, --bg-editor, --bg-elevated, --bg-hover, --bg-active, --accent, --border, --border-strong, --text-primary, --text-secondary, --ui-radius | .activity-bar, .sidebar, .editor-tabs, .editor-tab.active, .codemirror-host, .terminal-panel, .status-bar, .welcome-screen
                  </code>
                </div>
              </section>
            )}

          {(q || category === "editor") &&
            matchesFilter(
              "font",
              "editor",
              "tab",
              "wrap",
              "autocomplete",
              "save",
              "ligature"
            ) && (
              <section className="settings-section">
                <h3>Editor &amp; Typography</h3>

                <div
                  className="font-preview-box"
                  style={{
                    fontFamily: settings.editorFontFamily,
                    fontSize: `${settings.editorFontSize}px`,
                    lineHeight: settings.editorLineHeight,
                    fontVariantLigatures: settings.editorFontLigatures
                      ? "normal"
                      : "none",
                    fontFeatureSettings: settings.editorFontLigatures
                      ? '"liga" 1, "calt" 1'
                      : '"liga" 0, "calt" 0',
                  }}
                >
                  <code>
                    {"const velox = (x: number) => x !== 0 && x >= 1 ? \"fast\" : \"idle\";"}
                  </code>
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">Editor Font Family</div>
                    <div className="setting-desc">
                      Select a bundled font or enter any installed monospace font name.
                    </div>
                  </div>
                  <div className="setting-stack">
                    <select
                      className="select-input"
                      value={
                        EDITOR_FONT_PRESETS.some(
                          (f) => f.value === settings.editorFontFamily
                        )
                          ? settings.editorFontFamily
                          : "__custom__"
                      }
                      onChange={(e) => {
                        if (e.target.value !== "__custom__") {
                          patch("editorFontFamily", e.target.value);
                        }
                      }}
                    >
                      {EDITOR_FONT_PRESETS.map((f) => (
                        <option key={f.value} value={f.value}>
                          {f.label}
                        </option>
                      ))}
                      <option value="__custom__">Custom...</option>
                    </select>
                    <input
                      type="text"
                      className="setting-text-input"
                      value={settings.editorFontFamily}
                      onChange={(e) => patch("editorFontFamily", e.target.value)}
                    />
                  </div>
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">
                      Editor Font Size ({settings.editorFontSize}px)
                    </div>
                    <div className="setting-desc">Code font size in pixels.</div>
                  </div>
                  <input
                    type="range"
                    min={11}
                    max={24}
                    step={0.5}
                    value={settings.editorFontSize}
                    onChange={(e) =>
                      patch("editorFontSize", Number(e.target.value))
                    }
                  />
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">
                      Line Height ({settings.editorLineHeight})
                    </div>
                    <div className="setting-desc">
                      Vertical spacing between lines of code.
                    </div>
                  </div>
                  <input
                    type="range"
                    min={1.2}
                    max={2.1}
                    step={0.05}
                    value={settings.editorLineHeight}
                    onChange={(e) =>
                      patch("editorLineHeight", Number(e.target.value))
                    }
                  />
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">Tab Size</div>
                    <div className="setting-desc">Spaces inserted per Tab press.</div>
                  </div>
                  <select
                    className="select-input"
                    value={settings.editorTabSize}
                    onChange={(e) =>
                      patch("editorTabSize", Number(e.target.value) as 2 | 4 | 8)
                    }
                  >
                    <option value={2}>2 spaces</option>
                    <option value={4}>4 spaces</option>
                    <option value={8}>8 spaces</option>
                  </select>
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">Word Wrap</div>
                    <div className="setting-desc">
                      Wrap long lines inside the viewport.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.editorWordWrap}
                    onChange={(e) => patch("editorWordWrap", e.target.checked)}
                  />
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">Font Ligatures</div>
                    <div className="setting-desc">
                      Render ligatures (=&gt;, !==, &gt;=) in JetBrains Mono / Fira Code.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.editorFontLigatures}
                    onChange={(e) =>
                      patch("editorFontLigatures", e.target.checked)
                    }
                  />
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">Line Numbers</div>
                    <div className="setting-desc">Show line numbers in the gutter.</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.editorLineNumbers}
                    onChange={(e) =>
                      patch("editorLineNumbers", e.target.checked)
                    }
                  />
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">Highlight Active Line</div>
                    <div className="setting-desc">
                      Subtly highlight the line containing the cursor.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.editorHighlightActiveLine}
                    onChange={(e) =>
                      patch("editorHighlightActiveLine", e.target.checked)
                    }
                  />
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">Autocomplete Suggestions</div>
                    <div className="setting-desc">
                      Show code completion hints while typing (Ctrl+Space).
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.editorAutocomplete}
                    onChange={(e) =>
                      patch("editorAutocomplete", e.target.checked)
                    }
                  />
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">Auto Save</div>
                    <div className="setting-desc">
                      Automatically save modified files after typing stops.
                    </div>
                  </div>
                  <select
                    className="select-input"
                    value={settings.autoSave}
                    onChange={(e) =>
                      patch("autoSave", e.target.value as "off" | "afterDelay")
                    }
                  >
                    <option value="off">Off</option>
                    <option value="afterDelay">
                      After Delay ({settings.autoSaveDelayMs}ms)
                    </option>
                  </select>
                </div>
              </section>
            )}

          {(q || category === "icons") &&
            matchesFilter("icon", "explorer", "folder", "arrow", "badge", "иконки", "набор", "значки") && (
              <section className="settings-section">
                <h3>Icons &amp; Explorer</h3>

                <div className="icon-pack-preview-row">
                  <span className="icon-pack-preview-title">
                    {settings.language === "ru" ? "Предпросмотр набора:" : "Pack Preview:"}
                  </span>
                  {[
                    { name: "src", isDir: true, expanded: true },
                    { name: ".github", isDir: true, expanded: false },
                    { name: "App.tsx", isDir: false },
                    { name: "main.rs", isDir: false },
                    { name: "Main.java", isDir: false },
                    { name: "bot.py", isDir: false },
                    { name: "package.json", isDir: false },
                    { name: "styles.css", isDir: false },
                    { name: "schema.sql", isDir: false },
                    { name: "deploy.sh", isDir: false },
                    { name: "README.md", isDir: false },
                    { name: "logo.png", isDir: false },
                  ].map((item) => (
                    <span key={item.name} className="icon-pack-preview-item">
                      <FileIcon
                        name={item.name}
                        isDir={item.isDir}
                        expanded={item.expanded}
                        pack={settings.iconPack}
                        size={settings.iconSize}
                      />
                      <span>{item.name}</span>
                    </span>
                  ))}
                </div>

                <div className="icon-pack-grid">
                  {ICON_PACK_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      className={`icon-pack-card ${settings.iconPack === opt.id ? "active" : ""}`}
                      onClick={() => patch("iconPack", opt.id)}
                    >
                      <div className="icon-pack-card-icons">
                        <FileIcon name="src" isDir expanded pack={opt.id} size="medium" />
                        <FileIcon name="App.tsx" isDir={false} pack={opt.id} size="medium" />
                        <FileIcon name="main.rs" isDir={false} pack={opt.id} size="medium" />
                        <FileIcon name="package.json" isDir={false} pack={opt.id} size="medium" />
                      </div>
                      <strong>{opt.label}</strong>
                      <span>{settings.language === "ru" ? opt.descRu : opt.descEn}</span>
                    </button>
                  ))}
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">Icon Theme</div>
                    <div className="setting-desc">
                      Choose how files and folders look in the Explorer, Tabs, and Quick Open.
                    </div>
                  </div>
                  <select
                    className="select-input"
                    value={settings.iconPack}
                    onChange={(e) =>
                      patch("iconPack", e.target.value as IconPackId)
                    }
                  >
                    {ICON_PACK_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">Icon Size</div>
                    <div className="setting-desc">Size of file and folder icons.</div>
                  </div>
                  <select
                    className="select-input"
                    value={settings.iconSize}
                    onChange={(e) =>
                      patch(
                        "iconSize",
                        e.target.value as "small" | "medium" | "large"
                      )
                    }
                  >
                    <option value="small">Small</option>
                    <option value="medium">Medium</option>
                    <option value="large">Large</option>
                  </select>
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">Folder Arrow Style</div>
                    <div className="setting-desc">
                      Expand/collapse indicator next to folders.
                    </div>
                  </div>
                  <select
                    className="select-input"
                    value={settings.folderArrowStyle}
                    onChange={(e) =>
                      patch(
                        "folderArrowStyle",
                        e.target.value as FolderArrowStyle
                      )
                    }
                  >
                    <option value="chevron">Chevrons (&gt; / v)</option>
                    <option value="plusminus">Plus / Minus (+ / -)</option>
                    <option value="none">Hidden</option>
                  </select>
                </div>
              </section>
            )}

          {(q || category === "layout") &&
            matchesFilter(
              "layout",
              "language",
              "russian",
              "русский",
              "язык",
              "mode",
              "idea",
              "java",
              "jdk",
              "sidebar",
              "activity",
              "status",
              "breadcrumbs",
              "ui",
              "font"
            ) && (
              <section className="settings-section">
                <h3>{s.catLayout}</h3>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">{s.uiLanguageLabel}</div>
                    <div className="setting-desc">{s.uiLanguageDesc}</div>
                  </div>
                  <select
                    className="select-input"
                    value={settings.language}
                    onChange={(e) =>
                      patch("language", e.target.value as UiLanguage)
                    }
                  >
                    <option value="ru">Русский (RU)</option>
                    <option value="en">English (EN)</option>
                  </select>
                </div>

                {!isDesktop && (
                  <div className="setting-row">
                    <div>
                      <div className="setting-label">
                        {settings.language === "ru"
                          ? "Интерфейс смартфона и планшета"
                          : "Phone & Tablet Layout"}
                      </div>
                      <div className="setting-desc">
                        {settings.language === "ru"
                          ? "Автоматически подбирает нижний док на телефоне и боковую панель с разделением на планшете (или принудительный режим)."
                          : "Auto-adapts between thumb bottom-bar on phones and split rail on tablets, or force a specific layout."}
                      </div>
                    </div>
                    <select
                      className="select-input"
                      value={settings.mobileLayoutMode ?? "auto"}
                      onChange={(e) =>
                        patch(
                          "mobileLayoutMode",
                          e.target.value as "auto" | "phone" | "tablet"
                        )
                      }
                    >
                      <option value="auto">
                        {settings.language === "ru"
                          ? "Авто (Смартфон < 680px / Планшет)"
                          : "Auto (Phone < 680px / Tablet)"}
                      </option>
                      <option value="phone">
                        {settings.language === "ru"
                          ? "Всегда Смартфон"
                          : "Force Smartphone"}
                      </option>
                      <option value="tablet">
                        {settings.language === "ru"
                          ? "Всегда Планшет"
                          : "Force Tablet"}
                      </option>
                    </select>
                  </div>
                )}

                <div className="setting-row">
                  <div>
                    <div className="setting-label">IDE Mode (Режим работы)</div>
                    <div className="setting-desc">
                      Switch between classic Standard IDE mode and IntelliJ IDEA Java mode (Run/Build toolbar, Maven/Gradle, Alt+Insert Generator, Search Everywhere).
                    </div>
                  </div>
                  <select
                    className="select-input"
                    value={settings.ideMode}
                    onChange={(e) => patch("ideMode", e.target.value as IdeMode)}
                  >
                    <option value="standard">Standard IDE (VS Code style)</option>
                    <option value="idea">IDEA Java Mode (IntelliJ IDEA style)</option>
                    <option value="pycharm">PyCharm Python Mode (JetBrains PyCharm style)</option>
                    <option value="android">Android Studio Mode (Kotlin, Compose, Gradle & ADB)</option>
                  </select>
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">Custom ANDROID_HOME / SDK (Optional)</div>
                    <div className="setting-desc">
                      Override Android SDK path for ADB, Emulator AVD, and Gradle in Android Studio Mode.
                    </div>
                  </div>
                  <input
                    type="text"
                    className="setting-text-input"
                    placeholder="Auto-detect ANDROID_HOME / ANDROID_SDK_ROOT"
                    value={settings.androidSdkPath}
                    onChange={(e) => patch("androidSdkPath", e.target.value)}
                  />
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">Custom JAVA_HOME (Optional)</div>
                    <div className="setting-desc">
                      Override JDK directory (e.g. C:/Program Files/Java/jdk-21). Leave empty to auto-detect from PATH / JAVA_HOME.
                    </div>
                  </div>
                  <input
                    type="text"
                    className="setting-text-input"
                    placeholder="Auto-detect JAVA_HOME / PATH"
                    value={settings.javaHome}
                    onChange={(e) => patch("javaHome", e.target.value)}
                  />
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">Custom Python Interpreter (Optional)</div>
                    <div className="setting-desc">
                      Override python executable or .venv folder for PyCharm Mode. Leave empty to auto-detect workspace .venv or system Python 3.
                    </div>
                  </div>
                  <input
                    type="text"
                    className="setting-text-input"
                    placeholder="Auto-detect .venv / python3"
                    value={settings.pythonPath}
                    onChange={(e) => patch("pythonPath", e.target.value)}
                  />
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">UI Font Family</div>
                    <div className="setting-desc">
                      Font used across sidebars, tabs, menus, and settings.
                    </div>
                  </div>
                  <div className="setting-stack">
                    <select
                      className="select-input"
                      value={
                        UI_FONT_PRESETS.some(
                          (f) => f.value === settings.uiFontFamily
                        )
                          ? settings.uiFontFamily
                          : "__custom__"
                      }
                      onChange={(e) => {
                        if (e.target.value !== "__custom__") {
                          patch("uiFontFamily", e.target.value);
                        }
                      }}
                    >
                      {UI_FONT_PRESETS.map((f) => (
                        <option key={f.value} value={f.value}>
                          {f.label}
                        </option>
                      ))}
                      <option value="__custom__">Custom...</option>
                    </select>
                    <input
                      type="text"
                      className="setting-text-input"
                      value={settings.uiFontFamily}
                      onChange={(e) => patch("uiFontFamily", e.target.value)}
                    />
                  </div>
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">
                      UI Font Size ({settings.uiFontSize}px)
                    </div>
                    <div className="setting-desc">
                      Scales menus, sidebar, tabs, and panels.
                    </div>
                  </div>
                  <input
                    type="range"
                    min={11}
                    max={17}
                    step={0.5}
                    value={settings.uiFontSize}
                    onChange={(e) =>
                      patch("uiFontSize", Number(e.target.value))
                    }
                  />
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">Sidebar Position</div>
                    <div className="setting-desc">
                      Place Explorer, Search, Git, AI, and MCP on the left or right.
                    </div>
                  </div>
                  <select
                    className="select-input"
                    value={settings.sidebarPosition}
                    onChange={(e) =>
                      patch("sidebarPosition", e.target.value as SidebarPosition)
                    }
                  >
                    <option value="left">Left</option>
                    <option value="right">Right</option>
                  </select>
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">Show Activity Bar</div>
                    <div className="setting-desc">
                      Display the vertical icon rail next to the sidebar.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.showActivityBar}
                    onChange={(e) =>
                      patch("showActivityBar", e.target.checked)
                    }
                  />
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">Show Status Bar</div>
                    <div className="setting-desc">
                      Display the bottom status bar with branch, problems, and cursor info.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.showStatusBar}
                    onChange={(e) => patch("showStatusBar", e.target.checked)}
                  />
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">Show File Breadcrumbs</div>
                    <div className="setting-desc">
                      Show relative file path bar above the active editor.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.showBreadcrumbs}
                    onChange={(e) =>
                      patch("showBreadcrumbs", e.target.checked)
                    }
                  />
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">Show Tab Close Buttons</div>
                    <div className="setting-desc">
                      Display close button on editor tabs (middle-click always closes).
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.showTabCloseButtons}
                    onChange={(e) =>
                      patch("showTabCloseButtons", e.target.checked)
                    }
                  />
                </div>
              </section>
            )}

          {(q || category === "terminal") &&
            matchesFilter(
              "terminal",
              "shell",
              "cursor",
              "scrollback",
              "pty",
              "font"
            ) && (
              <section className="settings-section">
                <h3>Integrated Terminal</h3>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">Shell Profile</div>
                    <div className="setting-desc">
                      Applies to newly opened terminal tabs.
                    </div>
                  </div>
                  <div className="setting-stack">
                    <select
                      className="select-input"
                      value={
                        [
                          "auto",
                          "powershell.exe",
                          "pwsh.exe",
                          "cmd.exe",
                          "wsl.exe",
                          "/bin/bash",
                          "/bin/zsh",
                        ].includes(settings.terminalShell)
                          ? settings.terminalShell
                          : "__custom__"
                      }
                      onChange={(e) => {
                        if (e.target.value !== "__custom__") {
                          patch("terminalShell", e.target.value);
                        }
                      }}
                    >
                      <option value="auto">Auto (System Default)</option>
                      <option value="powershell.exe">Windows PowerShell</option>
                      <option value="pwsh.exe">PowerShell 7 (pwsh)</option>
                      <option value="cmd.exe">Command Prompt (cmd)</option>
                      <option value="wsl.exe">WSL (wsl.exe)</option>
                      <option value="/bin/bash">Bash (/bin/bash)</option>
                      <option value="/bin/zsh">Zsh (/bin/zsh)</option>
                      <option value="__custom__">Custom Executable...</option>
                    </select>
                    <input
                      type="text"
                      className="setting-text-input"
                      value={settings.terminalShell}
                      placeholder="auto or path to shell executable"
                      onChange={(e) => patch("terminalShell", e.target.value)}
                    />
                  </div>
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">Terminal Color Theme</div>
                    <div className="setting-desc">
                      Sync with the IDE theme or pick a standalone terminal palette.
                    </div>
                  </div>
                  <select
                    className="select-input"
                    value={settings.terminalTheme}
                    onChange={(e) =>
                      patch("terminalTheme", e.target.value as TerminalThemeId)
                    }
                  >
                    <option value="sync">Sync with IDE Theme</option>
                    <option value="midnight">Velox Midnight</option>
                    <option value="matrix">Matrix Green</option>
                    <option value="solarized">Solarized Dark</option>
                  </select>
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">Terminal Font Family</div>
                    <div className="setting-desc">
                      Monospace font used in xterm.js.
                    </div>
                  </div>
                  <div className="setting-stack">
                    <select
                      className="select-input"
                      value={
                        EDITOR_FONT_PRESETS.some(
                          (f) => f.value === settings.terminalFontFamily
                        )
                          ? settings.terminalFontFamily
                          : "__custom__"
                      }
                      onChange={(e) => {
                        if (e.target.value !== "__custom__") {
                          patch("terminalFontFamily", e.target.value);
                        }
                      }}
                    >
                      {EDITOR_FONT_PRESETS.map((f) => (
                        <option key={f.value} value={f.value}>
                          {f.label}
                        </option>
                      ))}
                      <option value="__custom__">Custom...</option>
                    </select>
                    <input
                      type="text"
                      className="setting-text-input"
                      value={settings.terminalFontFamily}
                      onChange={(e) =>
                        patch("terminalFontFamily", e.target.value)
                      }
                    />
                  </div>
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">
                      Terminal Font Size ({settings.terminalFontSize}px)
                    </div>
                    <div className="setting-desc">Font size inside terminal tabs.</div>
                  </div>
                  <input
                    type="range"
                    min={11}
                    max={22}
                    step={1}
                    value={settings.terminalFontSize}
                    onChange={(e) =>
                      patch("terminalFontSize", Number(e.target.value))
                    }
                  />
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">Cursor Style</div>
                    <div className="setting-desc">Shape of the terminal caret.</div>
                  </div>
                  <select
                    className="select-input"
                    value={settings.terminalCursorStyle}
                    onChange={(e) =>
                      patch(
                        "terminalCursorStyle",
                        e.target.value as TerminalCursorStyle
                      )
                    }
                  >
                    <option value="block">Block</option>
                    <option value="bar">Bar</option>
                    <option value="underline">Underline</option>
                  </select>
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">Cursor Blink</div>
                    <div className="setting-desc">Blink the terminal cursor.</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.terminalCursorBlink}
                    onChange={(e) =>
                      patch("terminalCursorBlink", e.target.checked)
                    }
                  />
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">Scrollback Lines</div>
                    <div className="setting-desc">
                      Maximum output lines kept in terminal buffer.
                    </div>
                  </div>
                  <input
                    type="number"
                    className="setting-number-input"
                    min={500}
                    max={20000}
                    step={500}
                    value={settings.terminalScrollback}
                    onChange={(e) =>
                      patch(
                        "terminalScrollback",
                        Math.max(500, Number(e.target.value) || 3000)
                      )
                    }
                  />
                </div>
              </section>
            )}

          {(q || category === "ai") &&
            matchesFilter(
              "ai",
              "agent",
              "model",
              "key",
              "ghost",
              "fim",
              "ollama",
              "openai",
              "anthropic"
            ) && (
              <section className="settings-section">
                <h3>AI Agent &amp; Ghost Text Autocomplete</h3>

                <div className="ai-preset-row">
                  {AI_PRESETS.map((p) => (
                    <button
                      key={p.label}
                      className="secondary-btn"
                      onClick={() =>
                        onUpdateSettings({
                          ...settings,
                          aiProvider: p.provider,
                          aiBaseUrl: p.baseUrl,
                          aiModel: p.model,
                        })
                      }
                    >
                      {p.label}
                    </button>
                  ))}
                </div>

                <div
                  className="lsp-active-box"
                  style={{
                    marginBottom: 16,
                    borderColor: agyStatus?.signedIn
                      ? "rgba(34, 197, 94, 0.45)"
                      : "rgba(168, 85, 247, 0.4)",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 10,
                      flexWrap: "wrap",
                    }}
                  >
                    <div>
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <span
                          className="exp-dot"
                          style={{
                            backgroundColor: agyStatus?.signedIn ? "#22c55e" : "#f59e0b",
                          }}
                        />
                        <strong>
                          Google Antigravity Аккаунт{" "}
                          {agyStatus?.cliVersion ? `(agy ${agyStatus.cliVersion})` : ""}
                        </strong>
                      </div>
                      <div className="setting-desc" style={{ marginTop: 4 }}>
                        {agyStatus?.signedIn
                          ? `Авторизован как ${agyStatus.email || "Google OAuth"} (${agyStatus.authMethod || "OAuth"})`
                          : agyStatus?.cliAvailable
                          ? "Не выполнен вход — нажмите «Войти в Antigravity»"
                          : "agy CLI не обнаружен в PATH. Установите Antigravity CLI."}
                      </div>
                    </div>

                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      {!agyStatus?.signedIn ? (
                        <button
                          type="button"
                          className="primary-btn"
                          disabled={agyBusy}
                          onClick={async () => {
                            setAgyBusy(true);
                            try {
                              const fresh = await antigravityApi.getStatus(false).catch(() => null);
                              if (fresh) {
                                setAgyStatus(fresh);
                                if (!fresh.cliAvailable) {
                                  onNotify("agy CLI не обнаружен. Установите Antigravity CLI и нажмите «Обновить».");
                                  return;
                                }
                                if (fresh.signedIn) {
                                  onUpdateSettings({
                                    ...settings,
                                    aiProvider: "antigravity",
                                    aiModel:
                                      settings.aiModel || "gemini-4-hydrogen",
                                  });
                                  onNotify(`Выполнен вход в Antigravity: ${fresh.email}`);
                                  return;
                                }
                              }
                              const st = await antigravityApi.login();
                              setAgyStatus(st);
                              if (st.signedIn) {
                                onUpdateSettings({
                                  ...settings,
                                  aiProvider: "antigravity",
                                  aiModel:
                                    settings.aiModel || "gemini-4-hydrogen",
                                });
                                onNotify(`Выполнен вход в Antigravity: ${st.email}`);
                              }
                            } catch (e) {
                              onNotify(String(e));
                            } finally {
                              setAgyBusy(false);
                            }
                          }}
                        >
                          <Sparkles size={13} />
                          <span>{agyBusy ? "Ожидание браузера..." : "Войти в Antigravity"}</span>
                        </button>
                      ) : (
                        <>
                          {settings.aiProvider !== "antigravity" && (
                            <button
                              type="button"
                              className="primary-btn"
                              onClick={() =>
                                onUpdateSettings({
                                  ...settings,
                                  aiProvider: "antigravity",
                                  aiModel: settings.aiModel || "gemini-4-hydrogen",
                                })
                              }
                            >
                              Использовать в IDE
                            </button>
                          )}
                          <button
                            type="button"
                            className="secondary-btn"
                            disabled={agyBusy}
                            onClick={() => {
                              setAgyBusy(true);
                              void antigravityApi
                                .logout()
                                .then(setAgyStatus)
                                .catch((e) => onNotify(String(e)))
                                .finally(() => setAgyBusy(false));
                            }}
                          >
                            Выйти
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        className="secondary-btn"
                        disabled={agyBusy}
                        onClick={() => {
                          setAgyBusy(true);
                          void antigravityApi
                            .getStatus(true)
                            .then(setAgyStatus)
                            .finally(() => setAgyBusy(false));
                        }}
                      >
                        <RefreshCw size={13} />
                        <span>{agyStatus?.signedIn ? "Лимиты" : "Проверить agy"}</span>
                      </button>
                    </div>
                  </div>

                  {(agyStatus?.quotas ?? []).length > 0 && (
                    <div style={{ marginTop: 10, display: "grid", gap: 6 }}>
                      {agyStatus!.quotas.map((q, idx) => (
                        <div key={`${q.limitName}-${idx}`}>
                          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}>
                            <span>{q.limitName}</span>
                            <strong>
                              {q.remainingPercent ?? "?"}%{" "}
                              {q.resetsAt ? `(сброс ${q.resetsAt})` : ""}
                            </strong>
                          </div>
                          {q.remainingPercent != null && (
                            <div className="ai-limit-track" style={{ marginTop: 3 }}>
                              <div
                                className="ai-limit-fill"
                                style={{
                                  width: `${q.remainingPercent}%`,
                                  background:
                                    q.remainingPercent > 25 ? "#22c55e" : "#ef4444",
                                }}
                              />
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {agyStatus?.error && (
                    <div style={{ marginTop: 8, color: "#fbbf24", fontSize: 12 }}>
                      {agyStatus.error}
                    </div>
                  )}
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">Provider API Format</div>
                    <div className="setting-desc">
                      Antigravity использует ваш аккаунт (agy CLI), OpenAI-compatible — OpenAI / DeepSeek / OpenRouter / Gemini BYOK.
                    </div>
                  </div>
                  <select
                    className="select-input"
                    value={settings.aiProvider}
                    onChange={(e) =>
                      patch("aiProvider", e.target.value as AiProviderKind)
                    }
                  >
                    <option value="antigravity">Google Antigravity (Аккаунт)</option>
                    <option value="openai">OpenAI Compatible</option>
                    <option value="anthropic">Anthropic (Messages API)</option>
                    <option value="ollama">Ollama (Local, no key)</option>
                  </select>
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">Режим рассуждения (Reasoning Effort)</div>
                    <div className="setting-desc">
                      Управляет глубиной размышлений для Antigravity (--effort) и reasoning-моделей.
                    </div>
                  </div>
                  <select
                    className="select-input"
                    value={
                      (settings.aiReasoningEffort as string) === "max"
                        ? "xhigh"
                        : settings.aiReasoningEffort || "medium"
                    }
                    onChange={(e) =>
                      patch("aiReasoningEffort", e.target.value as AiReasoningEffort)
                    }
                  >
                    <option value="none">Выкл (None)</option>
                    <option value="low">Низкий (Low)</option>
                    <option value="medium">Средний (Medium)</option>
                    <option value="high">Высокий (High)</option>
                    <option value="xhigh">Ультра (XHigh)</option>
                  </select>
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">Base URL</div>
                    <div className="setting-desc">API endpoint base URL.</div>
                  </div>
                  <input
                    type="text"
                    className="setting-text-input"
                    value={settings.aiBaseUrl}
                    onChange={(e) => patch("aiBaseUrl", e.target.value)}
                  />
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">API Key</div>
                    <div className="setting-desc">
                      Stored locally in ~/.velox-ide/settings.json (not needed for local Ollama).
                    </div>
                  </div>
                  <input
                    type="password"
                    className="setting-text-input"
                    placeholder="sk-..."
                    value={settings.aiApiKey}
                    onChange={(e) => patch("aiApiKey", e.target.value)}
                  />
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">Agent Chat Model</div>
                    <div className="setting-desc">
                      Model used in the AI Agent sidebar (e.g. gpt-4o-mini, claude-sonnet-4-20250514, qwen2.5-coder:7b).
                    </div>
                  </div>
                  <input
                    type="text"
                    className="setting-text-input"
                    value={settings.aiModel}
                    onChange={(e) => patch("aiModel", e.target.value)}
                  />
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">AI Ghost Text Autocomplete</div>
                    <div className="setting-desc">
                      Show inline gray AI code suggestions while typing (press Tab to accept, Esc to dismiss).
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.aiFimEnabled}
                    onChange={(e) => patch("aiFimEnabled", e.target.checked)}
                  />
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">Ghost Text Model (Optional)</div>
                    <div className="setting-desc">
                      Leave blank to reuse the Agent model, or specify a faster model.
                    </div>
                  </div>
                  <input
                    type="text"
                    className="setting-text-input"
                    placeholder="Same as Agent model"
                    value={settings.aiFimModel}
                    onChange={(e) => patch("aiFimModel", e.target.value)}
                  />
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">
                      Ghost Text Delay ({settings.aiFimDelayMs}ms)
                    </div>
                    <div className="setting-desc">
                      Debounce wait after typing before requesting inline AI suggestion.
                    </div>
                  </div>
                  <input
                    type="range"
                    min={200}
                    max={1500}
                    step={50}
                    value={settings.aiFimDelayMs}
                    onChange={(e) =>
                      patch("aiFimDelayMs", Number(e.target.value))
                    }
                  />
                </div>
              </section>
            )}

          {(q || category === "proxy") &&
            matchesFilter("proxy", "прокси", "socks", "socks5", "http", "vpn", "рф", "openai", "claude") && (
              <section className="settings-section">
                <div className="settings-section-head">
                  <h3>Прокси (только внутри Velox IDE)</h3>
                  <label className="inline-check">
                    <input
                      type="checkbox"
                      checked={settings.proxy.enabled}
                      onChange={(e) => patchProxy("enabled", e.target.checked)}
                    />
                    <span>Включить прокси в IDE</span>
                  </label>
                </div>

                <p className="setting-desc" style={{ maxWidth: "none", marginBottom: 14 }}>
                  Работает изолированно <strong>только внутри Velox IDE</strong> (в обычном режиме, IDEA Java и PyCharm) — системный прокси Windows/Linux/Android не изменяется. Поддерживает HTTP, HTTPS и SOCKS5H (DNS через прокси для работы OpenAI, Anthropic, Gemini и GitHub из РФ).
                </p>

                <div className="preset-row" style={{ marginBottom: 14 }}>
                  <button
                    className="secondary-btn"
                    onClick={() => {
                      onUpdateSettings({
                        ...settings,
                        proxy: {
                          ...settings.proxy,
                          enabled: true,
                          protocol: "socks5h",
                          host: "127.0.0.1",
                          port: 10808,
                        },
                      });
                      setProxyTestResult(null);
                    }}
                  >
                    v2rayN / Nekoray (127.0.0.1:10808)
                  </button>
                  <button
                    className="secondary-btn"
                    onClick={() => {
                      onUpdateSettings({
                        ...settings,
                        proxy: {
                          ...settings.proxy,
                          enabled: true,
                          protocol: "http",
                          host: "127.0.0.1",
                          port: 7890,
                        },
                      });
                      setProxyTestResult(null);
                    }}
                  >
                    Clash / Mihomo (127.0.0.1:7890)
                  </button>
                  <button
                    className="secondary-btn"
                    onClick={() => {
                      onUpdateSettings({
                        ...settings,
                        proxy: {
                          ...settings.proxy,
                          enabled: true,
                          protocol: "socks5h",
                          host: "127.0.0.1",
                          port: 1080,
                        },
                      });
                      setProxyTestResult(null);
                    }}
                  >
                    SOCKS5H (127.0.0.1:1080)
                  </button>
                  <button
                    className="secondary-btn"
                    onClick={() => {
                      onUpdateSettings({
                        ...settings,
                        proxy: {
                          ...settings.proxy,
                          enabled: true,
                          protocol: "http",
                          host: "127.0.0.1",
                          port: 3128,
                        },
                      });
                      setProxyTestResult(null);
                    }}
                  >
                    HTTP (127.0.0.1:3128)
                  </button>
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">Быстрая вставка URL прокси</div>
                    <div className="setting-desc">
                      Вставьте строку вида <code>socks5h://user:pass@1.2.3.4:1080</code> и нажмите Применить.
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    <input
                      type="text"
                      className="setting-text-input"
                      placeholder="socks5h://user:pass@host:port"
                      value={proxyUriDraft}
                      onChange={(e) => setProxyUriDraft(e.target.value)}
                    />
                    <button
                      className="secondary-btn"
                      disabled={!proxyUriDraft.trim()}
                      onClick={() => applyProxyUri(proxyUriDraft)}
                    >
                      Применить
                    </button>
                  </div>
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">Протокол</div>
                    <div className="setting-desc">
                      <code>socks5h</code> передаёт DNS-запросы через прокси (лучше для обхода блокировок).
                    </div>
                  </div>
                  <select
                    className="select-input"
                    value={settings.proxy.protocol}
                    onChange={(e) =>
                      patchProxy("protocol", e.target.value as ProxyProtocol)
                    }
                  >
                    <option value="socks5h">SOCKS5H (DNS через прокси — рек. для РФ)</option>
                    <option value="socks5">SOCKS5</option>
                    <option value="http">HTTP</option>
                    <option value="https">HTTPS</option>
                  </select>
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">Хост и порт прокси</div>
                    <div className="setting-desc">
                      IP-адрес или домен прокси-сервера и порт.
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 8 }}>
                    <input
                      type="text"
                      className="setting-text-input"
                      placeholder="127.0.0.1"
                      value={settings.proxy.host}
                      onChange={(e) => patchProxy("host", e.target.value)}
                    />
                    <input
                      type="number"
                      className="setting-number-input"
                      min={1}
                      max={65535}
                      value={settings.proxy.port}
                      onChange={(e) =>
                        patchProxy("port", Math.max(1, Math.min(65535, Number(e.target.value) || 1080)))
                      }
                    />
                  </div>
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">Логин (опционально)</div>
                    <div className="setting-desc">
                      Имя пользователя, если прокси требует авторизацию.
                    </div>
                  </div>
                  <input
                    type="text"
                    className="setting-text-input"
                    placeholder="Оставьте пустым, если без логина"
                    value={settings.proxy.username}
                    onChange={(e) => patchProxy("username", e.target.value)}
                  />
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">Пароль (опционально)</div>
                    <div className="setting-desc">
                      Пароль для авторизации на прокси-сервере.
                    </div>
                  </div>
                  <input
                    type="password"
                    className="setting-text-input"
                    placeholder="••••••••"
                    value={settings.proxy.password}
                    onChange={(e) => patchProxy("password", e.target.value)}
                  />
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">
                      Обходить локальные адреса (localhost / Ollama)
                    </div>
                    <div className="setting-desc">
                      Не отправлять трафик на <code>127.0.0.1</code> и <code>localhost</code> через прокси (чтобы локальная Ollama работала напрямую).
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.proxy.bypassLocal}
                    onChange={(e) => patchProxy("bypassLocal", e.target.checked)}
                  />
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">Куда применять прокси внутри IDE</div>
                    <div className="setting-desc">
                      Выберите подсистемы Velox IDE, которые должны ходить через прокси.
                    </div>
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    <label className="inline-check">
                      <input
                        type="checkbox"
                        checked={settings.proxy.scopeAi}
                        onChange={(e) => patchProxy("scopeAi", e.target.checked)}
                      />
                      <span>ИИ-агент и автодополнение (OpenAI, Anthropic, Gemini)</span>
                    </label>
                    <label className="inline-check">
                      <input
                        type="checkbox"
                        checked={settings.proxy.scopeMcp}
                        onChange={(e) => patchProxy("scopeMcp", e.target.checked)}
                      />
                      <span>MCP-серверы (HTTP / SSE)</span>
                    </label>
                    <label className="inline-check">
                      <input
                        type="checkbox"
                        checked={settings.proxy.scopeUpdater}
                        onChange={(e) => patchProxy("scopeUpdater", e.target.checked)}
                      />
                      <span>Обновления GitHub (проверка и загрузка)</span>
                    </label>
                  </div>
                </div>

                <div className="update-status-card" style={{ marginTop: 14 }}>
                  <div className="update-status-top">
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <ShieldCheck size={16} color={settings.proxy.enabled ? "var(--green)" : "var(--text-muted)"} />
                      <strong>Проверка соединения</strong>
                      <select
                        className="select-input"
                        value={proxyTestUrl}
                        onChange={(e) => setProxyTestUrl(e.target.value)}
                      >
                        <option value="https://api.openai.com/v1/models">OpenAI API</option>
                        <option value="https://api.anthropic.com/v1/messages">Anthropic Claude API</option>
                        <option value="https://generativelanguage.googleapis.com/v1beta/openai/models">Google Gemini API</option>
                        <option value="https://api.github.com">GitHub API</option>
                      </select>
                    </div>
                    <button
                      className="primary-btn"
                      disabled={proxyTesting}
                      onClick={() => void runProxyTest()}
                    >
                      <RefreshCw size={13} />
                      <span>{proxyTesting ? "Проверка..." : "Проверить прокси"}</span>
                    </button>
                  </div>
                  {proxyTestResult && (
                    <div
                      className={proxyTestResult.ok ? "setting-desc" : "update-error-text"}
                      style={{
                        color: proxyTestResult.ok ? "var(--green)" : undefined,
                        maxWidth: "none",
                      }}
                    >
                      {proxyTestResult.ok ? "✓ " : "✕ "}
                      {proxyTestResult.message} ({proxyTestResult.proxyUsed})
                    </div>
                  )}
                </div>
              </section>
            )}

          {(q || category === "github") &&
            matchesFilter("github", "git", "repo", "clone", "push", "pull", "token", "гитхаб", "репо") && (
              <GithubSettingsTab
                workspacePath={workspacePath}
                language={settings.language}
                onOpenWorkspace={onOpenWorkspace}
                onWorkspaceChanged={onWorkspaceChanged}
                onNotify={onNotify}
              />
            )}

          {webSupported &&
            (q || category === "veloxweb") &&
            matchesFilter("velox web", "code-server", "browser", "server", "браузер", "сервер") && (
              <VeloxWebSettingsTab
                language={settings.language}
                onNotify={onNotify}
              />
            )}

          {linuxSupported &&
            (q || category === "linux") &&
            matchesFilter("linux", "debian", "ubuntu", "proot", "vpn", "dns", "root", "контейнер", "линукс") && (
              <LinuxSettingsTab
                language={settings.language}
                workspacePath={workspacePath}
                onOpenWorkspace={onOpenWorkspace}
                onOpenFile={onOpenFile}
                onOpenLinuxTerminal={onOpenLinuxTerminal}
                onNotify={onNotify}
              />
            )}

          {(q || category === "lsp") &&
            matchesFilter("lsp", "language", "diagnostics", "server") && (
              <section className="settings-section">
                <div className="settings-section-head">
                  <h3>LSP &amp; Code Intelligence</h3>
                  <button
                    className="secondary-btn"
                    onClick={() => void restartLsp()}
                  >
                    <RefreshCw size={13} />
                    <span>Restart LSP Servers</span>
                  </button>
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">
                      Enable Language Servers (LSP)
                    </div>
                    <div className="setting-desc">
                      Auto-connect to installed language servers for completion, hover, diagnostics, and Go to Definition (F12).
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.lspEnabled}
                    onChange={(e) => patch("lspEnabled", e.target.checked)}
                  />
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">Show Inline Diagnostics</div>
                    <div className="setting-desc">
                      Highlight errors and warnings reported by LSP servers.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.lspShowDiagnostics}
                    onChange={(e) =>
                      patch("lspShowDiagnostics", e.target.checked)
                    }
                  />
                </div>

                <div className="lsp-servers-list">
                  {Object.entries(settings.lspServers).map(([lang, cfg]) => (
                    <div key={lang} className="lsp-server-card">
                      <div className="lsp-server-top">
                        <strong>{lang.toUpperCase()}</strong>
                        <label className="inline-check">
                          <input
                            type="checkbox"
                            checked={cfg.enabled}
                            onChange={(e) =>
                              patch("lspServers", {
                                ...settings.lspServers,
                                [lang]: { ...cfg, enabled: e.target.checked },
                              })
                            }
                          />
                          <span>Enabled</span>
                        </label>
                      </div>
                      <div className="lsp-server-fields">
                        <input
                          type="text"
                          className="setting-text-input"
                          value={cfg.command}
                          placeholder="Command"
                          onChange={(e) =>
                            patch("lspServers", {
                              ...settings.lspServers,
                              [lang]: { ...cfg, command: e.target.value },
                            })
                          }
                        />
                        <input
                          type="text"
                          className="setting-text-input"
                          value={cfg.args.join(" ")}
                          placeholder="Args (space-separated)"
                          onChange={(e) =>
                            patch("lspServers", {
                              ...settings.lspServers,
                              [lang]: {
                                ...cfg,
                                args: e.target.value
                                  .split(" ")
                                  .map((s) => s.trim())
                                  .filter(Boolean),
                              },
                            })
                          }
                        />
                      </div>
                    </div>
                  ))}
                </div>

                <div className="lsp-active-box">
                  <div className="setting-label">Running LSP Sessions</div>
                  {activeLsp.length === 0 ? (
                    <div className="setting-desc">
                      No active LSP servers yet (open a .ts, .rs, .py, .go, or .cpp file with a language server installed in PATH).
                    </div>
                  ) : (
                    activeLsp.map((s) => (
                      <div key={s.serverKey} className="lsp-active-item">
                        <span className="lsp-dot" />
                        <span>{s.serverKey}</span>
                        <code>{s.command}</code>
                      </div>
                    ))
                  )}
                </div>
              </section>
            )}

          {isDesktop &&
            (q || category === "discord") &&
            matchesFilter("discord", "rpc", "activity", "status", "дискорд", "активность") && (
              <section className="settings-section">
                <div className="settings-section-head">
                  <h3>
                    <Gamepad2 size={16} color="#5865F2" style={{ verticalAlign: "-3px", marginRight: 6 }} />
                    Discord Rich Presence (Активность в Discord)
                  </h3>
                  <button
                    type="button"
                    className="secondary-btn"
                    onClick={() => {
                      void discordRpcApi
                        .reconnect()
                        .then(() => discordRpcApi.status())
                        .then((st) => {
                          setDiscordStatus(st);
                          onNotify(
                            st.connected
                              ? `Подключено к Discord (${st.username || "OK"})`
                              : "Запрос переподключения отправлен"
                          );
                        })
                        .catch((e) => onNotify(String(e)));
                    }}
                  >
                    <RefreshCw size={13} />
                    <span>Переподключить</span>
                  </button>
                </div>

                <div
                  className="lsp-active-box"
                  style={{
                    marginBottom: 14,
                    borderColor: discordStatus?.connected
                      ? "rgba(34, 197, 94, 0.45)"
                      : discordStatus?.discordDetected
                      ? "rgba(88, 101, 242, 0.5)"
                      : undefined,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <span
                        className="exp-dot"
                        style={{
                          backgroundColor: discordStatus?.connected
                            ? "#22c55e"
                            : discordStatus?.discordDetected
                            ? "#f59e0b"
                            : "#ef4444",
                        }}
                      />
                      <strong>
                        {discordStatus?.connected
                          ? `Подключено к Discord${discordStatus.username ? ` (${discordStatus.username})` : ""}`
                          : discordStatus?.discordDetected
                          ? discordStatus.needsClientId
                            ? "Discord обнаружен — укажите Application Client ID ниже"
                            : "Discord обнаружен — ожидание подключения..."
                          : "Discord на ПК сейчас не обнаружен (запустите клиент Discord)"}
                      </strong>
                    </div>
                  </div>
                  {discordStatus?.lastError && (
                    <div style={{ color: "#fca5a5", fontSize: 12, marginTop: 6 }}>
                      Ошибка IPC: {discordStatus.lastError}
                    </div>
                  )}
                  {discordStatus?.connected && (
                    <div style={{ fontSize: 12, color: "var(--text-secondary)", marginTop: 6 }}>
                      <div>Верхняя строка: <code>{discordStatus.activeDetails}</code></div>
                      <div>Нижняя строка: <code>{discordStatus.activeState}</code></div>
                    </div>
                  )}
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">Показывать активность Velox IDE в Discord</div>
                    <div className="setting-desc">
                      Автоматически подключается к локальному Discord при запуске IDE и обновляет текущий workspace и время сессии.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.discordRpc?.enabled ?? true}
                    onChange={(e) => patchDiscord("enabled", e.target.checked)}
                  />
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">Discord Application Client ID</div>
                    <div className="setting-desc">
                      Создайте приложение с названием <b>Velox IDE</b> на{" "}
                      <a
                        href="https://discord.com/developers/applications"
                        target="_blank"
                        rel="noreferrer"
                        style={{ color: "var(--accent)" }}
                      >
                        discord.com/developers/applications
                      </a>
                      , скопируйте <b>Application ID</b> (цифры) и вставьте сюда.
                    </div>
                  </div>
                  <input
                    type="text"
                    className="setting-text-input"
                    style={{ width: 240, fontFamily: "var(--font-mono)" }}
                    placeholder="Например: 1234567890123456789"
                    value={settings.discordRpc?.clientId ?? ""}
                    onChange={(e) => patchDiscord("clientId", e.target.value.trim())}
                  />
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">Показывать номер билда (Velox IDE v...)</div>
                    <div className="setting-desc">Добавляет текущую версию IDE в строку активности.</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.discordRpc?.showBuildVersion ?? true}
                    onChange={(e) => patchDiscord("showBuildVersion", e.target.checked)}
                  />
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">Показывать открытую папку workspace</div>
                    <div className="setting-desc">Отображает название текущего проекта в профиле Discord.</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.discordRpc?.showWorkspace ?? true}
                    onChange={(e) => patchDiscord("showWorkspace", e.target.checked)}
                  />
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">Показывать прошедшее время в IDE</div>
                    <div className="setting-desc">Включает живой таймер сессии (сколько времени IDE открыта).</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.discordRpc?.showElapsedTime ?? true}
                    onChange={(e) => patchDiscord("showElapsedTime", e.target.checked)}
                  />
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">Показывать режим IDE (IDEA / PyCharm / Android)</div>
                    <div className="setting-desc">Добавляет активный профиль IDE рядом с версией билда.</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.discordRpc?.showIdeMode ?? true}
                    onChange={(e) => patchDiscord("showIdeMode", e.target.checked)}
                  />
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">Показывать имя открытого файла</div>
                    <div className="setting-desc">Дополняет строку состояния именем редактируемого файла.</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.discordRpc?.showActiveFile ?? false}
                    onChange={(e) => patchDiscord("showActiveFile", e.target.checked)}
                  />
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">Ключ иконки Art Assets (опционально)</div>
                    <div className="setting-desc">
                      Если загрузите логотип в Rich Presence → Art Assets на портале Discord, укажите его имя (по умолчанию <code>velox_logo</code>).
                    </div>
                  </div>
                  <input
                    type="text"
                    className="setting-text-input"
                    style={{ width: 180 }}
                    value={settings.discordRpc?.largeImageKey ?? "velox_logo"}
                    onChange={(e) => patchDiscord("largeImageKey", e.target.value)}
                  />
                </div>
              </section>
            )}

          {isDesktop &&
            (q || category === "experimental") &&
            matchesFilter("experiment", "canvas", "obsidian", "preset", "runtime", "auto", "экспер", "холст", "пресет") && (
              <section className="settings-section">
                <div className="settings-section-head">
                  <h3>
                    <FlaskConical size={15} color="#a855f7" style={{ verticalAlign: "-2px", marginRight: 6 }} />
                    Экспериментальные функции (только для ПК)
                  </h3>
                  <span className="exp-badge">EXPERIMENTAL · PC ONLY</span>
                </div>

                <div className="setting-desc" style={{ marginBottom: 12 }}>
                  Новые экспериментальные инструменты архитектуры, пресетов и анализа из вашего Obsidian-списка. Работают исключительно на ПК-версии (Windows / Linux).
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">Включить экспериментальные функции (Lab)</div>
                    <div className="setting-desc">
                      Активирует панель Lab на боковой панели ПК, пункты контекстного меню и авто-режим.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.experimental?.enabled ?? true}
                    onChange={(e) =>
                      patch("experimental", {
                        ...settings.experimental,
                        enabled: e.target.checked,
                      })
                    }
                  />
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">
                      Автоматическое переключение режима IDE под проект
                    </div>
                    <div className="setting-desc">
                      При открытии папки определяет стек (Minecraft/Maven/Gradle → IDEA, Python → PyCharm, Android → Android Studio) и переключает режим.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.experimental?.autoSwitchMode ?? true}
                    onChange={(e) =>
                      patch("experimental", {
                        ...settings.experimental,
                        autoSwitchMode: e.target.checked,
                      })
                    }
                  />
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">
                      Пресеты API в контекстном меню проводника
                    </div>
                    <div className="setting-desc">
                      Добавляет кнопку «Пресеты API (Эксперимент)» при клике ПКМ в пустом месте проводника (Google OAuth, HTML+CSS вход, JWT, FastAPI, Telegram Bot).
                    </div>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    {onOpenExperimental && (
                      <button
                        type="button"
                        className="secondary-btn"
                        onClick={() => onOpenExperimental("presets")}
                      >
                        Открыть пресеты
                      </button>
                    )}
                    <input
                      type="checkbox"
                      checked={settings.experimental?.showExplorerApiPresets ?? true}
                      onChange={(e) =>
                        patch("experimental", {
                          ...settings.experimental,
                          showExplorerApiPresets: e.target.checked,
                        })
                      }
                    />
                  </div>
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">
                      Цифровая модель проекта &amp; экспорт в Obsidian (.canvas)
                    </div>
                    <div className="setting-desc">
                      Строит интерактивный граф файлов, символов и связей зависимостей с экспортом в формат .canvas для Obsidian.
                    </div>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    {onOpenExperimental && (
                      <button
                        type="button"
                        className="secondary-btn"
                        onClick={() => onOpenExperimental("canvas")}
                      >
                        <Network size={13} />
                        <span>Открыть Canvas</span>
                      </button>
                    )}
                    <input
                      type="checkbox"
                      checked={settings.experimental?.enableArchitectureCanvas ?? true}
                      onChange={(e) =>
                        patch("experimental", {
                          ...settings.experimental,
                          enableArchitectureCanvas: e.target.checked,
                        })
                      }
                    />
                  </div>
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">
                      Альтернативные варианты реализации скрипта / проекта
                    </div>
                    <div className="setting-desc">
                      Показывает 3 альтернативы архитектуры или рефакторинга (Clean, Async/Performance, Modular) с применением в один клик.
                    </div>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    {onOpenExperimental && (
                      <button
                        type="button"
                        className="secondary-btn"
                        onClick={() => onOpenExperimental("alternatives")}
                      >
                        <Wand2 size={13} />
                        <span>Открыть варианты</span>
                      </button>
                    )}
                    <input
                      type="checkbox"
                      checked={settings.experimental?.enableAlternatives ?? true}
                      onChange={(e) =>
                        patch("experimental", {
                          ...settings.experimental,
                          enableAlternatives: e.target.checked,
                        })
                      }
                    />
                  </div>
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">
                      Живая карта работающего приложения (Runtime Twin)
                    </div>
                    <div className="setting-desc">
                      Интерактивная карта активных модулей, процессов ПК, потоков данных, запросов и задержек (hotspots).
                    </div>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    {onOpenExperimental && (
                      <button
                        type="button"
                        className="primary-btn"
                        onClick={() => onOpenExperimental("runtime")}
                      >
                        Открыть Runtime Map
                      </button>
                    )}
                    <input
                      type="checkbox"
                      checked={settings.experimental?.enableRuntimeTwin ?? true}
                      onChange={(e) =>
                        patch("experimental", {
                          ...settings.experimental,
                          enableRuntimeTwin: e.target.checked,
                        })
                      }
                    />
                  </div>
                </div>
              </section>
            )}

          {(q || category === "updates") &&
            matchesFilter("update", "github", "version", "release", "обновлен") && (
              <section className="settings-section">
                <div className="settings-section-head">
                  <h3>Автообновление через GitHub (kekih/velox-ide)</h3>
                  <button
                    className="secondary-btn"
                    disabled={checkingUpdate || Boolean(updateProgress)}
                    onClick={onCheckUpdates}
                  >
                    <RefreshCw size={13} />
                    <span>
                      {checkingUpdate ? "Проверка..." : "Проверить обновления"}
                    </span>
                  </button>
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">
                      Проверять обновления автоматически при запуске
                    </div>
                    <div className="setting-desc">
                      Запрашивает последний релиз в GitHub Releases (`kekih/velox-ide`) при старте IDE.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.autoCheckUpdates}
                    onChange={(e) =>
                      patch("autoCheckUpdates", e.target.checked)
                    }
                  />
                </div>

                <div className="update-status-card">
                  <div className="update-status-top">
                    <div>
                      <strong>
                        Текущая версия: v{updateInfo?.currentVersion ?? "0.4.2"}
                      </strong>
                      {updateInfo && (
                        <div className="setting-desc">
                          Последний релиз на GitHub:{" "}
                          <code>v{updateInfo.latestVersion}</code>
                          {updateInfo.channel && (
                            <> · канал <code>{updateInfo.channel}</code></>
                          )}
                        </div>
                      )}
                    </div>
                    {updateInfo?.updateAvailable &&
                      (updateInfo.downloadUrl ? (
                        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                          <button
                            className="primary-btn"
                            disabled={Boolean(updateProgress)}
                            onClick={onInstallUpdate}
                          >
                            <Download size={13} />
                            <span>
                              {updateProgress
                                ? `${Math.round(updateProgress.percent)}%`
                                : updateInfo.platform === "android"
                                ? `Установить APK v${updateInfo.latestVersion}`
                                : `Обновить до v${updateInfo.latestVersion}`}
                            </span>
                          </button>
                          {updateInfo.platform === "android" && (
                            <button
                              className="secondary-btn"
                              onClick={() => {
                                const url = updateInfo.downloadUrl || updateInfo.htmlUrl;
                                const bridge = (
                                  window as unknown as {
                                    VeloxAndroidUpdater?: { openUrl?: (u: string) => void };
                                  }
                                ).VeloxAndroidUpdater;
                                if (bridge?.openUrl) bridge.openUrl(url);
                                else window.open(url, "_blank", "noopener,noreferrer");
                              }}
                            >
                              Открыть в браузере
                            </button>
                          )}
                        </div>
                      ) : null)}
                  </div>

                  {updateProgress && (
                    <div className="update-progress-wrap">
                      <div className="update-progress-track">
                        <div
                          className="update-progress-fill"
                          style={{ width: `${updateProgress.percent}%` }}
                        />
                      </div>
                      <small>{updateProgress.stage}</small>
                    </div>
                  )}

                  {updateError && (
                    <div className="update-error-text">{updateError}</div>
                  )}

                  {updateInfo && !updateInfo.updateAvailable && !updateError && (
                    <div className="update-ok-text">
                      У вас установлена самая актуальная версия Velox IDE.
                    </div>
                  )}

                  {updateInfo?.notes && (
                    <pre className="update-notes-box">{updateInfo.notes}</pre>
                  )}
                </div>
              </section>
            )}

          {!q && category === "json" && (
            <section className="settings-section">
              <div className="settings-section-head">
                <h3>Raw settings.json</h3>
                <button className="primary-btn" onClick={applyJsonDraft}>
                  Apply &amp; Save JSON
                </button>
              </div>
              <textarea
                className="json-settings-editor"
                value={jsonDraft}
                onChange={(e) => setJsonDraft(e.target.value)}
                spellCheck={false}
              />
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
