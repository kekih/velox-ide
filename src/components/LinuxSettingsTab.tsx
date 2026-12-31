import { useCallback, useEffect, useState } from "react";
import { listenEvent as listen } from "../api/bridge";
import {
  Activity,
  CheckCircle2,
  Download,
  FileCode2,
  FilePlus2,
  FolderOpen,
  FolderPlus,
  Globe,
  HardDrive,
  KeyRound,
  Package,
  Play,
  RefreshCw,
  Save,
  Server,
  Shield,
  Smartphone,
  Square,
  Terminal,
  Trash2,
  Wifi,
} from "lucide-react";
import { linuxApi } from "../api/tauri";
import type {
  FileEntry,
  LinuxConfig,
  LinuxDiagnostics,
  LinuxDistro,
  LinuxExecOutput,
  LinuxInstallProgress,
  LinuxRunningTask,
  LinuxStatus,
  UiLanguage,
} from "../types";

interface LinuxSettingsTabProps {
  language: UiLanguage;
  workspacePath?: string | null;
  onOpenWorkspace?: (path: string) => void;
  onOpenFile?: (path: string) => void;
  onOpenLinuxTerminal?: () => void;
  onNotify: (msg: string) => void;
}

const DEFAULT_CONFIG: LinuxConfig = {
  distro: "ubuntu",
  dnsPreset: "1.1.1.1",
  customDns: "1.1.1.1, 8.8.8.8",
  vpnMode: "system_tun",
  vpnMtu: 1280,
  vpnAllowLan: true,
  proxyEnabled: false,
  proxyUrl: "",
  syncIdeProxy: true,
  rootPassword: "",
  aptMirror: "",
  mountWorkspace: true,
  mountSdcard: true,
  noSeccomp: true,
  shell: "/bin/bash",
  hostname: "velox-linux",
  startupEnv: "",
};

