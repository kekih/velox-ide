import { useEffect, useRef, useState } from "react";
import {
  Camera,
  ChevronDown,
  FilePlus2,
  FolderPlus,
  GitBranch,
  Hammer,
  Layers,
  Play,
  RefreshCw,
  Search,
  Settings,
  Smartphone,
  Sparkles,
  Square,
  Terminal as TermIcon,
  Wand2,
  Wrench,
} from "lucide-react";
import type {
  AndroidProjectInfo,
  AndroidRunConfig,
  IdeMode,
  VeloxSettings,
} from "../types";
import { getStrings } from "../utils/i18n";

interface AndroidStudioToolbarProps {
  workspacePath: string | null;
  androidInfo: AndroidProjectInfo | null;
  runConfigs: AndroidRunConfig[];
  selectedConfigId: string;
  selectedDeviceSerial: string;
  running: boolean;
  gitBranch: string;
  isGitRepo: boolean;
  activeIsAndroidCode: boolean;
  settings: VeloxSettings;
  onSelectConfig: (id: string) => void;
  onSelectDevice: (serial: string) => void;
  onRunSelected: () => void;
  onStopRun: () => void;
  onBuildDebugApk: () => void;
  onGradleSync: () => void;
  onOpenLogcat: () => void;
  onTakeScreenshot: () => void;
  onOpenSearchEverywhere: () => void;
  onOpenNewProject: () => void;
  onOpenNewComponent: () => void;
  onOpenGenerate: () => void;
  onOrganizeImports: () => void;
  onFormatKotlin: () => void;
  onOpenRename: () => void;
  onOpenDeviceManager: () => void;
  onRefreshAndroid: () => void;
  onOpenGit: () => void;
  onOpenAi: () => void;
  onOpenSettings: () => void;
  onSwitchMode: (mode: IdeMode) => void;
}

