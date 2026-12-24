import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Copy,
  ExternalLink,
  FolderGit2,
  GitBranch,
  Globe,
  KeyRound,
  Lock,
  LogOut,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Star,
  Trash2,
  Unlock,
  UploadCloud,
} from "lucide-react";
import { fsApi, githubApi, pickWorkspaceFolder } from "../api/tauri";
import type {
  GithubAuthStatus,
  GithubDeviceCodeInfo,
  GithubRepoItem,
  UiLanguage,
} from "../types";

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
  const [showPatBox, setShowPatBox] = useState(false);
  const [showDeviceBox, setShowDeviceBox] = useState(false);
  const [oauthClientId, setOauthClientId] = useState(
    () => localStorage.getItem("velox.githubOAuthClientId") || ""
  );
  const [deviceInfo, setDeviceInfo] = useState<GithubDeviceCodeInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const pollTimerRef = useRef<number | null>(null);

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

  const [isAndroid, setIsAndroid] = useState(false);

  useEffect(() => {
    void fsApi
      .isMobilePlatform()
      .then(setIsAndroid)
      .catch(() => {});
  }, []);

  useEffect(() => {
    localStorage.setItem("velox.githubOAuthClientId", oauthClientId);
  }, [oauthClientId]);

  useEffect(() => {
    return () => {
      if (pollTimerRef.current) window.clearInterval(pollTimerRef.current);
    };
  }, []);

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
      let status = await githubApi.authStatus();
      if (
        !status.connected &&
        localStorage.getItem("velox.githubSignedOut") !== "1"
      ) {
        try {
          status = await githubApi.autoConnect(false);
        } catch {
          // Silent auto-connect unavailable; show buttons
        }
      }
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

  const handleOneClickConnect = async () => {
    setBusy(true);
    localStorage.removeItem("velox.githubSignedOut");

    const bridge = (
      window as unknown as {
        VeloxAndroidUpdater?: {
          startGithubAuth?: (url: string) => void;
          openUrl?: (url: string) => void;
        };
        __veloxReceiveGithubToken?: (token: string) => void;
        __veloxGithubAuthClosed?: () => void;
      }
    );

    if (isAndroid || bridge.VeloxAndroidUpdater?.startGithubAuth) {
      const authUrl =
        "https://github.com/settings/tokens/new?description=Velox%20IDE%20Android&scopes=repo,read:user,workflow,delete_repo";

      if (bridge.VeloxAndroidUpdater?.startGithubAuth) {
        bridge.__veloxReceiveGithubToken = (token: string) => {
          void githubApi
            .loginPat(token)
            .then((res) => {
              setAuth(res);
              setBusy(false);
              onNotify(
                isRu
                  ? `Вход в GitHub выполнен: @${res.username}`
                  : `Signed in to GitHub as @${res.username}`
              );
              void loadRepos();
            })
            .catch((err) => {
              setBusy(false);
              onNotify(String(err));
            });
        };
        bridge.__veloxGithubAuthClosed = () => {
          setBusy(false);
        };
        bridge.VeloxAndroidUpdater.startGithubAuth(authUrl);
        return;
      }

      if (bridge.VeloxAndroidUpdater?.openUrl) {
        bridge.VeloxAndroidUpdater.openUrl(authUrl);
      } else {
        window.open(authUrl, "_blank", "noopener,noreferrer");
      }
      setShowPatBox(true);
      setBusy(false);
      onNotify(
        isRu
          ? "Подтвердите доступ в GitHub и вставьте токен (на новых сборках Android подтянется автоматически)."
          : "Authorize GitHub in browser."
      );
      return;
    }

    try {
      const res = await githubApi.autoConnect(true);
      setAuth(res);
      onNotify(
        isRu
          ? `Вход выполнен автоматически: @${res.username}`
          : `Signed in automatically as @${res.username}`
      );
      void loadRepos();
    } catch (err) {
      setShowDeviceBox(true);
      setShowPatBox(true);
      onNotify(String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleStartDeviceFlow = async () => {
    if (!oauthClientId.trim()) {
      onNotify(
        isRu
          ? "Введите OAuth Client ID (или нажмите «Войти в 1 клик» для системного браузерного OAuth)."
          : "Enter a GitHub OAuth Client ID first."
      );
      return;
    }
    setBusy(true);
    localStorage.removeItem("velox.githubSignedOut");
    try {
      const info = await githubApi.deviceStart(oauthClientId.trim());
      setDeviceInfo(info);
      void navigator.clipboard?.writeText(info.userCode).catch(() => {});
      window.open(info.verificationUri, "_blank", "noopener,noreferrer");

      if (pollTimerRef.current) window.clearInterval(pollTimerRef.current);
      const stepMs = Math.max(5000, (info.interval || 5) * 1000);
      pollTimerRef.current = window.setInterval(() => {
        void githubApi
          .devicePoll(oauthClientId.trim(), info.deviceCode)
          .then((res) => {
            if (res.status === "authorized" && res.auth) {
              if (pollTimerRef.current) {
                window.clearInterval(pollTimerRef.current);
                pollTimerRef.current = null;
              }
              setDeviceInfo(null);
              setAuth(res.auth);
              onNotify(
                isRu
                  ? `Аккаунт @${res.auth.username} подключён через GitHub API!`
                  : `Signed in via GitHub OAuth as @${res.auth.username}!`
              );
              void loadRepos();
            } else if (res.status === "expired" || res.status === "error") {
              if (pollTimerRef.current) {
                window.clearInterval(pollTimerRef.current);
                pollTimerRef.current = null;
              }
              setDeviceInfo(null);
              onNotify(res.message || "Device authentication expired");
            }
          })
          .catch(() => {});
      }, stepMs);
    } catch (err) {
      onNotify(String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleLoginPat = async () => {
    if (!tokenInput.trim()) return;
    setBusy(true);
    localStorage.removeItem("velox.githubSignedOut");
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

  const handleLogout = async () => {
    if (pollTimerRef.current) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    localStorage.setItem("velox.githubSignedOut", "1");
    await githubApi.logout().catch(() => {});
    setRepos([]);
    setDeviceInfo(null);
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
    let parent: string | null = null;
    if (isAndroid) {
      parent = await fsApi.getMobileProjectsRoot().catch(() => null);
    } else {
      parent = await pickWorkspaceFolder();
    }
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
            <Globe size={20} color="var(--accent)" />
            <div>
              <strong>
                {isRu ? "Быстрый вход в GitHub аккаунт" : "Quick Sign In to GitHub"}
              </strong>
              <p className="setting-desc" style={{ maxWidth: "none" }}>
                {isRu
                  ? "Нажмите одну кнопку: IDE автоматически подтянет сессию (через системный OAuth / Git Credential Manager / gh) либо откроет вход через браузер."
                  : "Click once to connect automatically via system browser OAuth / Git Credential Manager / gh CLI, or use GitHub OAuth Device Flow."}
              </p>
            </div>
          </div>

          <div className="github-quick-actions">
            <button
              className="primary-btn"
              disabled={busy}
              onClick={() => void handleOneClickConnect()}
            >
              <Sparkles size={14} />
              <span>
                {busy
                  ? isRu
                    ? "Подключение..."
                    : "Connecting..."
                  : isRu
                  ? "Войти в GitHub в 1 клик (Авто)"
                  : "Sign In with GitHub (Auto / 1-Click)"}
              </span>
            </button>

            <button
              className="secondary-btn"
              onClick={() => setShowDeviceBox((v) => !v)}
            >
              <Globe size={13} />
              <span>
                {isRu ? "Вход через браузер (OAuth Code)" : "Browser OAuth Flow"}
              </span>
            </button>

            <button
              className="secondary-btn"
              onClick={() => setShowPatBox((v) => !v)}
            >
              <KeyRound size={13} />
              <span>{isRu ? "По токену (PAT)" : "Use Token (PAT)"}</span>
            </button>
          </div>

          {showDeviceBox && (
            <div className="github-inline-form">
              <div className="github-form-row">
                <input
                  type="text"
                  className="setting-text-input"
                  placeholder="GitHub OAuth App Client ID (e.g. Ov23li...)"
                  value={oauthClientId}
                  onChange={(e) => setOauthClientId(e.target.value)}
                />
                <button
                  className="primary-btn"
                  disabled={busy || !oauthClientId.trim()}
                  onClick={() => void handleStartDeviceFlow()}
                >
                  <ExternalLink size={13} />
                  <span>
                    {isRu ? "Войти через браузер" : "Authorize in Browser"}
                  </span>
                </button>
              </div>
              {deviceInfo && (
                <div className="github-device-code-box">
                  <span>
                    {isRu ? "Код подтверждения:" : "Verification Code:"}
                  </span>
                  <code>{deviceInfo.userCode}</code>
                  <button
                    className="secondary-btn mini"
                    onClick={() => {
                      void navigator.clipboard?.writeText(deviceInfo.userCode);
                      onNotify("Code copied!");
                    }}
                  >
                    <Copy size={11} />
                  </button>
                  <a
                    className="secondary-btn mini"
                    href={deviceInfo.verificationUri}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {isRu ? "Открыть GitHub" : "Open GitHub"}
                  </a>
                </div>
              )}
            </div>
          )}

          {showPatBox && (
            <div className="github-inline-form">
              <div className="github-token-row">
                <input
                  type="password"
                  className="setting-text-input"
                  placeholder={
                    isRu
                      ? "Вставьте GitHub Token (ghp_... / github_pat_...)"
                      : "Paste GitHub Token (ghp_... / github_pat_...)"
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
                  {isRu ? "Войти по токену" : "Sign In"}
                </button>
                <a
                  className="secondary-btn"
                  href="https://github.com/settings/tokens/new?description=Velox%20IDE&scopes=repo,read:user,workflow,delete_repo"
                  target="_blank"
                  rel="noreferrer"
                >
                  <ExternalLink size={13} />
                  <span>{isRu ? "Создать токен" : "Get Token"}</span>
                </a>
              </div>
            </div>
          )}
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
                    ? "ИИ-агент может смотреть список репо, клонировать, коммитить, пушить, менять режимы IDE, создавать Issues и PR."
                    : "AI Agent can list repos, clone, commit & push, switch IDE modes, create Issues and PRs."}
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
