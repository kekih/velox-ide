import { useEffect, useMemo, useRef, useState } from "react";
import { listenEvent as listen } from "../api/bridge";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import { WebLinksAddon } from "@xterm/addon-web-links";
import "@xterm/xterm/css/xterm.css";
import {
  AlertCircle,
  AlertTriangle,
  Hammer,
  Maximize2,
  Minimize2,
  Play,
  Plus,
  Smartphone,
  Square,
  Terminal as TerminalIcon,
  Trash2,
  X,
} from "lucide-react";
import { ptyApi } from "../api/tauri";
import { getTerminalTheme } from "../themes";
import { getStrings } from "../utils/i18n";
import type {
  AndroidLogcatEntry,
  BottomPanelMode,
  JavaRunLogLine,
  LspDiagnosticItem,
  TerminalTab,
  VeloxSettings,
} from "../types";

interface TerminalPanelProps {
  visible: boolean;
  mode: BottomPanelMode;
  height: number;
  tabs: TerminalTab[];
  activeTabId: string | null;
  workspacePath: string | null;
  settings: VeloxSettings;
  problems: LspDiagnosticItem[];
  runLogs: JavaRunLogLine[];
  buildLogs: JavaRunLogLine[];
  javaRunning: boolean;
  logcatLogs?: AndroidLogcatEntry[];
  logcatRunning?: boolean;
  onStartLogcat?: () => void;
  onStopLogcat?: () => void;
  onClearLogcat?: () => void;
  onStopJavaRun: () => void;
  onClearJavaLogs: (kind: "run" | "build") => void;
  onOpenJavaLocation: (fileHint: string, line: number) => void;
  onChangeMode: (mode: BottomPanelMode) => void;
  onSelectTab: (id: string) => void;
  onAddTab: () => void;
  linuxSupported?: boolean;
  onAddLinuxTab?: () => void;
  onCloseTab: (id: string) => void;
  onMarkExited: (id: string) => void;
  onHidePanel: () => void;
  onOpenProblem: (path: string, line: number, col: number) => void;
  isTouchLayout?: boolean;
  expanded?: boolean;
  onToggleExpand?: () => void;
}

interface PtyOutputEvent {
  id: string;
  data: string;
}

interface PtyExitEvent {
  id: string;
}

interface SingleTerminalInstanceProps {
  id: string;
  active: boolean;
  visible: boolean;
  workspacePath: string | null;
  shellOverride?: string;
  settings: VeloxSettings;
  onExited: (id: string) => void;
}

