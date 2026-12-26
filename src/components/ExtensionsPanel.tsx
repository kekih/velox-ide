import { useMemo, useState } from "react";
import {
  Blocks,
  BookOpen,
  CheckCircle2,
  Code2,
  Download,
  FolderUp,
  Play,
  Plus,
  Power,
  RefreshCw,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { extensionsApi, pickExtensionPackage } from "../api/tauri";
import type { ExtensionRecord, UiLanguage } from "../types";
import {
  BUILTIN_EXTENSION_CATALOG,
  type CatalogExtensionItem,
} from "../utils/extensionCatalog";
import type { RegisteredExtCommand } from "../utils/extensionRuntime";

interface ExtensionsPanelProps {
  extensions: ExtensionRecord[];
  commands: RegisteredExtCommand[];
  language: UiLanguage;
  onRefresh: () => Promise<void>;
  onRunCommand: (cmdId: string) => void;
  onOpenFile: (path: string) => void;
  onOpenGuides: () => void;
  onNotify: (msg: string) => void;
}

export function ExtensionsPanel({
  extensions,
  commands,
  language,
  onRefresh,
  onRunCommand,
  onOpenFile,
  onOpenGuides,
  onNotify,
}: ExtensionsPanelProps) {
  const isRu = language === "ru";
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState<"all" | "installed" | "catalog">("all");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [newId, setNewId] = useState("custom.my-extension");
  const [newName, setNewName] = useState("My Extension");
  const [newDesc, setNewDesc] = useState("Моё расширение для Velox IDE");

  const installedIds = useMemo(
    () => new Set(extensions.map((e) => e.id)),
    [extensions]
  );

  const q = query.trim().toLowerCase();

  const filteredInstalled = useMemo(
    () =>
      q
        ? extensions.filter(
            (e) =>
              e.name.toLowerCase().includes(q) ||
              e.id.toLowerCase().includes(q) ||
              e.description.toLowerCase().includes(q)
          )
        : extensions,
    [extensions, q]
  );

  const filteredCatalog = useMemo(
    () =>
      BUILTIN_EXTENSION_CATALOG.filter(
        (c) =>
          !installedIds.has(c.id) &&
          (!q ||
            c.name.toLowerCase().includes(q) ||
            c.id.toLowerCase().includes(q) ||
            c.description.toLowerCase().includes(q))
      ),
    [installedIds, q]
  );

  const handleInstallCatalog = async (item: CatalogExtensionItem) => {
    setBusyId(item.id);
    try {
      await extensionsApi.installBundle(
        item.manifestJson,
        item.code,
        item.readme
      );
      await onRefresh();
      onNotify(
        isRu
          ? `Расширение «${item.name}» установлено и активировано`
          : `Installed & activated "${item.name}"`
      );
    } catch (err) {
      onNotify(String(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleEnabled = async (ext: ExtensionRecord) => {
    setBusyId(ext.id);
    try {
      await extensionsApi.setEnabled(ext.id, !ext.enabled);
      await onRefresh();
    } catch (err) {
      onNotify(String(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleUninstall = async (ext: ExtensionRecord) => {
    setBusyId(ext.id);
    try {
      await extensionsApi.uninstall(ext.id);
      await onRefresh();
      onNotify(isRu ? `Удалено: ${ext.name}` : `Uninstalled ${ext.name}`);
    } catch (err) {
      onNotify(String(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleImport = async () => {
    try {
      const picked = await pickExtensionPackage();
      if (!picked) return;
      const rec = await extensionsApi.importPackage(picked);
      await onRefresh();
      onNotify(
        isRu
          ? `Импортировано расширение: ${rec.name}`
          : `Imported extension: ${rec.name}`
      );
    } catch (err) {
      onNotify(String(err));
    }
  };

  const handleCreateTemplate = async () => {
    if (!newId.trim() || !newName.trim()) return;
    setBusyId("__create__");
    try {
      const rec = await extensionsApi.createTemplate({
        id: newId.trim(),
        name: newName.trim(),
        description: newDesc.trim(),
      });
      await onRefresh();
      setCreateOpen(false);
      if (rec.entryPath) {
        onOpenFile(rec.entryPath);
      }
      onNotify(
        isRu
          ? `Создано расширение «${rec.name}»! Открыт index.js`
          : `Created "${rec.name}" — opened index.js`
      );
    } catch (err) {
      onNotify(String(err));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="sidebar-pane">
      <div className="sidebar-header">
        <span className="sidebar-title">
          <Blocks size={13} />{" "}
          {isRu ? "РАСШИРЕНИЯ" : "EXTENSIONS"} ({extensions.length})
        </span>
        <div className="sidebar-actions">
          <button
            className="icon-btn"
            title={isRu ? "Создать своё расширение" : "Create Custom Extension"}
            onClick={() => setCreateOpen(true)}
          >
            <Plus size={14} />
          </button>
          <button
            className="icon-btn"
            title={
              isRu
                ? "Импорт .vsix / .zip / .vxext"
                : "Import .vsix / .zip / .vxext"
            }
            onClick={() => void handleImport()}
          >
            <FolderUp size={14} />
          </button>
          <button
            className="icon-btn"
            title={isRu ? "Гайд по созданию расширений" : "Extensions SDK Guide"}
            onClick={onOpenGuides}
          >
            <BookOpen size={14} />
          </button>
          <button
            className="icon-btn"
            title={isRu ? "Перезагрузить расширения" : "Reload Extensions"}
            onClick={() => void onRefresh()}
          >
            <RefreshCw size={14} />
          </button>
        </div>
      </div>

      <div className="ext-search-wrap">
        <div className="ext-search-box">
          <Search size={13} color="var(--text-muted)" />
          <input
            type="text"
            placeholder={isRu ? "Поиск расширений..." : "Search Extensions..."}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <div className="ext-filter-tabs">
          {(
            [
              ["all", isRu ? "Все" : "All"],
              ["installed", isRu ? `Установлено (${extensions.length})` : `Installed (${extensions.length})`],
              ["catalog", isRu ? "Каталог" : "Catalog"],
            ] as const
          ).map(([id, lbl]) => (
            <button
              key={id}
              type="button"
              className={`ext-filter-tab ${tab === id ? "active" : ""}`}
              onClick={() => setTab(id)}
            >
              {lbl}
            </button>
          ))}
        </div>
      </div>

      <div className="ext-scroll">
        {(tab === "all" || tab === "installed") && (
          <div className="ext-section">
            <div className="ext-section-label">
              {isRu ? "УСТАНОВЛЕННЫЕ" : "INSTALLED"} ({filteredInstalled.length})
            </div>
            {filteredInstalled.length === 0 ? (
              <div className="ext-empty-note">
                {isRu
                  ? "Нет установленных расширений. Установите из каталога ниже или создайте своё (+)."
                  : "No extensions installed yet. Install from Catalog below or click + to create one."}
              </div>
            ) : (
              filteredInstalled.map((ext) => {
                const extCmds = commands.filter((c) => c.extId === ext.id);
                return (
                  <div key={ext.id} className="ext-card">
                    <div className="ext-card-head">
                      <div className="ext-card-title-row">
                        <strong title={ext.id}>{ext.name}</strong>
                        <span className="ext-ver-pill">v{ext.version}</span>
                      </div>
                      <span
                        className={`ext-state-dot ${
                          ext.enabled ? "on" : "off"
                        }`}
                        title={
                          ext.enabled
                            ? isRu
                              ? "Включено"
                              : "Enabled"
                            : isRu
                            ? "Выключено"
                            : "Disabled"
                        }
                      />
                    </div>
                    <div className="ext-publisher">{ext.publisher} · {ext.id}</div>
                    <div className="ext-desc">{ext.description}</div>

                    {extCmds.length > 0 && ext.enabled && (
                      <div className="ext-cmd-list">
                        {extCmds.map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            className="ext-cmd-chip"
                            onClick={() => onRunCommand(c.id)}
                          >
                            <Play size={10} />
                            <span>{c.title}</span>
                          </button>
                        ))}
                      </div>
                    )}

                    <div className="ext-card-actions">
                      <button
                        type="button"
                        className="secondary-btn mini"
                        disabled={busyId === ext.id}
                        onClick={() => void handleToggleEnabled(ext)}
                      >
                        <Power size={11} />
                        <span>
                          {ext.enabled
                            ? isRu
                              ? "Выключить"
                              : "Disable"
                            : isRu
                            ? "Включить"
                            : "Enable"}
                        </span>
                      </button>
                      {ext.entryPath && (
                        <button
                          type="button"
                          className="secondary-btn mini"
                          title="Open index.js"
                          onClick={() => onOpenFile(ext.entryPath)}
                        >
                          <Code2 size={11} />
                          <span>{isRu ? "Код" : "Code"}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        className="icon-btn"
                        disabled={busyId === ext.id}
                        title={isRu ? "Удалить" : "Uninstall"}
                        onClick={() => void handleUninstall(ext)}
                      >
                        <Trash2 size={12} color="#f87171" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}

        {(tab === "all" || tab === "catalog") && (
          <div className="ext-section">
            <div className="ext-section-label">
              {isRu ? "КАТАЛОГ VELOX & VS CODE PACKS" : "CATALOG & STARTERS"} ({filteredCatalog.length})
            </div>
            {filteredCatalog.length === 0 ? (
              <div className="ext-empty-note">
                {isRu
                  ? "Все доступные расширения каталога уже установлены!"
                  : "All catalog extensions are already installed!"}
              </div>
            ) : (
              filteredCatalog.map((item) => (
                <div key={item.id} className="ext-card catalog">
                  <div className="ext-card-head">
                    <div className="ext-card-title-row">
                      <strong>{item.name}</strong>
                      <span className="ext-ver-pill">v{item.version}</span>
                    </div>
                  </div>
                  <div className="ext-publisher">{item.publisher}</div>
                  <div className="ext-desc">{item.description}</div>
                  <div className="ext-card-actions">
                    <button
                      type="button"
                      className="primary-btn mini"
                      disabled={busyId === item.id}
                      onClick={() => void handleInstallCatalog(item)}
                    >
                      <Download size={11} />
                      <span>
                        {busyId === item.id
                          ? isRu
                            ? "Установка..."
                            : "Installing..."
                          : isRu
                          ? "Установить"
                          : "Install"}
                      </span>
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      <div className="ext-footer-cta">
        <button
          type="button"
          className="secondary-btn mini"
          style={{ width: "100%", justifyContent: "center" }}
          onClick={onOpenGuides}
        >
          <BookOpen size={12} />
          <span>
            {isRu
              ? "Гайд: как создать своё расширение"
              : "Guide: Build Your Own Extension"}
          </span>
        </button>
      </div>

      {createOpen && (
        <div
          className="modal-backdrop mobile-top"
          onClick={() => busyId !== "__create__" && setCreateOpen(false)}
        >
          <div className="idea-modal" onClick={(e) => e.stopPropagation()}>
            <div className="idea-modal-header">
              <div className="idea-modal-title">
                <Blocks size={16} color="var(--accent)" />
                <span>
                  {isRu
                    ? "Создать расширение Velox IDE"
                    : "Create Velox IDE Extension"}
                </span>
              </div>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setCreateOpen(false)}
              >
                <X size={15} />
              </button>
            </div>
            <div className="idea-modal-body">
              <label className="idea-field">
                <span>Extension ID (publisher.name)</span>
                <input
                  type="text"
                  className="setting-text-input"
                  value={newId}
                  onChange={(e) => setNewId(e.target.value)}
                  placeholder="myorg.cool-helper"
                />
              </label>
              <label className="idea-field">
                <span>{isRu ? "Название" : "Display Name"}</span>
                <input
                  type="text"
                  className="setting-text-input"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Cool Helper"
                />
              </label>
              <label className="idea-field">
                <span>{isRu ? "Описание" : "Description"}</span>
                <input
                  type="text"
                  className="setting-text-input"
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                />
              </label>
              <div className="ext-empty-note">
                <CheckCircle2 size={12} style={{ verticalAlign: "-2px", marginRight: 5 }} />
                {isRu
                  ? "Создаст manifest.json + рабочий index.js, активирует расширение и сразу откроет код в редакторе."
                  : "Generates manifest.json + index.js, activates immediately, and opens the source in editor."}
              </div>
            </div>
            <div className="idea-modal-footer">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setCreateOpen(false)}
              >
                {isRu ? "Отмена" : "Cancel"}
              </button>
              <button
                type="button"
                className="btn-primary"
                disabled={busyId === "__create__" || !newId.trim() || !newName.trim()}
                onClick={() => void handleCreateTemplate()}
              >
                {isRu ? "Создать и открыть код" : "Create & Open Code"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
