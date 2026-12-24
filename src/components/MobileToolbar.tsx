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
  onToggleSidebar: () => void;
  onOpenQuickOpen: () => void;
  onSave: () => void;
  onOpenAi: () => void;
  onSelectMode: (mode: IdeMode) => void;
  onOpenProjects: () => void;
  onRunJava: () => void;
  onToggleTerminal: () => void;
}

export function MobileHeader({
  workspacePath,
  activeTitle,
  activeDirty,
  ideMode,
  language,
  sidebarOpen,
  javaRunning,
  onToggleSidebar,
  onOpenQuickOpen,
  onSave,
  onOpenAi,
  onSelectMode,
  onOpenProjects,
  onRunJava,
  onToggleTerminal,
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

        <button
          className="mobile-icon-btn"
          onClick={onOpenAi}
          title={s.aiTitle}
        >
          <Sparkles size={17} />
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
  language: UiLanguage;
  onClose: () => void;
  onSelectProject: (path: string) => void;
  onOpenNewJavaProject: () => void;
  onPickSystemFolder: () => void;
}

export function MobileProjectsModal({
  open,
  language,
  onClose,
  onSelectProject,
  onOpenNewJavaProject,
  onPickSystemFolder,
}: MobileProjectsModalProps) {
  const [projects, setProjects] = useState<FileEntry[]>([]);
  const [newName, setNewName] = useState("");
  const isRu = language === "ru";

  const refresh = () => {
    void fsApi
      .listMobileProjects()
      .then((list) => setProjects(list.filter((p) => p.isDir)))
      .catch(() => setProjects([]));
  };

  useEffect(() => {
    if (open) refresh();
  }, [open]);

  if (!open) return null;

  const handleCreate = async () => {
    if (!newName.trim()) return;
    try {
      const p = await fsApi.createMobileProject(newName.trim());
      setNewName("");
      onSelectProject(p);
      onClose();
    } catch {
      // Ignore
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="idea-modal" onClick={(e) => e.stopPropagation()}>
        <div className="idea-modal-header">
          <div className="idea-modal-title">
            <FolderOpen size={16} color="var(--accent)" />
            <span>{isRu ? "Проекты (Android 15)" : "Projects (Android 15)"}</span>
          </div>
          <button className="icon-btn" onClick={onClose}>
            <X size={15} />
          </button>
        </div>

        <div className="idea-modal-body">
          <div className="idea-inline-input">
            <input
              type="text"
              className="setting-text-input"
              placeholder={isRu ? "Имя нового проекта..." : "New project name..."}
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

          <div className="idea-item-list">
            {projects.map((p) => (
              <button
                key={p.path}
                className="quick-open-item"
                onClick={() => {
                  onSelectProject(p.path);
                  onClose();
                }}
              >
                <FolderOpen size={15} color="var(--accent)" />
                <span className="quick-open-name">{p.name}</span>
                <span className="quick-open-path">{p.path}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="idea-modal-footer">
          <button className="secondary-btn" onClick={onOpenNewJavaProject}>
            {isRu ? "Мастер Java (Maven/Gradle)" : "Java Wizard"}
          </button>
          <button className="secondary-btn" onClick={onPickSystemFolder}>
            {isRu ? "Системная папка..." : "System Picker..."}
          </button>
        </div>
      </div>
    </div>
  );
}