export function AndroidStudioToolbar({
  workspacePath,
  androidInfo,
  runConfigs,
  selectedConfigId,
  selectedDeviceSerial,
  running,
  gitBranch,
  isGitRepo,
  activeIsAndroidCode,
  settings,
  onSelectConfig,
  onSelectDevice,
  onRunSelected,
  onStopRun,
  onBuildDebugApk,
  onGradleSync,
  onOpenLogcat,
  onTakeScreenshot,
  onOpenSearchEverywhere,
  onOpenNewProject,
  onOpenNewComponent,
  onOpenGenerate,
  onOrganizeImports,
  onFormatKotlin,
  onOpenRename,
  onOpenDeviceManager,
  onRefreshAndroid,
  onOpenGit,
  onOpenAi,
  onOpenSettings,
  onSwitchMode: _onSwitchMode,
}: AndroidStudioToolbarProps) {
  const s = getStrings(settings.language);
  const isRu = settings.language === "ru";
  const [toolsOpen, setToolsOpen] = useState(false);
  const toolsRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!toolsOpen) return;
    const onDown = (e: PointerEvent) => {
      if (toolsRef.current && !toolsRef.current.contains(e.target as Node)) {
        setToolsOpen(false);
      }
    };
    window.addEventListener("pointerdown", onDown);
    return () => window.removeEventListener("pointerdown", onDown);
  }, [toolsOpen]);

  const projLabel =
    androidInfo?.projectName ||
    (workspacePath ? workspacePath.split("/").pop() || workspacePath : s.noWorkspace);
  const apiBadge = androidInfo?.compileSdk
    ? `API ${androidInfo.compileSdk}`
    : androidInfo?.uiToolkit === "compose"
    ? "COMPOSE"
    : "ANDROID";

  const onlineDevices = androidInfo?.devices ?? [];
  const avds = androidInfo?.avds ?? [];

  return (
    <header className="idea-toolbar android-toolbar">
      <div className="idea-toolbar-left">
        <div
          className="idea-brand-pill android"
          title="Android Studio Mode in Velox IDE"
        >
          <span className="idea-logo-sq android">AS</span>
          <span className="idea-proj-name">{projLabel}</span>
          <span className="idea-build-badge android">{apiBadge}</span>
        </div>

        <button
          className="idea-icon-btn"
          onClick={onOpenNewProject}
          title={s.androidNewProject}
        >
          <FolderPlus size={15} />
        </button>

        <button
          className="idea-icon-btn"
          onClick={onOpenNewComponent}
          title={`${s.androidNewComponent} (Alt+Insert)`}
        >
          <FilePlus2 size={15} />
        </button>

        {isGitRepo && (
          <button
            className="idea-vcs-btn"
            onClick={onOpenGit}
            title="Git Branch / Commit (Ctrl+K)"
          >
            <GitBranch size={13} />
            <span>{gitBranch || "main"}</span>
          </button>
        )}
      </div>

      <div className="idea-toolbar-center">
        <div className="idea-run-widget">
          <div className="idea-run-select-wrap" title={s.runConfigTooltip}>
            <select
              className="idea-run-select"
              value={selectedConfigId}
              onChange={(e) => onSelectConfig(e.target.value)}
            >
              {runConfigs.map((cfg) => (
                <option key={cfg.id} value={cfg.id}>
                  {cfg.label}
                </option>
              ))}
            </select>
            <ChevronDown size={12} className="idea-select-arrow" />
          </div>

          <div
            className="idea-run-select-wrap"
            title={isRu ? "Целевое устройство / эмулятор" : "Target Device / Emulator"}
          >
            <select
              className="idea-run-select"
              value={selectedDeviceSerial}
              onChange={(e) => onSelectDevice(e.target.value)}
            >
              <option value="">
                {onlineDevices.length > 0
                  ? isRu
                    ? `Авто (${onlineDevices[0].model})`
                    : `Auto (${onlineDevices[0].model})`
                  : isRu
                  ? "Нет ADB-устройств"
                  : "No ADB device"}
              </option>
              {onlineDevices.map((d) => (
                <option key={d.serial} value={d.serial}>
                  {d.isEmulator ? "AVD" : "USB"}: {d.model} (
                  {d.androidVersion ? `Android ${d.androidVersion}` : d.state})
                </option>
              ))}
              {avds.map((avd) => (
                <option key={`avd:${avd}`} value={`avd:${avd}`}>
                  Boot AVD: {avd}
                </option>
              ))}
            </select>
            <ChevronDown size={12} className="idea-select-arrow" />
          </div>

          {!running ? (
            <button
              className="idea-run-btn"
              onClick={onRunSelected}
              disabled={!workspacePath && !selectedDeviceSerial.startsWith("avd:")}
              title={isRu ? "Запустить 'app' (Shift+F10)" : "Run 'app' (Shift+F10)"}
            >
              <Play size={13} fill="currentColor" />
            </button>
          ) : (
            <button
              className="idea-stop-btn"
              onClick={onStopRun}
              title={s.stopTooltip}
            >
              <Square size={12} fill="currentColor" />
            </button>
          )}
        </div>

        <button
          className="idea-icon-btn"
          onClick={onBuildDebugApk}
          disabled={!workspacePath || running}
          title={isRu ? "Make Project / assembleDebug (Ctrl+F9)" : "Make Project / assembleDebug (Ctrl+F9)"}
        >
          <Hammer size={14} />
        </button>

        <button
          className="idea-icon-btn"
          onClick={onGradleSync}
          disabled={!workspacePath || running}
          title={isRu ? "Sync Project with Gradle Files" : "Sync Project with Gradle Files"}
        >
          <RefreshCw size={14} />
        </button>

        <button
          className="idea-icon-btn"
          onClick={onOpenLogcat}
          title="Logcat"
        >
          <TermIcon size={14} color="#3ddc84" />
        </button>

        <button
          className="idea-icon-btn"
          onClick={onTakeScreenshot}
          disabled={!workspacePath}
          title={isRu ? "Скриншот экрана Android (ADB)" : "Capture Device Screenshot (ADB)"}
        >
          <Camera size={14} />
        </button>

        <button
          className="idea-icon-btn"
          onClick={onOpenDeviceManager}
          title="Device Manager & SDK"
        >
          <Smartphone size={14} />
        </button>
      </div>

      <div className="idea-toolbar-right">
        <button
          className="idea-search-everywhere-btn"
          onClick={onOpenSearchEverywhere}
          title="Search Everywhere (Shift+Shift)"
        >
          <Search size={12} />
          <span>Shift+Shift</span>
        </button>

        <div className="toolbar-dropdown-wrap" ref={toolsRef}>
          <button
            type="button"
            className="idea-icon-btn"
            onClick={() => setToolsOpen((v) => !v)}
            title={isRu ? "Инструменты и действия" : "Tools & Actions"}
          >
            <Wrench size={13} />
            <span>{isRu ? "Инструменты" : "Tools"}</span>
            <ChevronDown size={12} />
          </button>
          {toolsOpen && (
            <div className="toolbar-dropdown-menu">
              <button
                type="button"
                className="toolbar-dropdown-item"
                disabled={!activeIsAndroidCode}
                onClick={() => {
                  setToolsOpen(false);
                  onOpenGenerate();
                }}
              >
                <Wand2 size={13} />
                <span>{s.generate}</span>
                <kbd>Alt+Insert</kbd>
              </button>
              <button
                type="button"
                className="toolbar-dropdown-item"
                disabled={!activeIsAndroidCode}
                onClick={() => {
                  setToolsOpen(false);
                  onOrganizeImports();
                }}
              >
                <Layers size={13} />
                <span>{s.imports}</span>
                <kbd>Ctrl+Alt+O</kbd>
              </button>
              <button
                type="button"
                className="toolbar-dropdown-item"
                disabled={!activeIsAndroidCode}
                onClick={() => {
                  setToolsOpen(false);
                  onFormatKotlin();
                }}
              >
                <span>Fmt Kotlin</span>
                <kbd>Ctrl+Alt+L</kbd>
              </button>
              <button
                type="button"
                className="toolbar-dropdown-item"
                disabled={!activeIsAndroidCode}
                onClick={() => {
                  setToolsOpen(false);
                  onOpenRename();
                }}
              >
                <span>{s.renameAction}</span>
                <kbd>Shift+F6</kbd>
              </button>
              <div className="velox-ctx-sep" />
              <button
                type="button"
                className="toolbar-dropdown-item"
                onClick={() => {
                  setToolsOpen(false);
                  onRefreshAndroid();
                }}
              >
                <RefreshCw size={13} />
                <span>{isRu ? "Обновить SDK / ADB устройства" : "Reload SDK & ADB"}</span>
              </button>
              <button
                type="button"
                className="toolbar-dropdown-item"
                onClick={() => {
                  setToolsOpen(false);
                  onOpenAi();
                }}
              >
                <Sparkles size={13} />
                <span>{s.aiTitle}</span>
                <kbd>Ctrl+Shift+A</kbd>
              </button>
              <button
                type="button"
                className="toolbar-dropdown-item"
                onClick={() => {
                  setToolsOpen(false);
                  onOpenSettings();
                }}
              >
                <Settings size={13} />
                <span>{s.settingsTitle}</span>
                <kbd>Ctrl+,</kbd>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
