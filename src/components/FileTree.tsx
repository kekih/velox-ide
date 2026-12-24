import { useCallback, useEffect, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  FilePlus,
  FolderInput,
  FolderOpen,
  FolderPlus,
  Minus,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from "lucide-react";
import { fsApi } from "../api/tauri";
import type { FileEntry, GitFileStatus, VeloxSettings } from "../types";
import { getStrings } from "../utils/i18n";
import { FileIcon } from "../utils/icons";

interface FileTreeProps {
  workspacePath: string | null;
  activeFilePath: string | null;
  gitFiles: GitFileStatus[];
  refreshToken: number;
  settings: VeloxSettings;
  onOpenFile: (path: string) => void;
  onOpenFolder: () => void;
  onSetWorkspacePath?: (path: string) => void;
  onEntryMoved?: (oldPath: string, newPath: string) => void;
  onNotify: (msg: string) => void;
  onWorkspaceChanged: () => void;
}

interface TreeNodeProps {
  entry: FileEntry;
  depth: number;
  workspacePath: string;
  activeFilePath: string | null;
  gitMap: Map<string, GitFileStatus>;
  refreshToken: number;
  settings: VeloxSettings;
  onOpenFile: (path: string) => void;
  onRequestMove: (entry: FileEntry) => void;
  onSetWorkspacePath?: (path: string) => void;
  onNotify: (msg: string) => void;
  onChanged: () => void;
}

function TreeNode({
  entry,
  depth,
  workspacePath,
  activeFilePath,
  gitMap,
  refreshToken,
  settings,
  onOpenFile,
  onRequestMove,
  onSetWorkspacePath,
  onNotify,
  onChanged,
}: TreeNodeProps) {
  const [expanded, setExpanded] = useState(false);
  const [children, setChildren] = useState<FileEntry[]>([]);
  const [loading, setLoading] = useState(false);

  const loadChildren = useCallback(async () => {
    setLoading(true);
    try {
      const items = await fsApi.listDirectory(entry.path);
      setChildren(items);
    } catch (err) {
      onNotify(String(err));
    } finally {
      setLoading(false);
    }
  }, [entry.path, onNotify]);

  useEffect(() => {
    if (entry.isDir && expanded) {
      void loadChildren();
    }
  }, [entry.isDir, expanded, refreshToken, loadChildren]);

  const toggle = async () => {
    if (!entry.isDir) {
      onOpenFile(entry.path);
      return;
    }
    const next = !expanded;
    setExpanded(next);
    if (next && children.length === 0) {
      await loadChildren();
    }
  };

  const relPath = entry.path.startsWith(workspacePath + "/")
    ? entry.path.slice(workspacePath.length + 1)
    : entry.name;
  const gitInfo = gitMap.get(relPath);
  const isActive = activeFilePath === entry.path;

  const handleCreateInside = async (isDir: boolean, e: React.MouseEvent) => {
    e.stopPropagation();
    const label = isDir ? "New folder name:" : "New file name:";
    const name = window.prompt(label);
    if (!name || !name.trim()) return;
    const target = `${entry.path}/${name.trim()}`;
    try {
      if (isDir) {
        await fsApi.createDirectory(target);
      } else {
        await fsApi.createFile(target);
        onOpenFile(target);
      }
      setExpanded(true);
      await loadChildren();
      onChanged();
    } catch (err) {
      onNotify(String(err));
    }
  };

  const handleRename = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const nextName = window.prompt("Rename to:", entry.name);
    if (!nextName || !nextName.trim() || nextName.trim() === entry.name) return;
    const parent = entry.path.slice(0, entry.path.lastIndexOf("/"));
    const target = `${parent}/${nextName.trim()}`;
    try {
      await fsApi.renameEntry(entry.path, target);
      onChanged();
    } catch (err) {
      onNotify(String(err));
    }
  };

  const handleDelete = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const confirmed = window.confirm(`Delete "${entry.name}"?`);
    if (!confirmed) return;
    try {
      await fsApi.deleteEntry(entry.path);
      onChanged();
    } catch (err) {
      onNotify(String(err));
    }
  };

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

  const renderArrow = () => {
    if (!entry.isDir || settings.folderArrowStyle === "none") return null;
    if (settings.folderArrowStyle === "plusminus") {
      return expanded ? <Minus size={11} /> : <Plus size={11} />;
    }
    return expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />;
  };

  return (
    <div>
      <div
        className={`tree-row ${isActive ? "active" : ""}`}
        style={{ paddingLeft: `${8 + depth * 14}px` }}
        onClick={toggle}
      >
        {settings.folderArrowStyle !== "none" && (
          <span className="tree-chevron">{renderArrow()}</span>
        )}

        {settings.iconPack !== "minimal-text" && (
          <span className="tree-icon">
            <FileIcon
              name={entry.name}
              isDir={entry.isDir}
              expanded={expanded}
              pack={settings.iconPack}
              size={settings.iconSize}
            />
          </span>
        )}

        <span className={`tree-name ${statusClass}`}>{entry.name}</span>

        {statusTag && (
          <span className={`tree-git-badge ${statusClass}`}>{statusTag}</span>
        )}

        <div className="tree-row-actions">
          {entry.isDir && (
            <>
              <button
                className="icon-mini-btn"
                title="New File"
                onClick={(e) => handleCreateInside(false, e)}
              >
                <FilePlus size={12} />
              </button>
              <button
                className="icon-mini-btn"
                title="New Folder"
                onClick={(e) => handleCreateInside(true, e)}
              >
                <FolderPlus size={12} />
              </button>
              {onSetWorkspacePath && (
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
          <button className="icon-mini-btn" title="Rename" onClick={handleRename}>
            <Pencil size={12} />
          </button>
          <button className="icon-mini-btn" title="Delete" onClick={handleDelete}>
            <Trash2 size={12} />
          </button>
        </div>
      </div>

      {entry.isDir && expanded && (
        <div>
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
                workspacePath={workspacePath}
                activeFilePath={activeFilePath}
                gitMap={gitMap}
                refreshToken={refreshToken}
                settings={settings}
                onOpenFile={onOpenFile}
                onRequestMove={onRequestMove}
                onSetWorkspacePath={onSetWorkspacePath}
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

export function FileTree({
  workspacePath,
  activeFilePath,
  gitFiles,
  refreshToken,
  settings,
  onOpenFile,
  onOpenFolder,
  onSetWorkspacePath,
  onEntryMoved,
  onNotify,
  onWorkspaceChanged,
}: FileTreeProps) {
  const [entries, setEntries] = useState<FileEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [moveTarget, setMoveTarget] = useState<FileEntry | null>(null);
  const [moveDirs, setMoveDirs] = useState<Array<{ label: string; path: string }>>([]);
  const [moveFilter, setMoveFilter] = useState("");
  const [moveCustomDest, setMoveCustomDest] = useState("");
  const [movingBusy, setMovingBusy] = useState(false);

  const loadRoot = useCallback(async () => {
    if (!workspacePath) {
      setEntries([]);
      return;
    }
    setLoading(true);
    try {
      const items = await fsApi.listDirectory(workspacePath);
      setEntries(items);
    } catch (err) {
      onNotify(String(err));
    } finally {
      setLoading(false);
    }
  }, [workspacePath, onNotify]);

  useEffect(() => {
    void loadRoot();
  }, [loadRoot, refreshToken]);

  const gitMap = new Map<string, GitFileStatus>();
  for (const f of gitFiles) {
    gitMap.set(f.path, f);
  }

  const s = getStrings(settings.language);
  const folderTitle = workspacePath
    ? workspacePath.split("/").pop() || workspacePath
    : s.noWorkspace;

  const createRootItem = async (isDir: boolean) => {
    if (!workspacePath) return;
    const name = window.prompt(isDir ? `${s.newFolder}:` : `${s.newFile}:`);
    if (!name || !name.trim()) return;
    const target = `${workspacePath}/${name.trim()}`;
    try {
      if (isDir) {
        await fsApi.createDirectory(target);
      } else {
        await fsApi.createFile(target);
        onOpenFile(target);
      }
      onWorkspaceChanged();
    } catch (err) {
      onNotify(String(err));
    }
  };

  const openMoveDialog = async (entry: FileEntry) => {
    if (!workspacePath) return;
    setMoveTarget(entry);
    setMoveFilter("");
    const currentParent = entry.path.slice(0, entry.path.lastIndexOf("/")) || workspacePath;
    setMoveCustomDest(currentParent);
    try {
      const dirs = await fsApi.listWorkspaceDirs(workspacePath, 800);
      const filtered = [
        {
          label:
            settings.language === "ru"
              ? `/ (Корень проекта: ${folderTitle})`
              : `/ (Workspace Root: ${folderTitle})`,
          path: workspacePath,
        },
        ...dirs
          .filter(
            (d) =>
              d.path !== entry.path &&
              !d.path.startsWith(entry.path + "/")
          )
          .map((d) => ({
            label: `/${d.relativePath}`,
            path: d.path,
          })),
      ];
      setMoveDirs(filtered);
    } catch {
      setMoveDirs([{ label: workspacePath, path: workspacePath }]);
    }
  };

  const executeMove = async (destDir: string) => {
    if (!moveTarget || !destDir.trim()) return;
    setMovingBusy(true);
    try {
      const newPath = await fsApi.moveEntry(moveTarget.path, destDir.trim());
      const oldPath = moveTarget.path;
      setMoveTarget(null);
      onEntryMoved?.(oldPath, newPath);
      onWorkspaceChanged();
      onNotify(
        settings.language === "ru"
          ? `Перемещено в ${destDir.trim()}`
          : `Moved to ${destDir.trim()}`
      );
    } catch (err) {
      onNotify(String(err));
    } finally {
      setMovingBusy(false);
    }
  };

  return (
    <div className="sidebar-pane">
      <div className="sidebar-header">
        <span className="sidebar-title" title={workspacePath ?? ""}>
          {s.explorerTitle} · {folderTitle}
        </span>
        <div className="sidebar-actions">
          <button
            className="icon-btn"
            title={
              settings.language === "ru"
                ? "Сменить рабочую папку..."
                : "Change Workspace Folder..."
            }
            onClick={onOpenFolder}
          >
            <FolderOpen size={14} />
          </button>
          {workspacePath && (
            <>
              <button
                className="icon-btn"
                title={s.newFile}
                onClick={() => createRootItem(false)}
              >
                <FilePlus size={14} />
              </button>
              <button
                className="icon-btn"
                title={s.newFolder}
                onClick={() => createRootItem(true)}
              >
                <FolderPlus size={14} />
              </button>
              <button
                className="icon-btn"
                title={s.refresh}
                onClick={onWorkspaceChanged}
              >
                <RefreshCw size={14} />
              </button>
            </>
          )}
        </div>
      </div>

      {!workspacePath ? (
        <div className="empty-sidebar">
          <p>{s.explorerEmpty}</p>
          <button className="primary-btn" onClick={onOpenFolder}>
            {s.openFolderBtn}
          </button>
        </div>
      ) : (
        <div className="tree-scroll">
          {loading && entries.length === 0 ? (
            <div className="tree-loading">{s.loadingWorkspace}</div>
          ) : (
            entries.map((entry) => (
              <TreeNode
                key={entry.path}
                entry={entry}
                depth={0}
                workspacePath={workspacePath}
                activeFilePath={activeFilePath}
                gitMap={gitMap}
                refreshToken={refreshToken}
                settings={settings}
                onOpenFile={onOpenFile}
                onRequestMove={(item) => void openMoveDialog(item)}
                onSetWorkspacePath={onSetWorkspacePath}
                onNotify={onNotify}
                onChanged={onWorkspaceChanged}
              />
            ))
          )}
        </div>
      )}

      {moveTarget && (
        <div className="modal-backdrop" onClick={() => !movingBusy && setMoveTarget(null)}>
          <div className="idea-modal" onClick={(e) => e.stopPropagation()}>
            <div className="idea-modal-header">
              <div className="idea-modal-title">
                <FolderInput size={16} color="var(--accent)" />
                <span>
                  {settings.language === "ru"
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
                placeholder={
                  settings.language === "ru"
                    ? "Поиск папки..."
                    : "Filter folders..."
                }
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
                      key={d.path}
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
                    settings.language === "ru"
                      ? "Или введите путь целевой папки..."
                      : "Or enter target folder path..."
                  }
                  value={moveCustomDest}
                  onChange={(e) => setMoveCustomDest(e.target.value)}
                />
                <button
                  className="primary-btn"
                  disabled={movingBusy || !moveCustomDest.trim()}
                  onClick={() => void executeMove(moveCustomDest)}
                >
                  {settings.language === "ru" ? "Переместить" : "Move"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
