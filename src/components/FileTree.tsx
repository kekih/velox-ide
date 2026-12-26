import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronRight,
  File as FileGlyph,
  FileArchive,
  FilePlus,
  Folder,
  FolderInput,
  FolderOpen,
  FolderPlus,
  Minus,
  MoreVertical,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { collabApi, fsApi } from "../api/tauri";
import type {
  CollabSnapshot,
  FileEntry,
  GitFileStatus,
  VeloxSettings,
} from "../types";
import { getStrings } from "../utils/i18n";
import { FileIcon } from "../utils/icons";

interface FileTreeProps {
  workspacePath: string | null;
  activeFilePath: string | null;
  gitFiles: GitFileStatus[];
  refreshToken: number;
  isMobile?: boolean;
  settings: VeloxSettings;
  collab?: CollabSnapshot;
  onOpenFile: (path: string) => void;
  onOpenCollabFile?: (relPath: string) => void;
  onOpenFolder: () => void;
  onSetWorkspacePath?: (path: string) => void;
  onEntryMoved?: (oldPath: string, newPath: string) => void;
  onDecompileJar?: (jarPath: string) => void;
  onNotify: (msg: string) => void;
  onWorkspaceChanged: () => void;
}

type InlineEditState =
  | { kind: "create-file"; parentPath: string }
  | { kind: "create-dir"; parentPath: string }
  | { kind: "rename"; entry: FileEntry; draft: string };

interface InlineInputRowProps {
  depth: number;
  isDir: boolean;
  initialValue: string;
  placeholder: string;
  busy?: boolean;
  onSubmit: (value: string) => void;
  onCancel: () => void;
}

function InlineInputRow({
  depth,
  isDir,
  initialValue,
  placeholder,
  busy,
  onSubmit,
  onCancel,
}: InlineInputRowProps) {
  const [val, setVal] = useState(initialValue);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.focus();
    const dot = initialValue.lastIndexOf(".");
    if (!isDir && dot > 0) {
      el.setSelectionRange(0, dot);
    } else {
      el.select();
    }
  }, [initialValue, isDir]);

  const commit = () => {
    const raw = inputRef.current?.value ?? val;
    const clean = raw.trim();
    if (!clean || busy) {
      return;
    }
    onSubmit(clean);
  };

  return (
    <div
      className="tree-inline-row"
      style={{ paddingLeft: `${8 + depth * 14}px` }}
      onClick={(e) => e.stopPropagation()}
    >
      <span className="tree-inline-icon">
        {isDir ? (
          <Folder size={14} color="var(--accent)" />
        ) : (
          <FileGlyph size={14} color="var(--text-secondary)" />
        )}
      </span>
      <input
        ref={inputRef}
        type="text"
        className="tree-inline-input"
        placeholder={placeholder}
        value={val}
        disabled={busy}
        onChange={(e) => setVal(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            commit();
          } else if (e.key === "Escape") {
            e.preventDefault();
            onCancel();
          }
        }}
      />
      <button
        type="button"
        className="tree-inline-btn ok"
        title="OK"
        disabled={busy}
        onMouseDown={(e) => e.preventDefault()}
        onClick={commit}
      >
        <Check size={13} />
      </button>
      <button
        type="button"
        className="tree-inline-btn cancel"
        title="Cancel"
        disabled={busy}
        onMouseDown={(e) => e.preventDefault()}
        onClick={onCancel}
      >
        <X size={13} />
      </button>
    </div>
  );
}

interface TreeNodeProps {
  entry: FileEntry;
  depth: number;
  isCollabGuest: boolean;
  canEditCollab: boolean;
  collabChildrenMap?: Map<string, FileEntry[]>;
  workspacePath: string;
  activeFilePath: string | null;
  gitMap: Map<string, GitFileStatus>;
  refreshToken: number;
  settings: VeloxSettings;
  inlineEdit: InlineEditState | null;
  inlineBusy: boolean;
  onStartInline: (state: InlineEditState) => void;
  onSubmitInline: (value: string) => void;
  onCancelInline: () => void;
  onOpenFile: (path: string) => void;
  onRequestMove: (entry: FileEntry) => void;
  onRequestDelete: (entry: FileEntry) => void;
  onSetWorkspacePath?: (path: string) => void;
  onDecompileJar?: (jarPath: string) => void;
  onNotify: (msg: string) => void;
  onChanged: () => void;
}

