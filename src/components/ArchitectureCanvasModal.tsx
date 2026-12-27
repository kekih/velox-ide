import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Download,
  ExternalLink,
  FileCode2,
  FlaskConical,
  Maximize2,
  RefreshCw,
  Search,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { experimentalApi, fsApi, pickSaveFile } from "../api/tauri";
import type { ArchNode, ProjectArchitectureGraph, UiLanguage } from "../types";

interface ArchitectureCanvasModalProps {
  open: boolean;
  workspacePath: string | null;
  language: UiLanguage;
  onClose: () => void;
  onOpenFile: (path: string) => void;
  onNotify: (msg: string) => void;
}

const LAYER_COLORS: Record<string, string> = {
  frontend: "#22c55e",
  controllers: "#f97316",
  services: "#3b82f6",
  backend: "#ef4444",
  styles: "#a855f7",
  config: "#eab308",
  docs: "#06b6d4",
  other: "#94a3b8",
};

export function ArchitectureCanvasModal({
  open,
  workspacePath,
  language,
  onClose,
  onOpenFile,
  onNotify,
}: ArchitectureCanvasModalProps) {
  const isRu = language === "ru";
  const [graph, setGraph] = useState<ProjectArchitectureGraph | null>(null);
  const [loading, setLoading] = useState(false);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [layerFilter, setLayerFilter] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [pan, setPan] = useState({ x: 30, y: 30 });
  const [zoom, setZoom] = useState(0.68);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(
    null
  );

  const fitToViewport = useCallback((nodesList: ArchNode[]) => {
    if (nodesList.length === 0) return;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const n of nodesList) {
      if (n.x < minX) minX = n.x;
      if (n.y < minY) minY = n.y;
      if (n.x + n.width > maxX) maxX = n.x + n.width;
      if (n.y + n.height > maxY) maxY = n.y + n.height;
    }
    const vw = viewportRef.current?.clientWidth || 760;
    const vh = viewportRef.current?.clientHeight || 520;
    const contentW = Math.max(300, maxX - minX + 80);
    const contentH = Math.max(240, maxY - minY + 80);
    const fitZoom = Math.min(0.95, Math.max(0.28, Math.min(vw / contentW, vh / contentH)));
    setZoom(Number(fitZoom.toFixed(2)));
    setPan({
      x: Math.round((vw - (maxX - minX) * fitZoom) / 2 - minX * fitZoom),
      y: Math.round((vh - (maxY - minY) * fitZoom) / 2 - minY * fitZoom),
    });
  }, []);

  const loadGraph = useCallback(async () => {
    if (!workspacePath) return;
    setLoading(true);
    try {
      const res = await experimentalApi.analyzeProjectGraph(workspacePath);
      setGraph(res);
      if (res.nodes.length > 0) {
        setSelectedNodeId(res.nodes[0].id);
        window.setTimeout(() => fitToViewport(res.nodes), 30);
      }
    } catch (err) {
      onNotify(String(err));
    } finally {
      setLoading(false);
    }
  }, [workspacePath, onNotify, fitToViewport]);

  useEffect(() => {
    if (open && workspacePath) {
      void loadGraph();
    }
  }, [open, workspacePath, loadGraph]);

  const filteredNodes = useMemo(() => {
    if (!graph) return [];
    const q = searchQuery.trim().toLowerCase();
    return graph.nodes.filter((n) => {
      if (layerFilter !== "all" && n.layer !== layerFilter) return false;
      if (!q) return true;
      return (
        n.label.toLowerCase().includes(q) ||
        n.relPath.toLowerCase().includes(q) ||
        n.symbols.some((s) => s.toLowerCase().includes(q))
      );
    });
  }, [graph, layerFilter, searchQuery]);

  const nodeMap = useMemo(() => {
    const m = new Map<string, ArchNode>();
    for (const n of filteredNodes) {
      m.set(n.id, n);
    }
    return m;
  }, [filteredNodes]);

  const visibleEdges = useMemo(() => {
    if (!graph) return [];
    return graph.edges.filter((e) => nodeMap.has(e.from) && nodeMap.has(e.to));
  }, [graph, nodeMap]);

  const selectedNode = useMemo(
    () => (graph?.nodes ?? []).find((n) => n.id === selectedNodeId) ?? null,
    [graph, selectedNodeId]
  );

  const connectedIncoming = useMemo(() => {
    if (!graph || !selectedNode) return [];
    return graph.edges
      .filter((e) => e.to === selectedNode.id)
      .map((e) => graph.nodes.find((n) => n.id === e.from))
      .filter((n): n is ArchNode => Boolean(n));
  }, [graph, selectedNode]);

  const connectedOutgoing = useMemo(() => {
    if (!graph || !selectedNode) return [];
    return graph.edges
      .filter((e) => e.from === selectedNode.id)
      .map((e) => graph.nodes.find((n) => n.id === e.to))
      .filter((n): n is ArchNode => Boolean(n));
  }, [graph, selectedNode]);

  if (!open) return null;

  const handleExportObsidianCanvas = async (chooseLocation: boolean) => {
    if (!workspacePath) return;
    try {
      let target: string | null = null;
      if (chooseLocation) {
        const defaultName = `${workspacePath.replace(/\/$/, "")}/${
          graph?.workspaceName || "project"
        }-architecture.canvas`;
        target = await pickSaveFile(
          defaultName,
          isRu ? "Экспорт архитектуры в Obsidian (.canvas)" : "Export Architecture to Obsidian (.canvas)",
          "Obsidian Canvas",
          ["canvas"]
        );
        if (!target) return;
      }
      const savedPath = await experimentalApi.exportObsidianCanvas(workspacePath, target);
      onNotify(
        isRu
          ? `Obsidian Canvas сохранён: ${savedPath}`
          : `Saved Obsidian Canvas: ${savedPath}`
      );
    } catch (err) {
      onNotify(String(err));
    }
  };

  const handleExportMarkdown = async () => {
    if (!workspacePath || !graph) return;
    try {
      const target = await pickSaveFile(
        `${workspacePath}/ARCHITECTURE_MODEL.md`,
        isRu ? "Сохранить Markdown-отчёт" : "Save Markdown Summary",
        "Markdown",
        ["md"]
      );
      if (!target) return;
      await fsApi.writeFile(target, graph.markdownSummary);
      onNotify(isRu ? `Отчёт сохранён: ${target}` : `Saved summary: ${target}`);
    } catch (err) {
      onNotify(String(err));
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="idea-modal exp-large-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="idea-modal-header">
          <div className="idea-modal-title">
            <FlaskConical size={16} color="#a855f7" />
            <span>
              {isRu
                ? "Цифровая модель проекта & Obsidian Canvas"
                : "Project Digital Model & Obsidian Canvas"}
            </span>
            <span className="exp-badge">
              {isRu ? "ЭКСПЕРИМЕНТ · PC" : "EXPERIMENTAL · PC"}
            </span>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <button
              type="button"
              className="secondary-btn"
              disabled={!workspacePath || loading}
              onClick={() => void handleExportObsidianCanvas(false)}
              title={
                isRu
                  ? "Быстро сохранить в .velox/architecture.canvas"
                  : "Quick save to .velox/architecture.canvas"
              }
            >
              <Download size={13} />
              <span>.canvas (Workspace)</span>
            </button>
            <button
              type="button"
              className="primary-btn"
              disabled={!workspacePath || loading}
              onClick={() => void handleExportObsidianCanvas(true)}
            >
              <Download size={13} />
              <span>
                {isRu ? "Экспорт в Obsidian..." : "Export to Obsidian..."}
              </span>
            </button>
            <button
              type="button"
              className="secondary-btn"
              disabled={!graph}
              onClick={() => void handleExportMarkdown()}
            >
              <span>.md</span>
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={() => void loadGraph()}
              title={isRu ? "Пересканировать проект" : "Rescan Project"}
            >
              <RefreshCw size={14} />
            </button>
            <button type="button" className="icon-btn" onClick={onClose}>
              <X size={15} />
            </button>
          </div>
        </div>

        <div className="exp-canvas-toolbar">
          <div className="exp-filter-pills">
            <button
              type="button"
              className={`idea-choice-pill ${layerFilter === "all" ? "selected" : ""}`}
              onClick={() => setLayerFilter("all")}
            >
              {isRu ? `Все (${graph?.totalFiles ?? 0})` : `All (${graph?.totalFiles ?? 0})`}
            </button>
            {Object.entries(graph?.layers ?? {}).map(([layer, count]) => (
              <button
                key={layer}
                type="button"
                className={`idea-choice-pill ${layerFilter === layer ? "selected" : ""}`}
                onClick={() => setLayerFilter(layer)}
              >
                <span
                  className="exp-dot"
                  style={{ backgroundColor: LAYER_COLORS[layer] || "#94a3b8" }}
                />
                {layer} ({count})
              </button>
            ))}
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <div className="exp-search-mini">
              <Search size={12} />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={isRu ? "Файл или символ..." : "Filter nodes..."}
              />
            </div>
            <button
              type="button"
              className="icon-btn"
              onClick={() => setZoom((z) => Math.max(0.3, Number((z - 0.12).toFixed(2))))}
            >
              <ZoomOut size={14} />
            </button>
            <span style={{ fontSize: 11, minWidth: 38, textAlign: "center" }}>
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              className="icon-btn"
              onClick={() => setZoom((z) => Math.min(1.8, Number((z + 0.12).toFixed(2))))}
            >
              <ZoomIn size={14} />
            </button>
            <button
              type="button"
              className="icon-btn"
              title={isRu ? "Вместить всё" : "Fit View"}
              onClick={() => fitToViewport(filteredNodes)}
            >
              <Maximize2 size={13} />
            </button>
          </div>
        </div>

        <div className="exp-canvas-split">
          <div
            ref={viewportRef}
            className="exp-canvas-viewport"
            onMouseDown={(e) => {
              if ((e.target as HTMLElement).closest(".exp-canvas-node")) return;
              dragRef.current = {
                startX: e.clientX,
                startY: e.clientY,
                origX: pan.x,
                origY: pan.y,
              };
            }}
            onMouseMove={(e) => {
              const d = dragRef.current;
              if (!d) return;
              setPan({
                x: d.origX + (e.clientX - d.startX),
                y: d.origY + (e.clientY - d.startY),
              });
            }}
            onMouseUp={() => {
              dragRef.current = null;
            }}
            onMouseLeave={() => {
              dragRef.current = null;
            }}
            onWheel={(e) => {
              e.preventDefault();
              const delta = e.deltaY > 0 ? -0.07 : 0.07;
              setZoom((z) => Math.min(1.8, Math.max(0.28, Number((z + delta).toFixed(2)))));
            }}
          >
            {loading ? (
              <div className="empty-sidebar">
                <p>
                  {isRu
                    ? "Анализируем зависимости и символы проекта..."
                    : "Analyzing files, symbols & dependency graph..."}
                </p>
              </div>
            ) : !workspacePath ? (
              <div className="empty-sidebar">
                <p>{isRu ? "Сначала откройте проект" : "Open a workspace folder first"}</p>
              </div>
            ) : (
              <div
                className="exp-canvas-stage"
                style={{
                  transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                  transformOrigin: "0 0",
                }}
              >
                <svg className="exp-canvas-svg" width={6000} height={4500}>
                  <defs>
                    <marker
                      id="veloxArrow"
                      markerWidth="8"
                      markerHeight="8"
                      refX="6"
                      refY="3"
                      orient="auto"
                    >
                      <path d="M0,0 L6,3 L0,6 Z" fill="rgba(148,163,184,0.75)" />
                    </marker>
                    <marker
                      id="veloxArrowHot"
                      markerWidth="8"
                      markerHeight="8"
                      refX="6"
                      refY="3"
                      orient="auto"
                    >
                      <path d="M0,0 L6,3 L0,6 Z" fill="#60a5fa" />
                    </marker>
                  </defs>
                  {visibleEdges.map((edge) => {
                    const src = nodeMap.get(edge.from);
                    const dst = nodeMap.get(edge.to);
                    if (!src || !dst) return null;
                    let x1: number;
                    let y1: number;
                    let x2: number;
                    let y2: number;
                    let d: string;

                    if (dst.x > src.x + src.width * 0.6) {
                      x1 = src.x + src.width;
                      y1 = src.y + src.height / 2;
                      x2 = dst.x;
                      y2 = dst.y + dst.height / 2;
                      const dx = Math.max(55, Math.abs(x2 - x1) * 0.45);
                      d = `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
                    } else if (dst.x + dst.width * 0.6 < src.x) {
                      x1 = src.x;
                      y1 = src.y + src.height / 2;
                      x2 = dst.x + dst.width;
                      y2 = dst.y + dst.height / 2;
                      const dx = Math.max(55, Math.abs(x2 - x1) * 0.45);
                      d = `M ${x1} ${y1} C ${x1 - dx} ${y1}, ${x2 + dx} ${y2}, ${x2} ${y2}`;
                    } else if (dst.y >= src.y) {
                      x1 = src.x + src.width * 0.5;
                      y1 = src.y + src.height;
                      x2 = dst.x + dst.width * 0.5;
                      y2 = dst.y;
                      const dy = Math.max(40, Math.abs(y2 - y1) * 0.45);
                      d = `M ${x1} ${y1} C ${x1} ${y1 + dy}, ${x2} ${y2 - dy}, ${x2} ${y2}`;
                    } else {
                      x1 = src.x + src.width * 0.5;
                      y1 = src.y;
                      x2 = dst.x + dst.width * 0.5;
                      y2 = dst.y + dst.height;
                      const dy = Math.max(40, Math.abs(y2 - y1) * 0.45);
                      d = `M ${x1} ${y1} C ${x1} ${y1 - dy}, ${x2} ${y2 + dy}, ${x2} ${y2}`;
                    }

                    const isHighlighted =
                      selectedNodeId === edge.from || selectedNodeId === edge.to;
                    return (
                      <path
                        key={edge.id}
                        d={d}
                        fill="none"
                        stroke={
                          isHighlighted
                            ? "rgba(96, 165, 250, 0.92)"
                            : "rgba(148, 163, 184, 0.28)"
                        }
                        strokeWidth={isHighlighted ? 2.2 : 1.25}
                        markerEnd={
                          isHighlighted ? "url(#veloxArrowHot)" : "url(#veloxArrow)"
                        }
                      />
                    );
                  })}
                </svg>

                {filteredNodes.map((node) => {
                  const color = LAYER_COLORS[node.layer] || "#94a3b8";
                  const selected = selectedNodeId === node.id;
                  return (
                    <div
                      key={node.id}
                      className={`exp-canvas-node ${selected ? "selected" : ""}`}
                      style={{
                        left: `${node.x}px`,
                        top: `${node.y}px`,
                        width: `${node.width}px`,
                        height: `${node.height}px`,
                        borderColor: selected ? color : undefined,
                      }}
                      onClick={() => setSelectedNodeId(node.id)}
                      onDoubleClick={() => {
                        onOpenFile(node.absPath);
                        onClose();
                      }}
                    >
                      <div className="exp-canvas-node-head">
                        <span
                          className="exp-dot"
                          style={{ backgroundColor: color }}
                        />
                        <strong title={node.relPath}>{node.label}</strong>
                        <span className="exp-node-lines">{node.lines}L</span>
                      </div>
                      <div className="exp-canvas-node-path" title={node.relPath}>
                        {node.relPath}
                      </div>
                      {node.symbols.length > 0 && (
                        <div className="exp-canvas-node-syms">
                          {node.symbols.slice(0, 4).map((sym) => (
                            <span key={sym}>{sym}</span>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <aside className="exp-canvas-inspector">
            <div className="exp-inspector-stats">
              <div>
                <strong>{graph?.totalFiles ?? 0}</strong>
                <span>{isRu ? "Файлов" : "Files"}</span>
              </div>
              <div>
                <strong>{graph?.totalEdges ?? 0}</strong>
                <span>{isRu ? "Связей" : "Links"}</span>
              </div>
              <div>
                <strong>{graph?.totalLines ?? 0}</strong>
                <span>{isRu ? "Строк" : "Lines"}</span>
              </div>
            </div>

            {selectedNode ? (
              <div className="exp-inspector-body">
                <div className="exp-inspector-title">
                  <FileCode2 size={15} color="var(--accent)" />
                  <span>{selectedNode.label}</span>
                </div>
                <code className="exp-inspector-path">{selectedNode.relPath}</code>
                <div className="exp-inspector-meta">
                  <span>{selectedNode.groupName}</span>
                  <span>{selectedNode.lines} lines</span>
                </div>

                <button
                  type="button"
                  className="primary-btn full-width"
                  onClick={() => {
                    onOpenFile(selectedNode.absPath);
                    onClose();
                  }}
                >
                  <ExternalLink size={13} />
                  <span>{isRu ? "Открыть файл" : "Open File"}</span>
                </button>

                {selectedNode.symbols.length > 0 && (
                  <div className="exp-inspector-section">
                    <span className="exp-sec-label">
                      {isRu ? "Символы" : "Symbols"}
                    </span>
                    <div className="exp-chip-list">
                      {selectedNode.symbols.map((s) => (
                        <span key={s} className="exp-chip">
                          {s}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                <div className="exp-inspector-section">
                  <span className="exp-sec-label">
                    {isRu
                      ? `Зависит от (${connectedOutgoing.length})`
                      : `Imports (${connectedOutgoing.length})`}
                  </span>
                  {connectedOutgoing.length === 0 ? (
                    <small style={{ color: "var(--text-muted)" }}>—</small>
                  ) : (
                    connectedOutgoing.map((n) => (
                      <button
                        key={n.id}
                        type="button"
                        className="exp-dep-link"
                        onClick={() => setSelectedNodeId(n.id)}
                      >
                        → {n.relPath}
                      </button>
                    ))
                  )}
                </div>

                <div className="exp-inspector-section">
                  <span className="exp-sec-label">
                    {isRu
                      ? `Используется в (${connectedIncoming.length})`
                      : `Used By (${connectedIncoming.length})`}
                  </span>
                  {connectedIncoming.length === 0 ? (
                    <small style={{ color: "var(--text-muted)" }}>—</small>
                  ) : (
                    connectedIncoming.map((n) => (
                      <button
                        key={n.id}
                        type="button"
                        className="exp-dep-link"
                        onClick={() => setSelectedNodeId(n.id)}
                      >
                        ← {n.relPath}
                      </button>
                    ))
                  )}
                </div>
              </div>
            ) : (
              <div className="empty-sidebar">
                <p>
                  {isRu
                    ? "Выберите узел на холсте или перетащите для панорамирования"
                    : "Click a node to inspect symbols and dependencies"}
                </p>
              </div>
            )}
          </aside>
        </div>
      </div>
    </div>
  );
}
