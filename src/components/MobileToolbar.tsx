import { useEffect, useState } from "react";
import {
  Code2,
  Coffee,
  FolderOpen,
  FolderPlus,
  Layers,
  Menu,
  Play,
  Redo2,
  Save,
  Search,
  Smartphone,
  Sparkles,
  Terminal,
  Undo2,
  Wand2,
  X,
} from "lucide-react";
import { fsApi } from "../api/tauri";
import type { FileEntry, IdeMode, UiLanguage } from "../types";
import { getStrings } from "../utils/i18n";

interface MobileHeaderProps {
  workspacePath: string | null;
  activeTitle: string | null;
  activeDirty: boolean;
  ideMode: IdeMode;
  language: UiLanguage;
  sidebarOpen: boolean;
  javaRunning: boolean;
  aiRunning?: boolean;
  linuxSupported?: boolean;
  onToggleSidebar: () => void;
  onOpenQuickOpen: () => void;
  onSave: () => void;
  onOpenAi: () => void;
  onSelectMode: (mode: IdeMode) => void;
  onOpenProjects: () => void;
  onRunJava: () => void;
  onToggleTerminal: () => void;
  onOpenLinuxTerminal?: () => void;
}

export function MobileHeader({
  workspacePath,
  activeTitle,
  activeDirty,
  ideMode,
  language,
  sidebarOpen,
  javaRunning,
  aiRunning,
  linuxSupported,
  onToggleSidebar,
  onOpenQuickOpen,
  onSave,
  onOpenAi,
  onSelectMode,
  onOpenProjects,
  onRunJava,
  onToggleTerminal,
  onOpenLinuxTerminal,
}: MobileHeaderProps) {
  const s = getStrings(language);
  const wsName = workspacePath
    ? workspacePath.split("/").pop() || workspacePath
    : s.noWorkspace;
  const nextMode: IdeMode =
    ideMode === "standard"
      ? "idea"
      : ideMode === "idea"
      ? "pycharm"
      : ideMode === "pycharm"
      ? "android"
      : "standard";

  return (
    <header className="mobile-header">
      <div className="mobile-header-left">
        <button
          className={`mobile-icon-btn ${sidebarOpen ? "active" : ""}`}
          onClick={onToggleSidebar}
          aria-label="Menu"
        >
          <Menu size={19} />
        </button>

        <button className="mobile-title-pill" onClick={onOpenQuickOpen}>
          <Search size={13} />
          <span className="mobile-title-text">
            {activeTitle ? `${activeTitle}${activeDirty ? " •" : ""}` : wsName}
          </span>
        </button>
      </div>

      <div className="mobile-header-actions">
        {activeDirty && (
          <button
            className="mobile-icon-btn accent"
            onClick={onSave}
            title="Save"
          >
            <Save size={17} />
          </button>
        )}

        {(ideMode === "idea" || ideMode === "pycharm" || ideMode === "android") && (
          <button
            className="mobile-icon-btn play"
            onClick={onRunJava}
            disabled={javaRunning}
            title="Run"
          >
            <Play size={16} fill="currentColor" />
          </button>
        )}

        <button
          className="mobile-icon-btn"
          onClick={onToggleTerminal}
          title={s.terminalBtn}
        >
          <Terminal size={17} />
        </button>

        {linuxSupported && onOpenLinuxTerminal && (
          <button
            className="mobile-linux-btn"
            onClick={onOpenLinuxTerminal}
            title={
              language === "ru"
                ? "Терминал Linux-контейнера (Debian/Ubuntu)"
                : "Open Linux Container Terminal"
            }
          >
            <Terminal size={13} />
            <span>Linux</span>
          </button>
        )}

        <button
          className={`mobile-icon-btn ${aiRunning ? "ai-bg-active" : ""}`}
          onClick={onOpenAi}
          title={s.aiTitle}
        >
          <Sparkles size={17} />
          {aiRunning && <span className="mobile-ai-dot" />}
        </button>

        <button
          className={`mobile-mode-chip ${
            ideMode === "idea"
              ? "idea"
              : ideMode === "pycharm"
              ? "pycharm"
              : ideMode === "android"
              ? "android"
              : ""
          }`}
          onClick={() => onSelectMode(nextMode)}
          title="Switch Mode: Standard / IDEA / PyCharm / Android Studio"
        >
          {ideMode === "idea" ? (
            <Coffee size={13} />
          ) : ideMode === "pycharm" ? (
            <Code2 size={13} />
          ) : ideMode === "android" ? (
            <Smartphone size={13} />
          ) : (
            <Layers size={13} />
          )}
          <span>
            {ideMode === "idea"
              ? "IDEA"
              : ideMode === "pycharm"
              ? "PY"
              : ideMode === "android"
              ? "AS"
              : "STD"}
          </span>
        </button>

        <button
          className="mobile-icon-btn"
          onClick={onOpenProjects}
          title={s.openFolderBtn}
        >
          <FolderOpen size={17} />
        </button>
      </div>
    </header>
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
    kind: "text" | "undo" | "redo" | "tab";
    value?: string;
  }) => {
    window.dispatchEvent(new CustomEvent("velox-editor-insert", { detail }));
  };

  return (
    <div className="mobile-coding-bar">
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

      {isJava && (
        <>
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
        </>
      )}

      {CODING_KEYS.map((k) => (
        <button
          key={k.label}
          type="button"
          className="mobile-key-btn"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() =>
            dispatchEditor({ kind: k.kind, value: k.value })
          }
        >
          {k.label}
        </button>
      ))}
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
