import type { Extension } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { tags } from "@lezer/highlight";
import type { ITheme } from "@xterm/xterm";
import type { ThemeId, VeloxSettings } from "./types";

export interface ThemePalette {
  id: ThemeId;
  name: string;
  isDark: boolean;
  bgRoot: string;
  bgPanel: string;
  bgEditor: string;
  bgElevated: string;
  bgHover: string;
  bgActive: string;
  border: string;
  borderStrong: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  gutterText: string;
  activeLineBg: string;
  selectionBg: string;
  syntax: {
    keyword: string;
    string: string;
    number: string;
    comment: string;
    func: string;
    type: string;
    variable: string;
    operator: string;
    property: string;
  };
}

export const THEME_PRESETS: Record<ThemeId, ThemePalette> = {
  "velox-midnight": {
    id: "velox-midnight",
    name: "Velox Midnight",
    isDark: true,
    bgRoot: "#0b0e13",
    bgPanel: "#10141c",
    bgEditor: "#0e1116",
    bgElevated: "#161b25",
    bgHover: "#1c2330",
    bgActive: "#222b3a",
    border: "#1e2532",
    borderStrong: "#2d3748",
    textPrimary: "#e2e8f0",
    textSecondary: "#94a3b8",
    textMuted: "#64748b",
    gutterText: "#525d73",
    activeLineBg: "#151a23",
    selectionBg: "#264f78",
    syntax: {
      keyword: "#c678dd",
      string: "#98c379",
      number: "#d19a66",
      comment: "#5c6370",
      func: "#61afef",
      type: "#e5c07b",
      variable: "#e06c75",
      operator: "#56b6c2",
      property: "#d19a66",
    },
  },
  "obsidian-noir": {
    id: "obsidian-noir",
    name: "Obsidian Noir",
    isDark: true,
    bgRoot: "#050507",
    bgPanel: "#0a0a0e",
    bgEditor: "#070709",
    bgElevated: "#121218",
    bgHover: "#181820",
    bgActive: "#21212c",
    border: "#171720",
    borderStrong: "#272736",
    textPrimary: "#f1f5f9",
    textSecondary: "#a1a1aa",
    textMuted: "#52525b",
    gutterText: "#454552",
    activeLineBg: "#111117",
    selectionBg: "#273b5e",
    syntax: {
      keyword: "#f472b6",
      string: "#4ade80",
      number: "#fb923c",
      comment: "#52525b",
      func: "#38bdf8",
      type: "#facc15",
      variable: "#e2e8f0",
      operator: "#2dd4bf",
      property: "#c084fc",
    },
  },
  "nord-frost": {
    id: "nord-frost",
    name: "Nord Frost",
    isDark: true,
    bgRoot: "#242933",
    bgPanel: "#2e3440",
    bgEditor: "#292f3a",
    bgElevated: "#3b4252",
    bgHover: "#434c5e",
    bgActive: "#4c566a",
    border: "#3b4252",
    borderStrong: "#4c566a",
    textPrimary: "#eceff4",
    textSecondary: "#d8dee9",
    textMuted: "#7b88a1",
    gutterText: "#616e88",
    activeLineBg: "#323946",
    selectionBg: "#434c5e",
    syntax: {
      keyword: "#81a1c1",
      string: "#a3be8c",
      number: "#b48ead",
      comment: "#616e88",
      func: "#88c0d0",
      type: "#ebcb8b",
      variable: "#d8dee9",
      operator: "#81a1c1",
      property: "#8fbcbb",
    },
  },
  "monokai-pro": {
    id: "monokai-pro",
    name: "Monokai Pro",
    isDark: true,
    bgRoot: "#19181a",
    bgPanel: "#221f22",
    bgEditor: "#1e1c1f",
    bgElevated: "#2d2a2e",
    bgHover: "#363338",
    bgActive: "#403e41",
    border: "#2d2a2e",
    borderStrong: "#423f44",
    textPrimary: "#fcfcfa",
    textSecondary: "#c1c0c0",
    textMuted: "#727072",
    gutterText: "#5b595c",
    activeLineBg: "#29262a",
    selectionBg: "#454148",
    syntax: {
      keyword: "#ff6188",
      string: "#ffd866",
      number: "#ab9df2",
      comment: "#727072",
      func: "#a9dc76",
      type: "#78dce8",
      variable: "#fcfcfa",
      operator: "#ff6188",
      property: "#fc9867",
    },
  },
  "catppuccin-mocha": {
    id: "catppuccin-mocha",
    name: "Catppuccin Mocha",
    isDark: true,
    bgRoot: "#11111b",
    bgPanel: "#181825",
    bgEditor: "#1e1e2e",
    bgElevated: "#242437",
    bgHover: "#2a2a40",
    bgActive: "#313244",
    border: "#282839",
    borderStrong: "#45475a",
    textPrimary: "#cdd6f4",
    textSecondary: "#a6adc8",
    textMuted: "#6c7086",
    gutterText: "#585b70",
    activeLineBg: "#252538",
    selectionBg: "#3b3e57",
    syntax: {
      keyword: "#cba6f7",
      string: "#a6e3a1",
      number: "#fab387",
      comment: "#6c7086",
      func: "#89b4fa",
      type: "#f9e2af",
      variable: "#f38ba8",
      operator: "#94e2d5",
      property: "#89dceb",
    },
  },
  "velox-daylight": {
    id: "velox-daylight",
    name: "Velox Daylight",
    isDark: false,
    bgRoot: "#f1f5f9",
    bgPanel: "#f8fafc",
    bgEditor: "#ffffff",
    bgElevated: "#e2e8f0",
    bgHover: "#e9eff6",
    bgActive: "#dbeafe",
    border: "#cbd5e1",
    borderStrong: "#94a3b8",
    textPrimary: "#0f172a",
    textSecondary: "#334155",
    textMuted: "#64748b",
    gutterText: "#94a3b8",
    activeLineBg: "#f1f5f9",
    selectionBg: "#bfdbfe",
    syntax: {
      keyword: "#7c3aed",
      string: "#15803d",
      number: "#c2410c",
      comment: "#64748b",
      func: "#1d4ed8",
      type: "#b45309",
      variable: "#0f172a",
      operator: "#0284c7",
      property: "#be185d",
    },
  },
  "vscode-dark-modern": {
    id: "vscode-dark-modern",
    name: "VS Code Dark Modern",
    isDark: true,
    bgRoot: "#181818",
    bgPanel: "#181818",
    bgEditor: "#1f1f1f",
    bgElevated: "#252526",
    bgHover: "#2a2d2e",
    bgActive: "#04395e",
    border: "#2b2b2b",
    borderStrong: "#3c3c3c",
    textPrimary: "#cccccc",
    textSecondary: "#9d9d9d",
    textMuted: "#6e7681",
    gutterText: "#6e7681",
    activeLineBg: "#262626",
    selectionBg: "#264f78",
    syntax: {
      keyword: "#569cd6",
      string: "#ce9178",
      number: "#b5cea8",
      comment: "#6a9955",
      func: "#dcdcaa",
      type: "#4ec9b0",
      variable: "#9cdcfe",
      operator: "#d4d4d4",
      property: "#9cdcfe",
    },
  },
};

