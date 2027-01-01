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
  RotateCcw,
  Settings,
  ShieldCheck,
  Smartphone,
  Terminal,
  Users,
  X,
} from "lucide-react";
import type { DiscordRpcStatus, ExtensionStatusItem, IdeMode, UiLanguage } from "../types";
import { getStrings } from "../utils/i18n";

export interface StatusBarItemCatalogEntry {
  id: string;
  labelRu: string;
  labelEn: string;
  topOnly?: boolean;
}

export const STATUS_BAR_ITEM_CATALOG: StatusBarItemCatalogEntry[] = [
  { id: "brand", labelRu: "Логотип / Название бренда", labelEn: "Brand Emblem & Name" },
  { id: "mode", labelRu: "Переключатель режима IDE", labelEn: "IDE Mode Selector" },
  { id: "workspace", labelRu: "Имя папки проекта", labelEn: "Workspace Folder Name" },
  { id: "git", labelRu: "Ветка Git", labelEn: "Git Branch" },
  { id: "problems", labelRu: "Ошибки и предупреждения", labelEn: "Errors & Warnings" },
  { id: "spotlight", labelRu: "Поиск Spotlight (Ctrl+P)", labelEn: "Spotlight Search (Ctrl+P)", topOnly: true },
  { id: "extensions", labelRu: "Счётчики расширений (слова и т.д.)", labelEn: "Extension Counters (Words, etc.)" },
  { id: "cursor", labelRu: "Позиция курсора (Ln, Col)", labelEn: "Cursor Position (Ln, Col)" },
  { id: "indent", labelRu: "Отступы (Spaces)", labelEn: "Indentation (Spaces)" },
  { id: "languageLabel", labelRu: "Язык файла (Plain Text / TS)", labelEn: "File Language Mode" },
  { id: "encoding", labelRu: "Кодировка (UTF-8)", labelEn: "File Encoding (UTF-8)" },
  { id: "proxy", labelRu: "Индикатор прокси", labelEn: "Proxy Indicator" },
  { id: "discord", labelRu: "Discord RPC", labelEn: "Discord RPC" },
  { id: "collab", labelRu: "Collab", labelEn: "Collab" },
  { id: "browser", labelRu: "Браузер", labelEn: "Browser" },
  { id: "terminal", labelRu: "Терминал", labelEn: "Terminal" },
  { id: "guides", labelRu: "Гайды", labelEn: "Guides" },
  { id: "lang", labelRu: "Язык интерфейса (RU / EN)", labelEn: "UI Language (RU / EN)" },
  { id: "version", labelRu: "Версия / Обновления", labelEn: "Version / Updates" },
  { id: "settings", labelRu: "Кнопка настроек", labelEn: "Settings Gear" },
  { id: "clock", labelRu: "Дата и время", labelEn: "Date & Clock", topOnly: true },
];

