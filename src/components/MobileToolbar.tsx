import { useEffect, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Blocks,
  BookOpen,
  Braces,
  Check,
  ChevronDown,
  Code2,
  Coffee,
  Download,
  Files,
  FolderOpen,
  FolderPlus,
  GitBranch,
  Globe,
  Languages,
  Layers,
  MoreHorizontal,
  Package,
  PanelLeft,
  Play,
  Plug,
  Redo2,
  Save,
  Search,
  Settings,
  Smartphone,
  Sparkles,
  Square,
  Terminal,
  Undo2,
  Users,
  Wand2,
  X,
} from "lucide-react";
import { fsApi } from "../api/tauri";
import type { FileEntry, IdeMode, SidebarView, UiLanguage } from "../types";
import { getStrings } from "../utils/i18n";

interface MobileModeSheetProps {
  open: boolean;
  ideMode: IdeMode;
  language: UiLanguage;
  onClose: () => void;
  onSelectMode: (mode: IdeMode) => void;
}

export function MobileModeSheet({
  open,
  ideMode,
  language,
  onClose,
  onSelectMode,
}: MobileModeSheetProps) {
  if (!open) return null;
  const isRu = language === "ru";
  const modes: Array<{
    id: IdeMode;
    title: string;
    short: string;
    desc: string;
    icon: React.ReactNode;
    tone: string;
  }> = [
    {
      id: "standard",
      title: isRu ? "Standard (VS Code)" : "Standard (VS Code)",
      short: "STD",
      desc: isRu
        ? "Универсальный редактор для JS/TS, HTML, CSS, Rust и общих проектов"
        : "General-purpose editor for web, TypeScript, Rust, and multi-lang workspaces",
      icon: <Layers size={18} />,
      tone: "standard",
    },
    {
      id: "idea",
      title: "IntelliJ IDEA (Java)",
      short: "IDEA",
      desc: isRu
        ? "Maven / Gradle, запуск main-классов, генератор кода и декомпилятор"
        : "Java toolset with Maven/Gradle builds, run configurations, and generators",
      icon: <Coffee size={18} />,
      tone: "idea",
    },
    {
      id: "pycharm",
      title: "PyCharm (Python)",
      short: "PY",
      desc: isRu
        ? "Виртуальные окружения .venv, пакеты pip, тесты pytest и Ruff"
        : "Python IDE with .venv environments, pip packages, pytest, and lint tools",
      icon: <Code2 size={18} />,
      tone: "pycharm",
    },
    {
      id: "android",
      title: "Android Studio",
      short: "AS",
      desc: isRu
        ? "Kotlin, Compose/XML превью, Gradle сборка APK и Logcat"
        : "Kotlin, Compose/XML layout preview, Gradle APK builds, and Logcat",
      icon: <Smartphone size={18} />,
      tone: "android",
    },
  ];

  return (
    <div className="mobile-sheet-backdrop" onClick={onClose}>
      <div
        className="mobile-sheet-panel"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label={isRu ? "Выбор режима IDE" : "Select IDE Mode"}
      >
        <div className="mobile-sheet-handle" />
        <div className="mobile-sheet-head">
          <div className="mobile-sheet-title-wrap">
            <strong>{isRu ? "Режим среды" : "IDE Mode"}</strong>
            <span>
              {isRu
                ? "Переключает панель инструментов и раннеры"
                : "Switches toolchains and build runners"}
            </span>
          </div>
          <button
            type="button"
            className="mobile-sheet-close"
            onClick={onClose}
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        <div className="mobile-mode-list">
          {modes.map((m) => {
            const active = ideMode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                className={`mobile-mode-card tone-${m.tone} ${active ? "active" : ""}`}
                onClick={() => {
                  onSelectMode(m.id);
                  onClose();
                }}
              >
                <div className={`mobile-mode-icon tone-${m.tone}`}>{m.icon}</div>
                <div className="mobile-mode-info">
                  <div className="mobile-mode-name-row">
                    <strong>{m.title}</strong>
                    <span className="mobile-mode-short">{m.short}</span>
                  </div>
                  <span>{m.desc}</span>
                </div>
                {active && (
                  <span className="mobile-mode-check">
                    <Check size={16} />
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

interface MobileHeaderProps {
  isTablet: boolean;
  workspacePath: string | null;
  gitBranch?: string;
  activeTitle: string | null;
  activeDirty: boolean;
  ideMode: IdeMode;
  language: UiLanguage;
  sidebarOpen: boolean;
  javaRunning: boolean;
  aiRunning?: boolean;
  linuxSupported?: boolean;
  errorCount?: number;
  warningCount?: number;
  onToggleSidebar: () => void;
  onOpenQuickOpen: () => void;
  onSave: () => void;
  onOpenAi: () => void;
  onSelectMode: (mode: IdeMode) => void;
  onOpenProjects: () => void;
  onRunJava: () => void;
  onStopRun?: () => void;
  onOpenLinuxTerminal?: () => void;
  onOpenProblems?: () => void;
}

export function MobileHeader({
  isTablet,
  workspacePath,
  gitBranch,
  activeTitle,
  activeDirty,
  ideMode,
  language,
  sidebarOpen,
  javaRunning,
  aiRunning,
  linuxSupported,
  errorCount = 0,
  warningCount = 0,
  onToggleSidebar,
  onOpenQuickOpen,
  onSave,
  onOpenAi,
  onSelectMode,
  onOpenProjects,
  onRunJava,
  onStopRun,
  onOpenLinuxTerminal,
  onOpenProblems,
}: MobileHeaderProps) {
  const s = getStrings(language);
  const isRu = language === "ru";
  const [modeSheetOpen, setModeSheetOpen] = useState(false);

  const wsName = workspacePath
    ? workspacePath.split(/[\\/]/).filter(Boolean).pop() || workspacePath
    : s.noWorkspace;

  const modeShort =
    ideMode === "idea"
      ? "IDEA"
      : ideMode === "pycharm"
      ? "PY"
      : ideMode === "android"
      ? "AS"
      : "STD";

  const modeToneClass =
    ideMode === "idea"
      ? "idea"
      : ideMode === "pycharm"
      ? "pycharm"
      : ideMode === "android"
      ? "android"
      : "";

  const ModeIcon =
    ideMode === "idea"
      ? Coffee
      : ideMode === "pycharm"
      ? Code2
      : ideMode === "android"
      ? Smartphone
      : Layers;

  return (
    <>
      <header className={`mobile-header ${isTablet ? "is-tablet" : "is-phone"}`}>
        <div className="mobile-header-left">
          {isTablet && (
            <button
              type="button"
              className={`mobile-icon-btn ${sidebarOpen ? "active" : ""}`}
              onClick={onToggleSidebar}
              aria-label={isRu ? "Боковая панель" : "Toggle Sidebar"}
            >
              <PanelLeft size={19} />
            </button>
          )}

          {isTablet && (
            <button
              type="button"
              className="tablet-ws-pill"
              onClick={onOpenProjects}
              title={s.openFolderBtn}
            >
              <FolderOpen size={15} />
              <span className="tablet-ws-name">{wsName}</span>
              {gitBranch && (
                <span className="mobile-branch-tag">
                  <GitBranch size={11} />
                  <span>{gitBranch}</span>
                </span>
              )}
            </button>
          )}

          <button
            type="button"
            className="mobile-title-pill"
            onClick={onOpenQuickOpen}
          >
            <Search size={14} />
            <span className="mobile-title-text">
              {activeTitle
                ? `${activeTitle}${activeDirty ? " •" : ""}`
                : isTablet
                ? isRu
                  ? "Быстрый поиск файла..."
                  : "Quick open file..."
                : wsName}
            </span>
            {!isTablet && gitBranch && !activeTitle && (
              <span className="mobile-branch-tag">
                <GitBranch size={10} />
                <span>{gitBranch}</span>
              </span>
            )}
          </button>
        </div>

        <div className="mobile-header-actions">
          {activeDirty && (
            <button
              type="button"
              className="mobile-action-pill accent"
              onClick={onSave}
              title={isRu ? "Сохранить" : "Save"}
            >
              <Save size={15} />
              <span>{isRu ? "Сохр." : "Save"}</span>
            </button>
          )}

          {(ideMode === "idea" || ideMode === "pycharm" || ideMode === "android") &&
            (javaRunning && onStopRun ? (
              <button
                type="button"
                className="mobile-action-pill stop"
                onClick={onStopRun}
                title={isRu ? "Остановить" : "Stop"}
              >
                <Square size={13} fill="currentColor" />
                {isTablet && <span>{isRu ? "Стоп" : "Stop"}</span>}
              </button>
            ) : (
              <button
                type="button"
                className="mobile-action-pill play"
                onClick={onRunJava}
                disabled={javaRunning}
                title={isRu ? "Запустить" : "Run"}
              >
                <Play size={14} fill="currentColor" />
                {isTablet && <span>{isRu ? "Запуск" : "Run"}</span>}
              </button>
            ))}

          {isTablet && onOpenProblems && (errorCount > 0 || warningCount > 0) && (
            <button
              type="button"
              className="mobile-action-pill"
              onClick={onOpenProblems}
              title={isRu ? "Проблемы в коде" : "Problems"}
            >
              <AlertCircle size={14} color={errorCount > 0 ? "var(--red)" : "var(--yellow)"} />
              <span>{errorCount + warningCount}</span>
            </button>
          )}

          {isTablet && linuxSupported && onOpenLinuxTerminal && (
            <button
              type="button"
              className="mobile-linux-btn"
              onClick={onOpenLinuxTerminal}
              title={
                isRu
                  ? "Терминал Linux-контейнера (Debian/Ubuntu)"
                  : "Linux Container Terminal"
              }
            >
              <Terminal size={13} />
              <span>Linux</span>
            </button>
          )}

          {isTablet && (
            <button
              type="button"
              className={`mobile-icon-btn ${aiRunning ? "ai-bg-active" : ""}`}
              onClick={onOpenAi}
              title={s.aiTitle}
            >
              <Sparkles size={17} />
              {aiRunning && <span className="mobile-ai-dot" />}
            </button>
          )}

          <button
            type="button"
            className={`mobile-mode-chip ${modeToneClass}`}
            onClick={() => setModeSheetOpen(true)}
            title={isRu ? "Сменить режим IDE" : "Switch IDE Mode"}
          >
            <ModeIcon size={13} />
            <span>{modeShort}</span>
            <ChevronDown size={11} />
          </button>

          {!isTablet && (
            <button
              type="button"
              className="mobile-icon-btn"
              onClick={onOpenProjects}
              title={s.openFolderBtn}
              aria-label={s.openFolderBtn}
            >
              <FolderOpen size={17} />
            </button>
          )}
        </div>
      </header>

      <MobileModeSheet
        open={modeSheetOpen}
        ideMode={ideMode}
        language={language}
        onClose={() => setModeSheetOpen(false)}
        onSelectMode={onSelectMode}
      />
    </>
  );
}

interface MobileBottomDockProps {
  visible: boolean;
  sidebarOpen: boolean;
  sidebarView: SidebarView;
  bottomPanelOpen: boolean;
  moreOpen: boolean;
  openTabsCount: number;
  gitChangesCount: number;
  collabBadgeCount: number;
  aiRunning?: boolean;
  hasUpdate?: boolean;
  language: UiLanguage;
  onSelectFiles: () => void;
  onSelectCode: () => void;
  onSelectAi: () => void;
  onSelectTerminal: () => void;
  onOpenMore: () => void;
}

export function MobileBottomDock({
  visible,
  sidebarOpen,
  sidebarView,
  bottomPanelOpen,
  moreOpen,
  openTabsCount,
  gitChangesCount,
  collabBadgeCount,
  aiRunning,
  hasUpdate,
  language,
  onSelectFiles,
  onSelectCode,
  onSelectAi,
  onSelectTerminal,
  onOpenMore,
}: MobileBottomDockProps) {
  if (!visible) return null;
  const isRu = language === "ru";

  const isAiTabActive = sidebarOpen && sidebarView === "ai" && !moreOpen;
  const isFilesTabActive = sidebarOpen && sidebarView !== "ai" && !moreOpen;
  const isTermTabActive = bottomPanelOpen && !sidebarOpen && !moreOpen;
  const isCodeTabActive =
    !sidebarOpen && !bottomPanelOpen && !moreOpen;

  return (
    <nav
      className="mobile-bottom-dock"
      aria-label={isRu ? "Мобильная навигация" : "Mobile Navigation"}
    >
      <button
        type="button"
        className={`mobile-dock-btn ${isFilesTabActive ? "active" : ""}`}
        onClick={onSelectFiles}
      >
        <span className="mobile-dock-icon-wrap">
          <Files size={19} strokeWidth={1.7} />
          {gitChangesCount > 0 && (
            <span className="mobile-dock-badge">
              {gitChangesCount > 99 ? "99" : gitChangesCount}
            </span>
          )}
        </span>
        <span className="mobile-dock-label">{isRu ? "Файлы" : "Files"}</span>
      </button>

      <button
        type="button"
        className={`mobile-dock-btn ${isCodeTabActive ? "active" : ""}`}
        onClick={onSelectCode}
      >
        <span className="mobile-dock-icon-wrap">
          <Code2 size={19} strokeWidth={1.7} />
          {openTabsCount > 1 && (
            <span className="mobile-dock-badge muted">{openTabsCount}</span>
          )}
        </span>
        <span className="mobile-dock-label">{isRu ? "Код" : "Code"}</span>
      </button>

      <button
        type="button"
        className={`mobile-dock-btn ${isAiTabActive ? "active" : ""}`}
        onClick={onSelectAi}
      >
        <span className="mobile-dock-icon-wrap">
          <Sparkles size={19} strokeWidth={1.7} />
          {aiRunning && <span className="mobile-dock-live-dot" />}
        </span>
        <span className="mobile-dock-label">{isRu ? "ИИ" : "AI"}</span>
      </button>

      <button
        type="button"
        className={`mobile-dock-btn ${isTermTabActive ? "active" : ""}`}
        onClick={onSelectTerminal}
      >
        <span className="mobile-dock-icon-wrap">
          <Terminal size={19} strokeWidth={1.7} />
        </span>
        <span className="mobile-dock-label">{isRu ? "Терминал" : "Console"}</span>
      </button>

      <button
        type="button"
        className={`mobile-dock-btn ${moreOpen ? "active" : ""}`}
        onClick={onOpenMore}
      >
        <span className="mobile-dock-icon-wrap">
          <MoreHorizontal size={19} strokeWidth={1.7} />
          {(hasUpdate || collabBadgeCount > 0) && (
            <span className="mobile-dock-live-dot accent" />
          )}
        </span>
        <span className="mobile-dock-label">{isRu ? "Ещё" : "More"}</span>
      </button>
    </nav>
  );
}

interface MobileDrawerHeaderProps {
  activeView: SidebarView;
  ideMode: IdeMode;
  language: UiLanguage;
  gitChangesCount: number;
  aiRunning?: boolean;
  onSelectView: (view: SidebarView) => void;
  onClose: () => void;
}

export function MobileDrawerHeader({
  activeView,
  ideMode,
  language,
  gitChangesCount,
  aiRunning,
  onSelectView,
  onClose,
}: MobileDrawerHeaderProps) {
  const isRu = language === "ru";
  const items: Array<{
    id: SidebarView;
    label: string;
    icon: React.ReactNode;
    badge?: number;
    live?: boolean;
  }> = [
    {
      id: "explorer",
      label: isRu ? "Файлы" : "Files",
      icon: <Files size={14} />,
    },
    {
      id: "search",
      label: isRu ? "Поиск" : "Search",
      icon: <Search size={14} />,
    },
    {
      id: "git",
      label: "Git",
      icon: <GitBranch size={14} />,
      badge: gitChangesCount > 0 ? gitChangesCount : undefined,
    },
    {
      id: "ai",
      label: isRu ? "ИИ" : "AI",
      icon: <Sparkles size={14} />,
      live: aiRunning,
    },
    {
      id: "outline",
      label: isRu ? "Символы" : "Outline",
      icon: <Braces size={14} />,
    },
    {
      id: "collab",
      label: "Collab",
      icon: <Users size={14} />,
    },
    {
      id: "mcp",
      label: "MCP",
      icon: <Plug size={14} />,
    },
    {
      id: "extensions",
      label: isRu ? "Плагины" : "Ext",
      icon: <Blocks size={14} />,
    },
  ];

  if (ideMode === "idea") {
    items.splice(3, 0, {
      id: "maven",
      label: "Java",
      icon: <Coffee size={14} />,
    });
  } else if (ideMode === "pycharm") {
    items.splice(3, 0, {
      id: "python",
      label: "Python",
      icon: <Package size={14} />,
    });
  } else if (ideMode === "android") {
    items.splice(3, 0, {
      id: "android",
      label: "Android",
      icon: <Smartphone size={14} />,
    });
  }

  return (
    <div className="mobile-drawer-topbar">
      <div className="mobile-drawer-tabs" role="tablist">
        {items.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={activeView === item.id}
            className={`mobile-drawer-tab ${activeView === item.id ? "active" : ""}`}
            onClick={() => onSelectView(item.id)}
          >
            {item.icon}
            <span>{item.label}</span>
            {item.badge !== undefined && (
              <span className="mobile-drawer-badge">{item.badge}</span>
            )}
            {item.live && <span className="mobile-drawer-live" />}
          </button>
        ))}
      </div>
      <button
        type="button"
        className="mobile-drawer-close"
        onClick={onClose}
        aria-label={isRu ? "Закрыть панель" : "Close Panel"}
      >
        <X size={17} />
      </button>
    </div>
  );
}

interface MobileMoreSheetProps {
  open: boolean;
  ideMode: IdeMode;
  language: UiLanguage;
  currentVersion: string;
  updateAvailableVersion?: string | null;
  cursorLine: number;
  cursorCol: number;
  languageLabel: string;
  gitBranch?: string;
  gitChangesCount: number;
  collabBadgeCount: number;
  mcpConnectedCount: number;
  extensionsCount: number;
  linuxSupported?: boolean;
  onClose: () => void;
  onSelectSidebarView: (view: SidebarView) => void;
  onSelectMode: (mode: IdeMode) => void;
  onOpenProjects: () => void;
  onOpenBrowser: () => void;
  onOpenLinuxTerminal?: () => void;
  onOpenSettings: () => void;
  onOpenUpdates: () => void;
  onOpenGuides: () => void;
  onToggleLanguage: () => void;
}

export function MobileMoreSheet({
  open,
  ideMode,
  language,
  currentVersion,
  updateAvailableVersion,
  cursorLine,
  cursorCol,
  languageLabel,
  gitBranch,
  gitChangesCount,
  collabBadgeCount,
  mcpConnectedCount,
  extensionsCount,
  linuxSupported,
  onClose,
  onSelectSidebarView,
  onSelectMode,
  onOpenProjects,
  onOpenBrowser,
  onOpenLinuxTerminal,
  onOpenSettings,
  onOpenUpdates,
  onOpenGuides,
  onToggleLanguage,
}: MobileMoreSheetProps) {
  const [modePickerOpen, setModePickerOpen] = useState(false);

  if (!open) return null;
  const isRu = language === "ru";

  const modeLabel =
    ideMode === "idea"
      ? "IDEA (Java)"
      : ideMode === "pycharm"
      ? "PyCharm"
      : ideMode === "android"
      ? "Android Studio"
      : "Standard";

  const openPanel = (view: SidebarView) => {
    onClose();
    onSelectSidebarView(view);
  };

  return (
    <>
      <div className="mobile-sheet-backdrop" onClick={onClose}>
        <div
          className="mobile-sheet-panel mobile-more-panel"
          onClick={(e) => e.stopPropagation()}
          role="dialog"
          aria-label={isRu ? "Инструменты IDE" : "IDE Tools"}
        >
          <div className="mobile-sheet-handle" />
          <div className="mobile-sheet-head">
            <div className="mobile-sheet-title-wrap">
              <strong>{isRu ? "Инструменты Velox" : "Velox Workspace"}</strong>
              <span>
                Ln {cursorLine}, Col {cursorCol} · {languageLabel}
                {gitBranch ? ` · ${gitBranch}` : ""} · v{currentVersion}
              </span>
            </div>
            <button
              type="button"
              className="mobile-sheet-close"
              onClick={onClose}
              aria-label="Close"
            >
              <X size={18} />
            </button>
          </div>

          {updateAvailableVersion && (
            <button
              type="button"
              className="mobile-more-update-card"
              onClick={() => {
                onClose();
                onOpenUpdates();
              }}
            >
              <Download size={16} />
              <div>
                <strong>
                  {isRu
                    ? `Доступна версия v${updateAvailableVersion}`
                    : `Update v${updateAvailableVersion} ready`}
                </strong>
                <span>
                  {isRu
                    ? "Нажмите для установки или просмотра изменений"
                    : "Tap to install or review release notes"}
                </span>
              </div>
            </button>
          )}

          <div className="mobile-more-grid">
            <button
              type="button"
              className="mobile-more-card"
              onClick={() => setModePickerOpen(true)}
            >
              <Layers size={18} />
              <div>
                <strong>{isRu ? "Режим IDE" : "IDE Mode"}</strong>
                <span>{modeLabel}</span>
              </div>
            </button>

            <button
              type="button"
              className="mobile-more-card"
              onClick={() => {
                onClose();
                onOpenProjects();
              }}
            >
              <FolderOpen size={18} />
              <div>
                <strong>{isRu ? "Проекты" : "Projects"}</strong>
                <span>{isRu ? "Папки и мастер" : "Folders & Wizard"}</span>
              </div>
            </button>

            <button
              type="button"
              className="mobile-more-card"
              onClick={() => openPanel("search")}
            >
              <Search size={18} />
              <div>
                <strong>{isRu ? "Поиск в коде" : "Global Search"}</strong>
                <span>{isRu ? "По всему проекту" : "Across workspace"}</span>
              </div>
            </button>

            <button
              type="button"
              className="mobile-more-card"
              onClick={() => openPanel("git")}
            >
              <GitBranch size={18} />
              <div>
                <strong>Git</strong>
                <span>
                  {gitChangesCount > 0
                    ? `${gitChangesCount} ${isRu ? "изм." : "chg"}`
                    : gitBranch || (isRu ? "Контроль версий" : "Source Control")}
                </span>
              </div>
            </button>

            {linuxSupported && onOpenLinuxTerminal && (
              <button
                type="button"
                className="mobile-more-card highlight"
                onClick={() => {
                  onClose();
                  onOpenLinuxTerminal();
                }}
              >
                <Terminal size={18} />
                <div>
                  <strong>Linux Shell</strong>
                  <span>Debian / Ubuntu</span>
                </div>
              </button>
            )}

            <button
              type="button"
              className="mobile-more-card"
              onClick={() => {
                onClose();
                onOpenBrowser();
              }}
            >
              <Globe size={18} />
              <div>
                <strong>{isRu ? "Браузер" : "Browser"}</strong>
                <span>{isRu ? "Встроенное окно" : "In-app preview"}</span>
              </div>
            </button>

            <button
              type="button"
              className="mobile-more-card"
              onClick={() => openPanel("collab")}
            >
              <Users size={18} />
              <div>
                <strong>Collab</strong>
                <span>
                  {collabBadgeCount > 0
                    ? `${collabBadgeCount} ${isRu ? "новых" : "new"}`
                    : isRu
                    ? "Совместная работа"
                    : "Live session"}
                </span>
              </div>
            </button>

            <button
              type="button"
              className="mobile-more-card"
              onClick={() => openPanel("mcp")}
            >
              <Plug size={18} />
              <div>
                <strong>MCP</strong>
                <span>
                  {mcpConnectedCount} {isRu ? "серверов" : "active"}
                </span>
              </div>
            </button>

            <button
              type="button"
              className="mobile-more-card"
              onClick={() => openPanel("extensions")}
            >
              <Blocks size={18} />
              <div>
                <strong>{isRu ? "Расширения" : "Extensions"}</strong>
                <span>
                  {extensionsCount} {isRu ? "включено" : "enabled"}
                </span>
              </div>
            </button>

            <button
              type="button"
              className="mobile-more-card"
              onClick={() => openPanel("outline")}
            >
              <Braces size={18} />
              <div>
                <strong>{isRu ? "Структура" : "Outline"}</strong>
                <span>{isRu ? "Классы и методы" : "Symbols"}</span>
              </div>
            </button>

            <button
              type="button"
              className="mobile-more-card"
              onClick={() => {
                onClose();
                onOpenGuides();
              }}
            >
              <BookOpen size={18} />
              <div>
                <strong>{isRu ? "Гайды" : "Guides"}</strong>
                <span>{isRu ? "Справка по IDE" : "Documentation"}</span>
              </div>
            </button>

            <button
              type="button"
              className="mobile-more-card"
              onClick={() => {
                onClose();
                onOpenSettings();
              }}
            >
              <Settings size={18} />
              <div>
                <strong>{isRu ? "Настройки" : "Settings"}</strong>
                <span>{isRu ? "Темы, ИИ, Linux" : "Themes, AI, Linux"}</span>
              </div>
            </button>

            <button
              type="button"
              className="mobile-more-card"
              onClick={onToggleLanguage}
            >
              <Languages size={18} />
              <div>
                <strong>{isRu ? "Язык" : "Language"}</strong>
                <span>{isRu ? "Русский (RU)" : "English (EN)"}</span>
              </div>
            </button>
          </div>
        </div>
      </div>

      <MobileModeSheet
        open={modePickerOpen}
        ideMode={ideMode}
        language={language}
        onClose={() => setModePickerOpen(false)}
        onSelectMode={(m) => {
          onSelectMode(m);
          onClose();
        }}
      />
    </>
  );
}

interface TabletNavRailProps {
  activeView: SidebarView;
  sidebarOpen: boolean;
  terminalOpen: boolean;
  gitChangesCount: number;
  mcpConnectedCount: number;
  extensionsCount: number;
  collabBadgeCount: number;
  collabActive: boolean;
  browserActive: boolean;
  settingsActive: boolean;
  guidesActive: boolean;
  ideaMode: boolean;
  pycharmMode: boolean;
  androidMode: boolean;
  aiRunning?: boolean;
  linuxSupported?: boolean;
  language: UiLanguage;
  onSelectView: (view: SidebarView) => void;
  onToggleTerminal: () => void;
  onOpenLinuxTerminal?: () => void;
  onOpenBrowser: () => void;
  onOpenFolder: () => void;
  onOpenSettings: () => void;
  onOpenGuides: () => void;
}

export function TabletNavRail({
  activeView,
  sidebarOpen,
  terminalOpen,
  gitChangesCount,
  mcpConnectedCount,
  extensionsCount,
  collabBadgeCount,
  collabActive,
  browserActive,
  settingsActive,
  guidesActive,
  ideaMode,
  pycharmMode,
  androidMode,
  aiRunning,
  linuxSupported,
  language,
  onSelectView,
  onToggleTerminal,
  onOpenLinuxTerminal,
  onOpenBrowser,
  onOpenFolder,
  onOpenSettings,
  onOpenGuides,
}: TabletNavRailProps) {
  const s = getStrings(language);
  const isRu = language === "ru";

  const isViewActive = (view: SidebarView) => sidebarOpen && activeView === view;

  return (
    <nav className="tablet-nav-rail" aria-label="Tablet Navigation">
      <div className="tablet-rail-group">
        <button
          type="button"
          className={`tablet-rail-btn ${isViewActive("explorer") ? "active" : ""}`}
          onClick={() => onSelectView("explorer")}
          title={s.explorerTitle}
        >
          <Files size={19} strokeWidth={1.7} />
        </button>
        <button
          type="button"
          className={`tablet-rail-btn ${isViewActive("search") ? "active" : ""}`}
          onClick={() => onSelectView("search")}
          title={s.searchTitle}
        >
          <Search size={19} strokeWidth={1.7} />
        </button>
        <button
          type="button"
          className={`tablet-rail-btn ${isViewActive("git") ? "active" : ""}`}
          onClick={() => onSelectView("git")}
          title={s.gitTitle}
        >
          <GitBranch size={19} strokeWidth={1.7} />
          {gitChangesCount > 0 && (
            <span className="tablet-rail-badge">
              {gitChangesCount > 99 ? "99" : gitChangesCount}
            </span>
          )}
        </button>
        <button
          type="button"
          className={`tablet-rail-btn ${isViewActive("outline") ? "active" : ""}`}
          onClick={() => onSelectView("outline")}
          title={s.outlineTitle}
        >
          <Braces size={19} strokeWidth={1.7} />
        </button>
        <button
          type="button"
          className={`tablet-rail-btn ${isViewActive("ai") ? "active" : ""}`}
          onClick={() => onSelectView("ai")}
          title={s.aiTitle}
        >
          <Sparkles size={19} strokeWidth={1.7} />
          {aiRunning && <span className="tablet-rail-live" />}
        </button>
        {ideaMode && (
          <button
            type="button"
            className={`tablet-rail-btn ${isViewActive("maven") ? "active" : ""}`}
            onClick={() => onSelectView("maven")}
            title="Java / Maven / Gradle"
          >
            <Coffee size={19} strokeWidth={1.7} color="#fb923c" />
          </button>
        )}
        {pycharmMode && (
          <button
            type="button"
            className={`tablet-rail-btn ${isViewActive("python") ? "active" : ""}`}
            onClick={() => onSelectView("python")}
            title="Python"
          >
            <Package size={19} strokeWidth={1.7} color="#eab308" />
          </button>
        )}
        {androidMode && (
          <button
            type="button"
            className={`tablet-rail-btn ${isViewActive("android") ? "active" : ""}`}
            onClick={() => onSelectView("android")}
            title="Android SDK / Gradle"
          >
            <Smartphone size={19} strokeWidth={1.7} color="#3ddc84" />
          </button>
        )}
      </div>

      <div className="tablet-rail-divider" />

      <div className="tablet-rail-group">
        <button
          type="button"
          className={`tablet-rail-btn ${isViewActive("collab") ? "active" : ""}`}
          onClick={() => onSelectView("collab")}
          title="Collab"
        >
          <Users size={19} strokeWidth={1.7} />
          {collabBadgeCount > 0 ? (
            <span className="tablet-rail-badge">
              {collabBadgeCount > 99 ? "99" : collabBadgeCount}
            </span>
          ) : collabActive ? (
            <span className="tablet-rail-live" />
          ) : null}
        </button>
        <button
          type="button"
          className={`tablet-rail-btn ${isViewActive("mcp") ? "active" : ""}`}
          onClick={() => onSelectView("mcp")}
          title={s.mcpTitle}
        >
          <Plug size={19} strokeWidth={1.7} />
          {mcpConnectedCount > 0 && (
            <span className="tablet-rail-badge">{mcpConnectedCount}</span>
          )}
        </button>
        <button
          type="button"
          className={`tablet-rail-btn ${isViewActive("extensions") ? "active" : ""}`}
          onClick={() => onSelectView("extensions")}
          title={isRu ? "Расширения" : "Extensions"}
        >
          <Blocks size={19} strokeWidth={1.7} />
          {extensionsCount > 0 && (
            <span className="tablet-rail-badge">{extensionsCount}</span>
          )}
        </button>
        <button
          type="button"
          className={`tablet-rail-btn ${browserActive ? "active" : ""}`}
          onClick={onOpenBrowser}
          title={isRu ? "Браузер" : "Browser"}
        >
          <Globe size={19} strokeWidth={1.7} />
        </button>
      </div>

      <div className="tablet-rail-spacer" />

      <div className="tablet-rail-group">
        <button
          type="button"
          className={`tablet-rail-btn ${terminalOpen ? "active" : ""}`}
          onClick={onToggleTerminal}
          title={s.terminalBtn}
        >
          <Terminal size={19} strokeWidth={1.7} />
        </button>
        {linuxSupported && onOpenLinuxTerminal && (
          <button
            type="button"
            className="tablet-rail-btn linux"
            onClick={onOpenLinuxTerminal}
            title="Linux Shell"
          >
            <span className="tablet-linux-label">LNX</span>
          </button>
        )}
        <button
          type="button"
          className="tablet-rail-btn"
          onClick={onOpenFolder}
          title={s.openFolderBtn}
        >
          <FolderOpen size={19} strokeWidth={1.7} />
        </button>
        <button
          type="button"
          className={`tablet-rail-btn ${guidesActive ? "active" : ""}`}
          onClick={onOpenGuides}
          title={s.guidesBtn}
        >
          <BookOpen size={19} strokeWidth={1.7} />
        </button>
        <button
          type="button"
          className={`tablet-rail-btn ${settingsActive ? "active" : ""}`}
          onClick={onOpenSettings}
          title={s.settingsTooltip}
        >
          <Settings size={19} strokeWidth={1.7} />
        </button>
      </div>
    </nav>
  );
}

interface MobileCodingBarProps {
  visible: boolean;
  isJava: boolean;
  onOpenGenerate: () => void;
  onFormatJava: () => void;
}

const CODING_KEYS: Array<{ label: string; kind: "tab" | "text"; value?: string }> = [
  { label: "Tab", kind: "tab" },
  { label: "{", kind: "text", value: "{" },
  { label: "}", kind: "text", value: "}" },
  { label: "(", kind: "text", value: "(" },
  { label: ")", kind: "text", value: ")" },
  { label: "[", kind: "text", value: "[" },
  { label: "]", kind: "text", value: "]" },
  { label: ";", kind: "text", value: ";" },
  { label: ".", kind: "text", value: "." },
  { label: ":", kind: "text", value: ":" },
  { label: '"', kind: "text", value: '"' },
  { label: "'", kind: "text", value: "'" },
  { label: "=", kind: "text", value: "=" },
  { label: "=>", kind: "text", value: " => " },
  { label: "->", kind: "text", value: " -> " },
  { label: "<", kind: "text", value: "<" },
  { label: ">", kind: "text", value: ">" },
  { label: "/", kind: "text", value: "/" },
];

export function MobileCodingBar({
  visible,
  isJava,
  onOpenGenerate,
  onFormatJava,
}: MobileCodingBarProps) {
  if (!visible) return null;

  const dispatchEditor = (detail: {
    kind: "text" | "undo" | "redo" | "tab" | "move_left" | "move_right";
    value?: string;
  }) => {
    window.dispatchEvent(new CustomEvent("velox-editor-insert", { detail }));
  };

  return (
    <div className="mobile-coding-bar">
      <div className="mobile-coding-group">
        <button
          type="button"
          className="mobile-key-btn"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => dispatchEditor({ kind: "undo" })}
          title="Undo"
        >
          <Undo2 size={14} />
        </button>
        <button
          type="button"
          className="mobile-key-btn"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => dispatchEditor({ kind: "redo" })}
          title="Redo"
        >
          <Redo2 size={14} />
        </button>
      </div>

      <div className="mobile-coding-sep" />

      <div className="mobile-coding-group">
        <button
          type="button"
          className="mobile-key-btn"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => dispatchEditor({ kind: "move_left" })}
          title="Cursor Left"
        >
          <ArrowLeft size={14} />
        </button>
        <button
          type="button"
          className="mobile-key-btn"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => dispatchEditor({ kind: "move_right" })}
          title="Cursor Right"
        >
          <ArrowRight size={14} />
        </button>
      </div>

      {isJava && (
        <>
          <div className="mobile-coding-sep" />
          <div className="mobile-coding-group">
            <button
              type="button"
              className="mobile-key-btn accent"
              onMouseDown={(e) => e.preventDefault()}
              onClick={onOpenGenerate}
            >
              <Wand2 size={13} />
              <span>Gen</span>
            </button>
            <button
              type="button"
              className="mobile-key-btn"
              onMouseDown={(e) => e.preventDefault()}
              onClick={onFormatJava}
            >
              <span>Fmt</span>
            </button>
          </div>
        </>
      )}

      <div className="mobile-coding-sep" />

      <div className="mobile-coding-group">
        {CODING_KEYS.map((k) => (
          <button
            key={k.label}
            type="button"
            className="mobile-key-btn"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => dispatchEditor({ kind: k.kind, value: k.value })}
          >
            {k.label}
          </button>
        ))}
      </div>
    </div>
  );
}

