import { useEffect, useMemo, useState } from "react";
import {
  BookMarked,
  FilePlus,
  FileUp,
  Globe,
  FolderGit2,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { kbApi, pickKnowledgeFile } from "../api/tauri";
import type { EditorTab, KnowledgeEntry, UiLanguage } from "../types";

interface KnowledgeModalProps {
  open: boolean;
  workspacePath: string | null;
  activeTab: EditorTab | null;
  language: UiLanguage;
  onClose: () => void;
  onUpdated: (entries: KnowledgeEntry[]) => void;
  onNotify: (msg: string) => void;
}

export function KnowledgeModal({
  open,
  workspacePath,
  activeTab,
  language,
  onClose,
  onUpdated,
  onNotify,
}: KnowledgeModalProps) {
  const isRu = language === "ru";
  const [entries, setEntries] = useState<KnowledgeEntry[]>([]);
  const [query, setQuery] = useState("");
  const [scopeFilter, setScopeFilter] = useState<"all" | "global" | "workspace">("all");
  const [editing, setEditing] = useState<KnowledgeEntry | null>(null);
  const [saving, setSaving] = useState(false);

  const loadEntries = async () => {
    try {
      const list = await kbApi.list(workspacePath);
      setEntries(list);
      onUpdated(list);
    } catch (err) {
      onNotify(String(err));
    }
  };

  useEffect(() => {
    if (open) {
      void loadEntries();
    }
  }, [open, workspacePath]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return entries.filter((e) => {
      if (scopeFilter !== "all" && e.scope !== scopeFilter) return false;
      if (!q) return true;
      return (
        e.title.toLowerCase().includes(q) ||
        e.category.toLowerCase().includes(q) ||
        e.tags.join(" ").toLowerCase().includes(q) ||
        e.content.toLowerCase().includes(q)
      );
    });
  }, [entries, query, scopeFilter]);

  if (!open) return null;

  const startNew = () => {
    setEditing({
      id: "",
      title: "",
      category: "Architecture",
      tags: [],
      content: "",
      scope: workspacePath ? "workspace" : "global",
      enabled: true,
      updatedAt: 0,
    });
  };

  const handleSaveEntry = async () => {
    if (!editing || !editing.title.trim()) {
      onNotify(isRu ? "Укажите заголовок записи" : "Enter a title");
      return;
    }
    setSaving(true);
    try {
      await kbApi.upsert(workspacePath, editing);
      setEditing(null);
      await loadEntries();
      onNotify(isRu ? "Сохранено в базу знаний ИИ" : "Saved to AI Knowledge Base");
    } catch (err) {
      onNotify(String(err));
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (entry: KnowledgeEntry) => {
    try {
      await kbApi.upsert(workspacePath, { ...entry, enabled: !entry.enabled });
      await loadEntries();
    } catch (err) {
      onNotify(String(err));
    }
  };

  const handleDelete = async (entry: KnowledgeEntry) => {
    try {
      await kbApi.remove(workspacePath, entry.id, entry.scope);
      if (editing?.id === entry.id) setEditing(null);
      await loadEntries();
    } catch (err) {
      onNotify(String(err));
    }
  };

  const handleImportActiveFile = async () => {
    if (!activeTab || activeTab.kind !== "file") {
      onNotify(isRu ? "Откройте файл в редакторе" : "Open a source file first");
      return;
    }
    setSaving(true);
    try {
      await kbApi.upsert(workspacePath, {
        id: `kb-file-${Date.now()}`,
        title: activeTab.title,
        category: "Project File",
        tags: [activeTab.title.split(".").pop() || "doc"],
        content: activeTab.content.slice(0, 60000),
        scope: workspacePath ? "workspace" : "global",
        enabled: true,
        updatedAt: Math.floor(Date.now() / 1000),
      });
      await loadEntries();
      onNotify(
        isRu
          ? `Файл «${activeTab.title}» добавлен в базу знаний`
          : `Added "${activeTab.title}" to Knowledge Base`
      );
    } catch (err) {
      onNotify(String(err));
    } finally {
      setSaving(false);
    }
  };

  const handleImportDiskFile = async () => {
    try {
      const picked = await pickKnowledgeFile();
      if (!picked) return;
      await kbApi.importFile({
        workspacePath,
        filePath: picked,
        scope: workspacePath ? "workspace" : "global",
        category: "Docs",
      });
      await loadEntries();
      onNotify(isRu ? "Документ импортирован в базу знаний" : "Imported document into Knowledge Base");
    } catch (err) {
      onNotify(String(err));
    }
  };

  return (
    <div className="modal-backdrop mobile-top" onClick={onClose}>
      <div
        className="idea-modal"
        style={{ width: "min(760px, 95vw)", maxHeight: "86vh" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="idea-modal-header">
          <div className="idea-modal-title">
            <BookMarked size={16} color="var(--accent)" />
            <span>
              {isRu
                ? `База знаний ИИ-агента (${entries.length})`
                : `AI Agent Knowledge Base (${entries.length})`}
            </span>
          </div>
          <button type="button" className="icon-btn" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="idea-modal-body" style={{ gap: 10 }}>
          <div className="kb-toolbar">
            <div className="ext-search-box" style={{ flex: 1 }}>
              <Search size={13} color="var(--text-muted)" />
              <input
                type="text"
                placeholder={isRu ? "Поиск по базе знаний..." : "Search knowledge base..."}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>

            <div className="kb-scope-pills">
              {(
                [
                  ["all", isRu ? "Все" : "All"],
                  ["workspace", isRu ? "Проект" : "Workspace"],
                  ["global", isRu ? "Глобальная" : "Global"],
                ] as const
              ).map(([id, lbl]) => (
                <button
                  key={id}
                  type="button"
                  className={`ext-filter-tab ${scopeFilter === id ? "active" : ""}`}
                  onClick={() => setScopeFilter(id)}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            <button type="button" className="btn-primary" onClick={startNew}>
              <Plus size={13} />
              <span>{isRu ? "Новая запись" : "New Entry"}</span>
            </button>
            <button
              type="button"
              className="btn-secondary"
              disabled={!activeTab || activeTab.kind !== "file" || saving}
              onClick={() => void handleImportActiveFile()}
            >
              <FilePlus size={13} />
              <span>{isRu ? "Добавить открытый файл" : "Add Active File"}</span>
            </button>
            <button
              type="button"
              className="btn-secondary"
              disabled={saving}
              onClick={() => void handleImportDiskFile()}
            >
              <FileUp size={13} />
              <span>{isRu ? "Импорт файла (.md/.txt)" : "Import File (.md/.txt)"}</span>
            </button>
          </div>

          {editing ? (
            <div className="kb-editor-card">
              <div className="kb-editor-grid">
                <label className="idea-field">
                  <span>{isRu ? "Заголовок / Тема" : "Title"}</span>
                  <input
                    type="text"
                    className="setting-text-input"
                    value={editing.title}
                    onChange={(e) =>
                      setEditing({ ...editing, title: e.target.value })
                    }
                    placeholder="e.g. API Auth Architecture & Rules"
                  />
                </label>
                <label className="idea-field">
                  <span>{isRu ? "Категория" : "Category"}</span>
                  <input
                    type="text"
                    className="setting-text-input"
                    value={editing.category}
                    onChange={(e) =>
                      setEditing({ ...editing, category: e.target.value })
                    }
                    placeholder="Rules / Docs / API"
                  />
                </label>
                <label className="idea-field">
                  <span>{isRu ? "Теги (через запятую)" : "Tags (comma-separated)"}</span>
                  <input
                    type="text"
                    className="setting-text-input"
                    value={editing.tags.join(", ")}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        tags: e.target.value
                          .split(",")
                          .map((t) => t.trim())
                          .filter(Boolean),
                      })
                    }
                    placeholder="java, spigot, config"
                  />
                </label>
                <label className="idea-field">
                  <span>{isRu ? "Область хранения" : "Scope"}</span>
                  <select
                    className="setting-text-input"
                    value={editing.scope}
                    onChange={(e) =>
                      setEditing({ ...editing, scope: e.target.value })
                    }
                  >
                    <option value="global">
                      {isRu ? "Глобальная (для всех проектов)" : "Global (All Projects)"}
                    </option>
                    {workspacePath && (
                      <option value="workspace">
                        {isRu ? "Только текущий проект (.velox/knowledge.json)" : "Current Workspace (.velox/knowledge.json)"}
                      </option>
                    )}
                  </select>
                </label>
              </div>

              <label className="idea-field">
                <span>{isRu ? "Текст знаний / инструкции для ИИ" : "Knowledge Content (Markdown)"}</span>
                <textarea
                  className="setting-text-input"
                  rows={8}
                  style={{ resize: "vertical", fontFamily: "var(--font-mono)" }}
                  value={editing.content}
                  onChange={(e) =>
                    setEditing({ ...editing, content: e.target.value })
                  }
                  placeholder={
                    isRu
                      ? "Опишите архитектуру, правила кода, API-эндпоинты, стек или важные детали..."
                      : "Write architecture notes, coding rules, API specs, or project facts..."
                  }
                />
              </label>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setEditing(null)}
                >
                  {isRu ? "Отмена" : "Cancel"}
                </button>
                <button
                  type="button"
                  className="btn-primary"
                  disabled={saving}
                  onClick={() => void handleSaveEntry()}
                >
                  {isRu ? "Сохранить запись" : "Save Entry"}
                </button>
              </div>
            </div>
          ) : (
            <div className="kb-list">
              {filtered.length === 0 ? (
                <div className="ext-empty-note" style={{ padding: "18px 12px" }}>
                  {isRu
                    ? "База знаний пока пуста. Добавьте правила проекта, документацию или фрагменты API — ИИ-агент автоматически будет использовать их при ответах и правках."
                    : "Knowledge Base is empty. Add docs, rules, or API notes and the AI Agent will automatically consult them."}
                </div>
              ) : (
                filtered.map((item) => (
                  <div
                    key={`${item.scope}:${item.id}`}
                    className={`kb-item ${item.enabled ? "" : "disabled"}`}
                  >
                    <div className="kb-item-head">
                      <div className="kb-item-title-row">
                        <input
                          type="checkbox"
                          checked={item.enabled}
                          onChange={() => void handleToggle(item)}
                          title={isRu ? "Использовать в ИИ" : "Include in AI context"}
                        />
                        <strong>{item.title}</strong>
                        <span className="kb-scope-badge">
                          {item.scope === "workspace" ? (
                            <FolderGit2 size={10} />
                          ) : (
                            <Globe size={10} />
                          )}
                          <span>
                            {item.scope === "workspace"
                              ? isRu
                                ? "Проект"
                                : "Workspace"
                              : isRu
                              ? "Глобальная"
                              : "Global"}
                          </span>
                        </span>
                        <span className="ext-ver-pill">{item.category}</span>
                      </div>

                      <div style={{ display: "flex", gap: 4 }}>
                        <button
                          type="button"
                          className="icon-btn"
                          title={isRu ? "Редактировать" : "Edit"}
                          onClick={() => setEditing(item)}
                        >
                          <Pencil size={13} />
                        </button>
                        <button
                          type="button"
                          className="icon-btn"
                          title={isRu ? "Удалить" : "Delete"}
                          onClick={() => void handleDelete(item)}
                        >
                          <Trash2 size={13} color="#f87171" />
                        </button>
                      </div>
                    </div>

                    {item.tags.length > 0 && (
                      <div className="kb-tags-row">
                        {item.tags.map((t) => (
                          <span key={t} className="kb-tag">
                            #{t}
                          </span>
                        ))}
                      </div>
                    )}

                    <div className="kb-preview-snippet">
                      {item.content.slice(0, 220)}
                      {item.content.length > 220 ? "..." : ""}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
