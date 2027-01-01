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
  variant?: "sidebar" | "dock";
  perfLite?: boolean;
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

interface DockItemSpec {
  id: string;
  group: "main" | "lab" | "sys";
  label: string;
  icon: React.ReactNode;
  active?: boolean;
  runningDot?: boolean;
  badge?: number;
  accentTint?: string;
  onClick: (e: React.MouseEvent<HTMLButtonElement>) => void;
}

export function ActivityBar({
  variant = "sidebar",
  perfLite = false,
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
  const dockItemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const dockCentersRef = useRef<number[]>([]);
  const rafRef = useRef<number | null>(null);
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [popPos, setPopPos] = useState<{ left: number; top?: number; bottom?: number }>({
    left: 54,
    top: 80,
  });

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
      }
    };
  }, []);

  const measureDockCenters = () => {
    dockCentersRef.current = dockItemRefs.current.map((el) => {
      if (!el) return -1;
      const r = el.getBoundingClientRect();
      return r.left + r.width / 2;
    });
  };

  const applyDockWave = (pointerX: number | null) => {
    const items = dockItemRefs.current;
    const centers = dockCentersRef.current;
    for (let i = 0; i < items.length; i += 1) {
      const el = items[i];
      if (!el) continue;
      if (pointerX === null || perfLite) {
        el.style.transform = "";
        el.style.marginInline = "";
        continue;
      }
      const center = centers[i];
      if (center == null || center < 0) continue;
      const dist = Math.abs(pointerX - center);
      if (dist > 165) {
        el.style.transform = "translateY(0px) scale(1)";
        el.style.marginInline = "0px";
        continue;
      }
      const influence = Math.exp(-(dist * dist) / (2 * 58 * 58));
      const scale = 1 + 0.42 * influence;
      const lift = -12 * influence;
      const spread = 7 * influence;
      el.style.transform = `translateY(${lift.toFixed(2)}px) scale(${scale.toFixed(3)})`;
      el.style.marginInline = `${spread.toFixed(2)}px`;
    }
  };

  const isVisible = (id: string) => !hiddenIds.includes(id);

  const openCustomizer = (anchorX?: number, anchorY?: number) => {
    const rect = barRef.current?.getBoundingClientRect();
    if (variant === "dock") {
      const centerX = anchorX ?? (rect ? rect.left + rect.width / 2 : window.innerWidth / 2);
      const left = Math.max(12, Math.min(window.innerWidth - 260, centerX - 122));
      setPopPos({ left, bottom: 82 });
      setCustomizeOpen((v) => !v);
      return;
    }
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

  const renderCustomizerPopover = () =>
    customizeOpen && onToggleHiddenId ? (
      <div
        ref={popRef}
        className="activity-customize-popover"
        style={{
          left: `${popPos.left}px`,
          ...(popPos.bottom !== undefined
            ? { bottom: `${popPos.bottom}px`, top: "auto" }
            : { top: `${popPos.top ?? 80}px` }),
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="activity-customize-head">
          <strong>
            {variant === "dock"
              ? isRu
                ? "Значки дока (macOS Dock)"
                : "Dock Applications"
              : isRu
              ? "Кнопки боковой панели"
              : "Activity Bar Buttons"}
          </strong>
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
    ) : null;

  if (variant === "dock") {
    const dockItems: DockItemSpec[] = [];

    if (isVisible("explorer")) {
      dockItems.push({
        id: "explorer",
        group: "main",
        label: s.explorerTooltip,
        icon: <Files size={19} strokeWidth={1.7} />,
        active: sidebarOpen && activeView === "explorer",
        accentTint: "#60a5fa",
        onClick: () => onSelectView("explorer"),
      });
    }
    if (isVisible("search")) {
      dockItems.push({
        id: "search",
        group: "main",
        label: s.searchTooltip,
        icon: <Search size={19} strokeWidth={1.7} />,
        active: sidebarOpen && activeView === "search",
        accentTint: "#93c5fd",
        onClick: () => onSelectView("search"),
      });
    }
    if (isVisible("git")) {
      dockItems.push({
        id: "git",
        group: "main",
        label: s.gitTooltip,
        icon: <GitBranch size={19} strokeWidth={1.7} />,
        active: sidebarOpen && activeView === "git",
        badge: gitChangesCount,
        accentTint: "#fb923c",
        onClick: () => onSelectView("git"),
      });
    }
    if (isVisible("outline")) {
      dockItems.push({
        id: "outline",
        group: "main",
        label: ideaMode ? "Структура (Alt+7)" : s.outlineTooltip,
        icon: <Braces size={19} strokeWidth={1.7} />,
        active: sidebarOpen && activeView === "outline",
        accentTint: "#cbd5e1",
        onClick: () => onSelectView("outline"),
      });
    }
    if (ideaMode && isVisible("maven")) {
      dockItems.push({
        id: "maven",
        group: "main",
        label: s.mavenTooltip,
        icon: <Package size={19} strokeWidth={1.7} />,
        active: sidebarOpen && activeView === "maven",
        accentTint: "#fb923c",
        onClick: () => onSelectView("maven"),
      });
    }
    if (pycharmMode && isVisible("python")) {
      dockItems.push({
        id: "python",
        group: "main",
        label: s.pythonTooltip,
        icon: <Package size={19} strokeWidth={1.7} />,
        active: sidebarOpen && activeView === "python",
        accentTint: "#4ade80",
        onClick: () => onSelectView("python"),
      });
    }
    if (androidMode && isVisible("android")) {
      dockItems.push({
        id: "android",
        group: "main",
        label: s.androidTooltip,
        icon: <Smartphone size={19} strokeWidth={1.7} color="#3ddc84" />,
        active: sidebarOpen && activeView === "android",
        accentTint: "#3ddc84",
        onClick: () => onSelectView("android"),
      });
    }
    if (isVisible("ai")) {
      dockItems.push({
        id: "ai",
        group: "main",
        label: s.aiTooltip,
        icon: <Sparkles size={19} strokeWidth={1.7} />,
        active: sidebarOpen && activeView === "ai",
        runningDot: Boolean(aiRunning),
        accentTint: "#818cf8",
        onClick: () => onSelectView("ai"),
      });
    }
    if (isVisible("mcp")) {
      dockItems.push({
        id: "mcp",
        group: "main",
        label: s.mcpTooltip,
        icon: <Plug size={19} strokeWidth={1.7} />,
        active: sidebarOpen && activeView === "mcp",
        badge: mcpConnectedCount,
        accentTint: "#38bdf8",
        onClick: () => onSelectView("mcp"),
      });
    }
    if (isVisible("collab")) {
      dockItems.push({
        id: "collab",
        group: "main",
        label: s.collabTooltip,
        icon: <Users size={19} strokeWidth={1.7} color={collabActive ? "#4ade80" : undefined} />,
        active: sidebarOpen && activeView === "collab",
        runningDot: collabActive,
        badge: collabBadgeCount,
        accentTint: "#4ade80",
        onClick: () => onSelectView("collab"),
      });
    }
    if (isVisible("extensions")) {
      dockItems.push({
        id: "extensions",
        group: "main",
        label: isRu ? "Расширения (VS Code / SDK)" : "Extensions (VS Code / SDK)",
        icon: <Blocks size={19} strokeWidth={1.7} />,
        active: sidebarOpen && activeView === "extensions",
        badge: extensionsCount,
        accentTint: "#60a5fa",
        onClick: () => onSelectView("extensions"),
      });
    }

    if (experimentalDesktop?.canvas && onOpenExperimental && isVisible("exp-canvas")) {
      dockItems.push({
        id: "exp-canvas",
        group: "lab",
        label: isRu ? "Цифровая модель проекта (Canvas)" : "Project Digital Model (Canvas)",
        icon: <Network size={18} strokeWidth={1.7} color="#a855f7" />,
        accentTint: "#a855f7",
        onClick: () => onOpenExperimental("canvas"),
      });
    }
    if (experimentalDesktop?.alternatives && onOpenExperimental && isVisible("exp-alternatives")) {
      dockItems.push({
        id: "exp-alternatives",
        group: "lab",
        label: isRu ? "Альтернативные варианты" : "Alternative Implementations",
        icon: <Wand2 size={18} strokeWidth={1.7} color="#a855f7" />,
        accentTint: "#a855f7",
        onClick: () => onOpenExperimental("alternatives"),
      });
    }
    if (experimentalDesktop?.runtime && onOpenExperimental && isVisible("exp-runtime")) {
      dockItems.push({
        id: "exp-runtime",
        group: "lab",
        label: isRu ? "Карта работающего приложения (Runtime)" : "Live Runtime Map",
        icon: <Activity size={18} strokeWidth={1.7} color="#38bdf8" />,
        accentTint: "#38bdf8",
        onClick: () => onOpenExperimental("runtime"),
      });
    }

    if (isVisible("browser")) {
      dockItems.push({
        id: "browser",
        group: "sys",
        label: s.browserTooltip,
        icon: <Globe size={19} strokeWidth={1.7} />,
        active: browserActive,
        accentTint: "#38bdf8",
        onClick: () => onOpenBrowser(),
      });
    }
    if (isVisible("terminal")) {
      dockItems.push({
        id: "terminal",
        group: "sys",
        label: s.terminalTooltip,
        icon: <Terminal size={19} strokeWidth={1.7} />,
        active: terminalOpen,
        accentTint: "#4ade80",
        onClick: () => onToggleTerminal(),
      });
    }
    if (isVisible("open-folder")) {
      dockItems.push({
        id: "open-folder",
        group: "sys",
        label: s.openFolderTooltip,
        icon: <FolderOpen size={19} strokeWidth={1.7} />,
        accentTint: "#fbbf24",
        onClick: () => onOpenFolder(),
      });
    }
    if (isVisible("guides")) {
      dockItems.push({
        id: "guides",
        group: "sys",
        label: s.guidesTooltip,
        icon: <BookOpen size={19} strokeWidth={1.7} />,
        active: guidesActive,
        accentTint: "#94a3b8",
        onClick: () => onOpenGuides(),
      });
    }
    if (onToggleHiddenId) {
      dockItems.push({
        id: "customize",
        group: "sys",
        label: isRu ? "Настроить док (показать / скрыть)" : "Customize Dock",
        icon: <SlidersHorizontal size={17} strokeWidth={1.7} />,
        active: customizeOpen,
        accentTint: "#94a3b8",
        onClick: (e) => openCustomizer(e.clientX, e.clientY),
      });
    }
    dockItems.push({
      id: "settings",
      group: "sys",
      label: s.settingsTooltip,
      icon: <Settings size={19} strokeWidth={1.7} />,
      active: settingsActive,
      accentTint: "#94a3b8",
      onClick: () => onOpenSettings(),
    });

    return (
      <div className="macos-dock-stage">
        <nav
          ref={barRef}
          className="activity-bar macos-dock"
          aria-label="Dock"
          onMouseEnter={() => {
            if (!perfLite) measureDockCenters();
          }}
          onMouseMove={(e) => {
            if (perfLite) return;
            if (dockCentersRef.current.length !== dockItems.length) {
              measureDockCenters();
            }
            const nextX = e.clientX;
            if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
            rafRef.current = requestAnimationFrame(() => {
              applyDockWave(nextX);
            });
          }}
          onMouseLeave={() => {
            if (rafRef.current !== null) {
              cancelAnimationFrame(rafRef.current);
              rafRef.current = null;
            }
            applyDockWave(null);
          }}
          onContextMenu={(e) => {
            if (!onToggleHiddenId) return;
            e.preventDefault();
            e.stopPropagation();
            openCustomizer(e.clientX, e.clientY);
          }}
        >
          {dockItems.map((item, idx) => {
            const prev = idx > 0 ? dockItems[idx - 1] : null;
            const showDivider = Boolean(prev && prev.group !== item.group);

            return (
              <div key={item.id} className="macos-dock-slot">
                {showDivider && <span className="macos-dock-divider" aria-hidden="true" />}
                <button
                  ref={(el) => {
                    dockItemRefs.current[idx] = el;
                  }}
                  type="button"
                  data-dock-id={item.id}
                  className={`macos-dock-item ${item.active ? "active" : ""}`}
                  onClick={item.onClick}
                  aria-label={item.label}
                >
                  <span className="macos-dock-tooltip">{item.label}</span>
                  <span
                    className="macos-dock-tile"
                    data-dock-id={item.id}
                    style={
                      item.active && item.accentTint
                        ? {
                            boxShadow: `0 0 0 1.5px ${item.accentTint}aa, 0 8px 20px rgba(0, 0, 0, 0.45)`,
                          }
                        : undefined
                    }
                  >
                    {item.icon}
                  </span>
                  {item.badge != null && item.badge > 0 && (
                    <span className="activity-badge dock-badge">
                      {item.badge > 99 ? "99+" : item.badge}
                    </span>
                  )}
                  {(item.active || item.runningDot) && (
                    <span
                      className={`macos-dock-dot ${item.runningDot ? "live" : ""}`}
                      aria-hidden="true"
                    />
                  )}
                </button>
              </div>
            );
          })}
          {renderCustomizerPopover()}
        </nav>
      </div>
    );
  }

  return (
    <aside
      ref={barRef}
      className="activity-bar"
      aria-label="Activity Bar"
      onContextMenu={(e) => {
        if (!onToggleHiddenId) return;
        e.preventDefault();
        e.stopPropagation();
        openCustomizer(e.clientX, e.clientY);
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
                ? "Цифровая модель проекта (Obsidian Canvas · Эксперимент)"
                : "Project Digital Model & Canvas (Experimental)"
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
                ? "Альтернативные варианты реализации (Эксперимент)"
                : "Alternative Implementations (Experimental)"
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
                ? "Карта работающего приложения (Runtime Twin · Эксперимент)"
                : "Live Application Runtime Map (Experimental)"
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
            onClick={(e) => openCustomizer(e.clientX, e.clientY)}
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

      {renderCustomizerPopover()}
    </aside>
  );
}
