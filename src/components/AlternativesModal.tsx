import { useMemo, useState } from "react";
import { Check, Copy, FilePlus2, FlaskConical, Sparkles, X } from "lucide-react";
import { listenEvent } from "../api/bridge";
import { aiApi, experimentalApi, fsApi } from "../api/tauri";
import type { EditorTab, UiLanguage, VeloxSettings } from "../types";

export interface AlternativeVariant {
  id: string;
  title: string;
  styleTag: string;
  pros: string;
  cons: string;
  code: string;
}

interface AlternativesModalProps {
  open: boolean;
  workspacePath: string | null;
  activeTab: EditorTab | null;
  settings: VeloxSettings;
  onClose: () => void;
  onApplyToActiveFile: (nextCode: string) => void;
  onOpenNewFile: (path: string) => void;
  onNotify: (msg: string) => void;
}

function buildLocalScriptVariants(
  fileName: string,
  code: string,
  language: UiLanguage
): AlternativeVariant[] {
  const isRu = language === "ru";
  const ext = fileName.split(".").pop()?.toLowerCase() || "ts";
  const baseName = fileName.replace(/\.[^.]+$/, "") || "script";
  const previewLines = code.split(/\r?\n/).slice(0, 12).join("\n");

  if (ext === "py") {
    return [
      {
        id: "clean",
        title: isRu ? "Вариант 1: Лаконичный синхронный (PEP 8)" : "Option 1: Clean Synchronous (PEP 8)",
        styleTag: "Simple",
        pros: isRu ? "Легко читать, ноль лишних зависимостей" : "Readable, zero dependencies",
        cons: isRu ? "Блокирует поток при сетевом I/O" : "Blocking on network I/O",
        code: `from dataclasses import dataclass\n\n@dataclass(slots=True)\nclass ${baseName.replace(/[^a-zA-Z0-9]/g, "") || "Task"}Config:\n    retries: int = 3\n\ndef run_task(cfg: ${baseName.replace(/[^a-zA-Z0-9]/g, "") || "Task"}Config) -> dict:\n    # Рефакторинг исходного скрипта ${fileName}\n    return {"ok": True, "retries": cfg.retries}\n`,
      },
      {
        id: "async",
        title: isRu ? "Вариант 2: Высокая производительность (asyncio)" : "Option 2: High-Speed Asyncio",
        styleTag: "Async / Fast",
        pros: isRu ? "Параллельная обработка, таймауты и семафоры" : "Concurrent execution with timeouts",
        cons: isRu ? "Требует async-окружения" : "Requires async event loop",
        code: `import asyncio\n\nasync def run_parallel(items: list[str], limit: int = 8) -> list[str]:\n    sem = asyncio.Semaphore(limit)\n\n    async def worker(item: str) -> str:\n        async with sem:\n            await asyncio.sleep(0.01)\n            return item.strip()\n\n    return await asyncio.gather(*(worker(i) for i in items))\n`,
      },
      {
        id: "pipeline",
        title: isRu ? "Вариант 3: Модульная архитектура (Protocol + DI)" : "Option 3: Modular Protocol + DI",
        styleTag: "Enterprise",
        pros: isRu ? "Легко тестировать через mock-адаптеры" : "Easy unit testing via dependency injection",
        cons: isRu ? "Больше шаблонного кода" : "More boilerplate",
        code: `from typing import Protocol\n\nclass Handler(Protocol):\n    def execute(self, payload: dict) -> dict: ...\n\nclass PipelineService:\n    def __init__(self, handler: Handler) -> None:\n        self._handler = handler\n\n    def run(self, payload: dict) -> dict:\n        return self._handler.execute(payload)\n`,
      },
    ];
  }

  return [
    {
      id: "clean",
      title: isRu ? "Вариант 1: Чистая функциональная композиция" : "Option 1: Functional & Pure",
      styleTag: "Clean",
      pros: isRu ? "Предсказуемое состояние, легко тестировать" : "Predictable data flow, zero side-effects",
      cons: isRu ? "Для сложных кэшей нужен внешний слой" : "Needs external cache wrapper",
      code: `// Упрощённая функциональная версия ${fileName}\nexport async function executeClean<T>(input: T): Promise<{ ok: boolean; data: T }> {\n  return { ok: true, data: input };\n}\n\n/* Исходный фрагмент:\n${previewLines}\n*/`,
    },
    {
      id: "perf",
      title: isRu ? "Вариант 2: С кэшированием и AbortController" : "Option 2: Cached + Abortable Async",
      styleTag: "Performance",
      pros: isRu ? "Отменяемые запросы, TTL-кэш, защита от гонок" : "Race-safe abort signal & TTL cache",
      cons: isRu ? "Чуть сложнее отладка жизненного цикла" : "Slightly more state management",
      code: `const resultCache = new Map<string, { exp: number; val: unknown }>();\n\nexport async function executeFast(key: string, fetcher: (signal: AbortSignal) => Promise<unknown>) {\n  const hit = resultCache.get(key);\n  if (hit && hit.exp > Date.now()) return hit.val;\n  const ctrl = new AbortController();\n  const val = await fetcher(ctrl.signal);\n  resultCache.set(key, { exp: Date.now() + 15_000, val });\n  return val;\n}`,
    },
    {
      id: "event",
      title: isRu ? "Вариант 3: Event-Driven / Модульный контроллер" : "Option 3: Event-Driven Module",
      styleTag: "Modular",
      pros: isRu ? "Идеально для расширений, плагинов и масштабирования" : "Great for plugins and scaling",
      cons: isRu ? "Больше абстракций для малых скриптов" : "Overkill for tiny scripts",
      code: `export type Listener<T> = (event: T) => void | Promise<void>;\n\nexport class ModuleBus<T> {\n  private listeners = new Set<Listener<T>>();\n  on(fn: Listener<T>) { this.listeners.add(fn); return () => this.listeners.delete(fn); }\n  async emit(ev: T) {\n    for (const fn of this.listeners) await fn(ev);\n  }\n}`,
    },
  ];
}

