import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Copy,
  FlaskConical,
  Play,
  Square,
  Trash2,
  X,
  Zap,
} from "lucide-react";
import { experimentalApi } from "../api/tauri";
import type { ProjectArchitectureGraph, RuntimeTwinSnapshot, UiLanguage } from "../types";

interface RuntimeMapModalProps {
  open: boolean;
  workspacePath: string | null;
  language: UiLanguage;
  onClose: () => void;
  onOpenFile: (path: string) => void;
  onNotify: (msg: string) => void;
}

export function RuntimeMapModal({
  open,
  workspacePath,
  language,
  onClose,
  onOpenFile,
  onNotify,
}: RuntimeMapModalProps) {
  const isRu = language === "ru";
  const [snapshot, setSnapshot] = useState<RuntimeTwinSnapshot | null>(null);
  const [arch, setArch] = useState<ProjectArchitectureGraph | null>(null);
  const [selectedMod, setSelectedMod] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [monitoringActive, setMonitoringActive] = useState<boolean>(
    () => localStorage.getItem("velox.runtimeMonitorAutoStart") === "1"
  );
  const epochRef = useRef(0);

  const pollNow = useCallback(async () => {
    const reqEpoch = epochRef.current;
    try {
      const snap = await experimentalApi.runtimePoll(workspacePath);
      if (epochRef.current !== reqEpoch) return;
      setSnapshot(snap);
    } catch {
      // ignore transient poll error
    }
  }, [workspacePath]);

  useEffect(() => {
    if (!open) {
      epochRef.current += 1;
      void experimentalApi.runtimeStop().catch(() => {});
      return;
    }
    if (workspacePath) {
      void experimentalApi.analyzeProjectGraph(workspacePath).then(setArch).catch(() => {});
    }
  }, [open, workspacePath]);

  useEffect(() => {
    if (!open || !monitoringActive) return;
    let cancelled = false;
    void experimentalApi
      .runtimeStart()
      .then(() => {
        if (!cancelled) void pollNow();
      })
      .catch(() => {});

    const timer = window.setInterval(() => {
      if (!cancelled) void pollNow();
    }, 1500);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [open, monitoringActive, pollNow]);

  const handleStopCollector = async () => {
    epochRef.current += 1;
    localStorage.setItem("velox.runtimeMonitorAutoStart", "0");
    setMonitoringActive(false);
    setSnapshot((prev) =>
      prev
        ? {
            ...prev,
            collectorRunning: false,
            collectorUrl: null,
            port: null,
            processes: [],
          }
        : {
            collectorRunning: false,
            collectorUrl: null,
            port: null,
            processes: [],
            modules: [],
            recentSpans: [],
            activeEdgeKeys: [],
          }
    );
    try {
      await experimentalApi.runtimeStop();
      onNotify(
        isRu
          ? "Коллектор и мониторинг остановлены"
          : "Runtime collector & monitoring stopped"
      );
    } catch (err) {
      onNotify(String(err));
    }
  };

  const handleStartCollector = async () => {
    epochRef.current += 1;
    localStorage.setItem("velox.runtimeMonitorAutoStart", "1");
    setMonitoringActive(true);
    try {
      await experimentalApi.runtimeStart();
      await pollNow();
      onNotify(isRu ? "Мониторинг запущен" : "Runtime monitoring started");
    } catch (err) {
      onNotify(String(err));
    }
  };

  const visualModules = useMemo(() => {
    const telemetryMods = snapshot?.modules ?? [];
    if (telemetryMods.length > 0) {
      return telemetryMods;
    }
    // Derive preview cards from real project modules if no telemetry spans arrived yet
    const sampleNodes = (arch?.nodes ?? [])
      .filter((n) => n.layer !== "docs" && n.layer !== "config")
      .slice(0, 6);
    if (sampleNodes.length > 0) {
      return sampleNodes.map((n) => ({
        moduleId: n.label,
        label: n.label,
        active: false,
        requests: 0,
        errors: 0,
        avgLatencyMs: 0,
        maxLatencyMs: 0,
        hotspot: false,
        lastOp: n.relPath,
      }));
    }
    return [
      {
        moduleId: "API Gateway",
        label: "API Gateway",
        active: false,
        requests: 0,
        errors: 0,
        avgLatencyMs: 0,
        maxLatencyMs: 0,
        hotspot: false,
        lastOp: "Ready",
      },
      {
        moduleId: "AuthService",
        label: "AuthService",
        active: false,
        requests: 0,
        errors: 0,
        avgLatencyMs: 0,
        maxLatencyMs: 0,
        hotspot: false,
        lastOp: "Ready",
      },
      {
        moduleId: "Database",
        label: "Database",
        active: false,
        requests: 0,
        errors: 0,
        avgLatencyMs: 0,
        maxLatencyMs: 0,
        hotspot: false,
        lastOp: "Ready",
      },
    ];
  }, [snapshot, arch]);

  if (!open) return null;

  const collectorUrl = snapshot?.collectorUrl || "http://127.0.0.1:<port>/velox-trace";

  const copyProbeSnippet = () => {
    const snippet = `// Velox Runtime Twin HTTP Probe (Node.js / JS)\nfetch("${collectorUrl}", {\n  method: "POST",\n  headers: { "Content-Type": "application/json" },\n  body: JSON.stringify({\n    sourceModule: "API Gateway",\n    targetModule: "UsersService",\n    kind: "http",\n    method: "GET",\n    routeOrOp: "/api/users",\n    status: 200,\n    latencyMs: 42\n  })\n});`;
    void navigator.clipboard?.writeText(snippet);
    onNotify(isRu ? "Сниппет телеметрии скопирован" : "Telemetry snippet copied");
  };

  const handleEmitDemo = async () => {
    setBusy(true);
    try {
      const names = visualModules.map((m) => m.label);
      await experimentalApi.runtimeEmitDemo(names);
      await pollNow();
    } catch (err) {
      onNotify(String(err));
    } finally {
      setBusy(false);
    }
  };

  const matchNodePath = (label: string) => {
    const found = arch?.nodes.find(
      (n) => n.label.toLowerCase() === label.toLowerCase() || n.relPath.toLowerCase().includes(label.toLowerCase())
    );
    return found?.absPath ?? null;
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="idea-modal exp-large-modal" onClick={(e) => e.stopPropagation()}>
        <div className="idea-modal-header">
          <div className="idea-modal-title">
            <FlaskConical size={16} color="#a855f7" />
            <span>
              {isRu
                ? "Цифровая модель работающего приложения (Live Runtime Map)"
                : "Live Application Digital Twin (Runtime Map)"}
            </span>
            <span className="exp-badge">{isRu ? "ЭКСПЕРИМЕНТ · PC" : "EXPERIMENTAL · PC"}</span>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <button
              type="button"
              className="secondary-btn"
              onClick={copyProbeSnippet}
            >
              <Copy size={13} />
              <span>{isRu ? "Копировать Probe" : "Copy Probe"}</span>
            </button>
            <button
              type="button"
              className="primary-btn"
              disabled={busy}
              onClick={() => void handleEmitDemo()}
            >
              <Zap size={13} />
              <span>{isRu ? "Симуляция потока" : "Simulate Traffic"}</span>
            </button>
            <button
              type="button"
              className="icon-btn"
              title={isRu ? "Очистить события" : "Clear Spans"}
              onClick={() => {
                void experimentalApi.runtimeClear().then(pollNow);
              }}
            >
              <Trash2 size={14} />
            </button>
            {monitoringActive && snapshot?.collectorRunning ? (
              <button
                type="button"
                className="secondary-btn"
                style={{ borderColor: "rgba(239,68,68,0.45)", color: "#fca5a5" }}
                title={isRu ? "Остановить коллектор и мониторинг" : "Stop Collector"}
                onClick={() => void handleStopCollector()}
              >
                <Square size={12} color="#ef4444" />
                <span>{isRu ? "Стоп" : "Stop"}</span>
              </button>
            ) : (
              <button
                type="button"
                className="secondary-btn"
                style={{ borderColor: "rgba(34,197,94,0.45)", color: "#86efac" }}
                title={isRu ? "Запустить коллектор" : "Start Collector"}
                onClick={() => void handleStartCollector()}
              >
                <Play size={12} color="#22c55e" />
                <span>{isRu ? "Старт" : "Start"}</span>
              </button>
            )}
            <button type="button" className="icon-btn" onClick={onClose}>
              <X size={15} />
            </button>
          </div>
        </div>

        <div className="exp-canvas-toolbar">
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span
              className="exp-dot"
              style={{
                backgroundColor:
                  monitoringActive && snapshot?.collectorRunning ? "#22c55e" : "#ef4444",
              }}
            />
            <span style={{ fontSize: 12 }}>
              {monitoringActive && snapshot?.collectorRunning ? (
                <>
                  {isRu ? "Коллектор трассировки:" : "Trace Collector:"}{" "}
                  <code>{collectorUrl}</code>
                </>
              ) : (
                <span style={{ color: "#fca5a5" }}>
                  {isRu
                    ? "Мониторинг остановлен (нажмите «Старт» для запуска)"
                    : "Monitoring stopped (click Start to resume)"}
                </span>
              )}
            </span>
          </div>
          <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
            {isRu
              ? `Процессов на ПК: ${snapshot?.processes.length ?? 0} · Событий: ${snapshot?.recentSpans.length ?? 0}`
              : `PC Processes: ${snapshot?.processes.length ?? 0} · Spans: ${snapshot?.recentSpans.length ?? 0}`}
          </span>
        </div>

        <div className="exp-runtime-split">
          <div className="exp-runtime-map-area">
            <div className="exp-runtime-nodes-grid">
              {visualModules.map((mod, idx) => {
                const isSelected = selectedMod === mod.moduleId;
                const sourcePath = matchNodePath(mod.label);
                return (
                  <div
                    key={mod.moduleId}
                    className={`exp-runtime-node ${mod.active ? "is-active" : ""} ${
                      mod.hotspot ? "is-hotspot" : ""
                    } ${isSelected ? "selected" : ""}`}
                    onClick={() => setSelectedMod(mod.moduleId)}
                  >
                    <div className="exp-runtime-node-top">
                      <span
                        className={`exp-pulse-dot ${
                          mod.hotspot ? "hot" : mod.active ? "live" : "idle"
                        }`}
                      />
                      <strong>{mod.label}</strong>
                      {mod.hotspot && (
                        <span className="exp-hotspot-badge">
                          <AlertTriangle size={11} />
                          {isRu ? "Задержка!" : "Slow!"}
                        </span>
                      )}
                    </div>
                    <div className="exp-runtime-metrics">
                      <span>Req: {mod.requests}</span>
                      <span>Err: {mod.errors}</span>
                      <span>Avg: {mod.avgLatencyMs} ms</span>
                    </div>
                    <div className="exp-runtime-lastop" title={mod.lastOp}>
                      {mod.lastOp || "Idle"}
                    </div>
                    {idx < visualModules.length - 1 && (
                      <div
                        className={`exp-flow-connector ${
                          snapshot?.activeEdgeKeys.some((k) => k.startsWith(`${mod.label}->`))
                            ? "flowing"
                            : ""
                        }`}
                      >
                        <Activity size={12} />
                        <span>→</span>
                      </div>
                    )}
                    {sourcePath && (
                      <button
                        type="button"
                        className="exp-open-src-btn"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenFile(sourcePath);
                          onClose();
                        }}
                      >
                        {isRu ? "Открыть код" : "Open Source"}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="exp-runtime-log-section">
              <div className="exp-sec-label">
                {isRu
                  ? "Поток запросов и данных в реальном времени"
                  : "Live Request & Data Flow"}
              </div>
              <div className="exp-spans-table">
                {(snapshot?.recentSpans ?? []).length === 0 ? (
                  <div style={{ padding: 14, color: "var(--text-muted)", fontSize: 12 }}>
                    {isRu
                      ? "Пока нет событий. Отправьте POST JSON в Trace Collector или нажмите «Симуляция потока»."
                      : "No traces yet. Send JSON spans to the collector or click Simulate Traffic."}
                  </div>
                ) : (
                  (snapshot?.recentSpans ?? []).map((sp) => (
                    <div
                      key={sp.id}
                      className={`exp-span-row ${sp.latencyMs >= 150 || sp.status >= 400 ? "is-slow" : ""}`}
                    >
                      <span className="exp-span-route">
                        <b>{sp.sourceModule}</b> → <b>{sp.targetModule}</b>
                      </span>
                      <span className="exp-span-op">
                        [{sp.method}] {sp.routeOrOp}
                      </span>
                      <span
                        className={`exp-span-status ${
                          sp.status >= 400 ? "err" : "ok"
                        }`}
                      >
                        {sp.status}
                      </span>
                      <span className="exp-span-lat">{sp.latencyMs} ms</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          <aside className="exp-canvas-inspector">
            <div className="exp-sec-label" style={{ padding: "8px 10px 4px" }}>
              {isRu ? "Активные процессы ПК (Runtime)" : "Active PC Processes"}
            </div>
            <div className="exp-proc-list">
              {(snapshot?.processes ?? []).length === 0 ? (
                <div style={{ padding: 10, fontSize: 12, color: "var(--text-muted)" }}>
                  {isRu
                    ? "Dev-процессы (node, java, python, cargo) не обнаружены"
                    : "No active dev runtimes detected"}
                </div>
              ) : (
                (snapshot?.processes ?? []).map((p) => (
                  <div key={p.pid} className="exp-proc-card">
                    <div style={{ display: "flex", justifyContent: "space-between" }}>
                      <strong>{p.name}</strong>
                      <small>PID {p.pid}</small>
                    </div>
                    <span style={{ fontSize: 11, color: "var(--green)" }}>{p.cpuOrMem}</span>
                    {p.commandLine && (
                      <code className="exp-proc-cmd">{p.commandLine}</code>
                    )}
                  </div>
                ))
              )}
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