function TreeNode({
  entry,
  depth,
  isCollabGuest,
  canEditCollab,
  collabChildrenMap,
  workspacePath,
  activeFilePath,
  gitMap,
  refreshToken,
  settings,
  inlineEdit,
  inlineBusy,
  onStartInline,
  onSubmitInline,
  onCancelInline,
  onOpenFile,
  onRequestMove,
  onRequestDelete,
  onSetWorkspacePath,
  onDecompileJar,
  onNotify,
  onChanged,
}: TreeNodeProps) {
  const [expanded, setExpanded] = useState(false);
  const [diskChildren, setDiskChildren] = useState<FileEntry[]>([]);
  const [loading, setLoading] = useState(false);

  const isCreatingInsideThis =
    entry.isDir &&
    inlineEdit &&
    (inlineEdit.kind === "create-file" || inlineEdit.kind === "create-dir") &&
    inlineEdit.parentPath === entry.path;

  const isRenamingThis =
    inlineEdit?.kind === "rename" && inlineEdit.entry.path === entry.path;

  const loadChildren = useCallback(async () => {
    if (isCollabGuest) return;
    setLoading(true);
    try {
      const items = await fsApi.listDirectory(entry.path);
      setDiskChildren(items);
    } catch (err) {
      onNotify(String(err));
    } finally {
      setLoading(false);
    }
  }, [entry.path, isCollabGuest, onNotify]);

  useEffect(() => {
    if (!isCollabGuest && entry.isDir && expanded) {
      void loadChildren();
    }
  }, [isCollabGuest, entry.isDir, expanded, refreshToken, loadChildren]);

  useEffect(() => {
    if (isCreatingInsideThis) {
      setExpanded(true);
    }
  }, [isCreatingInsideThis]);

  const children = isCollabGuest
    ? collabChildrenMap?.get(entry.path) ?? []
    : diskChildren;

  const toggle = async () => {
    if (!entry.isDir) {
      if (
        !isCollabGuest &&
        onDecompileJar &&
        entry.name.toLowerCase().endsWith(".jar")
      ) {
        onDecompileJar(entry.path);
        return;
      }
      onOpenFile(entry.path);
      return;
    }
    const next = !expanded;
    setExpanded(next);
    if (!isCollabGuest && next) {
      await loadChildren();
    }
  };

  const relPath = isCollabGuest
    ? entry.path
    : entry.path.startsWith(workspacePath + "/")
    ? entry.path.slice(workspacePath.length + 1)
    : entry.name;
  const gitInfo = isCollabGuest ? undefined : gitMap.get(relPath);
  const isActive = activeFilePath === entry.path;
  const allowMutate = !isCollabGuest || canEditCollab;

  const statusTag = gitInfo
    ? gitInfo.untracked
      ? "U"
      : gitInfo.worktreeStatus !== " "
      ? gitInfo.worktreeStatus
      : gitInfo.indexStatus
    : "";

  const statusClass = gitInfo
    ? gitInfo.untracked
      ? "git-untracked"
      : gitInfo.worktreeStatus === "D" || gitInfo.indexStatus === "D"
      ? "git-deleted"
      : "git-modified"
    : "";

  if (isRenamingThis) {
    return (
      <InlineInputRow
        depth={depth}
        isDir={entry.isDir}
        initialValue={entry.name}
        placeholder={entry.name}
        busy={inlineBusy}
        onSubmit={onSubmitInline}
        onCancel={onCancelInline}
      />
    );
  }

  return (
    <div>
      <div
        className={`tree-row ${isActive ? "active" : ""}`}
        style={{ paddingLeft: `${8 + depth * 14}px` }}
        data-ctx-path={entry.path}
        data-ctx-isdir={entry.isDir ? "1" : "0"}
        data-ctx-name={entry.name}
        onClick={() => void toggle()}
        title={entry.path}
      >
        <span className="tree-chevron">
          {entry.isDir ? (
            settings.folderArrowStyle === "none" ? null : settings.folderArrowStyle ===
              "plusminus" ? (
              expanded ? (
                <Minus size={12} />
              ) : (
                <Plus size={12} />
              )
            ) : expanded ? (
              <ChevronDown size={14} />
            ) : (
              <ChevronRight size={14} />
            )
          ) : null}
        </span>

        <span className="tree-icon">
          <FileIcon
            name={entry.name}
            isDir={entry.isDir}
            expanded={expanded}
            pack={settings.iconPack}
            size={settings.iconSize}
          />
        </span>

        <span className={`tree-name ${statusClass}`}>{entry.name}</span>

        {statusTag && (
          <span className={`tree-git-badge ${statusClass}`}>{statusTag}</span>
        )}

        {allowMutate && (
          <div className="tree-row-actions">
            {entry.isDir && (
              <>
                <button
                  className="icon-mini-btn"
                  title={settings.language === "ru" ? "Новый файл" : "New File"}
                  onClick={(e) => {
                    e.stopPropagation();
                    setExpanded(true);
                    onStartInline({ kind: "create-file", parentPath: entry.path });
                  }}
                >
                  <FilePlus size={12} />
                </button>
                <button
                  className="icon-mini-btn"
                  title={settings.language === "ru" ? "Новая папка" : "New Folder"}
                  onClick={(e) => {
                    e.stopPropagation();
                    setExpanded(true);
                    onStartInline({ kind: "create-dir", parentPath: entry.path });
                  }}
                >
                  <FolderPlus size={12} />
                </button>
                {!isCollabGuest && onSetWorkspacePath && (
                  <button
                    className="icon-mini-btn"
                    title={
                      settings.language === "ru"
                        ? "Открыть как рабочую папку"
                        : "Set as Workspace Folder"
                    }
                    onClick={(e) => {
                      e.stopPropagation();
                      onSetWorkspacePath(entry.path);
                    }}
                  >
                    <FolderOpen size={12} />
                  </button>
                )}
              </>
            )}
            {!entry.isDir &&
              !isCollabGuest &&
              onDecompileJar &&
              entry.name.toLowerCase().endsWith(".jar") && (
                <button
                  className="icon-mini-btn"
                  title={
                    settings.language === "ru"
                      ? "Декомпилировать .jar в workspace"
                      : "Decompile .jar into Workspace"
                  }
                  onClick={(e) => {
                    e.stopPropagation();
                    onDecompileJar(entry.path);
                  }}
                >
                  <FileArchive size={12} color="var(--accent)" />
                </button>
              )}
            <button
              className="icon-mini-btn"
              title={
                settings.language === "ru"
                  ? "Переместить в папку..."
                  : "Move to Folder..."
              }
              onClick={(e) => {
                e.stopPropagation();
                onRequestMove(entry);
              }}
            >
              <FolderInput size={12} />
            </button>
            <button
              className="icon-mini-btn"
              title={settings.language === "ru" ? "Переименовать" : "Rename"}
              onClick={(e) => {
                e.stopPropagation();
                onStartInline({ kind: "rename", entry, draft: entry.name });
              }}
            >
              <Pencil size={12} />
            </button>
            <button
              className="icon-mini-btn"
              title={settings.language === "ru" ? "Удалить" : "Delete"}
              onClick={(e) => {
                e.stopPropagation();
                onRequestDelete(entry);
              }}
            >
              <Trash2 size={12} />
            </button>
          </div>
        )}
      </div>

      {entry.isDir && expanded && (
        <div>
          {isCreatingInsideThis && (
            <InlineInputRow
              depth={depth + 1}
              isDir={inlineEdit.kind === "create-dir"}
              initialValue=""
              placeholder={
                inlineEdit.kind === "create-dir"
                  ? settings.language === "ru"
                    ? "Имя новой папки..."
                    : "New folder name..."
                  : settings.language === "ru"
                  ? "Имя файла (напр. main.ts)..."
                  : "File name (e.g. main.ts)..."
              }
              busy={inlineBusy}
              onSubmit={onSubmitInline}
              onCancel={onCancelInline}
            />
          )}

          {loading && children.length === 0 ? (
            <div
              className="tree-loading"
              style={{ paddingLeft: `${26 + depth * 14}px` }}
            >
              Loading...
            </div>
          ) : (
            children.map((child) => (
              <TreeNode
                key={child.path}
                entry={child}
                depth={depth + 1}
                isCollabGuest={isCollabGuest}
                canEditCollab={canEditCollab}
                collabChildrenMap={collabChildrenMap}
                workspacePath={workspacePath}
                activeFilePath={activeFilePath}
                gitMap={gitMap}
                refreshToken={refreshToken}
                settings={settings}
                inlineEdit={inlineEdit}
                inlineBusy={inlineBusy}
                onStartInline={onStartInline}
                onSubmitInline={onSubmitInline}
                onCancelInline={onCancelInline}
                onOpenFile={onOpenFile}
                onRequestMove={onRequestMove}
                onRequestDelete={onRequestDelete}
                onSetWorkspacePath={onSetWorkspacePath}
                onDecompileJar={onDecompileJar}
                onNotify={onNotify}
                onChanged={onChanged}
              />
            ))
          )}
        </div>
      )}
    </div>
  );
}