export function AlternativesModal({
  open,
  workspacePath,
  activeTab,
  settings,
  onClose,
  onApplyToActiveFile,
  onOpenNewFile,
  onNotify,
}: AlternativesModalProps) {
  const isRu = settings.language === "ru";
  const [scope, setScope] = useState<"script" | "project">("script");
  const [variants, setVariants] = useState<AlternativeVariant[]>([]);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [loadingAi, setLoadingAi] = useState(false);
  const [sourceTag, setSourceTag] = useState<"local" | "ai">("local");

  const fallbackVariants = useMemo(() => {
    if (scope === "script" && activeTab?.kind === "file") {
      return buildLocalScriptVariants(activeTab.title, activeTab.content, settings.language);
    }
    return [
      {
        id: "arch-monolith",
        title: isRu ? "Архитектура A: Модульный монолит (Clean Layers)" : "Arch A: Modular Monolith",
        styleTag: "Recommended",
        pros: isRu ? "Простой деплой, низкая задержка внутри процесса" : "Easy deploy, fast in-process calls",
        cons: isRu ? "Масштабируется целиком как один процесс" : "Scales as a single unit",
        code: `# План реорганизации проекта (Модульный монолит)\n\nsrc/\n  core/        # Чистые доменные модели без зависимостей от UI/БД\n  services/    # Бизнес-логика и транзакции\n  adapters/    # HTTP, БД, внешние API\n  ui/          # Компоненты интерфейса\n`,
      },
      {
        id: "arch-event",
        title: isRu ? "Архитектура B: Event-Driven + Worker Queue" : "Arch B: Event-Driven + Workers",
        styleTag: "Scalable",
        pros: isRu ? "Тяжёлые задачи не блокируют API и интерфейс" : "Heavy tasks isolated in workers",
        cons: isRu ? "Нужна шина событий или очередь сообщений" : "Requires message queue / bus",
        code: `# Event-Driven архитектура проекта\n\nsrc/\n  gateway/     # Быстрый приём запросов (REST / WebSocket)\n  events/      # Типизированные события (Command, DomainEvent)\n  workers/     # Фоновые обработчики\n  read-models/ # Проекции для быстрого чтения\n`,
      },
      {
        id: "arch-plugin",
        title: isRu ? "Архитектура C: Микроядро + Система плагинов" : "Arch C: Microkernel + Plugins",
        styleTag: "Extensible",
        pros: isRu ? "Функции подключаются как независимые модули" : "Hot-pluggable feature packs",
        cons: isRu ? "Нужен стабильный внутренний SDK/контракт" : "Needs strict plugin API contracts",
        code: `# Плагинная микроядерная архитектура\n\nsrc/\n  kernel/      # Жизненный цикл, реестр команд, конфиг\n  sdk/         # Общие интерфейсы для модулей\n  plugins/     # Независимые фичи (auth, analytics, sync)\n`,
      },
    ];
  }, [scope, activeTab, settings.language, isRu]);

  if (!open) return null;

  const list = variants.length > 0 ? variants : fallbackVariants;
  const activeVar = list[selectedIdx] ?? list[0];

  const handleGenerateWithAi = async () => {
    setLoadingAi(true);
    try {
      let contextSnippet = "";
      if (scope === "script" && activeTab?.kind === "file") {
        contextSnippet = `File: ${activeTab.title}\nCode:\n${activeTab.content.slice(0, 4000)}`;
      } else if (workspacePath) {
        const graph = await experimentalApi.analyzeProjectGraph(workspacePath);
        contextSnippet = graph.markdownSummary.slice(0, 3500);
      }

      const reqId = `alt_${Date.now()}`;
      const prompt =
        scope === "script"
          ? `Generate 3 distinct alternative implementations (1: Clean/Minimal, 2: High Performance/Async, 3: Modular/Extensible) for this script. Reply ONLY as a JSON array of 3 objects with keys: id, title, styleTag, pros, cons, code.\n\n${contextSnippet}`
          : `Analyze this project and propose 3 alternative full-project architectures/refactoring blueprints. Reply ONLY as a JSON array of 3 objects with keys: id, title, styleTag, pros, cons, code (showing directory tree & key entrypoint code).\n\n${contextSnippet}`;

      const fullReply = await new Promise<string>((resolve, reject) => {
        let accText = "";
        let settled = false;
        let unlisten: (() => void) | null = null;
        const cleanup = () => {
          if (unlisten) {
            unlisten();
            unlisten = null;
          }
        };

        void listenEvent<{
          requestId: string;
          kind: string;
          text?: string;
          error?: string;
        }>("ai-stream", (event) => {
          if (event.payload.requestId !== reqId || settled) return;
          if (event.payload.kind === "text" && event.payload.text) {
            accText += event.payload.text;
          } else if (event.payload.kind === "done") {
            settled = true;
            cleanup();
            resolve(accText);
          } else if (event.payload.kind === "error") {
            settled = true;
            cleanup();
            reject(new Error(event.payload.error || "AI request failed"));
          }
        }).then((fn) => {
          unlisten = fn;
          void aiApi
            .chatStream({
              requestId: reqId,
              provider: settings.aiProvider,
              baseUrl: settings.aiBaseUrl,
              apiKey: settings.aiApiKey,
              model: settings.aiModel,
              messages: [
                {
                  role: "system",
                  content:
                    "You are a Principal Software Architect inside Velox IDE. Output valid JSON array only.",
                },
                { role: "user", content: prompt },
              ],
              tools: [],
            })
            .catch((err) => {
              if (settled) return;
              settled = true;
              cleanup();
              reject(err);
            });
        });
      });

      const jsonMatch = fullReply.match(/\[[\s\S]*\]/);
      if (!jsonMatch) {
        throw new Error(
          isRu ? "ИИ вернул ответ не в JSON-формате; показаны локальные варианты" : "Non-JSON response from AI"
        );
      }
      const parsed = JSON.parse(jsonMatch[0]) as AlternativeVariant[];
      if (!Array.isArray(parsed) || parsed.length === 0) {
        throw new Error("Empty variants");
      }
      setVariants(parsed);
      setSelectedIdx(0);
      setSourceTag("ai");
      onNotify(isRu ? "ИИ сгенерировал 3 варианта реализации" : "Generated 3 AI alternatives");
    } catch (err) {
      onNotify(String(err));
    } finally {
      setLoadingAi(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="idea-modal exp-large-modal" onClick={(e) => e.stopPropagation()}>
        <div className="idea-modal-header">
          <div className="idea-modal-title">
            <FlaskConical size={16} color="#a855f7" />
            <span>
              {isRu
                ? "Альтернативные варианты реализации"
                : "Alternative Implementations"}
            </span>
            <span className="exp-badge">{isRu ? "ЭКСПЕРИМЕНТ · PC" : "EXPERIMENTAL · PC"}</span>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <button
              type="button"
              className="primary-btn"
              disabled={loadingAi}
              onClick={() => void handleGenerateWithAi()}
            >
              <Sparkles size={13} />
              <span>
                {loadingAi
                  ? isRu
                    ? "ИИ думает..."
                    : "Generating..."
                  : isRu
                  ? "Сгенерировать через ИИ"
                  : "Generate with AI"}
              </span>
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
              className={`idea-choice-pill ${scope === "script" ? "selected" : ""}`}
              onClick={() => {
                setScope("script");
                setVariants([]);
                setSelectedIdx(0);
                setSourceTag("local");
              }}
            >
              {isRu ? "Текущий скрипт" : "Current Script"}
              {activeTab?.kind === "file" ? ` (${activeTab.title})` : ""}
            </button>
            <button
              type="button"
              className={`idea-choice-pill ${scope === "project" ? "selected" : ""}`}
              onClick={() => {
                setScope("project");
                setVariants([]);
                setSelectedIdx(0);
                setSourceTag("local");
              }}
            >
              {isRu ? "Архитектура всего проекта" : "Whole Project Architecture"}
            </button>
          </div>
          <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
            {sourceTag === "ai"
              ? isRu
                ? "Источник: ИИ-модель"
                : "Source: AI Model"
              : isRu
              ? "Источник: Встроенные паттерны"
              : "Source: Built-in Patterns"}
          </span>
        </div>

        <div className="exp-presets-grid">
          <div className="exp-presets-list">
            {list.map((v, idx) => (
              <button
                key={v.id || idx}
                type="button"
                className={`exp-preset-item ${selectedIdx === idx ? "active" : ""}`}
                onClick={() => setSelectedIdx(idx)}
              >
                <div className="exp-preset-head">
                  <strong>{v.title}</strong>
                </div>
                <span className="exp-preset-desc" style={{ color: "#4ade80" }}>
                  + {v.pros}
                </span>
                <span className="exp-preset-desc" style={{ color: "#fbbf24" }}>
                  − {v.cons}
                </span>
                <div className="exp-preset-meta">
                  <span className="exp-badge">{v.styleTag}</span>
                </div>
              </button>
            ))}
          </div>

          <div className="exp-preset-preview">
            <div className="exp-target-bar">
              <strong style={{ fontSize: 13 }}>{activeVar?.title}</strong>
              <div style={{ display: "flex", gap: 6 }}>
                <button
                  type="button"
                  className="secondary-btn"
                  onClick={() => {
                    void navigator.clipboard?.writeText(activeVar?.code || "");
                    onNotify(isRu ? "Код варианта скопирован" : "Copied");
                  }}
                >
                  <Copy size={13} />
                  <span>{isRu ? "Копировать" : "Copy"}</span>
                </button>
                {scope === "script" && activeTab?.kind === "file" && (
                  <button
                    type="button"
                    className="primary-btn"
                    onClick={() => {
                      onApplyToActiveFile(activeVar.code);
                      onNotify(isRu ? "Вариант применён в редактор" : "Applied to editor");
                      onClose();
                    }}
                  >
                    <Check size={13} />
                    <span>{isRu ? "Применить в файл" : "Apply to File"}</span>
                  </button>
                )}
                {workspacePath && (
                  <button
                    type="button"
                    className="secondary-btn"
                    onClick={async () => {
                      const ext =
                        scope === "script" && activeTab?.kind === "file"
                          ? activeTab.title.split(".").pop() || "txt"
                          : "md";
                      const targetPath = `${workspacePath}/.velox/alternative-${selectedIdx + 1}.${ext}`;
                      await fsApi.createDirectory(`${workspacePath}/.velox`);
                      await fsApi.writeFile(targetPath, activeVar.code);
                      onOpenNewFile(targetPath);
                      onClose();
                    }}
                  >
                    <FilePlus2 size={13} />
                    <span>{isRu ? "В новый файл" : "Save as File"}</span>
                  </button>
                )}
              </div>
            </div>
            <pre className="exp-code-preview">{activeVar?.code}</pre>
          </div>
        </div>
      </div>
    </div>
  );
}
