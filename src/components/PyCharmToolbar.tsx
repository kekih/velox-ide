import {
  CheckCircle2,
  ChevronDown,
  FilePlus2,
  FlaskConical,
  FolderPlus,
  GitBranch,
  Package,
  Play,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Square,
  Terminal as TermIcon,
  Wand2,
} from "lucide-react";
import type {
  IdeMode,
  PythonProjectInfo,
  PythonRunConfig,
  VeloxSettings,
} from "../types";
import { getStrings } from "../utils/i18n";

interface PyCharmToolbarProps {
  workspacePath: string | null;
  pythonInfo: PythonProjectInfo | null;
  runConfigs: PythonRunConfig[];
  selectedConfigId: string;
  running: boolean;
  gitBranch: string;
  isGitRepo: boolean;
  activeIsPython: boolean;
  settings: VeloxSettings;
  onSelectConfig: (id: string) => void;
  onRunSelected: () => void;
  onStopRun: () => void;
  onRunTests: () => void;
  onLintWorkspace: () => void;
  onCreateVenv: () => void;
  onOpenSearchEverywhere: () => void;
  onOpenNewProject: () => void;
  onOpenNewPythonFile: () => void;
  onOpenGenerate: () => void;
  onOrganizeImports: () => void;
  onFormatPython: () => void;
  onOpenRename: () => void;
  onOpenPythonPackages: () => void;
  onOpenPythonConsole: () => void;
  onRefreshPython: () => void;
  onOpenGit: () => void;
  onOpenAi: () => void;
  onOpenSettings: () => void;
  onSwitchMode: (mode: IdeMode) => void;
}

export function PyCharmToolbar({
  workspacePath,
  pythonInfo,
  runConfigs,
  selectedConfigId,
  running,
  gitBranch,
  isGitRepo,
  activeIsPython,
  settings,
  onSelectConfig,
  onRunSelected,
  onStopRun,
  onRunTests,
  onLintWorkspace,
  onCreateVenv,
  onOpenSearchEverywhere,
  onOpenNewProject,
  onOpenNewPythonFile,
  onOpenGenerate,
  onOrganizeImports,
  onFormatPython,
  onOpenRename,
  onOpenPythonPackages,
  onOpenPythonConsole,
  onRefreshPython,
  onOpenGit,
  onOpenAi,
  onOpenSettings,
  onSwitchMode,
}: PyCharmToolbarProps) {
  const s = getStrings(settings.language);
  const projLabel =
    pythonInfo?.projectName ||
    (workspacePath ? workspacePath.split("/").pop() || workspacePath : s.noWorkspace);
  const fwBadge =
    pythonInfo?.venvActive
      ? ".VENV"
      : pythonInfo?.framework
      ? pythonInfo.framework.toUpperCase()
      : "PYTHON";

  return (
    <header className="idea-toolbar pycharm-toolbar">
      <div className="idea-toolbar-left">
        <div className="idea-brand-pill pycharm" title="PyCharm Python Mode in Velox IDE">
          <span className="idea-logo-sq pycharm">PC</span>
          <span className="idea-proj-name">{projLabel}</span>
          <span className="idea-build-badge pycharm">{fwBadge}</span>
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
          title={s.pycharmNewProject}
        >
          <FolderPlus size={15} />
        </button>

        <button
          className="idea-icon-btn"
          onClick={onOpenNewPythonFile}
          title={`${s.pycharmNewFile} (Alt+Insert)`}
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
              {runConfigs.length === 0 ? (
                <option value="">No Python target</option>
              ) : (
                runConfigs.map((cfg) => (
                  <option key={cfg.id} value={cfg.id}>
                    {cfg.label}
                  </option>
                ))
              )}
            </select>
            <ChevronDown size={12} className="idea-select-arrow" />
          </div>

          {!running ? (
            <button
              className="idea-run-btn"
              onClick={onRunSelected}
              title={s.runTooltip}
            >
              <Play size={13} fill="currentColor" />
            </button>
          ) : (
            <button
              className="idea-stop-btn"
              onClick={onStopRun}
              title={s.stopProcess}
            >
              <Square size={12} fill="currentColor" />
            </button>
          )}

          <button
            className="idea-icon-btn"
            onClick={onRunTests}
            disabled={running}
            title="Run pytest / unittest suite"
          >
            <FlaskConical size={15} color="#22c55e" />
          </button>

          <button
            className="idea-icon-btn"
            onClick={onLintWorkspace}
            disabled={running}
            title="Check Python Syntax / Ruff Lint"
          >
            <ShieldCheck size={15} />
          </button>

          <button
            className="idea-icon-btn"
            onClick={onOpenPythonPackages}
            title={s.pycharmPackagesTool}
          >
            <Package size={15} />
          </button>

          <button
            className="idea-icon-btn"
            onClick={onOpenPythonConsole}
            title={s.pycharmConsole}
          >
            <TermIcon size={15} />
          </button>

          {!pythonInfo?.venvActive && workspacePath && (
            <button
              className="idea-text-btn"
              onClick={onCreateVenv}
              disabled={running}
              title="Create .venv in workspace"
            >
              <CheckCircle2 size={13} color="#22c55e" />
              <span>+ .venv</span>
            </button>
          )}
        </div>
      </div>

      <div className="idea-toolbar-right">
        <button
          className="idea-text-btn"
          onClick={onOpenGenerate}
          disabled={!activeIsPython}
          title="PyCharm Generate (Alt+Insert): dataclass, __init__, pytest, property"
        >
          <Wand2 size={13} />
          <span>{s.generate}</span>
        </button>

        <button
          className="idea-text-btn"
          onClick={onOrganizeImports}
          disabled={!activeIsPython}
          title="Optimize Imports (Ctrl+Alt+O)"
        >
          <span>{s.imports}</span>
        </button>

        <button
          className="idea-text-btn"
          onClick={onFormatPython}
          disabled={!activeIsPython}
          title="PEP 8 Reformat (Ctrl+Alt+L)"
        >
          <span>PEP 8</span>
        </button>

        <button
          className="idea-text-btn"
          onClick={onOpenRename}
          disabled={!activeIsPython}
          title="Rename Symbol (Shift+F6)"
        >
          <span>{s.renameAction}</span>
        </button>

        <button
          className="idea-search-btn"
          onClick={onOpenSearchEverywhere}
          title="Search Everywhere (Shift+Shift / Ctrl+Shift+P)"
        >
          <Search size={13} />
          <span>Shift+Shift</span>
        </button>

        <button
          className="idea-icon-btn"
          onClick={onRefreshPython}
          title="Reload Python Env"
        >
          <RefreshCw size={14} />
        </button>

        <button className="idea-icon-btn" onClick={onOpenAi} title={s.aiTitle}>
          <Sparkles size={14} />
        </button>

        <button
          className="idea-icon-btn"
          onClick={onOpenSettings}
          title={s.settingsTooltip}
        >
          <Settings size={14} />
        </button>
      </div>
    </header>
  );
}
