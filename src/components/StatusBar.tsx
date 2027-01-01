import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Code2,
  Coffee,
  Download,
  Gamepad2,
  GitBranch,
  Globe,
  Layers,
  LogOut,
  Settings,
  ShieldCheck,
  Smartphone,
  Terminal,
  Users,
} from "lucide-react";
import type { DiscordRpcStatus, ExtensionStatusItem, IdeMode, UiLanguage } from "../types";
import { getStrings } from "../utils/i18n";

interface StatusBarProps {
  position?: "top" | "bottom";
  ideMode: IdeMode;
  language: UiLanguage;
  workspacePath: string | null;
  branch: string;
  isGitRepo: boolean;
  cursorLine: number;
  cursorCol: number;
  tabSize: number;
  languageLabel: string;
  errorCount: number;
  warningCount: number;
  statusMessage: string | null;
  currentVersion: string;
  updateAvailableVersion: string | null;
  proxyEnabled?: boolean;
  discordStatus?: DiscordRpcStatus | null;
  collabActive?: boolean;
  collabCount?: number;
  webSessionInfo?: {
    userLabel: string;
    networkLabel: string;
    method: string;
  } | null;
  onLogoutWeb?: () => void;
  extensionStatusItems?: ExtensionStatusItem[];
  onRunExtensionCommand?: (cmdId: string) => void;
  onSelectMode: (mode: IdeMode) => void;
  onToggleLanguage: () => void;
  onInstallOrCheckUpdate: () => void;
  onToggleTerminal: () => void;
  onOpenBrowser?: () => void;
  onOpenCollab?: () => void;
  onOpenDiscordSettings?: () => void;
  onOpenProblems: () => void;
  onOpenGit: () => void;
  onOpenSettings: () => void;
  onOpenGuides: () => void;
  onOpenQuickOpen?: () => void;
}

