import {
  Activity,
  Blocks,
  BookOpen,
  Braces,
  Files,
  FolderOpen,
  GitBranch,
  Globe,
  Network,
  Package,
  Plug,
  Search,
  Settings,
  Smartphone,
  Sparkles,
  Terminal,
  Users,
  Wand2,
} from "lucide-react";
import type { SidebarView, UiLanguage } from "../types";
import { getStrings } from "../utils/i18n";

interface ActivityBarProps {
  activeView: SidebarView;
  sidebarOpen: boolean;
  terminalOpen: boolean;
  gitChangesCount: number;
  mcpConnectedCount: number;
  extensionsCount?: number;
  collabBadgeCount: number;
  collabActive: boolean;
  browserActive: boolean;
  settingsActive: boolean;
  guidesActive: boolean;
  ideaMode: boolean;
  pycharmMode: boolean;
  androidMode: boolean;
  aiRunning?: boolean;
  language: UiLanguage;
  experimentalDesktop?: {
    canvas?: boolean;
    alternatives?: boolean;
    runtime?: boolean;
  };
  onOpenExperimental?: (tool: "canvas" | "alternatives" | "runtime") => void;
  onSelectView: (view: SidebarView) => void;
  onToggleTerminal: () => void;
  onOpenBrowser: () => void;
  onOpenFolder: () => void;
  onOpenSettings: () => void;
  onOpenGuides: () => void;
}