function buildCollabTree(
  files: string[],
  dirs: string[]
): {
  roots: FileEntry[];
  childrenMap: Map<string, FileEntry[]>;
  allDirs: string[];
} {
  const dirSet = new Set<string>();
  const fileSet = new Set<string>();

  for (const d of dirs) {
    const clean = d.replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
    if (!clean) continue;
    const parts = clean.split("/");
    let cur = "";
    for (const part of parts) {
      cur = cur ? `${cur}/${part}` : part;
      dirSet.add(cur);
    }
  }

  for (const f of files) {
    const clean = f.replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
    if (!clean) continue;
    fileSet.add(clean);
    const parts = clean.split("/");
    let cur = "";
    for (let i = 0; i < parts.length - 1; i++) {
      cur = cur ? `${cur}/${parts[i]}` : parts[i];
      dirSet.add(cur);
    }
  }

  const childrenMap = new Map<string, FileEntry[]>();
  const addToParent = (parent: string, entry: FileEntry) => {
    const list = childrenMap.get(parent) ?? [];
    list.push(entry);
    childrenMap.set(parent, list);
  };

  for (const d of dirSet) {
    const idx = d.lastIndexOf("/");
    const parent = idx === -1 ? "" : d.slice(0, idx);
    const name = idx === -1 ? d : d.slice(idx + 1);
    addToParent(parent, { name, path: d, isDir: true, size: 0 });
  }

  for (const f of fileSet) {
    const idx = f.lastIndexOf("/");
    const parent = idx === -1 ? "" : f.slice(0, idx);
    const name = idx === -1 ? f : f.slice(idx + 1);
    addToParent(parent, { name, path: f, isDir: false, size: 0 });
  }

  for (const [k, list] of childrenMap) {
    list.sort((a, b) => {
      if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
      return a.name.toLowerCase().localeCompare(b.name.toLowerCase());
    });
    childrenMap.set(k, list);
  }

  const allDirs = Array.from(dirSet).sort((a, b) =>
    a.toLowerCase().localeCompare(b.toLowerCase())
  );

  return {
    roots: childrenMap.get("") ?? [],
    childrenMap,
    allDirs,
  };
}

