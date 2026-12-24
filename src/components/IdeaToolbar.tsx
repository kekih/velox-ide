import {
  Braces,
  ChevronDown,
  FilePlus2,
  FlaskConical,
  FolderPlus,
  GitBranch,
  Hammer,
  Layers,
  Play,
  RefreshCw,
  Search,
  Settings,
  Sparkles,
  Square,
  Wand2,
} from "lucide-react";
import type {
  IdeMode,
  JavaProjectInfo,
  JavaRunConfig,
  VeloxSettings,
} from "../types";
import { getStrings } from "../utils/i18n";

interface IdeaToolbarProps {
  workspacePath: string | null;
  javaInfo: JavaProjectInfo | null;
  runConfigs: JavaRunConfig[];
  selectedConfigId: string;
  running: boolean;
  gitBranch: string;
  isGitRepo: boolean;
  activeIsJava: boolean;
  settings: VeloxSettings;
  onSelectConfig: (id: string) => void;
  onRunSelected: () => void;
  onStopRun: () => void;
  onBuildProject: () => void;
  onRunTests: () => void;
  onOpenSearchEverywhere: () => void;
  onOpenNewProject: () => void;
  onOpenNewJavaClass: () => void;
  onOpenGenerate: () => void;
  onOrganizeImports: () => void;
  onFormatJava: () => void;
  onOpenRename: () => void;
  onRefreshJava: () => void;
  onOpenGit: () => void;
  onOpenAi: () => void;
  onOpenSettings: () => void;
  onSwitchMode: (mode: IdeMode) => void;
}