export function ActivityBar({
  activeView,
  sidebarOpen,
  terminalOpen,
  gitChangesCount,
  mcpConnectedCount,
  extensionsCount = 0,
  collabBadgeCount,
  collabActive,
  browserActive,
  settingsActive,
  guidesActive,
  ideaMode,
  pycharmMode,
  androidMode,
  aiRunning,
  language,
  experimentalDesktop,
  onOpenExperimental,
  onSelectView,
  onToggleTerminal,
  onOpenBrowser,
  onOpenFolder,
  onOpenSettings,
  onOpenGuides,
}: ActivityBarProps) {
  const s = getStrings(language);
  return (
    <aside className="activity-bar" aria-label="Activity Bar">
      <div className="activity-group">
        <button
          className={`activity-btn ${sidebarOpen && activeView === "explorer" ? "active" : ""}`}
          onClick={() => onSelectView("explorer")}
          title={s.explorerTooltip}
        >
          <Files size={20} strokeWidth={1.75} />
        </button>

        <button
          className={`activity-btn ${sidebarOpen && activeView === "search" ? "active" : ""}`}
          onClick={() => onSelectView("search")}
          title={s.searchTooltip}
        >
          <Search size={20} strokeWidth={1.75} />
        </button>

        <button
          className={`activity-btn ${sidebarOpen && activeView === "git" ? "active" : ""}`}
          onClick={() => onSelectView("git")}
          title={s.gitTooltip}
        >
          <GitBranch size={20} strokeWidth={1.75} />
          {gitChangesCount > 0 && (
            <span className="activity-badge">
              {gitChangesCount > 99 ? "99+" : gitChangesCount}
            </span>
          )}
        </button>

        <button
          className={`activity-btn ${sidebarOpen && activeView === "outline" ? "active" : ""}`}
          onClick={() => onSelectView("outline")}
          title={ideaMode ? "Структура (Alt+7)" : s.outlineTooltip}
        >
          <Braces size={20} strokeWidth={1.75} />
        </button>

        {ideaMode && (
          <button
            className={`activity-btn ${sidebarOpen && activeView === "maven" ? "active" : ""}`}
            onClick={() => onSelectView("maven")}
            title={s.mavenTooltip}
          >
            <Package size={20} strokeWidth={1.75} />
          </button>
        )}

        {pycharmMode && (
          <button
            className={`activity-btn ${sidebarOpen && activeView === "python" ? "active" : ""}`}
            onClick={() => onSelectView("python")}
            title={s.pythonTooltip}
          >
            <Package size={20} strokeWidth={1.75} />
          </button>
        )}

        {androidMode && (
          <button
            className={`activity-btn ${sidebarOpen && activeView === "android" ? "active" : ""}`}
            onClick={() => onSelectView("android")}
            title={s.androidTooltip}
          >
            <Smartphone size={20} strokeWidth={1.75} color="#3ddc84" />
          </button>
        )}

        <button
          className={`activity-btn ${sidebarOpen && activeView === "ai" ? "active" : ""}`}
          onClick={() => onSelectView("ai")}
          title={s.aiTooltip}
        >
          <Sparkles size={20} strokeWidth={1.75} color={aiRunning ? "var(--accent)" : undefined} />
          {aiRunning && <span className="activity-running-dot" />}
        </button>

        <button
          className={`activity-btn ${sidebarOpen && activeView === "mcp" ? "active" : ""}`}
          onClick={() => onSelectView("mcp")}
          title={s.mcpTooltip}
        >
          <Plug size={20} strokeWidth={1.75} />
          {mcpConnectedCount > 0 && (
            <span className="activity-badge">{mcpConnectedCount}</span>
          )}
        </button>

        <button
          className={`activity-btn ${sidebarOpen && activeView === "collab" ? "active" : ""}`}
          onClick={() => onSelectView("collab")}
          title={s.collabTooltip}
        >
          <Users size={20} strokeWidth={1.75} color={collabActive ? "var(--green)" : undefined} />
          {collabBadgeCount > 0 && (
            <span className="activity-badge">{collabBadgeCount}</span>
          )}
        </button>

        <button
          className={`activity-btn ${sidebarOpen && activeView === "extensions" ? "active" : ""}`}
          onClick={() => onSelectView("extensions")}
          title={language === "ru" ? "Расширения (VS Code / SDK)" : "Extensions (VS Code / SDK)"}
        >
          <Blocks size={20} strokeWidth={1.75} />
          {extensionsCount > 0 && (
            <span className="activity-badge">{extensionsCount}</span>
          )}
        </button>
      </div>

      <div className="activity-group">
        {experimentalDesktop?.canvas && onOpenExperimental && (
          <button
            className="activity-btn"
            onClick={() => onOpenExperimental("canvas")}
            title={
              language === "ru"
                ? "🧪 Цифровая модель проекта (Obsidian Canvas · Эксперимент)"
                : "🧪 Project Digital Model & Canvas (Experimental)"
            }
          >
            <Network size={19} strokeWidth={1.75} color="#a855f7" />
          </button>
        )}
        {experimentalDesktop?.alternatives && onOpenExperimental && (
          <button
            className="activity-btn"
            onClick={() => onOpenExperimental("alternatives")}
            title={
              language === "ru"
                ? "🧪 Альтернативные варианты реализации (Эксперимент)"
                : "🧪 Alternative Implementations (Experimental)"
            }
          >
            <Wand2 size={19} strokeWidth={1.75} color="#a855f7" />
          </button>
        )}
        {experimentalDesktop?.runtime && onOpenExperimental && (
          <button
            className="activity-btn"
            onClick={() => onOpenExperimental("runtime")}
            title={
              language === "ru"
                ? "🧪 Карта работающего приложения (Runtime Twin · Эксперимент)"
                : "🧪 Live Application Runtime Map (Experimental)"
            }
          >
            <Activity size={19} strokeWidth={1.75} color="#38bdf8" />
          </button>
        )}

        <button
          className={`activity-btn ${browserActive ? "active" : ""}`}
          onClick={onOpenBrowser}
          title={s.browserTooltip}
        >
          <Globe size={20} strokeWidth={1.75} />
        </button>

        <button
          className={`activity-btn ${terminalOpen ? "active" : ""}`}
          onClick={onToggleTerminal}
          title={s.terminalTooltip}
        >
          <Terminal size={20} strokeWidth={1.75} />
        </button>

        <button
          className="activity-btn"
          onClick={onOpenFolder}
          title={s.openFolderTooltip}
        >
          <FolderOpen size={20} strokeWidth={1.75} />
        </button>

        <button
          className={`activity-btn ${guidesActive ? "active" : ""}`}
          onClick={onOpenGuides}
          title={s.guidesTooltip}
        >
          <BookOpen size={20} strokeWidth={1.75} />
        </button>

        <button
          className={`activity-btn ${settingsActive ? "active" : ""}`}
          onClick={onOpenSettings}
          title={s.settingsTooltip}
        >
          <Settings size={20} strokeWidth={1.75} />
        </button>
      </div>
    </aside>
  );
}