function SingleTerminalInstance({
  id,
  active,
  visible,
  workspacePath,
  shellOverride,
  settings,
  onExited,
}: SingleTerminalInstanceProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const fitRef = useRef<FitAddon | null>(null);
  const termRef = useRef<Terminal | null>(null);
  const spawnedRef = useRef(false);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const term = new Terminal({
      cursorBlink: settings.terminalCursorBlink,
      cursorStyle: settings.terminalCursorStyle,
      scrollback: settings.terminalScrollback,
      fontSize: settings.terminalFontSize,
      lineHeight: settings.terminalLineHeight,
      fontFamily: settings.terminalFontFamily,
      theme: getTerminalTheme(settings),
    });

    const fit = new FitAddon();
    const links = new WebLinksAddon();
    term.loadAddon(fit);
    term.loadAddon(links);
    term.open(el);
    fit.fit();

    termRef.current = term;
    fitRef.current = fit;

    const inputDisposable = term.onData((data) => {
      void ptyApi.write(id, data);
    });

    let unlistenOut: (() => void) | undefined;
    let unlistenExit: (() => void) | undefined;

    const setup = async () => {
      unlistenOut = await listen<PtyOutputEvent>("pty-output", (event) => {
        if (event.payload.id === id) {
          term.write(event.payload.data);
        }
      });
      unlistenExit = await listen<PtyExitEvent>("pty-exit", (event) => {
        if (event.payload.id === id) {
          term.writeln("\r\n\x1b[90m[Process exited]\x1b[0m");
          onExited(id);
        }
      });

      if (!spawnedRef.current) {
        spawnedRef.current = true;
        try {
          await ptyApi.spawn(
            id,
            workspacePath,
            term.cols,
            term.rows,
            shellOverride ?? settings.terminalShell
          );
        } catch (err) {
          term.writeln(`\x1b[31mFailed to start terminal: ${String(err)}\x1b[0m`);
        }
      }
    };

    void setup();

    const observer = new ResizeObserver(() => {
      if (!fitRef.current || !termRef.current) return;
      try {
        fitRef.current.fit();
        void ptyApi.resize(id, termRef.current.cols, termRef.current.rows);
      } catch {
        // Ignore transient resize errors while hidden
      }
    });
    observer.observe(el);

    return () => {
      observer.disconnect();
      inputDisposable.dispose();
      unlistenOut?.();
      unlistenExit?.();
      term.dispose();
      void ptyApi.kill(id);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // Apply live terminal settings without restarting the shell
  useEffect(() => {
    const term = termRef.current;
    if (!term) return;
    term.options.fontFamily = settings.terminalFontFamily;
    term.options.fontSize = settings.terminalFontSize;
    term.options.lineHeight = settings.terminalLineHeight;
    term.options.cursorStyle = settings.terminalCursorStyle;
    term.options.cursorBlink = settings.terminalCursorBlink;
    term.options.scrollback = settings.terminalScrollback;
    term.options.theme = getTerminalTheme(settings);

    if (visible && active && fitRef.current) {
      requestAnimationFrame(() => {
        fitRef.current?.fit();
        void ptyApi.resize(id, term.cols, term.rows);
      });
    }
  }, [settings, visible, active, id]);

  useEffect(() => {
    if (visible && active && fitRef.current && termRef.current) {
      requestAnimationFrame(() => {
        fitRef.current?.fit();
        if (termRef.current) {
          void ptyApi.resize(id, termRef.current.cols, termRef.current.rows);
          termRef.current.focus();
        }
      });
    }
  }, [visible, active, id]);

  return (
    <div
      ref={containerRef}
      className="xterm-host"
      style={{ display: active ? "block" : "none" }}
    />
  );
}

export function TerminalPanel({
  visible,
  mode,
  height,
  tabs,
  activeTabId,
  workspacePath,
  settings,
  problems,
  runLogs,
  buildLogs,
  javaRunning,
  logcatLogs = [],
  logcatRunning = false,
  onStartLogcat,
  onStopLogcat,
  onClearLogcat,
  onStopJavaRun,
  onClearJavaLogs,
  onOpenJavaLocation,
  onChangeMode,
  onSelectTab,
  onAddTab,
  linuxSupported,
  onAddLinuxTab,
  onCloseTab,
  onMarkExited,
  onHidePanel,
  onOpenProblem,
  isTouchLayout = false,
  expanded = false,
  onToggleExpand,
}: TerminalPanelProps) {
  const s = getStrings(settings.language);
  const [logcatLevel, setLogcatLevel] = useState<string>("ALL");
  const [logcatQuery, setLogcatQuery] = useState("");
  const errCount = problems.filter((p) => p.severity === "error").length;
  const warnCount = problems.filter((p) => p.severity === "warning").length;
  const termBg = getTerminalTheme(settings).background ?? "var(--bg-root)";

  const filteredLogcat = useMemo(() => {
    const q = logcatQuery.trim().toLowerCase();
    return logcatLogs.filter((l) => {
      if (logcatLevel !== "ALL" && l.level !== logcatLevel) return false;
      if (!q) return true;
      return (
        l.tag.toLowerCase().includes(q) || l.message.toLowerCase().includes(q)
      );
    });
  }, [logcatLogs, logcatLevel, logcatQuery]);

  return (
    <section
      className="terminal-panel"
      style={{
        height: visible ? (expanded ? "62vh" : `${height}px`) : "0px",
        display: visible ? "flex" : "none",
      }}
    >
      <div className="terminal-header">
        <div className="terminal-tabs">
          <button
            className={`panel-mode-tab ${mode === "problems" ? "active" : ""}`}
            onClick={() => onChangeMode("problems")}
          >
            <AlertCircle size={12} />
            <span>{s.problemsTab}</span>
            {(errCount > 0 || warnCount > 0) && (
              <span className="count-pill">{problems.length}</span>
            )}
          </button>

          {(settings.ideMode === "idea" ||
            settings.ideMode === "pycharm" ||
            settings.ideMode === "android" ||
            runLogs.length > 0) && (
            <button
              className={`panel-mode-tab ${mode === "run" ? "active" : ""}`}
              onClick={() => onChangeMode("run")}
            >
              <Play size={12} color={javaRunning ? "var(--green)" : undefined} />
              <span>{s.runTab}</span>
              {runLogs.length > 0 && (
                <span className="count-pill">{runLogs.length}</span>
              )}
            </button>
          )}

          {(settings.ideMode === "idea" ||
            settings.ideMode === "pycharm" ||
            settings.ideMode === "android" ||
            buildLogs.length > 0) && (
            <button
              className={`panel-mode-tab ${mode === "build" ? "active" : ""}`}
              onClick={() => onChangeMode("build")}
            >
              <Hammer size={12} />
              <span>{s.buildTab}</span>
              {buildLogs.length > 0 && (
                <span className="count-pill">{buildLogs.length}</span>
              )}
            </button>
          )}

          {(settings.ideMode === "android" || logcatLogs.length > 0) && (
            <button
              className={`panel-mode-tab ${mode === "logcat" ? "active" : ""}`}
              onClick={() => onChangeMode("logcat")}
            >
              <Smartphone size={12} color="#3ddc84" />
              <span>{s.logcatTab}</span>
              {logcatLogs.length > 0 && (
                <span className="count-pill">{logcatLogs.length}</span>
              )}
            </button>
          )}

          <span className="header-divider" />

          {tabs.map((t) => (
            <div
              key={t.id}
              className={`terminal-tab ${
                mode === "terminal" && t.id === activeTabId ? "active" : ""
              }`}
              onClick={() => {
                onChangeMode("terminal");
                onSelectTab(t.id);
              }}
            >
              <TerminalIcon size={12} />
              <span>
                {t.title}
                {t.exited ? " (exited)" : ""}
              </span>
              <button
                className="tab-close-btn"
                title="Kill Terminal"
                onClick={(e) => {
                  e.stopPropagation();
                  onCloseTab(t.id);
                }}
              >
                <X size={12} />
              </button>
            </div>
          ))}
        </div>

        <div className="terminal-actions">
          {(mode === "run" || mode === "build") && javaRunning && (
            <button
              className="icon-btn"
              title={s.stopProcess}
              onClick={onStopJavaRun}
            >
              <Square size={13} color="var(--red)" fill="currentColor" />
            </button>
          )}
          {(mode === "run" || mode === "build") && (
            <button
              className="icon-btn"
              title={s.clearConsole}
              onClick={() => onClearJavaLogs(mode)}
            >
              <Trash2 size={13} />
            </button>
          )}
          {linuxSupported && onAddLinuxTab && (
            <button
              className="secondary-btn mini"
              title="New Debian/Ubuntu Linux Shell"
              onClick={onAddLinuxTab}
            >
              + Linux
            </button>
          )}
          <button className="icon-btn" title={s.newTerminal} onClick={onAddTab}>
            <Plus size={14} />
          </button>
          {isTouchLayout && onToggleExpand && (
            <button
              className={`icon-btn ${expanded ? "active" : ""}`}
              title={
                settings.language === "ru"
                  ? expanded
                    ? "Свернуть высоту"
                    : "Развернуть панель"
                  : expanded
                  ? "Restore height"
                  : "Expand panel"
              }
              onClick={onToggleExpand}
            >
              {expanded ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
            </button>
          )}
          <button
            className="icon-btn"
            title={s.hidePanel}
            onClick={onHidePanel}
          >
            <X size={14} />
          </button>
        </div>
      </div>

      <div
        className="terminal-body"
        style={{
          background: mode === "terminal" ? termBg : "var(--bg-panel)",
          display: mode === "terminal" ? "block" : "none",
        }}
      >
        {tabs.map((t) => (
          <SingleTerminalInstance
            key={t.id}
            id={t.id}
            active={mode === "terminal" && t.id === activeTabId}
            visible={visible && mode === "terminal"}
            workspacePath={workspacePath}
            shellOverride={t.shellOverride}
            settings={settings}
            onExited={onMarkExited}
          />
        ))}
      </div>

      {mode === "problems" && (
        <div className="problems-body">
          {problems.length === 0 ? (
            <div className="problems-empty">{s.noProblems}</div>
          ) : (
            problems.map((p, idx) => (
              <button
                key={`${p.path}:${p.line}:${p.col}:${idx}`}
                className="problem-row"
                onClick={() => onOpenProblem(p.path, p.line, p.col)}
              >
                {p.severity === "error" ? (
                  <AlertCircle size={13} color="var(--red)" />
                ) : (
                  <AlertTriangle size={13} color="var(--yellow)" />
                )}
                <span className="problem-msg">{p.message}</span>
                <span className="problem-loc">
                  {p.path.split("/").pop()} ({p.line}:{p.col})
                </span>
              </button>
            ))
          )}
        </div>
      )}

      {(mode === "run" || mode === "build") && (
        <div className="java-console-body">
          {(mode === "run" ? runLogs : buildLogs).length === 0 ? (
            <div className="problems-empty">
              {mode === "run" ? s.runEmpty : s.buildEmpty}
            </div>
          ) : (
            (mode === "run" ? runLogs : buildLogs).map((entry, idx) => {
              const stackMatch = entry.line.match(/([A-Za-z0-9_/$\\.-]+\.(?:java|kt)):(\d+)/);
              return (
                <div
                  key={`${idx}-${entry.stream}`}
                  className={`java-log-line stream-${entry.stream}`}
                >
                  <span>{entry.line}</span>
                  {stackMatch && (
                    <button
                      className="java-log-jump"
                      onClick={() =>
                        onOpenJavaLocation(stackMatch[1], Number(stackMatch[2]))
                      }
                      title={`Jump to ${stackMatch[1]}:${stackMatch[2]}`}
                    >
                      {stackMatch[1].split(/[\\/]/).pop()}:{stackMatch[2]}
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {mode === "logcat" && (
        <div className="logcat-body">
          <div className="logcat-toolbar">
            {!logcatRunning ? (
              <button
                className="secondary-btn mini"
                onClick={onStartLogcat}
              >
                <Play size={11} color="#3ddc84" />
                <span>Start Logcat</span>
              </button>
            ) : (
              <button
                className="secondary-btn mini"
                onClick={onStopLogcat}
              >
                <Square size={11} color="var(--red)" />
                <span>Stop</span>
              </button>
            )}
            <button className="secondary-btn mini" onClick={onClearLogcat}>
              <Trash2 size={11} />
              <span>Clear</span>
            </button>
            <div className="logcat-levels">
              {["ALL", "V", "D", "I", "W", "E"].map((lvl) => (
                <button
                  key={lvl}
                  className={`logcat-lvl-btn lvl-${lvl} ${
                    logcatLevel === lvl ? "active" : ""
                  }`}
                  onClick={() => setLogcatLevel(lvl)}
                >
                  {lvl}
                </button>
              ))}
            </div>
            <input
              type="text"
              className="setting-text-input logcat-filter"
              placeholder="Filter tag / message..."
              value={logcatQuery}
              onChange={(e) => setLogcatQuery(e.target.value)}
            />
          </div>

          <div className="logcat-rows">
            {filteredLogcat.length === 0 ? (
              <div className="problems-empty">
                Press Start Logcat to stream live Android device logs (adb logcat).
              </div>
            ) : (
              filteredLogcat.map((item, idx) => (
                <div
                  key={`${idx}-${item.timestamp}`}
                  className={`logcat-row lvl-${item.level}`}
                >
                  <span className="lc-time">{item.timestamp || "--:--:--"}</span>
                  <span className={`lc-lvl badge-${item.level}`}>{item.level}</span>
                  <span className="lc-tag" title={item.tag}>
                    {item.tag}
                  </span>
                  <span className="lc-msg">{item.message}</span>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </section>
  );
}
