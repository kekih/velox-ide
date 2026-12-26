import type { ExtensionRecord, ExtensionStatusItem } from "../types";

export interface RegisteredExtCommand {
  id: string;
  title: string;
  extId: string;
  extName: string;
  run: () => void | Promise<void>;
}

export interface ExtensionHostBridge {
  getWorkspacePath: () => string | null;
  getActiveFile: () => { path: string; content: string } | null;
  insertEditorText: (text: string) => void;
  replaceEditorContent: (text: string) => void;
  readFile: (path: string) => Promise<string>;
  writeFile: (path: string, content: string) => Promise<void>;
  findFiles: (query: string) => Promise<string[]>;
  notify: (msg: string) => void;
  onRegistryUpdated: (
    commands: RegisteredExtCommand[],
    statusItems: ExtensionStatusItem[]
  ) => void;
}

class ExtensionRuntimeManager {
  private commands = new Map<string, RegisteredExtCommand>();
  private statusItems = new Map<string, ExtensionStatusItem>();
  private saveListeners = new Map<string, Array<(doc: { path: string; content: string }) => void>>();
  private activeChangeListeners = new Map<
    string,
    Array<(doc: { path: string; content: string } | null) => void>
  >();
  private loadedCodes = new Map<string, string>();
  private bridge: ExtensionHostBridge | null = null;

  setBridge(bridge: ExtensionHostBridge) {
    this.bridge = bridge;
  }

  private emitUpdate() {
    this.bridge?.onRegistryUpdated(
      Array.from(this.commands.values()),
      Array.from(this.statusItems.values())
    );
  }

  private unloadExtension(extId: string) {
    for (const [cmdId, cmd] of this.commands.entries()) {
      if (cmd.extId === extId) this.commands.delete(cmdId);
    }
    for (const [itemId, item] of this.statusItems.entries()) {
      if (item.extId === extId) this.statusItems.delete(itemId);
    }
    this.saveListeners.delete(extId);
    this.activeChangeListeners.delete(extId);
    const styleEl = document.querySelector(`style[data-velox-ext="${CSS.escape(extId)}"]`);
    styleEl?.remove();
    this.loadedCodes.delete(extId);
  }

  private buildApi(ext: ExtensionRecord) {
    const extId = ext.id;
    const extName = ext.name;
    return {
      commands: {
        registerCommand: (
          id: string,
          titleOrHandler: string | (() => void | Promise<void>),
          maybeHandler?: () => void | Promise<void>
        ) => {
          const title =
            typeof titleOrHandler === "string" ? titleOrHandler : id;
          const run =
            typeof titleOrHandler === "function"
              ? titleOrHandler
              : maybeHandler ?? (() => {});
          this.commands.set(id, { id, title, extId, extName, run });
          this.emitUpdate();
        },
      },
      window: {
        showInformationMessage: (msg: string) => {
          this.bridge?.notify(String(msg));
        },
        setStatusBarItem: (
          id: string,
          text: string,
          tooltip?: string,
          commandId?: string
        ) => {
          const key = `${extId}:${id}`;
          if (!text) {
            this.statusItems.delete(key);
          } else {
            this.statusItems.set(key, {
              id: key,
              extId,
              text: String(text),
              tooltip,
              commandId,
            });
          }
          this.emitUpdate();
        },
      },
      editor: {
        getActiveFile: () => this.bridge?.getActiveFile() ?? null,
        insertText: (text: string) => this.bridge?.insertEditorText(String(text)),
        replaceContent: (text: string) =>
          this.bridge?.replaceEditorContent(String(text)),
      },
      workspace: {
        getRoot: () => this.bridge?.getWorkspacePath() ?? null,
        readFile: async (path: string) =>
          this.bridge ? this.bridge.readFile(path) : "",
        writeFile: async (path: string, content: string) => {
          if (this.bridge) await this.bridge.writeFile(path, content);
        },
        findFiles: async (query: string) =>
          this.bridge ? this.bridge.findFiles(query) : [],
      },
      events: {
        onDidSaveDocument: (
          cb: (doc: { path: string; content: string }) => void
        ) => {
          const arr = this.saveListeners.get(extId) ?? [];
          arr.push(cb);
          this.saveListeners.set(extId, arr);
        },
        onDidChangeActiveEditor: (
          cb: (doc: { path: string; content: string } | null) => void
        ) => {
          const arr = this.activeChangeListeners.get(extId) ?? [];
          arr.push(cb);
          this.activeChangeListeners.set(extId, arr);
        },
      },
      themes: {
        registerCss: (cssText: string) => {
          let styleEl = document.querySelector(
            `style[data-velox-ext="${CSS.escape(extId)}"]`
          ) as HTMLStyleElement | null;
          if (!styleEl) {
            styleEl = document.createElement("style");
            styleEl.setAttribute("data-velox-ext", extId);
            document.head.appendChild(styleEl);
          }
          styleEl.textContent = String(cssText);
        },
      },
    };
  }

  async reconcile(records: ExtensionRecord[], forceReloadAll = false) {
    const enabledMap = new Map<string, ExtensionRecord>();
    for (const r of records) {
      if (r.enabled) enabledMap.set(r.id, r);
    }

    for (const loadedId of Array.from(this.loadedCodes.keys())) {
      const rec = enabledMap.get(loadedId);
      if (!rec || forceReloadAll || this.loadedCodes.get(loadedId) !== rec.code) {
        this.unloadExtension(loadedId);
      }
    }

    for (const rec of enabledMap.values()) {
      if (this.loadedCodes.has(rec.id)) continue;
      this.loadedCodes.set(rec.id, rec.code);
      if (!rec.code.trim()) continue;
      try {
        const api = this.buildApi(rec);
        const runner = new Function(
          "velox",
          `"use strict"; return (async () => {\n${rec.code}\n; if (typeof activate === "function") { await activate(velox); }\n})();`
        );
        await runner(api);
      } catch (err) {
        this.bridge?.notify(`Extension [${rec.name}] error: ${String(err)}`);
      }
    }

    this.emitUpdate();
  }

  async executeCommand(cmdId: string) {
    const cmd = this.commands.get(cmdId);
    if (!cmd) return;
    try {
      await cmd.run();
    } catch (err) {
      this.bridge?.notify(`Command [${cmd.title}] failed: ${String(err)}`);
    }
  }

  notifySave(doc: { path: string; content: string }) {
    for (const listeners of this.saveListeners.values()) {
      for (const fn of listeners) {
        try {
          fn(doc);
        } catch {
          // ignore faulty extension listener
        }
      }
    }
  }

  notifyActiveEditorChange(doc: { path: string; content: string } | null) {
    for (const listeners of this.activeChangeListeners.values()) {
      for (const fn of listeners) {
        try {
          fn(doc);
        } catch {
          // ignore faulty extension listener
        }
      }
    }
  }
}

export const extensionRuntime = new ExtensionRuntimeManager();