interface MobileProjectsModalProps {
  open: boolean;
  workspacePath?: string | null;
  language: UiLanguage;
  onClose: () => void;
  onSelectProject: (path: string) => void;
  onOpenNewJavaProject: () => void;
  onPickSystemFolder: () => void;
}

export function MobileProjectsModal({
  open,
  workspacePath,
  language,
  onClose,
  onSelectProject,
  onOpenNewJavaProject,
  onPickSystemFolder,
}: MobileProjectsModalProps) {
  const [projectsRoot, setProjectsRoot] = useState<string>("");
  const [browsePath, setBrowsePath] = useState<string>("");
  const [pathInput, setPathInput] = useState<string>("");
  const [dirs, setDirs] = useState<FileEntry[]>([]);
  const [newName, setNewName] = useState("");
  const [browseErr, setBrowseErr] = useState<string | null>(null);
  const [allFilesGranted, setAllFilesGranted] = useState(true);
  const isRu = language === "ru";

  const checkAllFilesPermission = () => {
    try {
      const bridge = (
        window as unknown as {
          VeloxAndroidUpdater?: {
            hasAllFilesAccess?: () => boolean;
          };
        }
      ).VeloxAndroidUpdater;
      if (bridge && typeof bridge.hasAllFilesAccess === "function") {
        setAllFilesGranted(Boolean(bridge.hasAllFilesAccess()));
      } else {
        setAllFilesGranted(true);
      }
    } catch {
      setAllFilesGranted(true);
    }
  };

  const loadDir = async (dir: string) => {
    setBrowseErr(null);
    setBrowsePath(dir);
    setPathInput(dir);
    try {
      const items = await fsApi.listDirectory(dir);
      setDirs(items.filter((i) => i.isDir));
    } catch (err) {
      setBrowseErr(String(err));
      setDirs([]);
    }
  };

  useEffect(() => {
    if (!open) return;
    setBrowseErr(null);
    checkAllFilesPermission();
    const onResume = () => {
      checkAllFilesPermission();
      if (browsePath) void loadDir(browsePath);
    };
    window.addEventListener("velox-app-resumed", onResume);
    void fsApi
      .getMobileProjectsRoot()
      .then((root) => {
        const cleanRoot = root.replace(/\/VeloxStarter$/, "");
        setProjectsRoot(cleanRoot);
        const start = workspacePath || root;
        void loadDir(start);
      })
      .catch(() => {
        if (workspacePath) void loadDir(workspacePath);
      });
    return () => {
      window.removeEventListener("velox-app-resumed", onResume);
    };
  }, [open, workspacePath]);

  if (!open) return null;

  const handleCreate = async () => {
    if (!newName.trim()) return;
    try {
      const target = browsePath
        ? `${browsePath.replace(/\/$/, "")}/${newName.trim()}`
        : await fsApi.createMobileProject(newName.trim());
      if (browsePath) {
        await fsApi.createDirectory(target);
      }
      setNewName("");
      onSelectProject(target);
      onClose();
    } catch (err) {
      setBrowseErr(String(err));
    }
  };

  const handleOpenCustomPath = async () => {
    const clean = pathInput.trim();
    if (!clean) return;
    try {
      const valid = await fsApi.validateDirectoryPath(clean, false);
      onSelectProject(valid);
      onClose();
    } catch (err) {
      setBrowseErr(String(err));
    }
  };

  const goParent = () => {
    if (!browsePath) return;
    const clean = browsePath.replace(/\/+$/, "");
    const idx = clean.lastIndexOf("/");
    const parent = idx > 0 ? clean.slice(0, idx) : "/";
    void loadDir(parent);
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="idea-modal" onClick={(e) => e.stopPropagation()}>
        <div className="idea-modal-header">
          <div className="idea-modal-title">
            <FolderOpen size={16} color="var(--accent)" />
            <span>
              {isRu ? "Рабочая папка и проекты" : "Workspace Folder & Projects"}
            </span>
          </div>
          <button className="icon-btn" onClick={onClose}>
            <X size={15} />
          </button>
        </div>

        <div className="idea-modal-body">
          {!allFilesGranted && (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "8px",
                padding: "8px 10px",
                borderRadius: "6px",
                border: "1px solid rgba(245, 158, 11, 0.45)",
                background: "rgba(245, 158, 11, 0.12)",
                fontSize: "12px",
              }}
            >
              <span>
                {isRu
                  ? "Разрешите доступ ко всем файлам, чтобы видеть файлы, добавленные через системный Проводник."
                  : "Grant All Files Access so files moved via Android Files app appear in workspace folders."}
              </span>
              <button
                type="button"
                className="btn-primary"
                onClick={() => {
                  const bridge = (
                    window as unknown as {
                      VeloxAndroidUpdater?: {
                        requestAllFilesAccess?: () => void;
                      };
                    }
                  ).VeloxAndroidUpdater;
                  bridge?.requestAllFilesAccess?.();
                }}
              >
                {isRu ? "Разрешить" : "Grant"}
              </button>
            </div>
          )}
          <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", marginBottom: "8px" }}>
            <button className="secondary-btn mini" onClick={goParent}>
              .. ({isRu ? "Наверх" : "Up"})
            </button>
            {projectsRoot && (
              <button
                className="secondary-btn mini"
                onClick={() => void loadDir(projectsRoot)}
              >
                {isRu ? "Проекты" : "Projects"}
              </button>
            )}
            <button
              className="secondary-btn mini"
              onClick={() => void loadDir("/")}
            >
              /
            </button>
            <button
              className="secondary-btn mini"
              onClick={() => void loadDir("/sdcard")}
            >
              /sdcard
            </button>
            {workspacePath && (
              <button
                className="secondary-btn mini"
                onClick={() => void loadDir(workspacePath)}
              >
                {isRu ? "Текущая" : "Current"}
              </button>
            )}
          </div>

          <div className="idea-inline-input" style={{ marginBottom: "8px" }}>
            <input
              type="text"
              className="setting-text-input"
              placeholder={isRu ? "Путь к рабочей папке..." : "Workspace folder path..."}
              value={pathInput}
              onChange={(e) => setPathInput(e.target.value)}
            />
            <button
              className="secondary-btn"
              onClick={() => void loadDir(pathInput.trim())}
            >
              {isRu ? "Перейти" : "Browse"}
            </button>
            <button
              className="primary-btn"
              onClick={() => void handleOpenCustomPath()}
            >
              {isRu ? "Выбрать" : "Set"}
            </button>
          </div>

          <div className="idea-inline-input">
            <input
              type="text"
              className="setting-text-input"
              placeholder={isRu ? "Создать новую папку здесь..." : "New folder name here..."}
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
            />
            <button
              className="primary-btn"
              disabled={!newName.trim()}
              onClick={() => void handleCreate()}
            >
              <FolderPlus size={14} />
              <span>{isRu ? "Создать" : "Create"}</span>
            </button>
          </div>

          {browseErr && (
            <div style={{ color: "#f87171", fontSize: "12px", marginTop: "6px" }}>
              {browseErr}
            </div>
          )}

          <div className="idea-item-list" style={{ maxHeight: "230px" }}>
            {dirs.map((p) => (
              <div
                key={p.path}
                className="quick-open-item"
                style={{ justifyContent: "space-between" }}
              >
                <button
                  type="button"
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "8px",
                    flex: 1,
                    minWidth: 0,
                    textAlign: "left",
                    color: "inherit",
                  }}
                  onClick={() => void loadDir(p.path)}
                >
                  <FolderOpen size={15} color="var(--accent)" />
                  <span className="quick-open-name">{p.name}</span>
                </button>
                <button
                  type="button"
                  className="secondary-btn mini"
                  onClick={() => {
                    onSelectProject(p.path);
                    onClose();
                  }}
                >
                  {isRu ? "Открыть" : "Select"}
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className="idea-modal-footer">
          <button
            className="primary-btn"
            disabled={!browsePath}
            onClick={() => {
              if (!browsePath) return;
              onSelectProject(browsePath);
              onClose();
            }}
          >
            {isRu ? "Сделать рабочей текущую папку" : "Use Current Folder"}
          </button>
          <button className="secondary-btn" onClick={onOpenNewJavaProject}>
            {isRu ? "Мастер Java" : "Java Wizard"}
          </button>
          <button className="secondary-btn" onClick={onPickSystemFolder}>
            {isRu ? "Системная..." : "Picker..."}
          </button>
        </div>
      </div>
    </div>
  );
}
