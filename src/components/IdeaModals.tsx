import { useEffect, useMemo, useState } from "react";
import {
  FileCode2,
  FolderPlus,
  Gamepad2,
  Search,
  Sparkles,
  Wand2,
  X,
} from "lucide-react";
import { pickWorkspaceFolder } from "../api/tauri";
import type {
  MinecraftPluginOptions,
  MinecraftProjectCategory,
  QuickFileItem,
  UiLanguage,
} from "../types";
import {
  type JavaGenAction,
  type JavaNewKind,
  type ParsedJavaClassInfo,
} from "../utils/javaEngine";

interface NewJavaProjectModalProps {
  open: boolean;
  defaultParentDir: string;
  language?: UiLanguage;
  onClose: () => void;
  onCreate: (args: {
    parentDir: string;
    projectName: string;
    groupId: string;
    template: "javac" | "maven" | "gradle" | "minecraft";
    minecraft?: MinecraftPluginOptions | null;
  }) => void;
}

const MC_CORES_BY_CATEGORY: Record<
  MinecraftProjectCategory,
  Array<{ id: MinecraftPluginOptions["core"]; label: string; hint: string }>
> = {
  plugin: [
    { id: "paper", label: "Paper", hint: "PaperMC API" },
    { id: "purpur", label: "Purpur", hint: "Purpur API" },
    { id: "spigot", label: "Spigot", hint: "SpigotMC API" },
    { id: "folia", label: "Folia", hint: "Regionized Paper" },
  ],
  proxy: [
    { id: "velocity", label: "Velocity", hint: "Modern Proxy API" },
    { id: "bungeecord", label: "BungeeCord", hint: "Waterfall / BungeeCord API" },
  ],
  mod: [
    { id: "fabric", label: "Fabric", hint: "Fabric Loom + Fabric API" },
    { id: "neoforge", label: "NeoForge", hint: "NeoForge ModDevGradle" },
    { id: "forge", label: "Forge", hint: "MinecraftForge Gradle" },
  ],
};

function toModId(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, "_")
    .replace(/^_+|_+$/g, "");
  if (!cleaned) return "velox_mod";
  return /^[a-z]/.test(cleaned) ? cleaned : `mod_${cleaned}`;
}

const MC_VERSIONS = [
  "1.21.4",
  "1.21.3",
  "1.21.1",
  "1.20.6",
  "1.20.4",
  "1.20.1",
  "1.19.4",
  "1.18.2",
  "1.16.5",
  "1.12.2",
  "1.8.8",
];