export function IdeaToolbar({
  workspacePath,
  javaInfo,
  runConfigs,
  selectedConfigId,
  running,
  gitBranch,
  isGitRepo,
  activeIsJava,
  settings,
  onSelectConfig,
  onRunSelected,
  onStopRun,
  onBuildProject,
  onRunTests,
  onOpenSearchEverywhere,
  onOpenNewProject,
  onOpenNewJavaClass,
  onOpenGenerate,
  onOrganizeImports,
  onFormatJava,
  onOpenRename,
  onRefreshJava,
  onOpenGit,
  onOpenAi,
  onOpenSettings,
  onSwitchMode,
}: IdeaToolbarProps) {
  const s = getStrings(settings.language);
  const projLabel =
    javaInfo?.projectName ||
    (workspacePath ? workspacePath.split("/").pop() || workspacePath : s.noWorkspace);
  const buildBadge =
    javaInfo?.buildSystem && javaInfo.buildSystem !== "none"
      ? javaInfo.buildSystem.toUpperCase()
      : "JAVA";

  return (
    <header className="idea-toolbar">
      <div className="idea-toolbar-left">
        <div className="idea-brand-pill" title="IntelliJ IDEA Mode in Velox IDE">
          <span className="idea-logo-sq">IJ</span>
          <span className="idea-proj-name">{projLabel}</span>
          <span className="idea-build-badge">{buildBadge}</span>
        </div>

        <div className="mode-switcher" title="Switch IDE Mode">
          <button
            className={`mode-switch-btn ${settings.ideMode === "standard" ? "active" : ""}`}
            onClick={() => onSwitchMode("standard")}
          >
            {s.modeStandard}
          </button>
          <button
            className={`mode-switch-btn ${settings.ideMode === "idea" ? "active" : ""}`}
            onClick={() => onSwitchMode("idea")}
          >
            {s.modeIdea}
          </button>
          <button
            className={`mode-switch-btn ${settings.ideMode === "pycharm" ? "active pycharm" : ""}`}
            onClick={() => onSwitchMode("pycharm")}
          >
            {s.modePycharm}
          </button>
          <button
            className={`mode-switch-btn ${settings.ideMode === "android" ? "active android" : ""}`}
            onClick={() => onSwitchMode("android")}
          >
            {s.modeAndroid}
          </button>
        </div>

        <button
          className="idea-icon-btn"
          onClick={onOpenNewProject}
          title={s.newProject}
        >
          <FolderPlus size={14} />
          <span>{s.newProject}</span>
        </button>

        <button
          className="idea-icon-btn"
          onClick={onOpenNewJavaClass}
          title={s.newClass}
        >
          <FilePlus2 size={14} />
          <span>{s.newClass}</span>
        </button>

        {isGitRepo && (
          <button
            className="idea-icon-btn"
            onClick={onOpenGit}
            title="Git Source Control"
          >
            <GitBranch size={13} />
            <span>{gitBranch || "main"}</span>
          </button>
        )}
      </div>

      <div className="idea-toolbar-center">
        <button
          className="idea-search-pill"
          onClick={onOpenSearchEverywhere}
          title={s.searchEverywherePlaceholder}
        >
          <Search size={13} />
          <span>{s.searchEverywherePlaceholder}</span>
          <kbd>Shift+Shift</kbd>
        </button>
      </div>

      <div className="idea-toolbar-right">
        {activeIsJava && (
          <div className="idea-java-actions">
            <button
              className="idea-icon-btn"
              onClick={onOpenGenerate}
              title="Alt+Insert"
            >
              <Wand2 size={13} />
              <span>{s.generate}</span>
            </button>
            <button
              className="idea-icon-btn"
              onClick={onOrganizeImports}
              title="Ctrl+Alt+O"
            >
              <Layers size={13} />
              <span>{s.imports}</span>
            </button>
            <button
              className="idea-icon-btn"
              onClick={onFormatJava}
              title="Ctrl+Alt+L"
            >
              <Braces size={13} />
            </button>
            <button
              className="idea-icon-btn"
              onClick={onOpenRename}
              title="Shift+F6"
            >
              <span>{s.renameAction}</span>
            </button>
          </div>
        )}

        <div className="idea-run-group">
          <div className="idea-select-wrap">
            <select
              className="idea-run-select"
              value={selectedConfigId}
              onChange={(e) => onSelectConfig(e.target.value)}
              title="Select Run/Debug Configuration"
            >
              {runConfigs.length === 0 ? (
                <option value="">No Run Config</option>
              ) : (
                runConfigs.map((cfg) => (
                  <option key={cfg.id} value={cfg.id}>
                    {cfg.label}
                  </option>
                ))
              )}
            </select>
            <ChevronDown size={12} className="idea-select-caret" />
          </div>

          <button
            className="idea-build-btn"
            onClick={onBuildProject}
            disabled={!workspacePath || running}
            title="Build Project (Ctrl+F9)"
          >
            <Hammer size={14} />
          </button>

          {running ? (
            <button
              className="idea-stop-btn"
              onClick={onStopRun}
              title="Stop Running Process"
            >
              <Square size={12} fill="currentColor" />
            </button>
          ) : (
            <button
              className="idea-play-btn"
              onClick={onRunSelected}
              disabled={!workspacePath || runConfigs.length === 0}
              title="Run Selected Configuration (Shift+F10)"
            >
              <Play size={13} fill="currentColor" />
            </button>
          )}

          <button
            className="idea-icon-btn"
            onClick={onRunTests}
            disabled={!workspacePath || running}
            title="Run JUnit Tests"
          >
            <FlaskConical size={14} />
          </button>
        </div>

        <button
          className="idea-icon-btn"
          onClick={onRefreshJava}
          title="Reload Java / Maven / Gradle Model"
        >
          <RefreshCw size={13} />
        </button>

        <button
          className="idea-icon-btn"
          onClick={onOpenAi}
          title="AI Assistant (Ctrl+Shift+A)"
        >
          <Sparkles size={13} />
        </button>

        <button
          className="idea-icon-btn"
          onClick={onOpenSettings}
          title="Settings (Ctrl+,)"
        >
          <Settings size={13} />
        </button>
      </div>
    </header>
  );
}
