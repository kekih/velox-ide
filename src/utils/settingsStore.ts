import { settingsApi } from "../api/tauri";
import type { VeloxSettings } from "../types";

const LOCAL_STORAGE_KEY = "velox.settings.v1";

export const DEFAULT_SETTINGS: VeloxSettings = {
  ideMode: "standard",
  language: "ru",
  javaHome: "",
  pythonPath: "",
  androidSdkPath: "",

  theme: "velox-midnight",
  accentColor: "#3b82f6",
  uiDensity: "comfortable",
  uiBorderRadius: 6,
  uiFontFamily: "'Inter', 'Segoe UI', system-ui, -apple-system, sans-serif",
  uiFontSize: 13,

  backgroundImage: "",
  backgroundSize: "cover",
  backgroundBlur: 6,
  backgroundBrightness: 0.75,
  surfaceOpacity: 0.84,
  panelBlur: 12,

  customCssEnabled: false,
  customCss: "",
  pcLayoutStyle: "macos-dock",
  mobileLayoutMode: "auto",
  windowTitle: "Velox IDE",
  statusBarBrandText: "VELOX",
  performanceMode: "auto",

  sidebarPosition: "left",
  showActivityBar: true,
  activityBarHiddenIds: [],
  showStatusBar: true,
  statusBarHiddenIds: [],
  showBreadcrumbs: true,
  showTabCloseButtons: true,

  iconPack: "velox-color",
  iconSize: "medium",
  folderArrowStyle: "chevron",

  editorFontFamily: "'JetBrains Mono', monospace",
  editorFontSize: 13.5,
  editorLineHeight: 1.6,
  editorTabSize: 2,
  editorWordWrap: false,
  editorFontLigatures: true,
  editorLineNumbers: true,
  editorHighlightActiveLine: true,
  editorAutocomplete: true,
  autoSave: "off",
  autoSaveDelayMs: 1200,

  terminalShell: "auto",
  terminalFontFamily: "'JetBrains Mono', monospace",
  terminalFontSize: 13,
  terminalLineHeight: 1.35,
  terminalCursorStyle: "block",
  terminalCursorBlink: true,
  terminalScrollback: 3000,
  terminalTheme: "sync",

  lspEnabled: true,
  lspShowDiagnostics: true,
  lspServers: {
    typescript: {
      command: "typescript-language-server",
      args: ["--stdio"],
      enabled: true,
    },
    rust: {
      command: "rust-analyzer",
      args: [],
      enabled: true,
    },
    python: {
      command: "pyright-langserver",
      args: ["--stdio"],
      enabled: true,
    },
    go: {
      command: "gopls",
      args: [],
      enabled: true,
    },
    cpp: {
      command: "clangd",
      args: [],
      enabled: true,
    },
    java: {
      command: "jdtls",
      args: [],
      enabled: true,
    },
  },

  aiProvider: "openai",
  aiBaseUrl: "https://api.openai.com/v1",
  aiApiKey: "",
  aiModel: "gpt-4o-mini",
  aiReasoningEffort: "medium",
  aiFimEnabled: false,
  aiFimModel: "",
  aiFimDelayMs: 450,
  aiAutoApproveSafeTools: true,

  mcpServers: [],
  proxy: {
    enabled: false,
    protocol: "socks5h",
    host: "127.0.0.1",
    port: 10808,
    username: "",
    password: "",
    bypassLocal: true,
    scopeAi: true,
    scopeMcp: true,
    scopeUpdater: true,
  },
  autoCheckUpdates: true,
  experimental: {
    enabled: true,
    autoSwitchMode: true,
    showExplorerApiPresets: true,
    enableArchitectureCanvas: true,
    enableAlternatives: true,
    enableRuntimeTwin: true,
  },
  discordRpc: {
    enabled: true,
    clientId: "",
    largeImageKey: "velox_logo",
    showWorkspace: true,
    showBuildVersion: true,
    showElapsedTime: true,
    showActiveFile: false,
    showIdeMode: true,
  },
};

export function mergeSettings(
  partial: Partial<VeloxSettings> | null | undefined
): VeloxSettings {
  if (!partial) return { ...DEFAULT_SETTINGS };
  const rawEffort = (partial as { aiReasoningEffort?: string }).aiReasoningEffort;
  const normalizedEffort: VeloxSettings["aiReasoningEffort"] =
    rawEffort === "max"
      ? "xhigh"
      : rawEffort === "none" ||
        rawEffort === "low" ||
        rawEffort === "medium" ||
        rawEffort === "high" ||
        rawEffort === "xhigh"
      ? rawEffort
      : DEFAULT_SETTINGS.aiReasoningEffort;
  const rawProvider = (partial as { aiProvider?: string }).aiProvider;
  const normalizedProvider: VeloxSettings["aiProvider"] =
    rawProvider === "openai" || rawProvider === "anthropic" || rawProvider === "ollama"
      ? rawProvider
      : DEFAULT_SETTINGS.aiProvider;
  return {
    ...DEFAULT_SETTINGS,
    ...partial,
    aiProvider: normalizedProvider,
    aiReasoningEffort: normalizedEffort,
    lspServers: {
      ...DEFAULT_SETTINGS.lspServers,
      ...(partial.lspServers ?? {}),
    },
    proxy: {
      ...DEFAULT_SETTINGS.proxy,
      ...(partial.proxy ?? {}),
    },
    experimental: {
      ...DEFAULT_SETTINGS.experimental,
      ...(partial.experimental ?? {}),
    },
    discordRpc: {
      ...DEFAULT_SETTINGS.discordRpc,
      ...(partial.discordRpc ?? {}),
    },
    mcpServers: Array.isArray(partial.mcpServers)
      ? partial.mcpServers
      : DEFAULT_SETTINGS.mcpServers,
    activityBarHiddenIds: Array.isArray(partial.activityBarHiddenIds)
      ? partial.activityBarHiddenIds
      : DEFAULT_SETTINGS.activityBarHiddenIds,
    statusBarHiddenIds: Array.isArray(partial.statusBarHiddenIds)
      ? partial.statusBarHiddenIds
      : DEFAULT_SETTINGS.statusBarHiddenIds,
  };
}

export async function loadPersistedSettings(): Promise<VeloxSettings> {
  try {
    const fileJson = await settingsApi.loadJson();
    if (fileJson) {
      const parsed = JSON.parse(fileJson) as Partial<VeloxSettings>;
      const merged = mergeSettings(parsed);
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(merged));
      return merged;
    }
  } catch {
    // Fallback to localStorage
  }

  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (raw) {
      return mergeSettings(JSON.parse(raw) as Partial<VeloxSettings>);
    }
  } catch {
    // Ignore parse error
  }

  return { ...DEFAULT_SETTINGS };
}

export async function persistSettings(settings: VeloxSettings): Promise<void> {
  const json = JSON.stringify(settings, null, 2);
  localStorage.setItem(LOCAL_STORAGE_KEY, json);
  try {
    await settingsApi.saveJson(json);
  } catch {
    // Ignore if unavailable
  }
}