function toPascalCase(raw: string): string {
  const parts = raw
    .replace(/[^a-zA-Z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return "MainPlugin";
  return parts
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join("");
}

export function NewJavaProjectModal({
  open,
  defaultParentDir,
  language = "ru",
  onClose,
  onCreate,
}: NewJavaProjectModalProps) {
  const isRu = language === "ru";
  const [parentDir, setParentDir] = useState(defaultParentDir);
  const [projectName, setProjectName] = useState("demo-java-app");
  const [groupId, setGroupId] = useState("com.example");
  const [template, setTemplate] = useState<"javac" | "maven" | "gradle" | "minecraft">("maven");

  const [mcCategory, setMcCategory] = useState<MinecraftProjectCategory>("plugin");
  const [mcCore, setMcCore] = useState<MinecraftPluginOptions["core"]>("paper");
  const [mcVersion, setMcVersion] = useState("1.21.4");
  const [mcBuildTool, setMcBuildTool] = useState<"maven" | "gradle">("maven");
  const [mcMainClass, setMcMainClass] = useState("VeloxPlugin");
  const [mcModId, setMcModId] = useState("velox_mod");
  const [mcAuthor, setMcAuthor] = useState("Developer");
  const [mcDescription, setMcDescription] = useState("Minecraft project built with Velox IDE");
  const [mcIncludeCommand, setMcIncludeCommand] = useState(true);
  const [mcIncludeListener, setMcIncludeListener] = useState(true);
  const [mcIncludeConfig, setMcIncludeConfig] = useState(true);

  useEffect(() => {
    if (open && defaultParentDir && !parentDir) {
      setParentDir(defaultParentDir);
    }
  }, [open, defaultParentDir, parentDir]);

  if (!open) return null;

  const isMc = template === "minecraft";

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="idea-modal"
        style={isMc ? { width: "min(640px, 94vw)" } : undefined}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="idea-modal-header">
          <div className="idea-modal-title">
            {isMc ? (
              <Gamepad2 size={16} color="#22c55e" />
            ) : (
              <FolderPlus size={16} color="var(--accent)" />
            )}
            <span>
              {isMc
                ? isRu
                  ? "Новый Minecraft проект (Mod / Plugin / Proxy)"
                  : "New Minecraft Project (Mod / Plugin / Proxy)"
                : isRu
                ? "Новый Java проект (IntelliJ IDEA Wizard)"
                : "New Java Project (IntelliJ IDEA Wizard)"}
            </span>
          </div>
          <button className="icon-btn" onClick={onClose}>
            <X size={15} />
          </button>
        </div>

        <div className="idea-modal-body">
          <label className="idea-field">
            <span>{isRu ? "Тип проекта" : "Project Template"}</span>
            <div className="idea-kind-row">
              {(
                [
                  ["maven", "Maven (pom.xml + JUnit 5)"],
                  ["gradle", "Gradle (build.gradle + App)"],
                  ["javac", "Pure Java (JDK src/)"],
                  ["minecraft", "Minecraft (Mod / Plugin / Proxy)"],
                ] as const
              ).map(([id, lbl]) => (
                <button
                  key={id}
                  type="button"
                  className={`idea-choice-pill ${template === id ? "selected" : ""}`}
                  onClick={() => {
                    setTemplate(id);
                    if (id === "minecraft" && projectName === "demo-java-app") {
                      setProjectName("VeloxPlugin");
                      setMcMainClass("VeloxPlugin");
                      setMcModId("velox_plugin");
                    }
                  }}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </label>

          {isMc && (
            <>
              <label className="idea-field">
                <span>{isRu ? "Категория Minecraft" : "Minecraft Type"}</span>
                <div className="idea-kind-row">
                  {(
                    [
                      ["plugin", isRu ? "Plugin (Paper / Purpur / Spigot / Folia)" : "Plugin (Server)"],
                      ["proxy", isRu ? "Proxy (Velocity / BungeeCord)" : "Proxy (Network)"],
                      ["mod", isRu ? "Mod (Fabric / NeoForge / Forge)" : "Mod (Client/Server)"],
                    ] as const
                  ).map(([cat, lbl]) => (
                    <button
                      key={cat}
                      type="button"
                      className={`idea-choice-pill ${mcCategory === cat ? "selected" : ""}`}
                      onClick={() => {
                        setMcCategory(cat);
                        const firstCore = MC_CORES_BY_CATEGORY[cat][0].id;
                        setMcCore(firstCore);
                        if (cat === "mod") {
                          setMcBuildTool("gradle");
                          if (projectName === "VeloxPlugin" || projectName === "demo-java-app") {
                            setProjectName("VeloxMod");
                            setMcMainClass("VeloxMod");
                            setMcModId("velox_mod");
                          }
                        } else if (cat === "proxy") {
                          if (projectName === "VeloxMod" || projectName === "demo-java-app") {
                            setProjectName("VeloxProxy");
                            setMcMainClass("VeloxProxy");
                          }
                        } else if (projectName === "VeloxMod") {
                          setProjectName("VeloxPlugin");
                          setMcMainClass("VeloxPlugin");
                        }
                      }}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </label>

              <label className="idea-field">
                <span>
                  {mcCategory === "mod"
                    ? isRu
                      ? "Мод-лоадер"
                      : "Mod Loader"
                    : mcCategory === "proxy"
                    ? isRu
                      ? "Прокси-ядро"
                      : "Proxy Core"
                    : isRu
                    ? "Ядро сервера"
                    : "Server Core"}
                </span>
                <div className="idea-kind-row">
                  {MC_CORES_BY_CATEGORY[mcCategory].map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      className={`idea-choice-pill ${mcCore === c.id ? "selected" : ""}`}
                      onClick={() => {
                        setMcCore(c.id);
                        if (mcCategory === "mod") {
                          setMcBuildTool("gradle");
                        }
                      }}
                      title={c.hint}
                    >
                      {c.label}
                    </button>
                  ))}
                </div>
              </label>

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "1fr 1fr",
                  gap: "10px",
                }}
              >
                <label className="idea-field">
                  <span>{isRu ? "Версия Minecraft" : "Minecraft Version"}</span>
                  <select
                    className="setting-text-input"
                    value={mcVersion}
                    disabled={mcCore === "velocity"}
                    onChange={(e) => setMcVersion(e.target.value)}
                  >
                    {MC_VERSIONS.map((v) => (
                      <option key={v} value={v}>
                        {v}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="idea-field">
                  <span>{isRu ? "Система сборки" : "Build Tool"}</span>
                  <div className="idea-kind-row">
                    {(["maven", "gradle"] as const).map((bt) => (
                      <button
                        key={bt}
                        type="button"
                        disabled={mcCategory === "mod" && bt === "maven"}
                        title={
                          mcCategory === "mod" && bt === "maven"
                            ? isRu
                              ? "Моды собираются через Gradle (Loom / NeoGradle / ForgeGradle)"
                              : "Mods use Gradle (Loom / NeoGradle / ForgeGradle)"
                            : undefined
                        }
                        className={`idea-choice-pill ${
                          mcBuildTool === bt ? "selected" : ""
                        }`}
                        onClick={() => setMcBuildTool(bt)}
                      >
                        {bt === "maven" ? "Maven" : "Gradle"}
                      </button>
                    ))}
                  </div>
                </label>
              </div>
            </>
          )}

          <div
            style={
              isMc
                ? {
                    display: "grid",
                    gridTemplateColumns:
                      mcCategory === "mod" ? "1fr 1fr 1fr" : "1fr 1fr",
                    gap: "10px",
                  }
                : undefined
            }
          >
            <label className="idea-field">
              <span>{isRu ? "Название проекта" : "Project Name"}</span>
              <input
                type="text"
                className="setting-text-input"
                value={projectName}
                onChange={(e) => {
                  const v = e.target.value;
                  setProjectName(v);
                  if (isMc) {
                    setMcMainClass(toPascalCase(v));
                    if (mcCategory === "mod") {
                      setMcModId(toModId(v));
                    }
                  }
                }}
              />
            </label>

            {isMc && (
              <label className="idea-field">
                <span>{isRu ? "Главный класс" : "Main Class Name"}</span>
                <input
                  type="text"
                  className="setting-text-input"
                  value={mcMainClass}
                  onChange={(e) => setMcMainClass(e.target.value)}
                  placeholder="VeloxMod"
                />
              </label>
            )}

            {isMc && mcCategory === "mod" && (
              <label className="idea-field">
                <span>Mod ID</span>
                <input
                  type="text"
                  className="setting-text-input"
                  value={mcModId}
                  onChange={(e) => setMcModId(toModId(e.target.value))}
                  placeholder="velox_mod"
                />
              </label>
            )}
          </div>

          <label className="idea-field">
            <span>GroupId / {isRu ? "Базовый пакет" : "Base Package"}</span>
            <input
              type="text"
              className="setting-text-input"
              value={groupId}
              onChange={(e) => setGroupId(e.target.value)}
              placeholder="com.example"
            />
          </label>

          {isMc && (
            <>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "1fr 2fr",
                  gap: "10px",
                }}
              >
                <label className="idea-field">
                  <span>{isRu ? "Автор" : "Author"}</span>
                  <input
                    type="text"
                    className="setting-text-input"
                    value={mcAuthor}
                    onChange={(e) => setMcAuthor(e.target.value)}
                  />
                </label>
                <label className="idea-field">
                  <span>{isRu ? "Описание плагина" : "Description"}</span>
                  <input
                    type="text"
                    className="setting-text-input"
                    value={mcDescription}
                    onChange={(e) => setMcDescription(e.target.value)}
                  />
                </label>
              </div>

              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  gap: "12px",
                  padding: "6px 0",
                }}
              >
                <label className="idea-check-row">
                  <input
                    type="checkbox"
                    checked={mcIncludeCommand}
                    onChange={(e) => setMcIncludeCommand(e.target.checked)}
                  />
                  <span>{isRu ? "Пример команды" : "Sample Command"}</span>
                </label>
                <label className="idea-check-row">
                  <input
                    type="checkbox"
                    checked={mcIncludeListener}
                    onChange={(e) => setMcIncludeListener(e.target.checked)}
                  />
                  <span>
                    {isRu ? "Слушатель (Join Event)" : "Join Event Listener"}
                  </span>
                </label>
                {mcCategory === "plugin" && (
                  <label className="idea-check-row">
                    <input
                      type="checkbox"
                      checked={mcIncludeConfig}
                      onChange={(e) => setMcIncludeConfig(e.target.checked)}
                    />
                    <span>config.yml</span>
                  </label>
                )}
              </div>
            </>
          )}

          <label className="idea-field">
            <span>{isRu ? "Папка расположения" : "Parent Location"}</span>
            <div className="idea-inline-input">
              <input
                type="text"
                className="setting-text-input"
                value={parentDir}
                onChange={(e) => setParentDir(e.target.value)}
                placeholder="C:/Projects"
              />
              <button
                type="button"
                className="secondary-btn"
                onClick={() => {
                  void pickWorkspaceFolder().then((p) => {
                    if (p) setParentDir(p);
                  });
                }}
              >
                Browse...
              </button>
            </div>
          </label>
        </div>

        <div className="idea-modal-footer">
          <button type="button" className="secondary-btn" onClick={onClose}>
            {isRu ? "Отмена" : "Cancel"}
          </button>
          <button
            type="button"
            className="primary-btn"
            disabled={!parentDir.trim() || !projectName.trim()}
            onClick={() =>
              onCreate({
                parentDir: parentDir.trim(),
                projectName: projectName.trim(),
                groupId: groupId.trim() || "com.example",
                template,
                minecraft: isMc
                  ? {
                      category: mcCategory,
                      core: mcCore,
                      mcVersion,
                      buildTool: mcCategory === "mod" ? "gradle" : mcBuildTool,
                      mainClass: mcMainClass.trim() || toPascalCase(projectName),
                      modId: mcCategory === "mod" ? toModId(mcModId || projectName) : undefined,
                      author: mcAuthor.trim() || "Developer",
                      description:
                        mcDescription.trim() || "Minecraft project built with Velox IDE",
                      includeCommand: mcIncludeCommand,
                      includeListener: mcIncludeListener,
                      includeConfig: mcIncludeConfig,
                    }
                  : null,
              })
            }
          >
            {isRu ? "Создать и открыть" : "Create & Open"}
          </button>
        </div>
      </div>
    </div>
  );
}

interface NewJavaClassModalProps {
  open: boolean;
  onClose: () => void;
  onCreate: (nameOrFqn: string, kind: JavaNewKind) => void;
}

export function NewJavaClassModal({
  open,
  onClose,
  onCreate,
}: NewJavaClassModalProps) {
  const [name, setName] = useState("");
  const [kind, setKind] = useState<JavaNewKind>("class");

  if (!open) return null;

  const kinds: Array<[JavaNewKind, string]> = [
    ["class", "Class"],
    ["interface", "Interface"],
    ["record", "Record"],
    ["enum", "Enum"],
    ["annotation", "@Annotation"],
    ["test", "JUnit 5 Test"],
  ];

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="idea-modal" onClick={(e) => e.stopPropagation()}>
        <div className="idea-modal-header">
          <div className="idea-modal-title">
            <FileCode2 size={16} color="var(--accent)" />
            <span>New Java Class</span>
          </div>
          <button className="icon-btn" onClick={onClose}>
            <X size={15} />
          </button>
        </div>

        <div className="idea-modal-body">
          <label className="idea-field">
            <span>Name (or package.ClassName, e.g. com.example.UserService)</span>
            <input
              type="text"
              className="setting-text-input"
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="UserService"
              onKeyDown={(e) => {
                if (e.key === "Enter" && name.trim()) {
                  onCreate(name.trim(), kind);
                  setName("");
                }
              }}
            />
          </label>

          <div className="idea-kind-row">
            {kinds.map(([k, label]) => (
              <button
                key={k}
                className={`idea-choice-pill ${kind === k ? "selected" : ""}`}
                onClick={() => setKind(k)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="idea-modal-footer">
          <button className="secondary-btn" onClick={onClose}>
            Cancel
          </button>
          <button
            className="primary-btn"
            disabled={!name.trim()}
            onClick={() => {
              onCreate(name.trim(), kind);
              setName("");
            }}
          >
            Create Class
          </button>
        </div>
      </div>
    </div>
  );
}

interface GenerateJavaModalProps {
  open: boolean;
  classInfo: ParsedJavaClassInfo | null;
  onClose: () => void;
  onGenerate: (action: JavaGenAction, selectedFields: string[]) => void;
}

export function GenerateJavaModal({
  open,
  classInfo,
  onClose,
  onGenerate,
}: GenerateJavaModalProps) {
  const [selected, setSelected] = useState<string[]>([]);

  useEffect(() => {
    if (open && classInfo) {
      setSelected(classInfo.fields.filter((f) => !f.isStatic).map((f) => f.name));
    }
  }, [open, classInfo]);

  if (!open || !classInfo) return null;

  const toggleField = (name: string) => {
    setSelected((prev) =>
      prev.includes(name) ? prev.filter((x) => x !== name) : [...prev, name]
    );
  };

  const actions: Array<{ id: JavaGenAction; title: string; desc: string }> = [
    { id: "constructor", title: "Constructor", desc: "Generate constructor with selected fields" },
    { id: "getters", title: "Getter", desc: "Generate get...() methods" },
    { id: "setters", title: "Setter", desc: "Generate set...() methods" },
    { id: "getters_setters", title: "Getter and Setter", desc: "Generate both getters and setters" },
    { id: "equals_hashcode", title: "equals() and hashCode()", desc: "Objects.equals / Objects.hash" },
    { id: "tostring", title: "toString()", desc: "Generate readable String representation" },
    { id: "main", title: "main(String[] args)", desc: "Insert public static void main" },
    { id: "test", title: "@Test Method", desc: "Insert JUnit 5 @Test method stub" },
  ];

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="idea-modal" onClick={(e) => e.stopPropagation()}>
        <div className="idea-modal-header">
          <div className="idea-modal-title">
            <Wand2 size={16} color="var(--accent)" />
            <span>Generate (Alt+Insert) — {classInfo.className}</span>
          </div>
          <button className="icon-btn" onClick={onClose}>
            <X size={15} />
          </button>
        </div>

        <div className="idea-modal-body">
          {classInfo.fields.length > 0 && (
            <div className="idea-field">
              <span>Select Fields</span>
              <div className="idea-fields-box">
                {classInfo.fields.map((f) => (
                  <label key={f.name} className="idea-check-row">
                    <input
                      type="checkbox"
                      checked={selected.includes(f.name)}
                      onChange={() => toggleField(f.name)}
                    />
                    <span>
                      <code>{f.type}</code> {f.name}
                    </span>
                  </label>
                ))}
              </div>
            </div>
          )}

          <div className="idea-gen-grid">
            {actions.map((act) => (
              <button
                key={act.id}
                className="idea-gen-btn"
                onClick={() => onGenerate(act.id, selected)}
              >
                <strong>{act.title}</strong>
                <small>{act.desc}</small>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

interface SearchEverywhereModalProps {
  open: boolean;
  files: QuickFileItem[];
  actions: Array<{ id: string; label: string; shortcut?: string; run: () => void }>;
  onClose: () => void;
  onOpenFile: (path: string) => void;
}

export function SearchEverywhereModal({
  open,
  files,
  actions,
  onClose,
  onOpenFile,
}: SearchEverywhereModalProps) {
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState<"all" | "classes" | "files" | "actions">("all");
  const [selectedIdx, setSelectedIdx] = useState(0);

  useEffect(() => {
    if (open) {
      setQuery("");
      setSelectedIdx(0);
    }
  }, [open]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list: Array<{
      key: string;
      badge: string;
      title: string;
      subtitle: string;
      execute: () => void;
    }> = [];

    if (tab === "all" || tab === "actions") {
      for (const act of actions) {
        if (!q || act.label.toLowerCase().includes(q)) {
          list.push({
            key: `act:${act.id}`,
            badge: "Action",
            title: act.label,
            subtitle: act.shortcut ?? "IDEA Action",
            execute: act.run,
          });
        }
      }
    }

    if (tab === "all" || tab === "classes") {
      for (const f of files) {
        if (!f.name.toLowerCase().endsWith(".java")) continue;
        const clsName = f.name.replace(/\.java$/i, "");
        if (
          !q ||
          clsName.toLowerCase().includes(q) ||
          f.relativePath.toLowerCase().includes(q)
        ) {
          list.push({
            key: `cls:${f.path}`,
            badge: "Class",
            title: clsName,
            subtitle: f.relativePath,
            execute: () => onOpenFile(f.path),
          });
        }
      }
    }

    if (tab === "all" || tab === "files") {
      for (const f of files) {
        if (
          !q ||
          f.name.toLowerCase().includes(q) ||
          f.relativePath.toLowerCase().includes(q)
        ) {
          list.push({
            key: `file:${f.path}`,
            badge: "File",
            title: f.name,
            subtitle: f.relativePath,
            execute: () => onOpenFile(f.path),
          });
        }
      }
    }

    return list.slice(0, 40);
  }, [query, tab, files, actions, onOpenFile]);

  if (!open) return null;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="idea-search-modal" onClick={(e) => e.stopPropagation()}>
        <div className="idea-search-tabs">
          {(
            [
              ["all", "All"],
              ["classes", "Classes"],
              ["files", "Files"],
              ["actions", "Actions"],
            ] as const
          ).map(([id, lbl]) => (
            <button
              key={id}
              className={`idea-search-tab ${tab === id ? "active" : ""}`}
              onClick={() => {
                setTab(id);
                setSelectedIdx(0);
              }}
            >
              {lbl}
            </button>
          ))}
        </div>

        <div className="quick-open-input-row">
          <Search size={15} color="var(--accent)" />
          <input
            type="text"
            autoFocus
            className="quick-open-input"
            placeholder="Search Everywhere (classes, files, run, generate, build)..."
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIdx(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") onClose();
              if (e.key === "ArrowDown" && results.length > 0) {
                e.preventDefault();
                setSelectedIdx((i) => (i + 1) % results.length);
              }
              if (e.key === "ArrowUp" && results.length > 0) {
                e.preventDefault();
                setSelectedIdx((i) => (i - 1 + results.length) % results.length);
              }
              if (e.key === "Enter" && results[selectedIdx]) {
                results[selectedIdx].execute();
                onClose();
              }
            }}
          />
        </div>

        <div className="quick-open-list">
          {results.length === 0 ? (
            <div className="quick-open-empty">No matching classes, files, or actions.</div>
          ) : (
            results.map((item, idx) => (
              <button
                key={item.key}
                className={`quick-open-item ${idx === selectedIdx ? "selected" : ""}`}
                onClick={() => {
                  item.execute();
                  onClose();
                }}
              >
                <Sparkles size={13} color="var(--accent)" />
                <span className="idea-se-badge">{item.badge}</span>
                <span className="quick-open-name">{item.title}</span>
                <span className="quick-open-path">{item.subtitle}</span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
