import { useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Check,
  FolderGit2,
  GitBranch,
  Minus,
  Plus,
  RefreshCw,
  RotateCcw,
} from "lucide-react";
import { gitApi } from "../api/tauri";
import type { GitFileStatus, GitStatusSummary, UiLanguage } from "../types";
import { getStrings } from "../utils/i18n";

interface GitPanelProps {
  workspacePath: string | null;
  gitStatus: GitStatusSummary | null;
  gitError?: string | null;
  language: UiLanguage;
  onRefresh: () => void;
  onOpenDiff: (filePath: string, staged: boolean) => void;
  onNotify: (msg: string) => void;
}

export function GitPanel({
  workspacePath,
  gitStatus,
  gitError,
  language,
  onRefresh,
  onOpenDiff,
  onNotify,
}: GitPanelProps) {
  const s = getStrings(language);
  const isRu = language === "ru";
  const [commitMessage, setCommitMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmDiscardPath, setConfirmDiscardPath] = useState<string | null>(null);

  const stagedFiles = (gitStatus?.files ?? []).filter((f) => f.staged);
  const unstagedFiles = (gitStatus?.files ?? []).filter((f) => f.unstaged);
  const totalChanges = stagedFiles.length + unstagedFiles.length;

  const runAction = async (fn: () => Promise<unknown>, successMsg?: string) => {
    setBusy(true);
    try {
      const res = await fn();
      if (successMsg) {
        onNotify(successMsg);
      } else if (typeof res === "string" && res.trim()) {
        onNotify(res.trim());
      }
      onRefresh();
    } catch (err) {
      onNotify(String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleCommit = async () => {
    if (!workspacePath) return;
    if (!commitMessage.trim()) {
      onNotify(isRu ? "Введите сообщение коммита." : "Enter a commit message first.");
      return;
    }
    const autoStageAll = stagedFiles.length === 0 && unstagedFiles.length > 0;
    setBusy(true);
    try {
      await gitApi.commit(workspacePath, commitMessage, autoStageAll);
      setCommitMessage("");
      onNotify(isRu ? "Изменения успешно закоммичены." : "Changes committed.");
      onRefresh();
    } catch (err) {
      onNotify(String(err));
    } finally {
      setBusy(false);
    }
  };

  const renderFileBadge = (file: GitFileStatus, staged: boolean) => {
    if (staged) return file.indexStatus;
    return file.untracked ? "U" : file.worktreeStatus;
  };

  return (
    <div className="sidebar-pane">
      <div className="sidebar-header">
        <span className="sidebar-title">{s.gitTitle}</span>
        {workspacePath && (
          <div className="sidebar-actions">
            {gitStatus?.isRepo && (
              <>
                <button
                  className="icon-btn"
                  title={isRu ? "Pull (скачать с сервера)" : "Git Pull"}
                  disabled={busy}
                  onClick={() =>
                    runAction(() => gitApi.pull(workspacePath))
                  }
                >
                  <ArrowDown size={14} />
                </button>
                <button
                  className="icon-btn"
                  title={isRu ? "Push (отправить на сервер)" : "Git Push"}
                  disabled={busy}
                  onClick={() =>
                    runAction(() => gitApi.push(workspacePath))
                  }
                >
                  <ArrowUp size={14} />
                </button>
              </>
            )}
            <button
              className="icon-btn"
              title={s.stageAll}
              disabled={busy || unstagedFiles.length === 0}
              onClick={() =>
                workspacePath && runAction(() => gitApi.stageAll(workspacePath))
              }
            >
              <Plus size={14} />
            </button>
            <button
              className="icon-btn"
              title={s.refresh}
              disabled={busy}
              onClick={onRefresh}
            >
              <RefreshCw size={14} />
            </button>
          </div>
        )}
      </div>

      {gitError && (
        <div className="git-error-banner">
          {gitError}
        </div>
      )}

      {!workspacePath ? (
        <div className="empty-sidebar">
          <p>{s.gitEmpty}</p>
        </div>
      ) : !gitStatus?.isRepo ? (
        <div className="empty-sidebar">
          <p>{s.gitNotRepo}</p>
          <button
            className="primary-btn"
            style={{ marginTop: "10px" }}
            disabled={busy}
            onClick={() =>
              void runAction(
                () => gitApi.init(workspacePath),
                isRu ? "Git-репозиторий инициализирован." : "Git repository initialized."
              )
            }
          >
            <FolderGit2 size={14} />
            <span>{isRu ? "Инициализировать Git" : "Initialize Repository"}</span>
          </button>
        </div>
      ) : (
        <div className="git-pane-body">
          <div className="git-branch-bar">
            <GitBranch size={14} />
            <span>{gitStatus.branch || "HEAD"}</span>
          </div>

          <div className="git-commit-box">
            <textarea
              className="git-commit-input"
              rows={3}
              placeholder={s.commitPlaceholder}
              value={commitMessage}
              onChange={(e) => setCommitMessage(e.target.value)}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                  e.preventDefault();
                  void handleCommit();
                }
              }}
            />
            <button
              className="primary-btn full-width"
              disabled={busy || totalChanges === 0}
              onClick={handleCommit}
            >
              <Check size={14} />
              <span>
                {stagedFiles.length > 0
                  ? `${s.commitBtn} (${stagedFiles.length})`
                  : unstagedFiles.length > 0
                  ? isRu
                    ? `${s.commitBtn} (все ${unstagedFiles.length})`
                    : `${s.commitBtn} (All ${unstagedFiles.length})`
                  : `${s.commitBtn} (0)`}
              </span>
            </button>
          </div>

          <div className="git-lists-scroll">
            <div className="git-section">
              <div className="git-section-header">
                <span>{s.stagedChanges}</span>
                <span className="count-pill">{stagedFiles.length}</span>
              </div>
              {stagedFiles.map((file) => (
                <div
                  key={`staged-${file.path}`}
                  className="git-file-row"
                  onClick={() => onOpenDiff(file.path, true)}
                >
                  <span className="git-file-name" title={file.path}>
                    {file.path}
                  </span>
                  <div className="git-row-actions">
                    <button
                      className="icon-mini-btn"
                      title="Unstage"
                      onClick={(e) => {
                        e.stopPropagation();
                        void runAction(() =>
                          gitApi.unstage(workspacePath, file.path)
                        );
                      }}
                    >
                      <Minus size={12} />
                    </button>
                  </div>
                  <span className="git-status-letter staged">
                    {renderFileBadge(file, true)}
                  </span>
                </div>
              ))}
            </div>

            <div className="git-section">
              <div className="git-section-header">
                <span>{s.unstagedChanges}</span>
                <span className="count-pill">{unstagedFiles.length}</span>
              </div>
              {unstagedFiles.map((file) => (
                <div
                  key={`unstaged-${file.path}`}
                  className="git-file-row"
                  onClick={() => onOpenDiff(file.path, false)}
                >
                  <span className="git-file-name" title={file.path}>
                    {file.path}
                  </span>
                  <div className="git-row-actions">
                    {confirmDiscardPath === file.path ? (
                      <>
                        <button
                          className="icon-mini-btn"
                          style={{ color: "#f87171", width: "auto", padding: "0 5px", fontSize: "10px" }}
                          title={isRu ? "Подтвердить откат" : "Confirm Discard"}
                          onClick={(e) => {
                            e.stopPropagation();
                            setConfirmDiscardPath(null);
                            void runAction(() =>
                              gitApi.discard(workspacePath, file.path, file.untracked)
                            );
                          }}
                        >
                          {isRu ? "Сбросить" : "Discard"}
                        </button>
                        <button
                          className="icon-mini-btn"
                          title={isRu ? "Отмена" : "Cancel"}
                          onClick={(e) => {
                            e.stopPropagation();
                            setConfirmDiscardPath(null);
                          }}
                        >
                          ✕
                        </button>
                      </>
                    ) : (
                      <button
                        className="icon-mini-btn"
                        title={isRu ? "Отменить изменения" : "Discard Changes"}
                        onClick={(e) => {
                          e.stopPropagation();
                          setConfirmDiscardPath(file.path);
                        }}
                      >
                        <RotateCcw size={12} />
                      </button>
                    )}
                    <button
                      className="icon-mini-btn"
                      title={isRu ? "В индекс (Stage)" : "Stage File"}
                      onClick={(e) => {
                        e.stopPropagation();
                        void runAction(() =>
                          gitApi.stage(workspacePath, file.path)
                        );
                      }}
                    >
                      <Plus size={12} />
                    </button>
                  </div>
                  <span
                    className={`git-status-letter ${
                      file.untracked ? "untracked" : "modified"
                    }`}
                  >
                    {renderFileBadge(file, false)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
