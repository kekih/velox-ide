import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  ExternalLink,
  FolderGit2,
  GitBranch,
  KeyRound,
  Lock,
  LogOut,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Star,
  Terminal,
  Trash2,
  Unlock,
  UploadCloud,
} from "lucide-react";
import { githubApi, pickWorkspaceFolder } from "../api/tauri";
import type { GithubAuthStatus, GithubRepoItem, UiLanguage } from "../types";

interface GithubSettingsTabProps {
  workspacePath?: string | null;
  language: UiLanguage;
  onOpenWorkspace?: (path: string) => void;
  onWorkspaceChanged?: () => void;
  onNotify: (msg: string) => void;
}

export function GithubSettingsTab({
  workspacePath,
  language,
  onOpenWorkspace,
  onWorkspaceChanged,
  onNotify,
}: GithubSettingsTabProps) {
  const isRu = language === "ru";
  const [auth, setAuth] = useState<GithubAuthStatus | null>(null);
  const [tokenInput, setTokenInput] = useState("");
  const [busy, setBusy] = useState(false);

  const [repos, setRepos] = useState<GithubRepoItem[]>([]);
  const [loadingRepos, setLoadingRepos] = useState(false);
  const [repoSearch, setRepoSearch] = useState("");

  // Create repository form
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newRepoName, setNewRepoName] = useState("");
  const [newRepoDesc, setNewRepoDesc] = useState("");
  const [newRepoPrivate, setNewRepoPrivate] = useState(false);
  const [newRepoReadme, setNewRepoReadme] = useState(true);

  // Publish current workspace form
  const [showPublishForm, setShowPublishForm] = useState(false);
  const [pubName, setPubName] = useState("");
  const [pubDesc, setPubDesc] = useState("");
  const [pubPrivate, setPubPrivate] = useState(false);

  // Quick sync form
  const [commitMsg, setCommitMsg] = useState("Update via Velox IDE");

  const loadRepos = useCallback(async () => {
    setLoadingRepos(true);
    try {
      const list = await githubApi.listRepos();
      setRepos(list);
    } catch (err) {
      onNotify(String(err));
    } finally {
      setLoadingRepos(false);
    }
  }, [onNotify]);

  const refreshAuth = useCallback(async () => {
    try {
      const status = await githubApi.authStatus();
      setAuth(status);
      if (status.connected) {
        void loadRepos();
      } else {
        setRepos([]);
      }
    } catch {
      // Ignore
    }
  }, [loadRepos]);

  useEffect(() => {
    void refreshAuth();
  }, [refreshAuth]);

  useEffect(() => {
    if (workspacePath && !pubName) {
      const folder = workspacePath.split("/").pop() || "my-project";
      setPubName(folder.replace(/[^a-zA-Z0-9._-]/g, "-"));
    }
  }, [workspacePath, pubName]);

  const filteredRepos = useMemo(() => {
    const q = repoSearch.trim().toLowerCase();
    if (!q) return repos;
    return repos.filter(
      (r) =>
        r.fullName.toLowerCase().includes(q) ||
        (r.description ?? "").toLowerCase().includes(q) ||
        (r.language ?? "").toLowerCase().includes(q)
    );
  }, [repos, repoSearch]);

  const handleLoginPat = async () => {
    if (!tokenInput.trim()) return;
    setBusy(true);
    try {
      const res = await githubApi.loginPat(tokenInput.trim());
      setAuth(res);
      setTokenInput("");
      onNotify(
        isRu
          ? `Вход в GitHub выполнен: @${res.username}`
          : `Signed in to GitHub as @${res.username}`
      );
      void loadRepos();
    } catch (err) {
      onNotify(String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleImportGhCli = async () => {
    setBusy(true);
    try {
      const res = await githubApi.importGhCli();
      setAuth(res);
      onNotify(
        isRu
          ? `Аккаунт @${res.username} импортирован из GitHub CLI`
          : `Imported @${res.username} from GitHub CLI`
      );
      void loadRepos();
    } catch (err) {
      onNotify(String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleLogout = async () => {
    await githubApi.logout().catch(() => {});
    setRepos([]);
    await refreshAuth();
    onNotify(isRu ? "Вы вышли из GitHub" : "Signed out of GitHub");
  };

  const handleCreateRepo = async () => {
    if (!newRepoName.trim()) return;
    setBusy(true);
    try {
      const created = await githubApi.createRepo({
        name: newRepoName.trim(),
        description: newRepoDesc.trim() || undefined,
        private: newRepoPrivate,
        autoInit: newRepoReadme,
      });
      setNewRepoName("");
      setNewRepoDesc("");
      setShowCreateForm(false);
      onNotify(`Created ${created.fullName}`);
      void loadRepos();
    } catch (err) {
      onNotify(String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleCloneRepo = async (repo: GithubRepoItem) => {
    const parent = await pickWorkspaceFolder();
    if (!parent) return;
    setBusy(true);
    try {
      const clonedPath = await githubApi.cloneRepo({
        repoOrUrl: repo.cloneUrl,
        targetParentDir: parent,
        folderName: repo.name,
      });
      onNotify(
        isRu
          ? `Репозиторий скачан в ${clonedPath}`
          : `Cloned repository to ${clonedPath}`
      );
      if (
        onOpenWorkspace &&
        window.confirm(
          isRu
            ? `Открыть клонированный репозиторий "${repo.name}" в Velox IDE?`
            : `Open cloned repository "${repo.name}" in Velox IDE?`
        )
      ) {
        onOpenWorkspace(clonedPath);
      }
    } catch (err) {
      onNotify(String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteRepo = async (repo: GithubRepoItem) => {
    const ok = window.confirm(
      isRu
        ? `Удалить репозиторий ${repo.fullName} на GitHub навсегда?`
        : `Permanently delete ${repo.fullName} from GitHub?`
    );
    if (!ok) return;
    setBusy(true);
    try {
      await githubApi.deleteRepo(repo.fullName);
      setRepos((prev) => prev.filter((r) => r.id !== repo.id));
      onNotify(`Deleted ${repo.fullName}`);
    } catch (err) {
      onNotify(String(err));
    } finally {
      setBusy(false);
    }
  };

  const handlePushWorkspace = async () => {
    if (!workspacePath) return;
    setBusy(true);
    try {
      const msg = await githubApi.pushRepo({
        repoPath: workspacePath,
        commitMessage: commitMsg.trim() || undefined,
        stageAll: true,
      });
      onWorkspaceChanged?.();
      onNotify(msg || "Pushed to GitHub");
    } catch (err) {
      onNotify(String(err));
    } finally {
      setBusy(false);
    }
  };

  const handlePullWorkspace = async () => {
    if (!workspacePath) return;
    setBusy(true);
    try {
      const msg = await githubApi.pullRepo(workspacePath);
      onWorkspaceChanged?.();
      onNotify(msg || "Pulled from GitHub");
    } catch (err) {
      onNotify(String(err));
    } finally {
      setBusy(false);
    }
  };

  const handlePublishWorkspace = async () => {
    if (!workspacePath || !pubName.trim()) return;
    setBusy(true);
    try {
      const created = await githubApi.publishWorkspace({
        workspacePath,
        repoName: pubName.trim(),
        description: pubDesc.trim() || undefined,
        private: pubPrivate,
      });
      setShowPublishForm(false);
      onWorkspaceChanged?.();
      onNotify(`Published to ${created.htmlUrl}`);
      void loadRepos();
    } catch (err) {
      onNotify(String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="settings-section">
      <div className="settings-section-head">
        <h3>
          {isRu
            ? "GitHub Аккаунт, Репозитории и ИИ-интеграция"
            : "GitHub Account, Repositories & AI Integration"}
        </h3>
        {auth?.connected && (
          <div style={{ display: "flex", gap: 6 }}>
            <button
              className="secondary-btn"
              disabled={loadingRepos}
              onClick={() => void loadRepos()}
            >
              <RefreshCw size={13} />
              <span>{isRu ? "Обновить" : "Refresh"}</span>
            </button>
            <button className="secondary-btn" onClick={() => void handleLogout()}>
              <LogOut size={13} />
              <span>{isRu ? "Выйти" : "Sign Out"}</span>
            </button>
          </div>
        )}
      </div>

      {!auth?.connected ? (
        <div className="github-auth-card">
          <div className="github-auth-header">
            <KeyRound size={18} color="var(--accent)" />
            <div>
              <strong>
                {isRu ? "Войдите в свой аккаунт GitHub" : "Sign in to your GitHub account"}
              </strong>
              <p className="setting-desc" style={{ maxWidth: "none" }}>
                {isRu
                  ? "После входа вы сможете просматривать, создавать, клонировать и пушить репозитории прямо из IDE, а ИИ-агент получит инструменты для работы с вашим GitHub."
                  : "Once connected, browse, create, clone, pull, and push GitHub repositories directly inside Velox IDE — and let the AI Agent manage them for you."}
              </p>
            </div>
          </div>

          <div className="github-login-methods">
            <div className="github-token-row">
              <input
                type="password"
                className="setting-text-input"
                placeholder={
                  isRu
                    ? "Вставьте GitHub Personal Access Token (ghp_... / github_pat_...)"
                    : "Paste GitHub Personal Access Token (ghp_... / github_pat_...)"
                }
                value={tokenInput}
                onChange={(e) => setTokenInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void handleLoginPat();
                }}
              />
              <button
                className="primary-btn"
                disabled={busy || !tokenInput.trim()}
                onClick={() => void handleLoginPat()}
              >
                {isRu ? "Войти" : "Sign In"}
              </button>
            </div>

            <div className="github-quick-actions">
              <a
                className="secondary-btn"
                href="https://github.com/settings/tokens/new?description=Velox%20IDE&scopes=repo,read:user,workflow,delete_repo"
                target="_blank"
                rel="noreferrer"
              >
                <ExternalLink size={13} />
                <span>
                  {isRu ? "Создать токен на GitHub (1 клик)" : "Create Token on GitHub"}
                </span>
              </a>

              {auth?.ghCliAvailable && (
                <button
                  className="secondary-btn"
                  disabled={busy}
                  onClick={() => void handleImportGhCli()}
                >
                  <Terminal size={13} />
                  <span>
                    {isRu ? "Импортировать из GitHub CLI (gh)" : "Import from gh CLI"}
                  </span>
                </button>
              )}
            </div>
          </div>
        </div>
      ) : (
        <>
          <div className="github-profile-card">
            <div className="github-profile-left">
              {auth.avatarUrl ? (
                <img
                  src={auth.avatarUrl}
                  alt={auth.username}
                  className="github-avatar"
                />
              ) : (
                <div className="github-avatar-fallback">
                  {auth.username.charAt(0).toUpperCase()}
                </div>
              )}
              <div>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <strong>{auth.name || auth.username}</strong>
                  <span className="github-handle">@{auth.username}</span>
                  <span className="github-ai-badge">
                    <Sparkles size={11} />
                    <span>{isRu ? "ИИ-агент подключён" : "AI Agent Ready"}</span>
                  </span>
                </div>
                <div className="setting-desc" style={{ maxWidth: "none" }}>
                  {isRu
                    ? "ИИ-агент может смотреть список репо, клонировать, коммитить, пушить, создавать Issues и PR."
                    : "AI Agent can list repos, clone, commit & push, pull, create Issues and PRs."}
                </div>
              </div>
            </div>
            {auth.htmlUrl && (
              <a
                className="secondary-btn"
                href={auth.htmlUrl}
                target="_blank"
                rel="noreferrer"
              >
                <ExternalLink size={13} />
                <span>GitHub</span>
              </a>
            )}
          </div>

          {workspacePath && (
            <div className="github-workspace-card">
              <div className="github-card-head">
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <GitBranch size={14} color="var(--accent)" />
                  <strong>
                    {isRu ? "Текущий проект:" : "Current Workspace:"}{" "}
                    <code>{workspacePath.split("/").pop()}</code>
                  </strong>
                </div>
                <button
                  className="secondary-btn mini"
                  onClick={() => setShowPublishForm((v) => !v)}
                >
                  <UploadCloud size={12} />
                  <span>
                    {isRu ? "Опубликовать как новый репо" : "Publish New Repo"}
                  </span>
                </button>
              </div>

              {showPublishForm && (
                <div className="github-inline-form">
                  <div className="github-form-row">
                    <input
                      type="text"
                      className="setting-text-input"
                      placeholder={isRu ? "Название репозитория" : "Repository name"}
                      value={pubName}
                      onChange={(e) => setPubName(e.target.value)}
                    />
                    <input
                      type="text"
                      className="setting-text-input"
                      placeholder={isRu ? "Описание (опционально)" : "Description (optional)"}
                      value={pubDesc}
                      onChange={(e) => setPubDesc(e.target.value)}
                    />
                  </div>
                  <div className="github-form-actions">
                    <label className="inline-check">
                      <input
                        type="checkbox"
                        checked={pubPrivate}
                        onChange={(e) => setPubPrivate(e.target.checked)}
                      />
                      <span>{isRu ? "Приватный (Private)" : "Private repository"}</span>
                    </label>
                    <button
                      className="primary-btn"
                      disabled={busy || !pubName.trim()}
                      onClick={() => void handlePublishWorkspace()}
                    >
                      <UploadCloud size={13} />
                      <span>{isRu ? "Создать и запушить" : "Create & Push"}</span>
                    </button>
                  </div>
                </div>
              )}

              <div className="github-sync-row">
                <input
                  type="text"
                  className="setting-text-input"
                  placeholder={isRu ? "Сообщение коммита..." : "Commit message..."}
                  value={commitMsg}
                  onChange={(e) => setCommitMsg(e.target.value)}
                />
                <button
                  className="primary-btn"
                  disabled={busy}
                  onClick={() => void handlePushWorkspace()}
                >
                  <ArrowUpFromLine size={13} />
                  <span>{isRu ? "Commit & Push" : "Commit & Push"}</span>
                </button>
                <button
                  className="secondary-btn"
                  disabled={busy}
                  onClick={() => void handlePullWorkspace()}
                >
                  <ArrowDownToLine size={13} />
                  <span>Pull</span>
                </button>
              </div>
            </div>
          )}

          <div className="github-repos-toolbar">
            <div className="settings-search-box" style={{ flex: 1 }}>
              <Search size={13} />
              <input
                type="text"
                placeholder={
                  isRu
                    ? `Поиск среди репозиториев (${repos.length})...`
                    : `Filter repositories (${repos.length})...`
                }
                value={repoSearch}
                onChange={(e) => setRepoSearch(e.target.value)}
              />
            </div>
            <button
              className="primary-btn"
              onClick={() => setShowCreateForm((v) => !v)}
            >
              <Plus size={13} />
              <span>{isRu ? "Новый репозиторий" : "New Repository"}</span>
            </button>
          </div>

          {showCreateForm && (
            <div className="github-inline-form">
              <div className="github-form-row">
                <input
                  type="text"
                  className="setting-text-input"
                  placeholder={isRu ? "Имя репозитория" : "Repository name"}
                  value={newRepoName}
                  onChange={(e) => setNewRepoName(e.target.value)}
                />
                <input
                  type="text"
                  className="setting-text-input"
                  placeholder={isRu ? "Описание" : "Description"}
                  value={newRepoDesc}
                  onChange={(e) => setNewRepoDesc(e.target.value)}
                />
              </div>
              <div className="github-form-actions">
                <label className="inline-check">
                  <input
                    type="checkbox"
                    checked={newRepoPrivate}
                    onChange={(e) => setNewRepoPrivate(e.target.checked)}
                  />
                  <span>{isRu ? "Приватный" : "Private"}</span>
                </label>
                <label className="inline-check">
                  <input
                    type="checkbox"
                    checked={newRepoReadme}
                    onChange={(e) => setNewRepoReadme(e.target.checked)}
                  />
                  <span>README.md</span>
                </label>
                <button
                  className="primary-btn"
                  disabled={busy || !newRepoName.trim()}
                  onClick={() => void handleCreateRepo()}
                >
                  {isRu ? "Создать на GitHub" : "Create on GitHub"}
                </button>
              </div>
            </div>
          )}

          <div className="github-repo-list">
            {loadingRepos && repos.length === 0 ? (
              <div className="setting-desc">
                {isRu ? "Загрузка репозиториев..." : "Loading repositories..."}
              </div>
            ) : filteredRepos.length === 0 ? (
              <div className="setting-desc">
                {isRu ? "Репозитории не найдены." : "No matching repositories found."}
              </div>
            ) : (
              filteredRepos.map((repo) => (
                <div key={repo.id} className="github-repo-card">
                  <div className="github-repo-info">
                    <div className="github-repo-title-row">
                      <FolderGit2 size={14} color="var(--accent)" />
                      <strong>{repo.fullName}</strong>
                      <span className={`github-vis-pill ${repo.private ? "priv" : "pub"}`}>
                        {repo.private ? <Lock size={10} /> : <Unlock size={10} />}
                        <span>{repo.private ? "Private" : "Public"}</span>
                      </span>
                      {repo.language && (
                        <span className="github-meta-pill">{repo.language}</span>
                      )}
                      {repo.stargazersCount > 0 && (
                        <span className="github-meta-pill">
                          <Star size={10} /> {repo.stargazersCount}
                        </span>
                      )}
                    </div>
                    {repo.description && (
                      <div className="github-repo-desc">{repo.description}</div>
                    )}
                  </div>

                  <div className="github-repo-actions">
                    <button
                      className="secondary-btn mini"
                      disabled={busy}
                      onClick={() => void handleCloneRepo(repo)}
                      title={
                        isRu
                          ? "Скачать (git clone) на компьютер"
                          : "Clone repository locally"
                      }
                    >
                      <ArrowDownToLine size={12} />
                      <span>{isRu ? "Скачать" : "Clone"}</span>
                    </button>
                    <a
                      className="icon-btn"
                      href={repo.htmlUrl}
                      target="_blank"
                      rel="noreferrer"
                      title="Open on GitHub"
                    >
                      <ExternalLink size={13} />
                    </a>
                    <button
                      className="icon-btn"
                      disabled={busy}
                      onClick={() => void handleDeleteRepo(repo)}
                      title={isRu ? "Удалить репозиторий" : "Delete repository"}
                    >
                      <Trash2 size={13} color="var(--red)" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </>
      )}
    </section>
  );
}
