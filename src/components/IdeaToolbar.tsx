import { useEffect, useRef, useState } from "react";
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
  Wrench,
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
  onSwitchMode: _onSwitchMode,
}: IdeaToolbarProps) {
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
                disabled={!activeIsJava}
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
                disabled={!activeIsJava}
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
                disabled={!activeIsJava}
                onClick={() => {
                  setToolsOpen(false);
                  onFormatJava();
                }}
              >
                <Braces size={13} />
                <span>{isRu ? "Форматировать Java" : "Reformat Java"}</span>
                <kbd>Ctrl+Alt+L</kbd>
              </button>
              <button
                type="button"
                className="toolbar-dropdown-item"
                disabled={!activeIsJava}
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
                  onRefreshJava();
                }}
              >
                <RefreshCw size={13} />
                <span>{isRu ? "Обновить Java / Maven / Gradle" : "Reload Java Model"}</span>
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
