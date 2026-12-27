import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  Activity,
  Clipboard,
  Code2,
  Copy,
  Eye,
  FileArchive,
  FilePlus,
  FilePlus2,
  FlaskConical,
  FolderInput,
  FolderOpen,
  FolderPlus,
  Network,
  Pencil,
  RefreshCw,
  Scissors,
  Search,
  Settings,
  Terminal,
  Trash2,
  Wand2,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type { IdeMode, UiLanguage } from "../types";

export interface ContextMenuTargetInfo {
  x: number;
  y: number;
  inExplorer?: boolean;
  treePath?: string;
  treeIsDir?: boolean;
  treeName?: string;
  selectedText?: string;
  isEditableInput?: boolean;
}

interface ContextMenuProps {
  target: ContextMenuTargetInfo | null;
  ideMode: IdeMode;
  language: UiLanguage;
  workspacePath: string | null;
  activeTabPath: string | null;
  activeIsJava: boolean;
  activeIsPython: boolean;
  activeIsAndroidCode: boolean;
  jarDecompileSupported: boolean;
  experimentalEnabled?: boolean;
  showApiPresets?: boolean;
  onOpenApiPresets?: (targetDir: string | null) => void;
  onOpenArchitectureCanvas?: () => void;
  onOpenAlternatives?: () => void;
  onOpenRuntimeMap?: () => void;
  onClose: () => void;
  onOpenFile: (path: string) => void;
  onPreviewFile: (path: string) => void;
  onDecompileJar: (path: string) => void;
  onTreeAction: (action: "create-file" | "create-dir" | "rename" | "move" | "delete", path: string, isDir: boolean, name: string) => void;
  onSetWorkspacePath: (path: string) => void;
  onCreateFileRoot: () => void;
  onCreateDirRoot: () => void;
  onNewJavaClass: () => void;
  onNewJavaProject: () => void;
  onNewPythonFile: () => void;
  onNewPythonProject: () => void;
  onNewAndroidComponent: () => void;
  onNewAndroidProject: () => void;
  onOpenGenerate: () => void;
  onOpenQuickOpen: () => void;
  onToggleTerminal: () => void;
  onOpenSettings: () => void;
  onRefreshWorkspace: () => void;
  onZoomChange: (delta: number | "reset") => void;
  onNotify: (msg: string) => void;
}