export function createCodeMirrorThemeExtension(settings: VeloxSettings): Extension[] {
  const palette = THEME_PRESETS[settings.theme] ?? THEME_PRESETS["velox-midnight"];
  const hasWallpaper = Boolean(settings.backgroundImage?.trim());

  const editorTheme = EditorView.theme(
    {
      "&": {
        height: "100%",
        fontSize: `${settings.editorFontSize}px`,
        backgroundColor: hasWallpaper ? "transparent" : palette.bgEditor,
        color: palette.textPrimary,
      },
      ".cm-content": {
        caretColor: settings.accentColor,
        fontFamily: settings.editorFontFamily,
        fontVariantLigatures: settings.editorFontLigatures ? "normal" : "none",
        fontFeatureSettings: settings.editorFontLigatures
          ? '"liga" 1, "calt" 1'
          : '"liga" 0, "calt" 0',
      },
      ".cm-scroller": {
        fontFamily: settings.editorFontFamily,
        fontSize: `${settings.editorFontSize}px`,
        lineHeight: String(settings.editorLineHeight),
      },
      ".cm-gutters": {
        backgroundColor: hasWallpaper ? "transparent" : palette.bgEditor,
        borderRight: `1px solid ${palette.border}`,
        color: palette.gutterText,
      },
      ".cm-activeLineGutter": {
        backgroundColor: palette.activeLineBg,
        color: palette.textPrimary,
      },
      ".cm-activeLine": {
        backgroundColor: palette.activeLineBg,
      },
      "&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection":
        {
          backgroundColor: palette.selectionBg,
        },
      ".cm-cursor, .cm-dropCursor": {
        borderLeftColor: settings.accentColor,
      },
      ".cm-tooltip": {
        backgroundColor: palette.bgPanel,
        border: `1px solid ${palette.borderStrong}`,
        color: palette.textPrimary,
        borderRadius: `${settings.uiBorderRadius}px`,
      },
      ".cm-tooltip-autocomplete ul li[aria-selected]": {
        backgroundColor: settings.accentColor,
        color: "#ffffff",
      },
    },
    { dark: palette.isDark }
  );

  const highlight = HighlightStyle.define([
    { tag: [tags.keyword, tags.modifier, tags.controlKeyword], color: palette.syntax.keyword },
    { tag: [tags.string, tags.special(tags.string)], color: palette.syntax.string },
    { tag: [tags.number, tags.bool, tags.null, tags.atom], color: palette.syntax.number },
    { tag: [tags.comment, tags.lineComment, tags.blockComment], color: palette.syntax.comment, fontStyle: "italic" },
    { tag: [tags.function(tags.variableName), tags.function(tags.propertyName)], color: palette.syntax.func },
    { tag: [tags.typeName, tags.className, tags.namespace, tags.macroName], color: palette.syntax.type },
    { tag: [tags.variableName, tags.self], color: palette.syntax.variable },
    { tag: [tags.operator, tags.punctuation, tags.bracket], color: palette.syntax.operator },
    { tag: [tags.propertyName, tags.attributeName], color: palette.syntax.property },
    { tag: tags.tagName, color: palette.syntax.keyword },
    { tag: tags.heading, color: palette.syntax.func, fontWeight: "bold" },
  ]);

  return [editorTheme, syntaxHighlighting(highlight)];
}