interface StatusBarProps {
  position?: "top" | "bottom";
  brandText?: string;
  hiddenIds?: string[];
  onToggleHiddenId?: (id: string) => void;
  onResetHiddenIds?: () => void;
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
  brandText = "VELOX",
  hiddenIds = [],
  onToggleHiddenId,
  onResetHiddenIds,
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
  const isRu = language === "ru";
  const [modeMenuOpen, setModeMenuOpen] = useState(false);
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [popPos, setPopPos] = useState<{ left: number; top?: number; bottom?: number }>({
    left: 24,
    top: 38,
  });
  const modeWrapRef = useRef<HTMLDivElement | null>(null);
  const popRef = useRef<HTMLDivElement | null>(null);
  const barRef = useRef<HTMLElement | null>(null);
  const isVisible = (id: string) => !hiddenIds.includes(id);
  const clockShown = position === "top" && isVisible("clock");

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
    if (!clockShown) return;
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
  }, [language, clockShown]);

  useEffect(() => {
    if (!customizeOpen) return;
    const onDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (popRef.current && !popRef.current.contains(target)) {
        setCustomizeOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setCustomizeOpen(false);
    };
    window.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [customizeOpen]);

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

  const visibleCatalog = STATUS_BAR_ITEM_CATALOG.filter(
    (entry) => position === "top" || !entry.topOnly
  );

  return (
    <footer
      ref={barRef}
      className={`status-bar ${position === "top" ? "status-bar-top" : ""}`}
      onContextMenu={(e) => {
        if (!onToggleHiddenId) return;
        e.preventDefault();
        e.stopPropagation();
        const left = Math.max(12, Math.min(window.innerWidth - 270, e.clientX - 120));
        setPopPos(
          position === "top"
            ? { left, top: 38 }
            : { left, bottom: 32 }
        );
        setCustomizeOpen((v) => !v);
      }}
      title={
        onToggleHiddenId
          ? isRu
            ? "ПКМ: настроить элементы панели"
            : "Right-click to customize bar items"
          : undefined
      }
    >
      <div className="status-left">
        {isVisible("brand") && (
          <>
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
            <span className="status-brand">{brandText?.trim() || "VELOX"}</span>
          </>
        )}
        {isVisible("mode") && (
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
        )}
        {isVisible("workspace") && (
          <span className="status-item muted status-workspace-name" title={workspacePath ?? ""}>
            {folderName}
          </span>
        )}
        {isVisible("git") && isGitRepo && (
          <button className="status-item clickable" onClick={onOpenGit}>
            <GitBranch size={12} />
            <span>{branch || "HEAD"}</span>
          </button>
        )}
        {isVisible("problems") && (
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
        )}
        {statusMessage && <span className="status-toast">{statusMessage}</span>}
      </div>

      {position === "top" && onOpenQuickOpen && isVisible("spotlight") && (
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
        {isVisible("extensions") &&
          extensionStatusItems.map((extItem) => (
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
        {isVisible("cursor") && (
          <span className="status-item">
            Ln {cursorLine}, Col {cursorCol}
          </span>
        )}
        {isVisible("indent") && (
          <span className="status-item status-hide-narrow">Spaces: {tabSize}</span>
        )}
        {isVisible("languageLabel") && (
          <span className="status-item status-hide-narrow">{languageLabel}</span>
        )}
        {isVisible("encoding") && (
          <span className="status-item status-hide-narrow">UTF-8</span>
        )}
        {isVisible("proxy") && proxyEnabled && (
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
        {isVisible("webSession") && webSessionInfo && (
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
        {isVisible("discord") && discordStatus?.supported && onOpenDiscordSettings && (discordStatus.connected || discordStatus.needsClientId) && (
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
        {isVisible("collab") && onOpenCollab && (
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
        {isVisible("browser") && onOpenBrowser && (
          <button
            className="status-item clickable"
            onClick={onOpenBrowser}
            title={s.browserTooltip}
          >
            <Globe size={11} />
            <span>{language === "ru" ? "Браузер" : "Browser"}</span>
          </button>
        )}
        {isVisible("terminal") && (
          <button
            className="status-item clickable"
            onClick={onToggleTerminal}
            title={s.terminalTooltip}
          >
            <Terminal size={12} />
            <span>{s.terminalBtn}</span>
          </button>
        )}
        {isVisible("guides") && (
          <button
            className="status-item clickable"
            onClick={onOpenGuides}
            title={s.guidesTooltip}
          >
            <BookOpen size={12} />
            <span>{s.guidesBtn}</span>
          </button>
        )}
        {isVisible("lang") && (
          <button
            className="status-item clickable"
            onClick={onToggleLanguage}
            title={s.languageSwitchTooltip}
          >
            <span>{s.langCode}</span>
          </button>
        )}
        {isVisible("version") && (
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
        )}
        {isVisible("settings") && (
          <button
            className="status-item clickable"
            onClick={onOpenSettings}
            title={s.settingsTooltip}
          >
            <Settings size={12} />
          </button>
        )}
        {clockShown && (
          <span className="macos-menubar-clock" aria-label="System Clock">
            {clockText}
          </span>
        )}
      </div>

      {customizeOpen && onToggleHiddenId && (
        <div
          ref={popRef}
          className="activity-customize-popover"
          style={{
            left: `${popPos.left}px`,
            ...(popPos.bottom !== undefined
              ? { bottom: `${popPos.bottom}px`, top: "auto" }
              : { top: `${popPos.top ?? 38}px` }),
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="activity-customize-head">
            <strong>
              {position === "top"
                ? isRu
                  ? "Элементы верхней панели"
                  : "Menu Bar Items"
                : isRu
                ? "Элементы строки статуса"
                : "Status Bar Items"}
            </strong>
            <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
              {onResetHiddenIds && hiddenIds.length > 0 && (
                <button
                  type="button"
                  className="icon-mini-btn"
                  title={isRu ? "Показать все" : "Show All"}
                  onClick={onResetHiddenIds}
                >
                  <RotateCcw size={12} />
                </button>
              )}
              <button
                type="button"
                className="icon-mini-btn"
                onClick={() => setCustomizeOpen(false)}
              >
                <X size={13} />
              </button>
            </div>
          </div>
          <div className="activity-customize-list">
            {visibleCatalog.map((item) => (
              <label key={item.id} className="activity-customize-row">
                <input
                  type="checkbox"
                  checked={isVisible(item.id)}
                  onChange={() => onToggleHiddenId(item.id)}
                />
                <span>{isRu ? item.labelRu : item.labelEn}</span>
              </label>
            ))}
          </div>
        </div>
      )}
    </footer>
  );
}
