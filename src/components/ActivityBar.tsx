import { useEffect, useRef, useState } from "react";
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
  RotateCcw,
  Search,
  Settings,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Terminal,
  Users,
  Wand2,
  X,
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
  hiddenIds?: string[];
  onToggleHiddenId?: (id: string) => void;
  onResetHiddenIds?: () => void;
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
  hiddenIds = [],
  onToggleHiddenId,
  onResetHiddenIds,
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
  const isRu = language === "ru";
  const barRef = useRef<HTMLElement | null>(null);
  const popRef = useRef<HTMLDivElement | null>(null);
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [popPos, setPopPos] = useState<{ left: number; top: number }>({
    left: 54,
    top: 80,
  });

  const isVisible = (id: string) => !hiddenIds.includes(id);

  const openCustomizer = (anchorY?: number) => {
    const rect = barRef.current?.getBoundingClientRect();
    const isRightSide = rect ? rect.left > window.innerWidth / 2 : false;
    const left = rect
      ? isRightSide
        ? Math.max(8, rect.left - 252)
        : Math.min(window.innerWidth - 252, rect.right + 8)
      : 54;
    const rawTop = anchorY ? anchorY - 40 : 120;
    const top = Math.max(14, Math.min(window.innerHeight - 420, rawTop));
    setPopPos({ left, top });
    setCustomizeOpen((v) => !v);
  };

  useEffect(() => {
    if (!customizeOpen) return;
    const onDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (
        popRef.current &&
        !popRef.current.contains(target) &&
        barRef.current &&
        !barRef.current.contains(target)
      ) {
        setCustomizeOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setCustomizeOpen(false);
    };
    window.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [customizeOpen]);

  const customizerItems: Array<{ id: string; label: string; badge?: string }> = [
    { id: "explorer", label: isRu ? "Проводник" : "Explorer" },
    { id: "search", label: isRu ? "Поиск по файлам" : "Search" },
    { id: "git", label: "Git / Source Control" },
    { id: "outline", label: isRu ? "Структура (Outline)" : "Outline" },
    ...(ideaMode ? [{ id: "maven", label: "Maven / Gradle (IDEA)" }] : []),
    ...(pycharmMode ? [{ id: "python", label: "Python Packages (PyCharm)" }] : []),
    ...(androidMode ? [{ id: "android", label: "Android Tools" }] : []),
    { id: "ai", label: isRu ? "ИИ-Агент" : "AI Agent" },
    { id: "mcp", label: "MCP Servers" },
    { id: "collab", label: isRu ? "Коллаборация" : "Collaboration" },
    { id: "extensions", label: isRu ? "Расширения" : "Extensions" },
    ...(experimentalDesktop?.canvas
      ? [{ id: "exp-canvas", label: isRu ? "Цифровая модель (Canvas)" : "Project Canvas", badge: "LAB" }]
      : []),
    ...(experimentalDesktop?.alternatives
      ? [{ id: "exp-alternatives", label: isRu ? "Альтернативные варианты" : "Alternatives", badge: "LAB" }]
      : []),
    ...(experimentalDesktop?.runtime
      ? [{ id: "exp-runtime", label: isRu ? "Карта работы (Runtime)" : "Runtime Map", badge: "LAB" }]
      : []),
    { id: "browser", label: isRu ? "Браузер" : "Browser" },
    { id: "terminal", label: isRu ? "Терминал" : "Terminal" },
    { id: "open-folder", label: isRu ? "Открыть папку" : "Open Folder" },
    { id: "guides", label: isRu ? "Гайды / Справка" : "Guides" },
  ];

  return (
    <aside
      ref={barRef}
      className="activity-bar"
      aria-label="Activity Bar"
      onContextMenu={(e) => {
        if (!onToggleHiddenId) return;
        e.preventDefault();
        e.stopPropagation();
        openCustomizer(e.clientY);
      }}
    >
      <div className="activity-group">
        {isVisible("explorer") && (
          <button
            className={`activity-btn ${sidebarOpen && activeView === "explorer" ? "active" : ""}`}
            onClick={() => onSelectView("explorer")}
            title={s.explorerTooltip}
          >
            <Files size={20} strokeWidth={1.75} />
          </button>
        )}

        {isVisible("search") && (
          <button
            className={`activity-btn ${sidebarOpen && activeView === "search" ? "active" : ""}`}
            onClick={() => onSelectView("search")}
            title={s.searchTooltip}
          >
            <Search size={20} strokeWidth={1.75} />
          </button>
        )}

        {isVisible("git") && (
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
        )}

        {isVisible("outline") && (
          <button
            className={`activity-btn ${sidebarOpen && activeView === "outline" ? "active" : ""}`}
            onClick={() => onSelectView("outline")}
            title={ideaMode ? "Структура (Alt+7)" : s.outlineTooltip}
          >
            <Braces size={20} strokeWidth={1.75} />
          </button>
        )}

        {ideaMode && isVisible("maven") && (
          <button
            className={`activity-btn ${sidebarOpen && activeView === "maven" ? "active" : ""}`}
            onClick={() => onSelectView("maven")}
            title={s.mavenTooltip}
          >
            <Package size={20} strokeWidth={1.75} />
          </button>
        )}

        {pycharmMode && isVisible("python") && (
          <button
            className={`activity-btn ${sidebarOpen && activeView === "python" ? "active" : ""}`}
            onClick={() => onSelectView("python")}
            title={s.pythonTooltip}
          >
            <Package size={20} strokeWidth={1.75} />
          </button>
        )}

        {androidMode && isVisible("android") && (
          <button
            className={`activity-btn ${sidebarOpen && activeView === "android" ? "active" : ""}`}
            onClick={() => onSelectView("android")}
            title={s.androidTooltip}
          >
            <Smartphone size={20} strokeWidth={1.75} color="#3ddc84" />
          </button>
        )}

        {isVisible("ai") && (
          <button
            className={`activity-btn ${sidebarOpen && activeView === "ai" ? "active" : ""}`}
            onClick={() => onSelectView("ai")}
            title={s.aiTooltip}
          >
            <Sparkles size={20} strokeWidth={1.75} color={aiRunning ? "var(--accent)" : undefined} />
            {aiRunning && <span className="activity-running-dot" />}
          </button>
        )}

        {isVisible("mcp") && (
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
        )}

        {isVisible("collab") && (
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
        )}

        {isVisible("extensions") && (
          <button
            className={`activity-btn ${sidebarOpen && activeView === "extensions" ? "active" : ""}`}
            onClick={() => onSelectView("extensions")}
            title={isRu ? "Расширения (VS Code / SDK)" : "Extensions (VS Code / SDK)"}
          >
            <Blocks size={20} strokeWidth={1.75} />
            {extensionsCount > 0 && (
              <span className="activity-badge">{extensionsCount}</span>
            )}
          </button>
        )}
      </div>

      <div className="activity-group">
        {experimentalDesktop?.canvas && onOpenExperimental && isVisible("exp-canvas") && (
          <button
            className="activity-btn"
            onClick={() => onOpenExperimental("canvas")}
            title={
              isRu
                ? "🧪 Цифровая модель проекта (Obsidian Canvas · Эксперимент)"
                : "🧪 Project Digital Model & Canvas (Experimental)"
            }
          >
            <Network size={19} strokeWidth={1.75} color="#a855f7" />
          </button>
        )}
        {experimentalDesktop?.alternatives && onOpenExperimental && isVisible("exp-alternatives") && (
          <button
            className="activity-btn"
            onClick={() => onOpenExperimental("alternatives")}
            title={
              isRu
                ? "🧪 Альтернативные варианты реализации (Эксперимент)"
                : "🧪 Alternative Implementations (Experimental)"
            }
          >
            <Wand2 size={19} strokeWidth={1.75} color="#a855f7" />
          </button>
        )}
        {experimentalDesktop?.runtime && onOpenExperimental && isVisible("exp-runtime") && (
          <button
            className="activity-btn"
            onClick={() => onOpenExperimental("runtime")}
            title={
              isRu
                ? "🧪 Карта работающего приложения (Runtime Twin · Эксперимент)"
                : "🧪 Live Application Runtime Map (Experimental)"
            }
          >
            <Activity size={19} strokeWidth={1.75} color="#38bdf8" />
          </button>
        )}

        {isVisible("browser") && (
          <button
            className={`activity-btn ${browserActive ? "active" : ""}`}
            onClick={onOpenBrowser}
            title={s.browserTooltip}
          >
            <Globe size={20} strokeWidth={1.75} />
          </button>
        )}

        {isVisible("terminal") && (
          <button
            className={`activity-btn ${terminalOpen ? "active" : ""}`}
            onClick={onToggleTerminal}
            title={s.terminalTooltip}
          >
            <Terminal size={20} strokeWidth={1.75} />
          </button>
        )}

        {isVisible("open-folder") && (
          <button
            className="activity-btn"
            onClick={onOpenFolder}
            title={s.openFolderTooltip}
          >
            <FolderOpen size={20} strokeWidth={1.75} />
          </button>
        )}

        {isVisible("guides") && (
          <button
            className={`activity-btn ${guidesActive ? "active" : ""}`}
            onClick={onOpenGuides}
            title={s.guidesTooltip}
          >
            <BookOpen size={20} strokeWidth={1.75} />
          </button>
        )}

        {onToggleHiddenId && (
          <button
            className={`activity-btn ${customizeOpen ? "active" : ""}`}
            onClick={(e) => openCustomizer(e.clientY)}
            title={
              isRu
                ? "Настроить кнопки панели (показать / убрать)"
                : "Customize Activity Bar buttons"
            }
          >
            <SlidersHorizontal size={17} strokeWidth={1.75} />
          </button>
        )}

        <button
          className={`activity-btn ${settingsActive ? "active" : ""}`}
          onClick={onOpenSettings}
          title={s.settingsTooltip}
        >
          <Settings size={20} strokeWidth={1.75} />
        </button>
      </div>

      {customizeOpen && onToggleHiddenId && (
        <div
          ref={popRef}
          className="activity-customize-popover"
          style={{ left: `${popPos.left}px`, top: `${popPos.top}px` }}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="activity-customize-head">
            <strong>{isRu ? "Кнопки боковой панели" : "Activity Bar Buttons"}</strong>
            <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
              {onResetHiddenIds && hiddenIds.length > 0 && (
                <button
                  type="button"
                  className="icon-mini-btn"
                  title={isRu ? "Показать все" : "Reset All"}
                  onClick={onResetHiddenIds}
                >
                  <RotateCcw size={12} />
                </button>
              )}
              <button
                type="button"
                className="icon-mini-btn"
                onClick={() => setCustomizeOpen(false)}
              >
                <X size={13} />
              </button>
            </div>
          </div>

          <div className="activity-customize-list">
            {customizerItems.map((item) => {
              const checked = isVisible(item.id);
              return (
                <label key={item.id} className="activity-customize-row">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => onToggleHiddenId(item.id)}
                  />
                  <span>{item.label}</span>
                  {item.badge && <small className="exp-badge">{item.badge}</small>}
                </label>
              );
            })}
          </div>
        </div>
      )}
    </aside>
  );
}