export function LinuxSettingsTab({
  language,
  workspacePath,
  onOpenWorkspace,
  onOpenFile,
  onOpenLinuxTerminal,
  onNotify,
}: LinuxSettingsTabProps) {
  const isRu = language === "ru";
  const [status, setStatus] = useState<LinuxStatus | null>(null);
  const [cfg, setCfg] = useState<LinuxConfig>(DEFAULT_CONFIG);
  const [customUrl, setCustomUrl] = useState("");
  const [installingDistro, setInstallingDistro] = useState<LinuxDistro | null>(null);
  const [installProgress, setInstallProgress] = useState<LinuxInstallProgress | null>(null);
  const [saving, setSaving] = useState(false);

  // Diagnostics & running background tasks
  const [diag, setDiag] = useState<LinuxDiagnostics | null>(null);
  const [diagBusy, setDiagBusy] = useState(false);
  const [runningTasks, setRunningTasks] = useState<LinuxRunningTask[]>([]);
  const [stackBusy, setStackBusy] = useState<string | null>(null);

  // Container filesystem explorer
  const [fsSubPath, setFsSubPath] = useState("/");
  const [fsEntries, setFsEntries] = useState<FileEntry[]>([]);
  const [fsError, setFsError] = useState<string | null>(null);

  // Container command / server runner
  const [cmdInput, setCmdInput] = useState("uname -a && cat /etc/os-release | head -n 4");
  const [cmdBackground, setCmdBackground] = useState(false);
  const [cmdRunning, setCmdRunning] = useState(false);
  const [bgRunId, setBgRunId] = useState<string | null>(null);
  const [cmdOutput, setCmdOutput] = useState("");

  const refreshRunningTasks = useCallback(async () => {
    try {
      const list = await linuxApi.listRunning();
      setRunningTasks(list);
    } catch {
      // ignore
    }
  }, []);

  const refresh = useCallback(async () => {
    try {
      const s = await linuxApi.status();
      setStatus(s);
      setCfg(s.config);
      void refreshRunningTasks();
    } catch (err) {
      onNotify(String(err));
    }
  }, [onNotify, refreshRunningTasks]);

  const loadContainerFs = useCallback(
    async (sub: string, distro?: LinuxDistro) => {
      setFsError(null);
      setFsSubPath(sub);
      try {
        const list = await linuxApi.listFs(distro, sub);
        setFsEntries(list);
      } catch (err) {
        setFsEntries([]);
        setFsError(String(err));
      }
    },
    []
  );

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (!status) return;
    const active = (cfg.distro === "debian" ? "debian" : "ubuntu") as LinuxDistro;
    const installed =
      active === "debian" ? status.debianInstalled : status.ubuntuInstalled;
    if (installed) {
      void loadContainerFs(fsSubPath, active);
    } else {
      setFsEntries([]);
    }
  }, [status?.ubuntuInstalled, status?.debianInstalled, cfg.distro]);

  useEffect(() => {
    let unlistenInstall: (() => void) | undefined;
    let unlistenExec: (() => void) | undefined;
    void listen<LinuxInstallProgress>("linux-install-progress", (ev) => {
      setInstallProgress(ev.payload);
    }).then((u) => {
      unlistenInstall = u;
    });
    void listen<LinuxExecOutput>("linux-exec-output", (ev) => {
      setCmdOutput((prev) => {
        const next = prev + ev.payload.text;
        return next.length > 24000 ? next.slice(-24000) : next;
      });
      if (ev.payload.stream === "status") {
        void refreshRunningTasks();
      }
    }).then((u) => {
      unlistenExec = u;
    });
    return () => {
      unlistenInstall?.();
      unlistenExec?.();
    };
  }, [refreshRunningTasks]);

  const activeDistro: LinuxDistro = cfg.distro === "debian" ? "debian" : "ubuntu";
  const activeInstalled =
    activeDistro === "debian"
      ? Boolean(status?.debianInstalled)
      : Boolean(status?.ubuntuInstalled);

  const runDiagnostics = async (target?: LinuxDistro) => {
    setDiagBusy(true);
    try {
      const res = await linuxApi.diagnostics(target ?? activeDistro);
      setDiag(res);
    } catch (err) {
      onNotify(String(err));
    } finally {
      setDiagBusy(false);
    }
  };

  const handleInstall = async (distro: LinuxDistro) => {
    setInstallingDistro(distro);
    setInstallProgress({
      distro,
      stage: "start",
      percent: 2,
      message: isRu
        ? `Начинаем установку ${distro}...`
        : `Starting ${distro} install...`,
    });
    try {
      const next = await linuxApi.install(distro, customUrl.trim() || undefined);
      setStatus(next);
      setCfg(next.config);
      onNotify(
        isRu
          ? `Контейнер ${distro.toUpperCase()} установлен и готов!`
          : `${distro.toUpperCase()} container installed & ready!`
      );
      void loadContainerFs("/", distro);
      void runDiagnostics(distro);
    } catch (err) {
      onNotify(String(err));
    } finally {
      setInstallingDistro(null);
    }
  };

  const handleRemove = async (distro: LinuxDistro) => {
    if (
      !window.confirm(
        isRu
          ? `Удалить контейнер ${distro.toUpperCase()} с устройства?`
          : `Delete ${distro.toUpperCase()} container rootfs?`
      )
    ) {
      return;
    }
    try {
      const next = await linuxApi.remove(distro);
      setStatus(next);
      setDiag(null);
      onNotify(isRu ? `${distro} удалён` : `${distro} removed`);
    } catch (err) {
      onNotify(String(err));
    }
  };

  const handleSaveConfig = async (overrideCfg?: LinuxConfig) => {
    const payload = overrideCfg ?? cfg;
    setSaving(true);
    try {
      const next = await linuxApi.saveConfig(payload);
      setStatus(next);
      setCfg(next.config);
      onNotify(
        isRu
          ? "Настройки Linux (DNS, VPN, прокси, root, ФС) применены!"
          : "Linux settings saved & applied to container!"
      );
    } catch (err) {
      onNotify(String(err));
    } finally {
      setSaving(false);
    }
  };

  const runCmd = async (overrideCmd?: string, asBackground?: boolean) => {
    const command = (overrideCmd ?? cmdInput).trim();
    if (!command) return;
    const isBg = asBackground ?? cmdBackground;
    setCmdRunning(true);
    setCmdOutput(`$ ${command}\n`);
    try {
      const res = await linuxApi.exec({
        command,
        distro: activeDistro,
        workspacePath,
        background: isBg,
        timeoutSecs: 240,
      });
      if (res.background) {
        setBgRunId(res.runId);
        setCmdOutput((p) => p + `[Running in background: ${res.runId}]\n`);
        void refreshRunningTasks();
      } else {
        setCmdOutput((p) =>
          p
            ? p + `\n[exit ${res.exitCode}]\n`
            : `${res.stdout}${res.stderr}\n[exit ${res.exitCode}]\n`
        );
      }
    } catch (err) {
      setCmdOutput((p) => p + `\nError: ${String(err)}\n`);
    } finally {
      setCmdRunning(false);
    }
  };

  const handleBootstrapStack = async (stack: string, label: string) => {
    setStackBusy(stack);
    setCmdOutput(`$ installing ${label}...\n`);
    try {
      const res = await linuxApi.bootstrapDev(activeDistro, stack);
      setCmdOutput((p) => `${p}\n[exit ${res.exitCode}]\n`);
      if (res.exitCode === 0) {
        onNotify(
          isRu ? `Установлено: ${label}` : `Installed ${label}`
        );
        void runDiagnostics(activeDistro);
        void refresh();
      } else {
        onNotify(
          isRu
            ? `Установка "${label}" завершилась с кодом ${res.exitCode}`
            : `Stack "${label}" exited with code ${res.exitCode}`
        );
      }
    } catch (err) {
      setCmdOutput((p) => `${p}\nError: ${String(err)}\n`);
      onNotify(String(err));
    } finally {
      setStackBusy(null);
    }
  };

  const handleAptClean = async () => {
    setStackBusy("clean");
    try {
      await linuxApi.aptClean(activeDistro);
      onNotify(isRu ? "Кэш APT очищен" : "APT cache cleaned");
      void refresh();
    } catch (err) {
      onNotify(String(err));
    } finally {
      setStackBusy(null);
    }
  };

  const stopBg = async (targetRunId?: string) => {
    const rid = targetRunId ?? bgRunId;
    if (!rid) return;
    try {
      await linuxApi.stopExec(rid);
      if (rid === bgRunId) setBgRunId(null);
      setCmdOutput((p) => p + `\n[Process ${rid} stopped]\n`);
      void refreshRunningTasks();
    } catch (err) {
      onNotify(String(err));
    }
  };

  const navigateFs = (sub: string) => {
    void loadContainerFs(sub, activeDistro);
  };

  const parentFs = () => {
    if (fsSubPath === "/") return;
    const clean = fsSubPath.replace(/\/+$/, "");
    const idx = clean.lastIndexOf("/");
    navigateFs(idx <= 0 ? "/" : clean.slice(0, idx));
  };

  const handleCreateContainerEntry = async (isDir: boolean) => {
    const promptLabel = isDir
      ? isRu
        ? `Создать папку в ${fsSubPath}:`
        : `New folder name in ${fsSubPath}:`
      : isRu
      ? `Создать файл в ${fsSubPath}:`
      : `New file name in ${fsSubPath}:`;
    const name = window.prompt(promptLabel)?.trim();
    if (!name) return;
    const targetSub =
      fsSubPath === "/" ? `/${name}` : `${fsSubPath.replace(/\/+$/, "")}/${name}`;
    try {
      await linuxApi.createEntry(activeDistro, targetSub, isDir);
      void loadContainerFs(fsSubPath, activeDistro);
    } catch (err) {
      onNotify(String(err));
    }
  };

  const handleDeleteContainerEntry = async (entry: FileEntry) => {
    const targetSub =
      fsSubPath === "/"
        ? `/${entry.name}`
        : `${fsSubPath.replace(/\/+$/, "")}/${entry.name}`;
    if (
      !window.confirm(
        isRu
          ? `Удалить "${targetSub}" внутри контейнера?`
          : `Delete "${targetSub}" inside container?`
      )
    ) {
      return;
    }
    try {
      await linuxApi.deleteEntry(activeDistro, targetSub);
      void loadContainerFs(fsSubPath, activeDistro);
    } catch (err) {
      onNotify(String(err));
    }
  };

  return (
    <section className="settings-section">
      <div className="settings-section-head">
        <div>
          <h3>
            <Smartphone size={16} style={{ verticalAlign: "text-bottom", marginRight: 6 }} />
            {isRu
              ? "Linux-подсистема на Android (Debian / Ubuntu)"
              : "Android Linux Subsystem (Debian / Ubuntu)"}
          </h3>
          <p className="setting-desc" style={{ marginTop: 4 }}>
            {isRu
              ? "Полноценный ARM64 Linux-контейнер прямо в телефоне: интерактивный PTY-терминал, сборка кода, apt, Python/Node/GCC/Rust/Java, локальный хостинг серверов, настройка интернета, VPN, прокси, root-пароля и доступ для ИИ-агента."
              : "Full ARM64 Linux container on your phone: interactive PTY terminal, apt packages, builds, local hosting, internet/DNS, VPN, proxy, root password, and full AI Agent access."}
          </p>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {onOpenLinuxTerminal && (
            <button className="primary-btn" onClick={onOpenLinuxTerminal}>
              <Terminal size={13} />
              <span>{isRu ? "Терминал Linux" : "Linux Terminal"}</span>
            </button>
          )}
          <button className="secondary-btn" onClick={() => void refresh()}>
            <RefreshCw size={13} />
            <span>{isRu ? "Обновить" : "Refresh"}</span>
          </button>
        </div>
      </div>

      {/* PRoot runtime & Diagnostics */}
      {status && (
        <div className="lsp-server-card" style={{ marginBottom: 14 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
            <span>
              <strong>PRoot Runtime:</strong>{" "}
              {status.prootReady ? (
                <span style={{ color: "#22c55e" }}>
                  <CheckCircle2 size={13} style={{ verticalAlign: "middle", marginRight: 4 }} />
                  {isRu ? "Готов (ARM64 NDK + PTY + Loader)" : "Ready (ARM64 NDK + PTY + Loader)"}
                </span>
              ) : (
                <span style={{ color: "#f59e0b" }}>
                  {isRu
                    ? "libproot.so не найден — доступно только на Android APK"
                    : "libproot.so not bundled (Android APK runtime only)"}
                </span>
              )}
            </span>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              {status.prootPath && (
                <span style={{ fontSize: 11, color: "var(--text-muted)" }}>
                  {status.prootPath}
                </span>
              )}
              {activeInstalled && (
                <button
                  className="secondary-btn mini"
                  disabled={diagBusy}
                  onClick={() => void runDiagnostics()}
                >
                  <Activity size={12} />
                  <span>
                    {diagBusy
                      ? isRu
                        ? "Проверка..."
                        : "Checking..."
                      : isRu
                      ? "Диагностика сети и утилит"
                      : "Check Network & Tools"}
                  </span>
                </button>
              )}
            </div>
          </div>

          {diag && (
            <div style={{ marginTop: 10, paddingTop: 10, borderTop: "1px solid var(--border)", display: "flex", flexDirection: "column", gap: 8 }}>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 10, fontSize: 12 }}>
                <span>
                  DNS:{" "}
                  <strong style={{ color: diag.dnsOk ? "#22c55e" : "#f87171" }}>
                    {diag.dnsOk ? "OK" : "FAIL"}
                  </strong>
                </span>
                <span>
                  {isRu ? "Интернет:" : "Internet:"}{" "}
                  <strong style={{ color: diag.internetOk ? "#22c55e" : "#f87171" }}>
                    {diag.internetOk ? diag.internetMessage : diag.internetMessage || "FAIL"}
                  </strong>
                </span>
                <span>
                  {isRu ? "Диск:" : "Disk:"} <strong>{diag.diskUsedMb.toFixed(1)} MB</strong>
                </span>
                {diag.proxyActive && (
                  <span>
                    Proxy: <code>{diag.proxyActive}</code>
                  </span>
                )}
              </div>
              {diag.kernelUname && (
                <div style={{ fontSize: 11, color: "var(--text-muted)", fontFamily: "var(--font-mono)" }}>
                  {diag.kernelUname}
                </div>
              )}
              {diag.tools.length > 0 && (
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {diag.tools.map((t) => (
                    <span
                      key={t.name}
                      title={t.version || (t.installed ? "installed" : "not installed")}
                      style={{
                        fontSize: 11,
                        padding: "2px 8px",
                        borderRadius: 999,
                        border: `1px solid ${t.installed ? "rgba(34, 197, 94, 0.45)" : "var(--border)"}`,
                        background: t.installed ? "rgba(34, 197, 94, 0.12)" : "transparent",
                        color: t.installed ? "#4ade80" : "var(--text-muted)",
                      }}
                    >
                      {t.name}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Distro Cards: Ubuntu vs Debian */}
      <div className="lsp-servers-list" style={{ marginBottom: 16 }}>
        {(["ubuntu", "debian"] as LinuxDistro[]).map((d) => {
          const isUbuntu = d === "ubuntu";
          const installed = isUbuntu
            ? Boolean(status?.ubuntuInstalled)
            : Boolean(status?.debianInstalled);
          const sizeMb = isUbuntu ? status?.ubuntuSizeMb ?? 0 : status?.debianSizeMb ?? 0;
          const isActive = activeDistro === d;
          const busy = installingDistro === d;

          return (
            <div
              key={d}
              className="lsp-server-card"
              style={{
                borderColor: isActive ? "var(--accent)" : undefined,
              }}
            >
              <div className="lsp-server-top" style={{ flexWrap: "wrap", gap: 8 }}>
                <div>
                  <strong style={{ fontSize: 14 }}>
                    {isUbuntu ? "Ubuntu 24.04 LTS (Noble ARM64)" : "Debian 12 (Bookworm ARM64)"}
                  </strong>
                  <div className="setting-desc">
                    {installed
                      ? `${isRu ? "Установлен" : "Installed"} · ${sizeMb.toFixed(1)} MB`
                      : isRu
                      ? "Не установлен"
                      : "Not installed"}
                    {isActive ? (isRu ? " · Активный по умолчанию" : " · Active Default") : ""}
                  </div>
                </div>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  {installed && !isActive && (
                    <button
                      className="secondary-btn"
                      onClick={() => {
                        const updated = { ...cfg, distro: d };
                        setCfg(updated);
                        void handleSaveConfig(updated);
                      }}
                    >
                      {isRu ? "Сделать активным" : "Set Active"}
                    </button>
                  )}
                  <button
                    className={installed ? "secondary-btn" : "primary-btn"}
                    disabled={installingDistro !== null}
                    onClick={() => void handleInstall(d)}
                  >
                    <Download size={13} />
                    <span>
                      {busy
                        ? isRu
                          ? "Установка..."
                          : "Installing..."
                        : installed
                        ? isRu
                          ? "Переустановить"
                          : "Reinstall"
                        : isRu
                        ? "Установить"
                        : "Install"}
                    </span>
                  </button>
                  {installed && (
                    <button
                      className="secondary-btn"
                      disabled={installingDistro !== null}
                      onClick={() => void handleRemove(d)}
                    >
                      <Trash2 size={13} />
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {installProgress && installingDistro && (
        <div className="lsp-server-card" style={{ marginBottom: 14 }}>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginBottom: 6 }}>
            <span>
              {installProgress.distro.toUpperCase()} · {installProgress.message}
            </span>
            <span>{installProgress.percent}%</span>
          </div>
          <div
            style={{
              height: 6,
              borderRadius: 999,
              background: "var(--bg-root)",
              overflow: "hidden",
            }}
          >
            <div
              style={{
                width: `${installProgress.percent}%`,
                height: "100%",
                background: "var(--accent)",
                transition: "width 0.25s ease",
              }}
            />
          </div>
        </div>
      )}

      {/* 1-Click Dev Stacks */}
      {activeInstalled && (
        <div className="lsp-server-card" style={{ marginBottom: 16 }}>
          <div className="lsp-server-top" style={{ flexWrap: "wrap", gap: 8, marginBottom: 8 }}>
            <strong>
              <Package size={13} style={{ verticalAlign: "middle", marginRight: 5 }} />
              {isRu
                ? `Быстрая установка пакетов и стеков (${activeDistro.toUpperCase()})`
                : `One-Click Dev Stacks (${activeDistro.toUpperCase()})`}
            </strong>
            <button
              className="secondary-btn mini"
              disabled={stackBusy !== null}
              onClick={() => void handleAptClean()}
            >
              <Trash2 size={11} />
              <span>{isRu ? "Очистить кэш APT" : "Clean APT Cache"}</span>
            </button>
          </div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {[
              { id: "base", label: isRu ? "База (git, curl, nano)" : "Base (git, curl, nano)" },
              { id: "python", label: "Python 3 + pip" },
              { id: "node", label: "Node.js + npm" },
              { id: "cpp", label: "C/C++ (gcc, cmake)" },
              { id: "java", label: "Java 17 JDK" },
              { id: "rust", label: "Rust (rustup)" },
              { id: "full", label: isRu ? "Полный стек" : "Full Dev Stack" },
            ].map((st) => (
              <button
                key={st.id}
                className="secondary-btn mini"
                disabled={stackBusy !== null}
                onClick={() => void handleBootstrapStack(st.id, st.label)}
              >
                <Download size={11} />
                <span>{stackBusy === st.id ? "..." : st.label}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Active Background Servers */}
      {runningTasks.length > 0 && (
        <div className="lsp-server-card" style={{ marginBottom: 16, borderColor: "rgba(34, 197, 94, 0.4)" }}>
          <div className="lsp-server-top" style={{ marginBottom: 8 }}>
            <strong>
              <Server size={13} style={{ verticalAlign: "middle", marginRight: 5, color: "#4ade80" }} />
              {isRu ? `Запущенные серверы (${runningTasks.length})` : `Active Background Processes (${runningTasks.length})`}
            </strong>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {runningTasks.map((t) => (
              <div
                key={t.runId}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                  padding: "6px 8px",
                  borderRadius: 6,
                  background: "var(--bg-root)",
                }}
              >
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontSize: 12, fontFamily: "var(--font-mono)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {t.command}
                  </div>
                  <div style={{ fontSize: 10.5, color: "var(--text-muted)" }}>
                    {t.distro.toUpperCase()} · {t.runId}
                    {t.detectedPort ? ` · http://127.0.0.1:${t.detectedPort}` : ""}
                  </div>
                </div>
                <button
                  className="secondary-btn mini"
                  onClick={() => void stopBg(t.runId)}
                >
                  <Square size={11} color="var(--red)" />
                  <span>{isRu ? "Стоп" : "Stop"}</span>
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="setting-row">
        <div>
          <div className="setting-label">
            {isRu ? "Свой URL rootfs (опционально)" : "Custom Rootfs URL (Optional)"}
          </div>
          <div className="setting-desc">
            {isRu
              ? "Оставьте пустым для автоматического скачивания официального ARM64 .tar.gz / .tar.xz образа."
              : "Leave blank to auto-download official ARM64 Ubuntu/Debian rootfs."}
          </div>
        </div>
        <input
          type="text"
          className="setting-text-input"
          placeholder="https://..."
          value={customUrl}
          onChange={(e) => setCustomUrl(e.target.value)}
        />
      </div>

      {/* Internet, DNS & VPN */}
      <h4 style={{ margin: "18px 0 8px", display: "flex", alignItems: "center", gap: 6 }}>
        <Wifi size={14} /> {isRu ? "Интернет и DNS" : "Internet & DNS"}
      </h4>

      <div className="setting-row">
        <div>
          <div className="setting-label">DNS Resolver (/etc/resolv.conf)</div>
          <div className="setting-desc">
            {isRu ? "DNS-серверы внутри контейнера" : "Container DNS servers"}
          </div>
        </div>
        <select
          className="setting-select"
          value={cfg.dnsPreset}
          onChange={(e) => setCfg({ ...cfg, dnsPreset: e.target.value })}
        >
          <option value="1.1.1.1">1.1.1.1 (Cloudflare)</option>
          <option value="8.8.8.8">8.8.8.8 (Google)</option>
          <option value="9.9.9.9">9.9.9.9 (Quad9)</option>
          <option value="custom">{isRu ? "Свой DNS" : "Custom DNS"}</option>
        </select>
      </div>

      {cfg.dnsPreset === "custom" && (
        <div className="setting-row">
          <div>
            <div className="setting-label">{isRu ? "Свои DNS IP" : "Custom DNS Servers"}</div>
          </div>
          <input
            type="text"
            className="setting-text-input"
            placeholder="1.1.1.1, 8.8.4.4"
            value={cfg.customDns}
            onChange={(e) => setCfg({ ...cfg, customDns: e.target.value })}
          />
        </div>
      )}

      <div className="setting-row">
        <div>
          <div className="setting-label">{isRu ? "Hostname и APT Mirror" : "Hostname & APT Mirror"}</div>
          <div className="setting-desc">
            {isRu ? "Имя хоста и зеркало пакетов (если нужно)" : "Container hostname & optional mirror URL"}
          </div>
        </div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          <input
            type="text"
            className="setting-text-input"
            style={{ width: 140 }}
            placeholder="velox-linux"
            value={cfg.hostname}
            onChange={(e) => setCfg({ ...cfg, hostname: e.target.value })}
          />
          <input
            type="text"
            className="setting-text-input"
            style={{ width: 220 }}
            placeholder={isRu ? "Зеркало APT (необязательно)" : "APT mirror URL (optional)"}
            value={cfg.aptMirror}
            onChange={(e) => setCfg({ ...cfg, aptMirror: e.target.value })}
          />
        </div>
      </div>

      <h4 style={{ margin: "18px 0 8px", display: "flex", alignItems: "center", gap: 6 }}>
        <Shield size={14} /> {isRu ? "VPN и совместимость сети" : "VPN & Network Tunnel"}
      </h4>

      <div className="setting-row">
        <div>
          <div className="setting-label">{isRu ? "Режим VPN контейнера" : "Container VPN Mode"}</div>
          <div className="setting-desc">
            {isRu
              ? "Настройка маршрутизации DNS/MTU для работы поверх Android VPN (VLESS, WireGuard, AmneziaWG)."
              : "Routing & DNS behavior inside container over Android VPN TUN"}
          </div>
        </div>
        <select
          className="setting-select"
          value={cfg.vpnMode}
          onChange={(e) => setCfg({ ...cfg, vpnMode: e.target.value })}
        >
          <option value="system_tun">{isRu ? "Android System VPN (TUN)" : "Android System VPN (TUN)"}</option>
          <option value="dns_bypass">{isRu ? "Прямой DNS поверх VPN" : "Forced Container DNS over VPN"}</option>
          <option value="split_route">{isRu ? "Split Tunnel (LAN + Localhost bypass)" : "Split Route (Bypass LAN)"}</option>
          <option value="none">{isRu ? "Отключено (Обычная сеть)" : "Disabled (Direct)"}</option>
        </select>
      </div>

      <div className="setting-row">
        <div>
          <div className="setting-label">VPN MTU, LAN Bypass &amp; Seccomp</div>
          <div className="setting-desc">
            {isRu
              ? "MTU (1280 рекомендуется для VPN), обход LAN и PROOT_NO_SECCOMP для Android 15."
              : "MTU size, local subnet bypass, and Android 15 PRoot seccomp bypass"}
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <input
            type="number"
            className="setting-text-input"
            style={{ width: 90 }}
            min={576}
            max={9000}
            value={cfg.vpnMtu}
            onChange={(e) => setCfg({ ...cfg, vpnMtu: Number(e.target.value) || 1280 })}
          />
          <label className="inline-check">
            <input
              type="checkbox"
              checked={cfg.vpnAllowLan}
              onChange={(e) => setCfg({ ...cfg, vpnAllowLan: e.target.checked })}
            />
            <span>Allow LAN</span>
          </label>
          <label className="inline-check">
            <input
              type="checkbox"
              checked={cfg.noSeccomp}
              onChange={(e) => setCfg({ ...cfg, noSeccomp: e.target.checked })}
            />
            <span>NO_SECCOMP</span>
          </label>
        </div>
      </div>

      <h4 style={{ margin: "18px 0 8px", display: "flex", alignItems: "center", gap: 6 }}>
        <Globe size={14} /> {isRu ? "Прокси для Linux (apt, curl, git, npm)" : "Container Proxy"}
      </h4>

      <div className="setting-row">
        <div>
          <div className="setting-label">
            {isRu ? "Синхронизировать с прокси Velox IDE" : "Sync with Velox IDE Proxy"}
          </div>
          <div className="setting-desc">
            {isRu
              ? "Автоматически передаёт прокси из вкладки «Прокси / Сеть» в /etc/profile.d и APT."
              : "Automatically mirrors IDE proxy into Linux env vars and APT"}
          </div>
        </div>
        <input
          type="checkbox"
          checked={cfg.syncIdeProxy}
          onChange={(e) => setCfg({ ...cfg, syncIdeProxy: e.target.checked })}
        />
      </div>

      {!cfg.syncIdeProxy && (
        <div className="setting-row">
          <div>
            <div className="setting-label">{isRu ? "Свой прокси контейнера" : "Custom Container Proxy"}</div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <input
              type="checkbox"
              checked={cfg.proxyEnabled}
              onChange={(e) => setCfg({ ...cfg, proxyEnabled: e.target.checked })}
            />
            <input
              type="text"
              className="setting-text-input"
              placeholder="http://127.0.0.1:7890"
              value={cfg.proxyUrl}
              onChange={(e) => setCfg({ ...cfg, proxyUrl: e.target.value })}
            />
          </div>
        </div>
      )}

      <h4 style={{ margin: "18px 0 8px", display: "flex", alignItems: "center", gap: 6 }}>
        <KeyRound size={14} /> {isRu ? "Безопасность и пароль root" : "Security & Root Password"}
      </h4>

      <div className="setting-row">
        <div>
          <div className="setting-label">{isRu ? "Пароль пользователя root" : "Root Password"}</div>
          <div className="setting-desc">
            {isRu ? "Применяется через chpasswd внутри контейнера" : "Applied inside container via chpasswd"}
          </div>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <input
            type="password"
            className="setting-text-input"
            placeholder={isRu ? "Новый пароль root..." : "New root password..."}
            value={cfg.rootPassword}
            onChange={(e) => setCfg({ ...cfg, rootPassword: e.target.value })}
          />
          <select
            className="setting-select"
            value={cfg.shell}
            onChange={(e) => setCfg({ ...cfg, shell: e.target.value })}
          >
            <option value="/bin/bash">/bin/bash</option>
            <option value="/bin/sh">/bin/sh</option>
          </select>
        </div>
      </div>

      <h4 style={{ margin: "18px 0 8px", display: "flex", alignItems: "center", gap: 6 }}>
        <HardDrive size={14} /> {isRu ? "Файловая система и монтирование" : "Filesystem & Mounts"}
      </h4>

      <div className="setting-row">
        <div>
          <div className="setting-label">{isRu ? "Монтировать рабочую папку -> /workspace" : "Mount Workspace -> /workspace"}</div>
          <div className="setting-desc">{status?.rootfsPath || "..."}</div>
        </div>
        <input
          type="checkbox"
          checked={cfg.mountWorkspace}
          onChange={(e) => setCfg({ ...cfg, mountWorkspace: e.target.checked })}
        />
      </div>

      <div className="setting-row">
        <div>
          <div className="setting-label">{isRu ? "Монтировать память телефона -> /sdcard" : "Mount Phone Storage -> /sdcard"}</div>
        </div>
        <input
          type="checkbox"
          checked={cfg.mountSdcard}
          onChange={(e) => setCfg({ ...cfg, mountSdcard: e.target.checked })}
        />
      </div>

      <div className="setting-row">
        <div>
          <div className="setting-label">{isRu ? "Переменные окружения (KEY=VALUE)" : "Extra Environment Variables"}</div>
        </div>
        <textarea
          className="setting-text-input"
          rows={2}
          style={{ minHeight: 54, fontFamily: "var(--font-mono)" }}
          placeholder="PORT=8080&#10;NODE_ENV=production"
          value={cfg.startupEnv}
          onChange={(e) => setCfg({ ...cfg, startupEnv: e.target.value })}
        />
      </div>

      <div style={{ display: "flex", gap: 8, marginTop: 12, marginBottom: 18, flexWrap: "wrap" }}>
        <button
          className="primary-btn"
          disabled={saving}
          onClick={() => void handleSaveConfig()}
        >
          <Save size={14} />
          <span>
            {saving
              ? isRu
                ? "Применение..."
                : "Applying..."
              : isRu
              ? "Сохранить и применить к контейнеру"
              : "Save & Apply Linux Config"}
          </span>
        </button>
        {onOpenWorkspace && status?.rootfsPath && activeInstalled && (
          <button
            className="secondary-btn"
            onClick={() => onOpenWorkspace(status.rootfsPath)}
          >
            <FolderOpen size={14} />
            <span>{isRu ? "Открыть rootfs как проект" : "Open Rootfs as Workspace"}</span>
          </button>
        )}
      </div>

      {/* Container FS Browser with CRUD */}
      {activeInstalled && (
        <div className="lsp-server-card" style={{ marginBottom: 16 }}>
          <div className="lsp-server-top" style={{ flexWrap: "wrap", gap: 8, marginBottom: 8 }}>
            <strong>
              <FolderOpen size={13} style={{ verticalAlign: "middle", marginRight: 5 }} />
              {isRu ? `Файлы ${activeDistro.toUpperCase()}: ${fsSubPath}` : `Container Files: ${fsSubPath}`}
            </strong>
            <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
              <button className="secondary-btn mini" onClick={parentFs}>..</button>
              {["/", "/etc", "/root", "/home", "/var", "/opt"].map((p) => (
                <button key={p} className="secondary-btn mini" onClick={() => navigateFs(p)}>
                  {p}
                </button>
              ))}
              <button
                className="secondary-btn mini"
                title={isRu ? "Создать файл" : "New File"}
                onClick={() => void handleCreateContainerEntry(false)}
              >
                <FilePlus2 size={11} />
                <span>{isRu ? "Файл" : "File"}</span>
              </button>
              <button
                className="secondary-btn mini"
                title={isRu ? "Создать папку" : "New Folder"}
                onClick={() => void handleCreateContainerEntry(true)}
              >
                <FolderPlus size={11} />
                <span>{isRu ? "Папка" : "Folder"}</span>
              </button>
              <button
                className="secondary-btn mini"
                title={isRu ? "Обновить" : "Refresh"}
                onClick={() => navigateFs(fsSubPath)}
              >
                <RefreshCw size={11} />
              </button>
            </div>
          </div>
          {fsError && <div style={{ color: "#f87171", fontSize: 12 }}>{fsError}</div>}
          <div style={{ maxHeight: 220, overflowY: "auto", display: "flex", flexDirection: "column", gap: 2 }}>
            {fsEntries.map((entry) => (
              <div
                key={entry.path}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: "4px 6px",
                  borderRadius: 6,
                  background: "rgba(255,255,255,0.02)",
                  gap: 6,
                }}
              >
                <button
                  type="button"
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                    color: "inherit",
                    textAlign: "left",
                    flex: 1,
                    minWidth: 0,
                  }}
                  onClick={() => {
                    if (entry.isDir) {
                      const next = fsSubPath === "/" ? `/${entry.name}` : `${fsSubPath}/${entry.name}`;
                      navigateFs(next);
                    } else if (onOpenFile) {
                      onOpenFile(entry.path);
                    }
                  }}
                >
                  {entry.isDir ? (
                    <FolderOpen size={13} color="var(--accent)" />
                  ) : (
                    <FileCode2 size={13} color="var(--text-muted)" />
                  )}
                  <span style={{ fontSize: 12, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {entry.name}
                  </span>
                </button>
                <div style={{ display: "flex", gap: 4 }}>
                  {entry.isDir && onOpenWorkspace && (
                    <button
                      className="secondary-btn mini"
                      onClick={() => onOpenWorkspace(entry.path)}
                    >
                      {isRu ? "Рабочая" : "Open"}
                    </button>
                  )}
                  <button
                    className="secondary-btn mini"
                    title={isRu ? "Удалить" : "Delete"}
                    onClick={() => void handleDeleteContainerEntry(entry)}
                  >
                    <Trash2 size={11} color="#f87171" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Linux Quick Console & Server Hosting */}
      {activeInstalled && (
        <div className="lsp-server-card">
          <div className="lsp-server-top" style={{ marginBottom: 8, flexWrap: "wrap", gap: 6 }}>
            <strong>
              <Terminal size={13} style={{ verticalAlign: "middle", marginRight: 5 }} />
              {isRu
                ? `Консоль и хостинг (${activeDistro.toUpperCase()})`
                : `Container Runner & Hosting (${activeDistro.toUpperCase()})`}
            </strong>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {onOpenLinuxTerminal && (
                <button className="primary-btn mini" onClick={onOpenLinuxTerminal}>
                  <Terminal size={12} />
                  <span>{isRu ? "Интерактивный терминал" : "Open Interactive Shell"}</span>
                </button>
              )}
              <button
                className="secondary-btn mini"
                onClick={() =>
                  void runCmd("python3 -m http.server 8080 --directory /workspace", true)
                }
              >
                {isRu ? "Хост :8080" : "Host :8080"}
              </button>
            </div>
          </div>

          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", marginBottom: 8 }}>
            <input
              type="text"
              className="setting-text-input"
              style={{ flex: 1, minWidth: 200, fontFamily: "var(--font-mono)" }}
              value={cmdInput}
              onChange={(e) => setCmdInput(e.target.value)}
              placeholder="apt update && python3 --version"
            />
            <label className="inline-check">
              <input
                type="checkbox"
                checked={cmdBackground}
                onChange={(e) => setCmdBackground(e.target.checked)}
              />
              <span>{isRu ? "Фон (сервер)" : "Background"}</span>
            </label>
            <button
              className="primary-btn"
              disabled={cmdRunning}
              onClick={() => void runCmd()}
            >
              <Play size={13} />
              <span>{isRu ? "Выполнить" : "Run"}</span>
            </button>
            {bgRunId && (
              <button className="secondary-btn" onClick={() => void stopBg()}>
                <Square size={13} color="var(--red)" />
                <span>{isRu ? "Стоп" : "Stop"}</span>
              </button>
            )}
          </div>

          {cmdOutput && (
            <pre
              style={{
                background: "var(--bg-root)",
                border: "1px solid var(--border)",
                borderRadius: 8,
                padding: 10,
                maxHeight: 220,
                overflow: "auto",
                fontSize: 11.5,
                lineHeight: 1.45,
                fontFamily: "var(--font-mono)",
                whiteSpace: "pre-wrap",
                wordBreak: "break-word",
              }}
            >
              {cmdOutput}
            </pre>
          )}
        </div>
      )}
    </section>
  );
}