export function StatusBar({
  position = "bottom",
  ideMode,
  language,
  workspacePath,
  branch,
  isGitRepo,
  cursorLine,
  cursorCol,
  tabSize,
  languageLabel,
  errorCount,
  warningCount,
  statusMessage,
  currentVersion,
  updateAvailableVersion,
  proxyEnabled,
  discordStatus,
  collabActive,
  collabCount,
  webSessionInfo,
  onLogoutWeb,
  extensionStatusItems = [],
  onRunExtensionCommand,
  onSelectMode,
  onToggleLanguage,
  onInstallOrCheckUpdate,
  onToggleTerminal,
  onOpenBrowser,
  onOpenCollab,
  onOpenDiscordSettings,
  onOpenProblems,
  onOpenGit,
  onOpenSettings,
  onOpenGuides,
  onOpenQuickOpen,
}: StatusBarProps) {
  const s = getStrings(language);
  const [modeMenuOpen, setModeMenuOpen] = useState(false);
  const modeWrapRef = useRef<HTMLDivElement | null>(null);
  const [clockText, setClockText] = useState(() =>
    new Intl.DateTimeFormat(language === "ru" ? "ru-RU" : "en-US", {
      weekday: "short",
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date())
  );

  useEffect(() => {
    const updateClock = () => {
      setClockText(
        new Intl.DateTimeFormat(language === "ru" ? "ru-RU" : "en-US", {
          weekday: "short",
          day: "numeric",
          month: "short",
          hour: "2-digit",
          minute: "2-digit",
        }).format(new Date())
      );
    };
    updateClock();
    const id = window.setInterval(updateClock, 15000);
    return () => window.clearInterval(id);
  }, [language]);

  useEffect(() => {
    if (!modeMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (modeWrapRef.current && !modeWrapRef.current.contains(e.target as Node)) {
        setModeMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setModeMenuOpen(false);
    };
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [modeMenuOpen]);

  const folderName = workspacePath
    ? workspacePath.split("/").pop() || workspacePath
    : s.noWorkspace;

  return (
    <footer className={`status-bar ${position === "top" ? "status-bar-top" : ""}`}>
      <div className="status-left">
        {position === "top" && (
          <span className="macos-menubar-mark" aria-hidden="true">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none">
              <path
                d="M4.5 5.2L12 20.5L19.5 5.2H15.6L12 13.1L8.4 5.2H4.5Z"
                fill="currentColor"
              />
            </svg>
          </span>
        )}
        <span className="status-brand">VELOX</span>
        <div className="status-mode-wrap" ref={modeWrapRef}>
          <button
            className={`status-mode-pill ${
              ideMode === "idea"
                ? "idea"
                : ideMode === "pycharm"
                ? "pycharm"
                : ideMode === "android"
                ? "android"
                : ""
            }`}
            onClick={() => setModeMenuOpen((v) => !v)}
            title="Выбрать режим IDE: Обычный / IDEA / PyCharm / Android Studio"
            aria-expanded={modeMenuOpen}
          >
            {ideMode === "idea" ? (
              <>
                <Coffee size={11} />
                <span>{s.modeIdea}</span>
              </>
            ) : ideMode === "pycharm" ? (
              <>
                <Code2 size={11} />
                <span>{s.modePycharm}</span>
              </>
            ) : ideMode === "android" ? (
              <>
                <Smartphone size={11} />
                <span>{s.modeAndroid}</span>
              </>
            ) : (
              <>
                <Layers size={11} />
                <span>{s.modeStandard}</span>
              </>
            )}
            {position === "top" ? (
              <ChevronDown size={10} style={{ opacity: 0.75 }} />
            ) : (
              <ChevronUp size={10} style={{ opacity: 0.75 }} />
            )}
          </button>

          {modeMenuOpen && (
            <div
              className={`status-mode-menu ${position === "top" ? "menu-below" : ""}`}
              role="menu"
            >
              <button
                className={`status-mode-option ${ideMode === "standard" ? "active" : ""}`}
                onClick={() => {
                  onSelectMode("standard");
                  setModeMenuOpen(false);
                }}
              >
                <Layers size={14} />
                <div className="status-mode-option-text">
                  <strong>{s.modeStandard}</strong>
                  <span>{s.modeStandardDesc}</span>
                </div>
                {ideMode === "standard" && <Check size={13} className="status-mode-check" />}
              </button>

              <button
                className={`status-mode-option ${ideMode === "idea" ? "active" : ""}`}
                onClick={() => {
                  onSelectMode("idea");
                  setModeMenuOpen(false);
                }}
              >
                <Coffee size={14} color="#fb923c" />
                <div className="status-mode-option-text">
                  <strong>{s.modeIdea}</strong>
                  <span>{s.modeIdeaDesc}</span>
                </div>
                {ideMode === "idea" && <Check size={13} className="status-mode-check" />}
              </button>

              <button
                className={`status-mode-option ${ideMode === "pycharm" ? "active" : ""}`}
                onClick={() => {
                  onSelectMode("pycharm");
                  setModeMenuOpen(false);
                }}
              >
                <Code2 size={14} color="#22c55e" />
                <div className="status-mode-option-text">
                  <strong>{s.modePycharm}</strong>
                  <span>{s.modePycharmDesc}</span>
                </div>
                {ideMode === "pycharm" && <Check size={13} className="status-mode-check" />}
              </button>

              <button
                className={`status-mode-option ${ideMode === "android" ? "active" : ""}`}
                onClick={() => {
                  onSelectMode("android");
                  setModeMenuOpen(false);
                }}
              >
                <Smartphone size={14} color="#3ddc84" />
                <div className="status-mode-option-text">
                  <strong>{s.modeAndroid}</strong>
                  <span>{s.modeAndroidDesc}</span>
                </div>
                {ideMode === "android" && <Check size={13} className="status-mode-check" />}
              </button>
            </div>
          )}
        </div>
        <span className="status-item muted" title={workspacePath ?? ""}>
          {folderName}
        </span>
        {isGitRepo && (
          <button className="status-item clickable" onClick={onOpenGit}>
            <GitBranch size={12} />
            <span>{branch || "HEAD"}</span>
          </button>
        )}
        <button
          className="status-item clickable"
          onClick={onOpenProblems}
          title="Open Problems Panel"
        >
          <AlertCircle size={12} color={errorCount > 0 ? "var(--red)" : undefined} />
          <span>{errorCount}</span>
          <AlertTriangle
            size={12}
            color={warningCount > 0 ? "var(--yellow)" : undefined}
          />
          <span>{warningCount}</span>
        </button>
        {statusMessage && <span className="status-toast">{statusMessage}</span>}
      </div>

      {position === "top" && onOpenQuickOpen && (
        <div className="status-center">
          <button
            type="button"
            className="macos-spotlight-pill"
            onClick={onOpenQuickOpen}
            title={language === "ru" ? "Spotlight / Быстрое открытие (Ctrl+P)" : "Spotlight Quick Open (Ctrl+P)"}
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="11" cy="11" r="8" />
              <path d="m21 21-4.3-4.3" />
            </svg>
            <span className="macos-spotlight-folder">{folderName}</span>
            <kbd className="macos-spotlight-kbd">Ctrl+P</kbd>
          </button>
        </div>
      )}

      <div className="status-right">
        {extensionStatusItems.map((extItem) => (
          <button
            key={extItem.id}
            type="button"
            className="status-item clickable"
            title={extItem.tooltip || extItem.text}
            onClick={() => {
              if (extItem.commandId) {
                onRunExtensionCommand?.(extItem.commandId);
              }
            }}
          >
            <span>{extItem.text}</span>
          </button>
        ))}
        <span className="status-item">
          Ln {cursorLine}, Col {cursorCol}
        </span>
        <span className="status-item">Spaces: {tabSize}</span>
        <span className="status-item">{languageLabel}</span>
        <span className="status-item">UTF-8</span>
        {proxyEnabled && (
          <button
            className="status-item clickable"
            onClick={onOpenSettings}
            title="IDE Proxy Active (Click to configure)"
            style={{ color: "var(--green)" }}
          >
            <Globe size={11} />
            <span>Proxy</span>
          </button>
        )}
        {webSessionInfo && (
          <button
            className="status-item clickable"
            onClick={onLogoutWeb}
            title={
              language === "ru"
                ? `Сессия: ${webSessionInfo.userLabel} (${webSessionInfo.method}) · Сеть: ${webSessionInfo.networkLabel}. Нажмите для выхода.`
                : `Signed in as ${webSessionInfo.userLabel} (${webSessionInfo.method}) over ${webSessionInfo.networkLabel}. Click to sign out.`
            }
            style={{ color: "#4ade80" }}
          >
            <ShieldCheck size={12} />
            <span>
              {webSessionInfo.userLabel} · {webSessionInfo.networkLabel}
            </span>
            <LogOut size={11} />
          </button>
        )}
        {discordStatus?.supported && onOpenDiscordSettings && (discordStatus.connected || discordStatus.needsClientId) && (
          <button
            className="status-item clickable"
            onClick={onOpenDiscordSettings}
            title={
              discordStatus.connected
                ? `Discord RPC: ${discordStatus.activeDetails} · ${discordStatus.activeState}`
                : "Discord запущен — нажмите, чтобы указать Application Client ID"
            }
            style={{
              color: discordStatus.connected ? "#818cf8" : "#fbbf24",
            }}
          >
            <Gamepad2 size={12} />
            <span>
              {discordStatus.connected
                ? `Discord${discordStatus.username ? ` · ${discordStatus.username}` : ""}`
                : "Discord (ID)"}
            </span>
          </button>
        )}
        {onOpenCollab && (
          <button
            className="status-item clickable"
            onClick={onOpenCollab}
            title={s.collabTooltip}
            style={{ color: collabActive ? "var(--green)" : undefined }}
          >
            <Users size={11} />
            <span>{collabActive ? `Collab (${collabCount ?? 1})` : "Collab"}</span>
          </button>
        )}
        {onOpenBrowser && (
          <button
            className="status-item clickable"
            onClick={onOpenBrowser}
            title={s.browserTooltip}
          >
            <Globe size={11} />
            <span>{language === "ru" ? "Браузер" : "Browser"}</span>
          </button>
        )}
        <button
          className="status-item clickable"
          onClick={onToggleTerminal}
          title={s.terminalTooltip}
        >
          <Terminal size={12} />
          <span>{s.terminalBtn}</span>
        </button>
        <button
          className="status-item clickable"
          onClick={onOpenGuides}
          title={s.guidesTooltip}
        >
          <BookOpen size={12} />
          <span>{s.guidesBtn}</span>
        </button>
        <button
          className="status-item clickable"
          onClick={onToggleLanguage}
          title={s.languageSwitchTooltip}
        >
          <span>{s.langCode}</span>
        </button>
        <button
          className={`status-item clickable ${updateAvailableVersion ? "status-update-pill" : ""}`}
          onClick={onInstallOrCheckUpdate}
          title={
            updateAvailableVersion
              ? `${s.updateBtn} v${updateAvailableVersion}`
              : `Velox IDE v${currentVersion}`
          }
        >
          <Download size={12} />
          <span>
            {updateAvailableVersion
              ? `${s.updateBtn} v${updateAvailableVersion}`
              : `v${currentVersion}`}
          </span>
        </button>
        <button
          className="status-item clickable"
          onClick={onOpenSettings}
          title={s.settingsTooltip}
        >
          <Settings size={12} />
        </button>
        {position === "top" && (
          <span className="macos-menubar-clock" aria-label="System Clock">
            {clockText}
          </span>
        )}
      </div>
    </footer>
  );
}