export function ContextMenu({
  target,
  ideMode,
  language,
  workspacePath,
  activeTabPath,
  activeIsJava,
  activeIsPython,
  activeIsAndroidCode,
  jarDecompileSupported,
  experimentalEnabled = false,
  showApiPresets = false,
  onOpenApiPresets,
  onOpenArchitectureCanvas,
  onOpenAlternatives,
  onOpenRuntimeMap,
  onClose,
  onOpenFile,
  onPreviewFile,
  onDecompileJar,
  onTreeAction,
  onSetWorkspacePath,
  onCreateFileRoot,
  onCreateDirRoot,
  onNewJavaClass,
  onNewJavaProject,
  onNewPythonFile,
  onNewPythonProject,
  onNewAndroidComponent,
  onNewAndroidProject,
  onOpenGenerate,
  onOpenQuickOpen,
  onToggleTerminal,
  onOpenSettings,
  onRefreshWorkspace,
  onZoomChange,
  onNotify,
}: ContextMenuProps) {
  const isRu = language === "ru";
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState({ left: 0, top: 0 });

  useLayoutEffect(() => {
    if (!target) return;
    const rect = menuRef.current?.getBoundingClientRect();
    const w = rect?.width ?? 240;
    const h = rect?.height ?? 320;
    const maxL = Math.max(8, window.innerWidth - w - 10);
    const maxT = Math.max(8, window.innerHeight - h - 10);
    setPos({
      left: Math.min(target.x, maxL),
      top: Math.min(target.y, maxT),
    });
  }, [target]);

  useEffect(() => {
    if (!target) return;
    const onDown = (e: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [target, onClose]);

  if (!target) return null;

  const hasTreeItem = Boolean(target.treePath);
  const isJar = Boolean(target.treePath && !target.treeIsDir && /\.jar$/i.test(target.treePath));
  const isMdOrHtml = Boolean(
    target.treePath &&
      !target.treeIsDir &&
      /\.(md|markdown|html?|svg)$/i.test(target.treePath)
  );
  const activeIsMdOrHtml = Boolean(
    activeTabPath && /\.(md|markdown|html?|svg)$/i.test(activeTabPath)
  );

  const runClipboardCopy = () => {
    if (target.selectedText) {
      void navigator.clipboard?.writeText(target.selectedText);
    } else {
      document.execCommand("copy");
    }
    onClose();
  };

  return (
    <div
      ref={menuRef}
      className="velox-ctx-menu"
      style={{ left: `${pos.left}px`, top: `${pos.top}px` }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {hasTreeItem && target.treePath && (
        <>
          <div className="velox-ctx-header" title={target.treePath}>
            {target.treeName || target.treePath.split("/").pop()}
          </div>
          {!target.treeIsDir ? (
            <button
              className="velox-ctx-item"
              onClick={() => {
                onOpenFile(target.treePath!);
                onClose();
              }}
            >
              <Code2 size={13} />
              <span>{isRu ? "Открыть файл" : "Open File"}</span>
            </button>
          ) : (
            <button
              className="velox-ctx-item"
              onClick={() => {
                onSetWorkspacePath(target.treePath!);
                onClose();
              }}
            >
              <FolderOpen size={13} color="var(--accent)" />
              <span>{isRu ? "Открыть как Workspace" : "Set as Workspace"}</span>
            </button>
          )}
          {isMdOrHtml && (
            <button
              className="velox-ctx-item"
              onClick={() => {
                onPreviewFile(target.treePath!);
                onClose();
              }}
            >
              <Eye size={13} color="var(--accent)" />
              <span>{isRu ? "Открыть предпросмотр" : "Open Preview"}</span>
            </button>
          )}
          {isJar && jarDecompileSupported && (
            <button
              className="velox-ctx-item"
              onClick={() => {
                onDecompileJar(target.treePath!);
                onClose();
              }}
            >
              <FileArchive size={13} color="var(--accent)" />
              <span>{isRu ? "Декомпилировать .jar в Workspace" : "Decompile .jar to Workspace"}</span>
            </button>
          )}
          {target.treeIsDir && (
            <>
              <button
                className="velox-ctx-item"
                onClick={() => {
                  onTreeAction("create-file", target.treePath!, true, target.treeName || "");
                  onClose();
                }}
              >
                <FilePlus size={13} />
                <span>{isRu ? "Создать файл здесь" : "New File Here"}</span>
              </button>
              <button
                className="velox-ctx-item"
                onClick={() => {
                  onTreeAction("create-dir", target.treePath!, true, target.treeName || "");
                  onClose();
                }}
              >
                <FolderPlus size={13} />
                <span>{isRu ? "Создать папку здесь" : "New Folder Here"}</span>
              </button>
            </>
          )}
          <div className="velox-ctx-sep" />
          <button
            className="velox-ctx-item"
            onClick={() => {
              onTreeAction("rename", target.treePath!, Boolean(target.treeIsDir), target.treeName || "");
              onClose();
            }}
          >
            <Pencil size={13} />
            <span>{isRu ? "Переименовать" : "Rename"}</span>
          </button>
          <button
            className="velox-ctx-item"
            onClick={() => {
              onTreeAction("move", target.treePath!, Boolean(target.treeIsDir), target.treeName || "");
              onClose();
            }}
          >
            <FolderInput size={13} />
            <span>{isRu ? "Переместить в папку..." : "Move to Folder..."}</span>
          </button>
          <button
            className="velox-ctx-item"
            onClick={() => {
              void navigator.clipboard?.writeText(target.treePath!);
              onNotify(isRu ? "Путь скопирован" : "Path copied");
              onClose();
            }}
          >
            <Copy size={13} />
            <span>{isRu ? "Копировать путь" : "Copy Path"}</span>
          </button>
          <button
            className="velox-ctx-item danger"
            onClick={() => {
              onTreeAction("delete", target.treePath!, Boolean(target.treeIsDir), target.treeName || "");
              onClose();
            }}
          >
            <Trash2 size={13} />
            <span>{isRu ? "Удалить" : "Delete"}</span>
          </button>
          <div className="velox-ctx-sep" />
        </>
      )}

      {(target.selectedText || target.isEditableInput) && (
        <>
          {target.isEditableInput && (
            <button
              className="velox-ctx-item"
              onClick={() => {
                document.execCommand("cut");
                onClose();
              }}
            >
              <Scissors size={13} />
              <span>{isRu ? "Вырезать" : "Cut"}</span>
              <kbd>Ctrl+X</kbd>
            </button>
          )}
          <button className="velox-ctx-item" onClick={runClipboardCopy}>
            <Copy size={13} />
            <span>{isRu ? "Копировать" : "Copy"}</span>
            <kbd>Ctrl+C</kbd>
          </button>
          {target.isEditableInput && (
            <button
              className="velox-ctx-item"
              onClick={async () => {
                try {
                  const text = await navigator.clipboard.readText();
                  if (text) document.execCommand("insertText", false, text);
                } catch {
                  document.execCommand("paste");
                }
                onClose();
              }}
            >
              <Clipboard size={13} />
              <span>{isRu ? "Вставить" : "Paste"}</span>
              <kbd>Ctrl+V</kbd>
            </button>
          )}
          <div className="velox-ctx-sep" />
        </>
      )}

      {workspacePath && (
        <>
          <button
            className="velox-ctx-item"
            onClick={() => {
              onCreateFileRoot();
              onClose();
            }}
          >
            <FilePlus size={13} color="var(--green)" />
            <span>{isRu ? "Создать файл" : "New File"}</span>
          </button>
          <button
            className="velox-ctx-item"
            onClick={() => {
              onCreateDirRoot();
              onClose();
            }}
          >
            <FolderPlus size={13} color="var(--accent)" />
            <span>{isRu ? "Создать папку" : "New Folder"}</span>
          </button>
          {experimentalEnabled &&
            showApiPresets &&
            (target.inExplorer || !hasTreeItem || target.treeIsDir) &&
            onOpenApiPresets && (
              <button
                className="velox-ctx-item"
                onClick={() => {
                  const dir = target.treeIsDir ? target.treePath! : workspacePath;
                  onOpenApiPresets(dir);
                  onClose();
                }}
              >
                <FlaskConical size={13} color="#a855f7" />
                <span>
                  {isRu ? "Пресеты API (Эксперимент)" : "API Presets (Experimental)"}
                </span>
              </button>
            )}
        </>
      )}

      {experimentalEnabled && workspacePath && (
        <>
          <div className="velox-ctx-sep" />
          {onOpenArchitectureCanvas && (
            <button
              className="velox-ctx-item"
              onClick={() => {
                onOpenArchitectureCanvas();
                onClose();
              }}
            >
              <Network size={13} color="#a855f7" />
              <span>
                {isRu ? "🧪 Цифровая модель (Canvas)" : "🧪 Project Architecture Canvas"}
              </span>
            </button>
          )}
          {onOpenAlternatives && (
            <button
              className="velox-ctx-item"
              onClick={() => {
                onOpenAlternatives();
                onClose();
              }}
            >
              <Wand2 size={13} color="#a855f7" />
              <span>
                {isRu ? "🧪 Альтернативные варианты" : "🧪 Alternative Implementations"}
              </span>
            </button>
          )}
          {onOpenRuntimeMap && (
            <button
              className="velox-ctx-item"
              onClick={() => {
                onOpenRuntimeMap();
                onClose();
              }}
            >
              <Activity size={13} color="#38bdf8" />
              <span>
                {isRu ? "🧪 Карта работы приложения" : "🧪 Live Runtime Twin"}
              </span>
            </button>
          )}
        </>
      )}

      {ideMode === "idea" && (
        <>
          <button
            className="velox-ctx-item"
            onClick={() => {
              onNewJavaClass();
              onClose();
            }}
          >
            <FilePlus2 size={13} color="#f97316" />
            <span>{isRu ? "Новый Java-класс (IDEA)" : "New Java Class (IDEA)"}</span>
          </button>
          <button
            className="velox-ctx-item"
            onClick={() => {
              onNewJavaProject();
              onClose();
            }}
          >
            <FolderPlus size={13} color="#f97316" />
            <span>{isRu ? "Новый Java-проект" : "New Java Project"}</span>
          </button>
          {activeIsJava && (
            <button
              className="velox-ctx-item"
              onClick={() => {
                onOpenGenerate();
                onClose();
              }}
            >
              <Wand2 size={13} />
              <span>{isRu ? "Генерация Java кода" : "Generate Java Code"}</span>
              <kbd>Alt+Insert</kbd>
            </button>
          )}
        </>
      )}

      {ideMode === "pycharm" && (
        <>
          <button
            className="velox-ctx-item"
            onClick={() => {
              onNewPythonFile();
              onClose();
            }}
          >
            <FilePlus2 size={13} color="#22c55e" />
            <span>{isRu ? "Новый Python-файл (PyCharm)" : "New Python File"}</span>
          </button>
          <button
            className="velox-ctx-item"
            onClick={() => {
              onNewPythonProject();
              onClose();
            }}
          >
            <FolderPlus size={13} color="#22c55e" />
            <span>{isRu ? "Новый Python-проект" : "New Python Project"}</span>
          </button>
          {activeIsPython && (
            <button
              className="velox-ctx-item"
              onClick={() => {
                onOpenGenerate();
                onClose();
              }}
            >
              <Wand2 size={13} />
              <span>{isRu ? "Генерация Python" : "Generate Python"}</span>
              <kbd>Alt+Insert</kbd>
            </button>
          )}
        </>
      )}

      {ideMode === "android" && (
        <>
          <button
            className="velox-ctx-item"
            onClick={() => {
              onNewAndroidComponent();
              onClose();
            }}
          >
            <FilePlus2 size={13} color="#3ddc84" />
            <span>{isRu ? "Новый Android-компонент" : "New Android Component"}</span>
          </button>
          <button
            className="velox-ctx-item"
            onClick={() => {
              onNewAndroidProject();
              onClose();
            }}
          >
            <FolderPlus size={13} color="#3ddc84" />
            <span>{isRu ? "Новый Android-проект" : "New Android Project"}</span>
          </button>
          {activeIsAndroidCode && (
            <button
              className="velox-ctx-item"
              onClick={() => {
                onOpenGenerate();
                onClose();
              }}
            >
              <Wand2 size={13} />
              <span>{isRu ? "Генерация Compose / Kotlin" : "Generate Android"}</span>
              <kbd>Alt+Insert</kbd>
            </button>
          )}
        </>
      )}

      {activeTabPath && activeIsMdOrHtml && (
        <button
          className="velox-ctx-item"
          onClick={() => {
            onPreviewFile(activeTabPath);
            onClose();
          }}
        >
          <Eye size={13} color="var(--accent)" />
          <span>{isRu ? "Предпросмотр текущего файла" : "Preview Active File"}</span>
        </button>
      )}

      <div className="velox-ctx-sep" />

      <button
        className="velox-ctx-item"
        onClick={() => {
          onOpenQuickOpen();
          onClose();
        }}
      >
        <Search size={13} />
        <span>{isRu ? "Быстрый поиск файла" : "Quick Open File"}</span>
        <kbd>Ctrl+P</kbd>
      </button>
      <button
        className="velox-ctx-item"
        onClick={() => {
          onToggleTerminal();
          onClose();
        }}
      >
        <Terminal size={13} />
        <span>{isRu ? "Терминал" : "Terminal"}</span>
        <kbd>Ctrl+`</kbd>
      </button>
      {workspacePath && (
        <button
          className="velox-ctx-item"
          onClick={() => {
            onRefreshWorkspace();
            onClose();
          }}
        >
          <RefreshCw size={13} />
          <span>{isRu ? "Обновить проводник" : "Refresh Explorer"}</span>
        </button>
      )}

      <div className="velox-ctx-sep" />

      <div className="velox-ctx-zoom-row">
        <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
          {isRu ? "Масштаб" : "Zoom"}
        </span>
        <div className="velox-ctx-zoom-btns">
          <button
            type="button"
            className="velox-ctx-zoom-btn"
            title="Ctrl+-"
            onClick={() => {
              onZoomChange(-0.1);
              onClose();
            }}
          >
            <ZoomOut size={12} />
          </button>
          <button
            type="button"
            className="velox-ctx-zoom-btn"
            title="Ctrl+0"
            onClick={() => {
              onZoomChange("reset");
              onClose();
            }}
          >
            100%
          </button>
          <button
            type="button"
            className="velox-ctx-zoom-btn"
            title="Ctrl++"
            onClick={() => {
              onZoomChange(0.1);
              onClose();
            }}
          >
            <ZoomIn size={12} />
          </button>
        </div>
      </div>

      <button
        className="velox-ctx-item"
        onClick={() => {
          onOpenSettings();
          onClose();
        }}
      >
        <Settings size={13} />
        <span>{isRu ? "Настройки" : "Settings"}</span>
        <kbd>Ctrl+,</kbd>
      </button>
    </div>
  );
}