export function getTerminalTheme(settings: VeloxSettings): ITheme {
  if (settings.terminalTheme === "matrix") {
    return {
      background: "#050b07",
      foreground: "#7cfc98",
      cursor: "#22c55e",
      selectionBackground: "#14532d",
    };
  }
  if (settings.terminalTheme === "solarized") {
    return {
      background: "#002b36",
      foreground: "#93a1a1",
      cursor: "#268bd2",
      selectionBackground: "#073642",
    };
  }
  if (settings.terminalTheme === "midnight") {
    return {
      background: "#0b0e13",
      foreground: "#d8dee9",
      cursor: "#61afef",
      selectionBackground: "#2c3444",
    };
  }

  const palette = THEME_PRESETS[settings.theme] ?? THEME_PRESETS["velox-midnight"];
  return {
    background: palette.bgRoot,
    foreground: palette.textPrimary,
    cursor: settings.accentColor,
    selectionBackground: palette.selectionBg,
  };
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace("#", "").trim();
  if (clean.length !== 6) return hex;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if ([r, g, b].some(Number.isNaN)) return hex;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export const WALLPAPER_PRESETS: Array<{
  id: string;
  label: string;
  cssBackground: string;
}> = [
  {
    id: "",
    label: "None (Solid Theme)",
    cssBackground: "none",
  },
  {
    id: "preset:aurora",
    label: "Aurora Glow",
    cssBackground:
      "radial-gradient(circle at 18% 22%, rgba(56, 189, 248, 0.45), transparent 45%), radial-gradient(circle at 82% 28%, rgba(168, 85, 247, 0.42), transparent 50%), radial-gradient(circle at 50% 85%, rgba(16, 185, 129, 0.35), transparent 50%), linear-gradient(135deg, #060913 0%, #0f172a 50%, #090d16 100%)",
  },
  {
    id: "preset:cybergrid",
    label: "Cyber Grid",
    cssBackground:
      "linear-gradient(rgba(59, 130, 246, 0.14) 1px, transparent 1px), linear-gradient(90deg, rgba(59, 130, 246, 0.14) 1px, transparent 1px), radial-gradient(circle at 50% 30%, rgba(236, 72, 153, 0.25), transparent 60%), linear-gradient(180deg, #090b14 0%, #0d1224 100%)",
  },
  {
    id: "preset:nebula",
    label: "Nebula Sunset",
    cssBackground:
      "radial-gradient(circle at 25% 75%, rgba(249, 115, 22, 0.38), transparent 48%), radial-gradient(circle at 75% 20%, rgba(99, 102, 241, 0.45), transparent 50%), linear-gradient(145deg, #0d0a1a 0%, #1a1026 60%, #090c14 100%)",
  },
];

export const CUSTOM_CSS_PRESETS: Array<{
  id: string;
  label: string;
  description: string;
  layoutStyle?: "macos-dock" | "classic";
  css: string;
}> = [
  {
    id: "macos-dock",
    label: "macOS Sequoia Dock (Dock + Top Bar)",
    description: "Плавающий macOS док задач с увеличением иконок внизу + верхняя строка состояния (ПК).",
    layoutStyle: "macos-dock",
    css: `/* Velox macOS Sequoia Dock & Top Bar */
.status-bar.status-bar-top {
  height: 30px;
  background: rgba(14, 17, 24, 0.86);
  backdrop-filter: blur(20px) saturate(150%);
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
}

.macos-dock {
  background: rgba(19, 23, 33, 0.78);
  backdrop-filter: blur(26px) saturate(175%);
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 20px;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.14), 0 16px 40px rgba(0, 0, 0, 0.55);
}

.macos-dock-tile {
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.05);
  border: 1px solid rgba(255, 255, 255, 0.08);
}`,
  },
  {
    id: "classic-velox",
    label: "Classic Rail (Панель слева + Снизу)",
    description: "Возвращает классическую боковую панель слева и строку статуса внизу.",
    layoutStyle: "classic",
    css: `/* Classic Left Activity Bar + Bottom Status Bar */`,
  },
  {
    id: "vscode-dark-modern",
    label: "VS Code Dark Modern (1:1)",
    description: "Pixel-accurate Visual Studio Code Dark Modern chrome: #181818/#1f1f1f surfaces, flat 35px tabs, 22px status bar, 48px activity bar, zero glass/glow.",
    layoutStyle: "classic",
    css: `/* Visual Studio Code — Dark Modern (1:1 Replica) */
:root {
  --bg-root: #181818 !important;
  --bg-panel: #181818 !important;
  --bg-editor: #1f1f1f !important;
  --bg-elevated: #252526 !important;
  --bg-hover: #2a2d2e !important;
  --bg-active: #04395e !important;
  --border: #2b2b2b !important;
  --border-strong: #3c3c3c !important;
  --text-primary: #cccccc !important;
  --text-secondary: #9d9d9d !important;
  --text-muted: #6e7681 !important;
  --accent: #0078d4 !important;
  --accent-hover: #026ec1 !important;
  --ui-radius: 2px !important;
  --panel-backdrop: none !important;
  --tree-row-height: 22px !important;
  --font-ui: "Segoe UI", -apple-system, BlinkMacSystemFont, "Helvetica Neue", sans-serif !important;
  --ui-font-size: 13px !important;
}

.ide-wallpaper-layer {
  display: none !important;
}

.ide-shell,
.ide-shell.has-wallpaper {
  background: #181818 !important;
  color: #cccccc !important;
  font-family: "Segoe UI", -apple-system, BlinkMacSystemFont, sans-serif !important;
}

.sidebar,
.workspace-column,
.terminal-panel,
.status-bar,
.quick-open-modal,
.idea-toolbar {
  backdrop-filter: none !important;
}

/* Flat VS Code Scrollbars */
::-webkit-scrollbar {
  width: 10px !important;
  height: 10px !important;
}
::-webkit-scrollbar-track {
  background: transparent !important;
}
::-webkit-scrollbar-thumb {
  background: rgba(121, 121, 121, 0.38) !important;
  border-radius: 0 !important;
}
::-webkit-scrollbar-thumb:hover {
  background: rgba(121, 121, 121, 0.65) !important;
}

/* Activity Bar (48px flat VS Code rail) */
.activity-bar {
  width: 48px !important;
  padding: 0 !important;
  background: #181818 !important;
  border-left: none !important;
  border-right: 1px solid #2b2b2b !important;
}
.activity-group {
  gap: 0 !important;
  width: 100% !important;
}
.activity-btn {
  width: 48px !important;
  height: 48px !important;
  border-radius: 0 !important;
  color: #868686 !important;
  background: transparent !important;
}
.activity-btn:hover {
  color: #ffffff !important;
  background: transparent !important;
}
.activity-btn.active {
  color: #ffffff !important;
  background: transparent !important;
}
.activity-btn.active::before {
  left: 0 !important;
  top: 0 !important;
  bottom: 0 !important;
  width: 2px !important;
  border-radius: 0 !important;
  background: #0078d4 !important;
}
.activity-badge {
  right: 6px !important;
  bottom: 7px !important;
  min-width: 16px !important;
  height: 16px !important;
  font-size: 9px !important;
  background: #0078d4 !important;
}

/* Sidebar & Explorer Tree */
.sidebar {
  background: #181818 !important;
  border-right: 1px solid #2b2b2b !important;
}
.sidebar-header {
  height: 35px !important;
  padding: 0 8px 0 20px !important;
  background: #181818 !important;
  border-bottom: none !important;
}
.sidebar-title {
  font-size: 11px !important;
  font-weight: 400 !important;
  text-transform: uppercase !important;
  letter-spacing: 0.04em !important;
  color: #bbbbbb !important;
}
.tree-row {
  height: 22px !important;
  font-size: 13px !important;
  border-radius: 0 !important;
}
.tree-row:hover {
  background: #2a2d2e !important;
}
.tree-row.active {
  background: #04395e !important;
  color: #ffffff !important;
  outline: 1px solid #0078d4 !important;
  outline-offset: -1px !important;
}

/* Splitters */
.resizer-vertical,
.resizer-horizontal {
  background: transparent !important;
}
.resizer-vertical:hover,
.resizer-horizontal:hover {
  background: #0078d4 !important;
}

/* Editor Tabs & Breadcrumbs */
.workspace-column,
.editor-area,
.editor-stage,
.settings-page,
.guides-page,
.diff-viewer {
  background: #1f1f1f !important;
}
.editor-tabs {
  height: 35px !important;
  background: #181818 !important;
  border-bottom: 1px solid #2b2b2b !important;
}
.editor-tab {
  height: 35px !important;
  min-width: 116px;
  padding: 0 8px 0 12px !important;
  background: #181818 !important;
  border-right: 1px solid #2b2b2b !important;
  border-radius: 0 !important;
  color: #9d9d9d !important;
  font-size: 13px !important;
}
.editor-tab:hover {
  background: #1f1f1f !important;
}
.editor-tab.active {
  background: #1f1f1f !important;
  color: #ffffff !important;
  box-shadow: inset 0 1px 0 #0078d4 !important;
}
.breadcrumbs-bar {
  height: 22px !important;
  padding: 0 16px !important;
  background: #1f1f1f !important;
  border-bottom: none !important;
  font-size: 12px !important;
  color: #a9a9a9 !important;
}

/* CodeMirror Surface & Gutters */
.codemirror-host .cm-editor {
  background: #1f1f1f !important;
}
.codemirror-host .cm-gutters {
  background: #1f1f1f !important;
  border-right: none !important;
  color: #6e7681 !important;
  padding-right: 6px !important;
}
.codemirror-host .cm-activeLineGutter {
  background: #1f1f1f !important;
  color: #cccccc !important;
}
.codemirror-host .cm-activeLine {
  background: transparent !important;
  box-shadow: inset 0 1px 0 #282828, inset 0 -1px 0 #282828 !important;
}

/* Clean VS Code Start Screen (Zero AI Hero Styling) */
.welcome-screen {
  background: #1f1f1f !important;
  align-items: flex-start !important;
  text-align: left !important;
  padding: 44px 56px !important;
  max-width: 720px;
  margin: 0 auto;
}
.ide-shell.is-mobile .welcome-screen {
  padding: 24px 18px !important;
}
.welcome-logo {
  font-size: 28px !important;
  font-weight: 400 !important;
  letter-spacing: normal !important;
  text-shadow: none !important;
  color: #cccccc !important;
}
.welcome-subtitle {
  margin: 4px 0 26px !important;
  font-size: 16px !important;
  color: #9d9d9d !important;
}
.welcome-actions {
  flex-direction: column !important;
  align-items: flex-start !important;
  justify-content: flex-start !important;
  gap: 6px !important;
  max-width: 440px !important;
}
.welcome-card {
  width: auto !important;
  padding: 4px 6px !important;
  background: transparent !important;
  border: none !important;
  border-radius: 2px !important;
  box-shadow: none !important;
  transform: none !important;
  gap: 8px !important;
}
.welcome-card svg {
  color: #3794ff !important;
  width: 16px !important;
  height: 16px !important;
}
.welcome-card div {
  flex-direction: row !important;
  align-items: baseline !important;
  gap: 10px !important;
}
.welcome-card strong {
  font-size: 13px !important;
  font-weight: 400 !important;
  color: #3794ff !important;
}
.welcome-card span {
  font-size: 12px !important;
  color: #7a7a7a !important;
}
.welcome-card:hover {
  background: transparent !important;
  transform: none !important;
  box-shadow: none !important;
}
.welcome-card:hover strong {
  text-decoration: underline !important;
  color: #4daafc !important;
}

/* Terminal & Bottom Panel */
.terminal-panel {
  background: #181818 !important;
  border-top: 1px solid #2b2b2b !important;
}
.terminal-header {
  height: 35px !important;
  background: #181818 !important;
  border-bottom: none !important;
  padding: 0 12px !important;
}
.panel-mode-tab {
  height: 35px !important;
  padding: 0 8px !important;
  border-radius: 0 !important;
  background: transparent !important;
  text-transform: uppercase !important;
  font-size: 11px !important;
  letter-spacing: 0.04em !important;
  color: #9d9d9d !important;
  border-bottom: 1px solid transparent !important;
}
.panel-mode-tab:hover {
  color: #ffffff !important;
}
.panel-mode-tab.active {
  background: transparent !important;
  color: #ffffff !important;
  border-bottom: 1px solid #0078d4 !important;
}
.terminal-tab {
  height: 24px !important;
  border-radius: 0 !important;
  background: transparent !important;
  color: #9d9d9d !important;
}
.terminal-tab.active {
  background: #2a2d2e !important;
  color: #ffffff !important;
}
.terminal-body {
  background: #181818 !important;
}

/* Status Bar (22px VS Code Bar + Blue Remote Indicator Corner) */
.status-bar {
  height: 22px !important;
  background: #181818 !important;
  border-top: 1px solid #2b2b2b !important;
  padding: 0 8px 0 0 !important;
  font-size: 12px !important;
  color: #cccccc !important;
}
.status-left,
.status-right {
  gap: 2px !important;
  height: 100% !important;
}
.status-brand {
  height: 22px !important;
  padding: 0 10px !important;
  margin-right: 4px !important;
  background: #0078d4 !important;
  color: #ffffff !important;
  font-weight: 500 !important;
  letter-spacing: normal !important;
  display: inline-flex !important;
  align-items: center !important;
  font-size: 12px !important;
}
.status-mode-pill {
  height: 22px !important;
  border-radius: 0 !important;
  border: none !important;
  background: transparent !important;
  padding: 0 8px !important;
  font-weight: 400 !important;
  font-size: 12px !important;
  color: #cccccc !important;
}
.status-mode-pill.idea {
  background: transparent !important;
  border: none !important;
  color: #cca700 !important;
}
.status-mode-pill.pycharm {
  background: transparent !important;
  border: none !important;
  color: #4ec9b0 !important;
}
.status-mode-menu {
  background: #252526 !important;
  border: 1px solid #454545 !important;
  border-radius: 4px !important;
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.55) !important;
}
.status-mode-option.active {
  background: #04395e !important;
  color: #ffffff !important;
}
.idea-run-select,
.idea-text-btn,
.idea-vcs-btn,
.idea-search-btn,
.idea-goal-btn,
.ai-chat-trigger {
  background: #252526 !important;
  border-color: #3c3c3c !important;
  border-radius: 2px !important;
  color: #cccccc !important;
}
.idea-text-btn:hover:not(:disabled),
.idea-vcs-btn:hover:not(:disabled),
.idea-search-btn:hover:not(:disabled),
.idea-goal-btn:hover:not(:disabled),
.ai-chat-trigger:hover {
  background: #2a2d2e !important;
  border-color: #0078d4 !important;
  color: #ffffff !important;
}
.status-item {
  height: 22px !important;
  padding: 0 6px !important;
  border-radius: 0 !important;
  font-size: 12px !important;
}
.status-mode-pill:hover,
.status-item.clickable:hover {
  background: rgba(255, 255, 255, 0.12) !important;
  color: #ffffff !important;
}
.status-update-pill {
  border-radius: 2px !important;
  height: 18px !important;
  font-size: 11px !important;
}

/* Native-style Controls, Settings & Command Palette */
.primary-btn {
  background: #0078d4 !important;
  border: 1px solid #0078d4 !important;
  border-radius: 2px !important;
  font-size: 13px !important;
  font-weight: 400 !important;
  padding: 5px 12px !important;
}
.primary-btn:hover:not(:disabled) {
  background: #026ec1 !important;
  filter: none !important;
}
.secondary-btn {
  background: #313131 !important;
  border: 1px solid #3c3c3c !important;
  border-radius: 2px !important;
  color: #cccccc !important;
  font-size: 13px !important;
  padding: 4px 12px !important;
}
.secondary-btn:hover:not(:disabled) {
  background: #3c3c3c !important;
}
.select-input,
.setting-text-input,
.setting-number-input,
.json-settings-editor,
.quick-open-input {
  background: #313131 !important;
  border: 1px solid #3c3c3c !important;
  border-radius: 2px !important;
  color: #cccccc !important;
}
.select-input:focus,
.setting-text-input:focus,
.setting-number-input:focus,
.json-settings-editor:focus {
  border-color: #0078d4 !important;
}
.settings-nav-item {
  border-radius: 0 !important;
  padding: 6px 12px !important;
  font-size: 13px !important;
}
.settings-nav-item.active {
  background: #04395e !important;
  color: #ffffff !important;
  box-shadow: inset 2px 0 0 #0078d4 !important;
}
.css-preset-card,
.theme-card,
.wallpaper-card,
.css-cheatsheet {
  border-radius: 2px !important;
  background: #252526 !important;
  border-color: #313131 !important;
  box-shadow: none !important;
}
.theme-card.selected {
  border-color: #0078d4 !important;
  box-shadow: none !important;
}
.quick-open-modal {
  background: #252526 !important;
  border: 1px solid #454545 !important;
  border-radius: 4px !important;
  box-shadow: 0 8px 28px rgba(0, 0, 0, 0.55) !important;
}
.quick-open-item.selected,
.quick-open-item:hover {
  background: #04395e !important;
  color: #ffffff !important;
  border-radius: 2px !important;
}`,
  },
  {
    id: "cyberpunk",
    label: "Cyberpunk Neon",
    description: "Glowing cyan/magenta borders, angled tabs, neon active rails.",
    css: `/* Velox Cyberpunk Neon Overhaul */
.activity-bar, .sidebar, .status-bar {
  border-color: rgba(0, 240, 255, 0.28) !important;
}
.editor-tab.active {
  box-shadow: inset 0 2px 0 #00f0ff, 0 0 14px rgba(0, 240, 255, 0.22);
  color: #00f0ff;
}
.activity-btn.active {
  color: #00f0ff;
  box-shadow: 0 0 12px rgba(0, 240, 255, 0.28);
}
.primary-btn {
  background: linear-gradient(135deg, #00f0ff, #ff007f);
  color: #05070c;
  font-weight: 700;
}
.welcome-logo {
  background: linear-gradient(90deg, #00f0ff, #ff007f);
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
}`,
  },
  {
    id: "islands",
    label: "Floating Zen Islands",
    description: "Modern spaced cards with rounded floating sidebar, editor, and terminal.",
    css: `/* Velox Floating Island Layout */
.ide-main {
  gap: 8px;
  padding: 8px;
}
.activity-bar, .sidebar, .workspace-column, .terminal-panel {
  border: 1px solid var(--border-strong) !important;
  border-radius: 12px !important;
  overflow: hidden;
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.28);
}
.resizer-vertical, .resizer-horizontal {
  background: transparent !important;
}
.editor-tab {
  border-radius: 8px 8px 0 0;
  margin-top: 4px;
}`,
  },
  {
    id: "retro-crt",
    label: "Retro CRT Terminal",
    description: "Sharp 0px corners, phosphor green tint, terminal-first aesthetic.",
    css: `/* Retro CRT Hacker Theme */
* {
  border-radius: 0px !important;
  font-family: var(--font-mono) !important;
}
.ide-shell {
  color: #7cfc98;
}
.editor-tab.active, .activity-btn.active::before {
  box-shadow: inset 0 2px 0 #22c55e;
}
.status-bar {
  background: #061209 !important;
  border-top: 1px solid #22c55e !important;
}`,
  },
  {
    id: "frosted",
    label: "Frosted Glass",
    description: "Soft pill tabs, extra smooth blur, subtle translucent borders.",
    css: `/* Frosted Glassmorphism */
.editor-tabs {
  padding: 4px 6px;
  gap: 6px;
  height: 40px;
}
.editor-tab {
  border: 1px solid transparent;
  border-radius: 999px !important;
  height: 28px;
}
.editor-tab.active {
  box-shadow: none;
  border-color: var(--accent);
  background: var(--bg-active);
}`,
  },
];

export function applyThemeToDocument(settings: VeloxSettings): void {
  const palette = THEME_PRESETS[settings.theme] ?? THEME_PRESETS["velox-midnight"];
  const root = document.documentElement.style;
  const hasWallpaper = Boolean(settings.backgroundImage?.trim());
  const op = hasWallpaper
    ? Math.min(1, Math.max(0.45, settings.surfaceOpacity))
    : 1;

  root.setProperty(
    "--bg-root",
    hasWallpaper ? hexToRgba(palette.bgRoot, Math.min(1, op + 0.06)) : palette.bgRoot
  );
  root.setProperty(
    "--bg-panel",
    hasWallpaper ? hexToRgba(palette.bgPanel, op) : palette.bgPanel
  );
  root.setProperty(
    "--bg-editor",
    hasWallpaper ? hexToRgba(palette.bgEditor, Math.max(0.45, op - 0.04)) : palette.bgEditor
  );
  root.setProperty(
    "--bg-elevated",
    hasWallpaper ? hexToRgba(palette.bgElevated, Math.min(1, op + 0.06)) : palette.bgElevated
  );
  root.setProperty("--bg-hover", palette.bgHover);
  root.setProperty("--bg-active", palette.bgActive);
  root.setProperty("--border", palette.border);
  root.setProperty("--border-strong", palette.borderStrong);
  root.setProperty("--text-primary", palette.textPrimary);
  root.setProperty("--text-secondary", palette.textSecondary);
  root.setProperty("--text-muted", palette.textMuted);
  root.setProperty("--accent", settings.accentColor);
  root.setProperty("--accent-hover", settings.accentColor);
  root.setProperty("--ui-radius", `${settings.uiBorderRadius}px`);
  root.setProperty("--font-ui", settings.uiFontFamily);
  root.setProperty("--ui-font-size", `${settings.uiFontSize}px`);
  root.setProperty("--font-mono", settings.editorFontFamily);
  root.setProperty("--editor-font-family", settings.editorFontFamily);
  root.setProperty("--editor-font-size", `${settings.editorFontSize}px`);
  root.setProperty("--editor-line-height", String(settings.editorLineHeight));
  root.setProperty(
    "--editor-ligatures",
    settings.editorFontLigatures ? "normal" : "none"
  );
  root.setProperty(
    "--editor-font-features",
    settings.editorFontLigatures ? '"liga" 1, "calt" 1' : '"liga" 0, "calt" 0'
  );
  root.setProperty("--editor-tab-size", String(settings.editorTabSize));
  root.setProperty(
    "--panel-backdrop",
    hasWallpaper && settings.panelBlur > 0 ? `blur(${settings.panelBlur}px)` : "none"
  );

  const rowHeight =
    settings.uiDensity === "compact"
      ? "22px"
      : settings.uiDensity === "spacious"
      ? "30px"
      : "25px";
  root.setProperty("--tree-row-height", rowHeight);

  const panelPadding =
    settings.uiDensity === "compact"
      ? "6px"
      : settings.uiDensity === "spacious"
      ? "14px"
      : "10px";
  root.setProperty("--panel-padding", panelPadding);
}

export function applyCustomCssToDocument(settings: VeloxSettings): void {
  const styleId = "velox-user-custom-css";
  let el = document.getElementById(styleId) as HTMLStyleElement | null;
  if (!settings.customCssEnabled || !settings.customCss.trim()) {
    if (el) el.textContent = "";
    return;
  }
  if (!el) {
    el = document.createElement("style");
    el.id = styleId;
    document.head.appendChild(el);
  }
  el.textContent = settings.customCss;
}
