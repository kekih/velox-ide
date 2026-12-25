import { useEffect, useMemo, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import {
  CheckCircle2,
  FileArchive,
  FolderOpen,
  Loader2,
  Sparkles,
  X,
} from "lucide-react";
import { javaApi, pickJarFile } from "../api/tauri";
import type {
  JarDecompileProgress,
  JarDecompileResult,
  UiLanguage,
} from "../types";

interface JarDecompileModalProps {
  open: boolean;
  workspacePath: string | null;
  initialJarPath?: string | null;
  javaHomeOverride?: string | null;
  language: UiLanguage;
  onClose: () => void;
  onCompleted: (result: JarDecompileResult) => void;
  onOpenFile: (path: string) => void;
}

function defaultFolderNameForJar(jarPath: string): string {
  const norm = jarPath.replace(/\\/g, "/").trim();
  const base = norm.split("/").pop() || "archive.jar";
  const stem = base.replace(/\.(jar|zip)$/i, "").trim() || "decompiled";
  return `${stem}-sources`;
}

export function JarDecompileModal({
  open,
  workspacePath,
  initialJarPath,
  javaHomeOverride,
  language,
  onClose,
  onCompleted,
  onOpenFile,
}: JarDecompileModalProps) {
  const isRu = language === "ru";
  const [jarPath, setJarPath] = useState("");
  const [outputFolder, setOutputFolder] = useState("");
  const [engine, setEngine] = useState<"auto" | "vineflower" | "cfr">("auto");
  const [extractResources, setExtractResources] = useState(true);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<JarDecompileProgress | null>(null);
  const [result, setResult] = useState<JarDecompileResult | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    const initPath = (initialJarPath ?? "").replace(/\\/g, "/").trim();
    setJarPath(initPath);
    setOutputFolder(initPath ? defaultFolderNameForJar(initPath) : "");
    setResult(null);
    setError("");
    setProgress(null);
  }, [open, initialJarPath]);

  useEffect(() => {
    if (!open) return;
    let unlisten: (() => void) | undefined;
    void listen<JarDecompileProgress>("jar-decompile-progress", (ev) => {
      setProgress(ev.payload);
    }).then((fn) => {
      unlisten = fn;
    });
    return () => {
      unlisten?.();
    };
  }, [open]);

  const resolvedPreview = useMemo(() => {
    if (!workspacePath) {
      return isRu
        ? "Сначала откройте папку workspace"
        : "Open a workspace folder first";
    }
    const sub =
      outputFolder.trim() ||
      (jarPath.trim() ? defaultFolderNameForJar(jarPath) : "<jar-name>-sources");
    return sub.includes(":") || sub.startsWith("/")
      ? sub.replace(/\\/g, "/")
      : `${workspacePath.replace(/\\/g, "/")}/${sub.replace(/^\/+/, "")}`;
  }, [workspacePath, outputFolder, jarPath, isRu]);

  if (!open) return null;

  const handleBrowseJar = async () => {
    const picked = await pickJarFile();
    if (picked) {
      setJarPath(picked);
      setOutputFolder(defaultFolderNameForJar(picked));
      setError("");
      setResult(null);
    }
  };

  const handleDecompile = async () => {
    if (!workspacePath) {
      setError(
        isRu
          ? "Откройте рабочую папку (Workspace), чтобы сохранить исходники."
          : "Open a workspace folder first."
      );
      return;
    }
    if (!jarPath.trim()) {
      setError(isRu ? "Укажите путь к .jar файлу." : "Select a .jar archive first.");
      return;
    }
    setBusy(true);
    setError("");
    setResult(null);
    setProgress({
      stage: "inspect",
      progress: 4,
      message: isRu ? "Подготовка к декомпиляции..." : "Preparing decompiler...",
    });
    try {
      const res = await javaApi.decompileJar({
        workspacePath,
        jarPath: jarPath.trim(),
        outputDir: outputFolder.trim() || null,
        engine,
        extractResources,
        javaHomeOverride: javaHomeOverride || null,
      });
      setResult(res);
      onCompleted(res);
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={() => !busy && onClose()}>
      <div
        className="idea-modal"
        style={{ width: "min(620px, 94vw)" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="idea-modal-header">
          <div className="idea-modal-title">
            <FileArchive size={16} color="var(--accent)" />
            <span>
              {isRu
                ? "Полная декомпиляция .jar в Workspace (ПК)"
                : "Full .jar Decompiler -> Workspace (PC)"}
            </span>
          </div>
          <button
            className="icon-btn"
            disabled={busy}
            onClick={onClose}
            title={isRu ? "Закрыть" : "Close"}
          >
            <X size={16} />
          </button>
        </div>

        <div className="idea-modal-body jar-decompile-body">
          <p className="jar-decompile-desc">
            {isRu
              ? "Полностью декомпилирует все .class файлы обратно в читаемый .java код (Vineflower / CFR) и распакует ресурсы в папку внутри вашего workspace."
              : "Decompiles every .class file back into clean .java source files (Vineflower / CFR) and extracts archive resources directly into your workspace."}
          </p>

          <label className="idea-field">
            <span>{isRu ? "Путь к .jar архиву" : "Input .jar File"}</span>
            <div className="jar-path-row">
              <input
                type="text"
                className="setting-text-input"
                value={jarPath}
                disabled={busy}
                onChange={(e) => {
                  const v = e.target.value;
                  setJarPath(v);
                  if (!outputFolder.trim() && v.trim()) {
                    setOutputFolder(defaultFolderNameForJar(v));
                  }
                }}
                placeholder="C:/path/to/plugin.jar"
              />
              <button
                type="button"
                className="btn-secondary"
                disabled={busy}
                onClick={() => void handleBrowseJar()}
              >
                <FolderOpen size={14} />
                <span>{isRu ? "Обзор..." : "Browse..."}</span>
              </button>
            </div>
          </label>

          <label className="idea-field">
            <span>
              {isRu
                ? "Папка назначения в Workspace"
                : "Destination Folder inside Workspace"}
            </span>
            <input
              type="text"
              className="setting-text-input"
              value={outputFolder}
              disabled={busy}
              onChange={(e) => setOutputFolder(e.target.value)}
              placeholder="myplugin-sources"
            />
            <small className="jar-preview-path" title={resolvedPreview}>
              → {resolvedPreview}
            </small>
          </label>

          <div className="jar-options-grid">
            <label className="idea-field">
              <span>{isRu ? "Движок декомпиляции" : "Decompiler Engine"}</span>
              <select
                className="setting-text-input"
                value={engine}
                disabled={busy}
                onChange={(e) =>
                  setEngine(e.target.value as "auto" | "vineflower" | "cfr")
                }
              >
                <option value="auto">
                  {isRu
                    ? "Авто (Vineflower 1.12.0 на JDK 17+, иначе CFR)"
                    : "Auto (Vineflower 1.12.0 on JDK 17+, else CFR)"}
                </option>
                <option value="vineflower">
                  Vineflower 1.12.0 (Java 17+)
                </option>
                <option value="cfr">CFR 0.152 (Java 8+)</option>
              </select>
            </label>

            <label className="jar-checkbox-label">
              <input
                type="checkbox"
                checked={extractResources}
                disabled={busy}
                onChange={(e) => setExtractResources(e.target.checked)}
              />
              <span>
                {isRu
                  ? "Распаковать ресурсы (plugin.yml, json, конфиги, META-INF)"
                  : "Extract resources (plugin.yml, json, configs, META-INF)"}
              </span>
            </label>
          </div>

          {(busy || progress) && (
            <div className="jar-progress-box">
              <div className="jar-progress-bar">
                <div
                  className="jar-progress-fill"
                  style={{ width: `${Math.min(100, progress?.progress ?? 5)}%` }}
                />
              </div>
              <div className="jar-progress-text">
                {busy && <Loader2 size={13} className="spin" />}
                <span>{progress?.message ?? ""}</span>
              </div>
            </div>
          )}

          {error && <div className="jar-error-box">{error}</div>}

          {result && (
            <div className="jar-result-box">
              <div className="jar-result-head">
                <CheckCircle2 size={16} color="var(--green)" />
                <strong>
                  {isRu
                    ? "Декомпиляция завершена!"
                    : "Decompilation Completed!"}
                </strong>
                <span className="jar-result-meta">
                  {result.engineUsed} · {(result.elapsedMs / 1000).toFixed(1)}s
                </span>
              </div>
              <div className="jar-result-stats">
                <span>
                  {isRu ? "Классов в JAR:" : "Classes:"} <b>{result.totalClasses}</b>
                </span>
                <span>
                  {isRu ? "Создано .java:" : ".java files:"}{" "}
                  <b>{result.decompiledFiles}</b>
                </span>
                <span>
                  {isRu ? "Ресурсов:" : "Resources:"}{" "}
                  <b>{result.extractedResources}</b>
                </span>
              </div>
              <div className="jar-result-dir" title={result.outputDir}>
                {result.outputDir}
              </div>
              {result.sampleFiles.length > 0 && (
                <div className="jar-sample-list">
                  {result.sampleFiles.slice(0, 6).map((fp) => {
                    const label = fp.startsWith(result.outputDir + "/")
                      ? fp.slice(result.outputDir.length + 1)
                      : fp.split("/").pop() || fp;
                    return (
                      <button
                        key={fp}
                        type="button"
                        className="jar-sample-item"
                        onClick={() => {
                          onOpenFile(fp);
                          onClose();
                        }}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="idea-modal-footer">
          <button
            type="button"
            className="btn-secondary"
            disabled={busy}
            onClick={onClose}
          >
            {result ? (isRu ? "Готово" : "Done") : isRu ? "Отмена" : "Cancel"}
          </button>
          <button
            type="button"
            className="btn-primary"
            disabled={busy || !jarPath.trim() || !workspacePath}
            onClick={() => void handleDecompile()}
          >
            {busy ? (
              <Loader2 size={14} className="spin" />
            ) : (
              <Sparkles size={14} />
            )}
            <span>
              {busy
                ? isRu
                  ? "Декомпиляция..."
                  : "Decompiling..."
                : isRu
                ? "Декомпилировать в Workspace"
                : "Decompile to Workspace"}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
