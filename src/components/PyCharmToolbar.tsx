import { useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  ChevronDown,
  FilePlus2,
  FlaskConical,
  FolderPlus,
  GitBranch,
  Layers,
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
  Wrench,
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
  onSwitchMode: _onSwitchMode,
}: PyCharmToolbarProps) {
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
          className="idea-search-btn"
          onClick={onOpenSearchEverywhere}
          title="Search Everywhere (Shift+Shift / Ctrl+Shift+P)"
        >
          <Search size={13} />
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
                disabled={!activeIsPython}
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
                disabled={!activeIsPython}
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
                disabled={!activeIsPython}
                onClick={() => {
                  setToolsOpen(false);
                  onFormatPython();
                }}
              >
                <span>PEP 8</span>
                <kbd>Ctrl+Alt+L</kbd>
              </button>
              <button
                type="button"
                className="toolbar-dropdown-item"
                disabled={!activeIsPython}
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
                  onRefreshPython();
                }}
              >
                <RefreshCw size={13} />
                <span>{isRu ? "Обновить Python Env" : "Reload Python Env"}</span>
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
                <span>{s.settingsTooltip}</span>
                <kbd>Ctrl+,</kbd>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