export function FileTree({
  workspacePath,
  activeFilePath,
  gitFiles,
  refreshToken,
  isMobile = false,
  settings,
  collab,
  onOpenFile,
  onOpenCollabFile,
  onOpenFolder,
  onSetWorkspacePath,
  onEntryMoved,
  onDecompileJar,
  onNotify,
  onWorkspaceChanged,
}: FileTreeProps) {
  const isRu = settings.language === "ru";
  const isCollabGuest = Boolean(collab?.active && collab.mode === "guest");
  const selfParticipant = collab?.participants.find(
    (p) => p.id === collab.selfId
  );
  const canEditCollab =
    !isCollabGuest ||
    selfParticipant?.role === "editor" ||
    selfParticipant?.role === "host";

  const [diskEntries, setDiskEntries] = useState<FileEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [localRefreshTick, setLocalRefreshTick] = useState(0);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const mobileMenuRef = useRef<HTMLDivElement | null>(null);
  const [mobileModalVal, setMobileModalVal] = useState("");
  const [mobileModalErr, setMobileModalErr] = useState("");
  const mobileModalInputRef = useRef<HTMLInputElement | null>(null);

  const [inlineEdit, setInlineEdit] = useState<InlineEditState | null>(null);
  const [inlineBusy, setInlineBusy] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<FileEntry | null>(null);
  const [deletingBusy, setDeletingBusy] = useState(false);

  const [moveTarget, setMoveTarget] = useState<FileEntry | null>(null);
  const [moveDirs, setMoveDirs] = useState<Array<{ label: string; path: string }>>([]);
  const [moveFilter, setMoveFilter] = useState("");
  const [moveCustomDest, setMoveCustomDest] = useState("");
  const [movingBusy, setMovingBusy] = useState(false);

  const loadRoot = useCallback(async () => {
    if (isCollabGuest) return;
    if (!workspacePath) {
      setDiskEntries([]);
      return;
    }
    setLoading(true);
    try {
      const items = await fsApi.listDirectory(workspacePath);
      setDiskEntries(items);
    } catch (err) {
      onNotify(String(err));
    } finally {
      setLoading(false);
    }
  }, [workspacePath, isCollabGuest, onNotify]);

  useEffect(() => {
    void loadRoot();
  }, [loadRoot, refreshToken, localRefreshTick]);

  useEffect(() => {
    if (isCollabGuest || !workspacePath) return;
    const triggerRefresh = () => {
      void loadRoot();
      setLocalRefreshTick((t) => t + 1);
    };
    const onVis = () => {
      if (document.visibilityState === "visible") triggerRefresh();
    };
    window.addEventListener("focus", triggerRefresh);
    window.addEventListener("velox-app-resumed", triggerRefresh);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.removeEventListener("focus", triggerRefresh);
      window.removeEventListener("velox-app-resumed", triggerRefresh);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [isCollabGuest, workspacePath, loadRoot]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onDocDown = (e: PointerEvent) => {
      if (
        mobileMenuRef.current &&
        !mobileMenuRef.current.contains(e.target as Node)
      ) {
        setMobileMenuOpen(false);
      }
    };
    document.addEventListener("pointerdown", onDocDown);
    return () => document.removeEventListener("pointerdown", onDocDown);
  }, [mobileMenuOpen]);

  useEffect(() => {
    if (!isMobile || !inlineEdit) return;
    const initial =
      inlineEdit.kind === "rename" ? inlineEdit.entry.name : "";
    setMobileModalVal(initial);
    setMobileModalErr("");
    window.setTimeout(() => {
      mobileModalInputRef.current?.focus();
    }, 40);
  }, [isMobile, inlineEdit]);

  const collabTree = useMemo(() => {
    if (!isCollabGuest || !collab) return null;
    return buildCollabTree(collab.allowedFiles ?? [], collab.allowedDirs ?? []);
  }, [isCollabGuest, collab]);

  const entries = isCollabGuest ? collabTree?.roots ?? [] : diskEntries;

  const gitMap = new Map<string, GitFileStatus>();
  for (const f of gitFiles) {
    gitMap.set(f.path, f);
  }

  const s = getStrings(settings.language);
  const folderTitle = isCollabGuest
    ? collab?.projectName || "Shared Workspace"
    : workspacePath
    ? workspacePath.split("/").pop() || workspacePath
    : s.noWorkspace;

  const rootTargetKey = isCollabGuest ? "" : workspacePath ?? "";

  useEffect(() => {
    const onCtxAction = (e: Event) => {
      const detail = (
        e as CustomEvent<{
          action: "create-file" | "create-dir" | "rename" | "move" | "delete" | "create-file-root" | "create-dir-root";
          path?: string;
          isDir?: boolean;
          name?: string;
        }>
      ).detail;
      if (!detail) return;
      if (detail.action === "create-file-root") {
        setInlineEdit({ kind: "create-file", parentPath: rootTargetKey });
        return;
      }
      if (detail.action === "create-dir-root") {
        setInlineEdit({ kind: "create-dir", parentPath: rootTargetKey });
        return;
      }
      if (!detail.path) return;
      const entryObj: FileEntry = {
        path: detail.path,
        isDir: Boolean(detail.isDir),
        name: detail.name || detail.path.split("/").pop() || detail.path,
        size: 0,
      };
      if (detail.action === "create-file") {
        setInlineEdit({ kind: "create-file", parentPath: entryObj.path });
      } else if (detail.action === "create-dir") {
        setInlineEdit({ kind: "create-dir", parentPath: entryObj.path });
      } else if (detail.action === "rename") {
        setInlineEdit({ kind: "rename", entry: entryObj, draft: entryObj.name });
      } else if (detail.action === "move") {
        void openMoveDialog(entryObj);
      } else if (detail.action === "delete") {
        setDeleteTarget(entryObj);
      }
    };
    window.addEventListener("velox-tree-ctx-action", onCtxAction);
    return () => window.removeEventListener("velox-tree-ctx-action", onCtxAction);
  }, [rootTargetKey]);

  const handleOpenItem = (p: string) => {
    if (isCollabGuest && onOpenCollabFile) {
      onOpenCollabFile(p);
    } else {
      onOpenFile(p);
    }
  };

  const handleSubmitInline = async (rawName: string) => {
    if (!inlineEdit) return;
    const cleanName = rawName.replace(/\\/g, "/").trim().replace(/^\/+|\/+$/g, "");
    if (!cleanName) {
      setInlineEdit(null);
      return;
    }

    setInlineBusy(true);
    try {
      if (isCollabGuest) {
        if (inlineEdit.kind === "create-file") {
          const rel = inlineEdit.parentPath
            ? `${inlineEdit.parentPath}/${cleanName}`
            : cleanName;
          await collabApi.createFile(rel);
          setInlineEdit(null);
          onOpenCollabFile?.(rel);
        } else if (inlineEdit.kind === "create-dir") {
          const rel = inlineEdit.parentPath
            ? `${inlineEdit.parentPath}/${cleanName}`
            : cleanName;
          await collabApi.createDir(rel);
          setInlineEdit(null);
        } else if (inlineEdit.kind === "rename") {
          const oldRel = inlineEdit.entry.path;
          if (cleanName === inlineEdit.entry.name) {
            setInlineEdit(null);
            return;
          }
          const idx = oldRel.lastIndexOf("/");
          const newRel = idx === -1 ? cleanName : `${oldRel.slice(0, idx)}/${cleanName}`;
          await collabApi.renameEntry(oldRel, newRel);
          setInlineEdit(null);
        }
      } else {
        if (inlineEdit.kind === "create-file") {
          const target = `${inlineEdit.parentPath.replace(/\/+$/, "")}/${cleanName}`;
          await fsApi.createFile(target);
          setInlineEdit(null);
          await loadRoot();
          setLocalRefreshTick((t) => t + 1);
          onWorkspaceChanged();
          onOpenFile(target);
        } else if (inlineEdit.kind === "create-dir") {
          const target = `${inlineEdit.parentPath.replace(/\/+$/, "")}/${cleanName}`;
          await fsApi.createDirectory(target);
          setInlineEdit(null);
          await loadRoot();
          setLocalRefreshTick((t) => t + 1);
          onWorkspaceChanged();
        } else if (inlineEdit.kind === "rename") {
          const entry = inlineEdit.entry;
          if (cleanName === entry.name) {
            setInlineEdit(null);
            return;
          }
          const parent = entry.path.slice(0, entry.path.lastIndexOf("/"));
          const target = `${parent}/${cleanName}`;
          await fsApi.renameEntry(entry.path, target);
          setInlineEdit(null);
          await loadRoot();
          setLocalRefreshTick((t) => t + 1);
          onEntryMoved?.(entry.path, target);
          onWorkspaceChanged();
        }
      }
    } catch (err) {
      setMobileModalErr(String(err));
      onNotify(String(err));
    } finally {
      setInlineBusy(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeletingBusy(true);
    try {
      if (isCollabGuest) {
        await collabApi.deleteEntry(deleteTarget.path);
      } else {
        await fsApi.deleteEntry(deleteTarget.path);
        onWorkspaceChanged();
      }
      setDeleteTarget(null);
    } catch (err) {
      onNotify(String(err));
    } finally {
      setDeletingBusy(false);
    }
  };

  const openMoveDialog = async (entry: FileEntry) => {
    setMoveTarget(entry);
    setMoveFilter("");

    if (isCollabGuest) {
      const idx = entry.path.lastIndexOf("/");
      setMoveCustomDest(idx === -1 ? "" : entry.path.slice(0, idx));
      const dirs = (collabTree?.allDirs ?? []).filter(
        (d) => d !== entry.path && !d.startsWith(entry.path + "/")
      );
      setMoveDirs([
        {
          label: isRu
            ? `/ (Корень общего проекта: ${folderTitle})`
            : `/ (Shared Root: ${folderTitle})`,
          path: "",
        },
        ...dirs.map((d) => ({ label: `/${d}`, path: d })),
      ]);
      return;
    }

    if (!workspacePath) return;
    const currentParent =
      entry.path.slice(0, entry.path.lastIndexOf("/")) || workspacePath;
    setMoveCustomDest(currentParent);
    try {
      const dirs = await fsApi.listWorkspaceDirs(workspacePath, 800);
      setMoveDirs([
        {
          label: isRu
            ? `/ (Корень проекта: ${folderTitle})`
            : `/ (Workspace Root: ${folderTitle})`,
          path: workspacePath,
        },
        ...dirs
          .filter(
            (d) => d.path !== entry.path && !d.path.startsWith(entry.path + "/")
          )
          .map((d) => ({
            label: `/${d.relativePath}`,
            path: d.path,
          })),
      ]);
    } catch {
      setMoveDirs([{ label: workspacePath, path: workspacePath }]);
    }
  };

  const executeMove = async (destDir: string) => {
    if (!moveTarget) return;
    if (!isCollabGuest && !destDir.trim()) return;
    setMovingBusy(true);
    try {
      if (isCollabGuest) {
        await collabApi.moveEntry(moveTarget.path, destDir.trim());
        setMoveTarget(null);
        onNotify(
          isRu
            ? `Перемещено в ${destDir.trim() || "/"}`
            : `Moved to ${destDir.trim() || "/"}`
        );
      } else {
        const newPath = await fsApi.moveEntry(moveTarget.path, destDir.trim());
        const oldPath = moveTarget.path;
        setMoveTarget(null);
        await loadRoot();
        setLocalRefreshTick((t) => t + 1);
        onEntryMoved?.(oldPath, newPath);
        onWorkspaceChanged();
        onNotify(
          isRu
            ? `Перемещено в ${destDir.trim()}`
            : `Moved to ${destDir.trim()}`
        );
      }
    } catch (err) {
      onNotify(String(err));
    } finally {
      setMovingBusy(false);
    }
  };

  const isCreatingAtRoot =
    !isMobile &&
    inlineEdit &&
    (inlineEdit.kind === "create-file" || inlineEdit.kind === "create-dir") &&
    inlineEdit.parentPath === rootTargetKey;

  const hasActiveWorkspace = isCollabGuest || Boolean(workspacePath);
  const canCreateRoot = isCollabGuest ? canEditCollab : Boolean(workspacePath);

  return (
    <div className="sidebar-pane">
      <div className="sidebar-header">
        <span className="sidebar-title" title={workspacePath ?? folderTitle}>
          {isCollabGuest ? "COLLAB" : s.explorerTitle} · {folderTitle}
        </span>
        <div className="sidebar-actions">
          {isMobile ? (
            <div className="tree-mobile-menu-wrap" ref={mobileMenuRef}>
              <button
                type="button"
                className="icon-btn"
                title={isRu ? "Действия" : "Actions"}
                onClick={() => setMobileMenuOpen((v) => !v)}
              >
                <MoreVertical size={15} />
              </button>
              {mobileMenuOpen && (
                <div className="tree-mobile-menu">
                  {!isCollabGuest && (
                    <button
                      type="button"
                      className="tree-mobile-menu-item"
                      onClick={() => {
                        setMobileMenuOpen(false);
                        onOpenFolder();
                      }}
                    >
                      <FolderOpen size={14} color="var(--accent)" />
                      <span>
                        {isRu ? "Выбрать папку" : "Choose Folder"}
                      </span>
                    </button>
                  )}
                  {canCreateRoot && (
                    <>
                      <button
                        type="button"
                        className="tree-mobile-menu-item"
                        onClick={() => {
                          setMobileMenuOpen(false);
                          setInlineEdit({
                            kind: "create-file",
                            parentPath: rootTargetKey,
                          });
                        }}
                      >
                        <FilePlus size={14} color="var(--green)" />
                        <span>
                          {isRu ? "Создать файл" : "Create File"}
                        </span>
                      </button>
                      <button
                        type="button"
                        className="tree-mobile-menu-item"
                        onClick={() => {
                          setMobileMenuOpen(false);
                          setInlineEdit({
                            kind: "create-dir",
                            parentPath: rootTargetKey,
                          });
                        }}
                      >
                        <FolderPlus size={14} color="var(--accent)" />
                        <span>
                          {isRu ? "Создать папку" : "Create Folder"}
                        </span>
                      </button>
                    </>
                  )}
                  {hasActiveWorkspace && (
                    <button
                      type="button"
                      className="tree-mobile-menu-item"
                      onClick={() => {
                        setMobileMenuOpen(false);
                        if (isCollabGuest) {
                          void collabApi.status();
                        } else {
                          void loadRoot();
                          setLocalRefreshTick((t) => t + 1);
                          onWorkspaceChanged();
                        }
                      }}
                    >
                      <RefreshCw size={14} />
                      <span>
                        {isRu ? "Обновить список" : "Refresh List"}
                      </span>
                    </button>
                  )}
                </div>
              )}
            </div>
          ) : (
            <>
              {!isCollabGuest && (
                <button
                  className="icon-btn"
                  title={
                    isRu
                      ? "Сменить рабочую папку..."
                      : "Change Workspace Folder..."
                  }
                  onClick={onOpenFolder}
                >
                  <FolderOpen size={14} />
                </button>
              )}
              {canCreateRoot && (
                <>
                  <button
                    className="icon-btn"
                    title={s.newFile}
                    onClick={() =>
                      setInlineEdit({
                        kind: "create-file",
                        parentPath: rootTargetKey,
                      })
                    }
                  >
                    <FilePlus size={14} />
                  </button>
                  <button
                    className="icon-btn"
                    title={s.newFolder}
                    onClick={() =>
                      setInlineEdit({
                        kind: "create-dir",
                        parentPath: rootTargetKey,
                      })
                    }
                  >
                    <FolderPlus size={14} />
                  </button>
                </>
              )}
              {hasActiveWorkspace && (
                <button
                  className="icon-btn"
                  title={s.refresh}
                  onClick={() => {
                    if (isCollabGuest) {
                      void collabApi.status();
                    } else {
                      void loadRoot();
                      setLocalRefreshTick((t) => t + 1);
                      onWorkspaceChanged();
                    }
                  }}
                >
                  <RefreshCw size={14} />
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {collab?.active && (
        <div className="collab-ws-banner">
          <Users size={12} color="var(--green)" />
          <span>
            {collab.mode === "host"
              ? isRu
                ? `Общий доступ · ${collab.participants.length} чел.`
                : `Sharing · ${collab.participants.length} online`
              : canEditCollab
              ? isRu
                ? `Общий Workspace (${collab.participants.length})`
                : `Shared Workspace (${collab.participants.length})`
              : isRu
              ? `Общий Workspace (Только чтение)`
              : `Shared Workspace (Read-Only)`}
          </span>
        </div>
      )}

      {!hasActiveWorkspace ? (
        <div className="empty-sidebar">
          <p>{s.explorerEmpty}</p>
          <button className="primary-btn" onClick={onOpenFolder}>
            {s.openFolderBtn}
          </button>
        </div>
      ) : (
        <div className="tree-scroll">
          {isCreatingAtRoot && (
            <InlineInputRow
              depth={0}
              isDir={inlineEdit.kind === "create-dir"}
              initialValue=""
              placeholder={
                inlineEdit.kind === "create-dir"
                  ? isRu
                    ? "Имя новой папки..."
                    : "New folder name..."
                  : isRu
                  ? "Имя файла (напр. index.ts)..."
                  : "File name (e.g. index.ts)..."
              }
              busy={inlineBusy}
              onSubmit={(v) => void handleSubmitInline(v)}
              onCancel={() => setInlineEdit(null)}
            />
          )}

          {loading && entries.length === 0 ? (
            <div className="tree-loading">{s.loadingWorkspace}</div>
          ) : entries.length === 0 && !isCreatingAtRoot ? (
            <div className="empty-sidebar" style={{ padding: "18px 12px" }}>
              <p style={{ margin: 0, fontSize: 12 }}>
                {isRu ? "Папка пуста" : "Empty folder"}
              </p>
            </div>
          ) : (
            entries.map((entry) => (
              <TreeNode
                key={entry.path}
                entry={entry}
                depth={0}
                isCollabGuest={isCollabGuest}
                canEditCollab={canEditCollab}
                collabChildrenMap={collabTree?.childrenMap}
                workspacePath={workspacePath ?? ""}
                activeFilePath={activeFilePath}
                gitMap={gitMap}
                refreshToken={refreshToken + localRefreshTick}
                settings={settings}
                inlineEdit={isMobile ? null : inlineEdit}
                inlineBusy={inlineBusy}
                onStartInline={setInlineEdit}
                onSubmitInline={(v) => void handleSubmitInline(v)}
                onCancelInline={() => setInlineEdit(null)}
                onOpenFile={handleOpenItem}
                onRequestMove={(item) => void openMoveDialog(item)}
                onRequestDelete={setDeleteTarget}
                onSetWorkspacePath={onSetWorkspacePath}
                onDecompileJar={onDecompileJar}
                onNotify={onNotify}
                onChanged={onWorkspaceChanged}
              />
            ))
          )}
        </div>
      )}

      {deleteTarget && (
        <div
          className="modal-backdrop"
          onClick={() => !deletingBusy && setDeleteTarget(null)}
        >
          <div
            className="idea-modal"
            style={{ maxWidth: 380 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="idea-modal-header">
              <div className="idea-modal-title">
                <Trash2 size={15} color="var(--red)" />
                <span>
                  {isRu ? "Подтверждение удаления" : "Confirm Delete"}
                </span>
              </div>
              <button
                className="icon-btn"
                disabled={deletingBusy}
                onClick={() => setDeleteTarget(null)}
              >
                <X size={15} />
              </button>
            </div>
            <div className="idea-modal-body">
              <p style={{ margin: 0, fontSize: 13, lineHeight: 1.5 }}>
                {isRu
                  ? `Удалить «${deleteTarget.name}»${
                      deleteTarget.isDir ? " и всё его содержимое" : ""
                    }?`
                  : `Delete "${deleteTarget.name}"${
                      deleteTarget.isDir ? " and all its contents" : ""
                    }?`}
              </p>
            </div>
            <div className="idea-modal-footer">
              <button
                className="secondary-btn"
                disabled={deletingBusy}
                onClick={() => setDeleteTarget(null)}
              >
                {isRu ? "Отмена" : "Cancel"}
              </button>
              <button
                className="danger-btn"
                disabled={deletingBusy}
                onClick={() => void confirmDelete()}
              >
                <Trash2 size={13} />
                <span>{isRu ? "Удалить" : "Delete"}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {moveTarget && (
        <div
          className="modal-backdrop"
          onClick={() => !movingBusy && setMoveTarget(null)}
        >
          <div className="idea-modal" onClick={(e) => e.stopPropagation()}>
            <div className="idea-modal-header">
              <div className="idea-modal-title">
                <FolderInput size={16} color="var(--accent)" />
                <span>
                  {isRu
                    ? `Переместить «${moveTarget.name}»`
                    : `Move "${moveTarget.name}"`}
                </span>
              </div>
              <button
                className="icon-btn"
                disabled={movingBusy}
                onClick={() => setMoveTarget(null)}
              >
                <X size={15} />
              </button>
            </div>
            <div className="idea-modal-body">
              <input
                type="text"
                className="setting-text-input"
                placeholder={isRu ? "Поиск папки..." : "Filter folders..."}
                value={moveFilter}
                onChange={(e) => setMoveFilter(e.target.value)}
              />
              <div className="idea-item-list" style={{ maxHeight: "220px" }}>
                {moveDirs
                  .filter((d) =>
                    d.label.toLowerCase().includes(moveFilter.toLowerCase())
                  )
                  .map((d) => (
                    <button
                      key={d.path || "__root__"}
                      className="quick-open-item"
                      disabled={movingBusy}
                      onClick={() => void executeMove(d.path)}
                    >
                      <FolderOpen size={14} color="var(--accent)" />
                      <span className="quick-open-name">{d.label}</span>
                    </button>
                  ))}
              </div>
              <div className="idea-inline-input" style={{ marginTop: "8px" }}>
                <input
                  type="text"
                  className="setting-text-input"
                  placeholder={
                    isCollabGuest
                      ? isRu
                        ? "Относительный путь папки (пусто = корень)..."
                        : "Relative target folder (empty = root)..."
                      : isRu
                      ? "Или введите путь целевой папки..."
                      : "Or enter target folder path..."
                  }
                  value={moveCustomDest}
                  onChange={(e) => setMoveCustomDest(e.target.value)}
                />
                <button
                  className="primary-btn"
                  disabled={movingBusy || (!isCollabGuest && !moveCustomDest.trim())}
                  onClick={() => void executeMove(moveCustomDest)}
                >
                  {isRu ? "Переместить" : "Move"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {isMobile && inlineEdit && (
        <div
          className="modal-backdrop mobile-top"
          onClick={() => !inlineBusy && setInlineEdit(null)}
        >
          <div className="idea-modal" onClick={(e) => e.stopPropagation()}>
            <div className="idea-modal-header">
              <div className="idea-modal-title">
                {inlineEdit.kind === "create-dir" ? (
                  <FolderPlus size={16} color="var(--accent)" />
                ) : inlineEdit.kind === "rename" ? (
                  <Pencil size={16} color="var(--accent)" />
                ) : (
                  <FilePlus size={16} color="var(--green)" />
                )}
                <span>
                  {inlineEdit.kind === "create-dir"
                    ? isRu
                      ? "Новая папка"
                      : "New Folder"
                    : inlineEdit.kind === "rename"
                    ? isRu
                      ? `Переименовать «${inlineEdit.entry.name}»`
                      : `Rename "${inlineEdit.entry.name}"`
                    : isRu
                    ? "Новый файл"
                    : "New File"}
                </span>
              </div>
              <button
                type="button"
                className="icon-btn"
                disabled={inlineBusy}
                onClick={() => setInlineEdit(null)}
              >
                <X size={16} />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const raw = (
                  mobileModalInputRef.current?.value ?? mobileModalVal
                ).trim();
                if (!raw) {
                  setMobileModalErr(
                    isRu ? "Введите название" : "Enter a name"
                  );
                  return;
                }
                void handleSubmitInline(raw);
              }}
            >
              <div className="idea-modal-body">
                <input
                  ref={mobileModalInputRef}
                  type="text"
                  className="setting-text-input"
                  value={mobileModalVal}
                  disabled={inlineBusy}
                  onChange={(e) => {
                    setMobileModalVal(e.target.value);
                    if (mobileModalErr) setMobileModalErr("");
                  }}
                  placeholder={
                    inlineEdit.kind === "create-dir"
                      ? isRu
                        ? "Например: src/utils"
                        : "e.g. src/utils"
                      : isRu
                      ? "Например: main.py или index.ts"
                      : "e.g. main.py or index.ts"
                  }
                />
                {inlineEdit.kind !== "rename" && (
                  <small style={{ color: "var(--text-muted)", fontSize: 11 }}>
                    → {inlineEdit.parentPath || workspacePath || "/"}
                  </small>
                )}
                {mobileModalErr && (
                  <div style={{ color: "#f87171", fontSize: 12 }}>
                    {mobileModalErr}
                  </div>
                )}
              </div>
              <div className="idea-modal-footer">
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={inlineBusy}
                  onClick={() => setInlineEdit(null)}
                >
                  {isRu ? "Отмена" : "Cancel"}
                </button>
                <button
                  type="submit"
                  className="btn-primary"
                  disabled={inlineBusy}
                >
                  <Check size={14} />
                  <span>
                    {inlineBusy
                      ? isRu
                        ? "Сохранение..."
                        : "Saving..."
                      : isRu
                      ? "Сохранить"
                      : "Save"}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
