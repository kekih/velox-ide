import { useCallback, useEffect, useRef, useState } from "react";
import {
  CaseSensitive,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Regex,
  Replace,
  ReplaceAll,
  WholeWord,
  X,
} from "lucide-react";
import {
  Compartment,
  EditorState,
  RangeSetBuilder,
  StateEffect,
  StateField,
} from "@codemirror/state";
import {
  Decoration,
  type DecorationSet,
  EditorView,
  WidgetType,
  drawSelection,
  highlightActiveLine,
  highlightActiveLineGutter,
  hoverTooltip,
  keymap,
  lineNumbers,
} from "@codemirror/view";
import {
  defaultKeymap,
  history,
  historyKeymap,
  indentWithTab,
  redo,
  undo,
} from "@codemirror/commands";
import {
  bracketMatching,
  foldGutter,
  foldKeymap,
  indentOnInput,
  indentUnit,
} from "@codemirror/language";
import {
  SearchQuery,
  findNext,
  findPrevious,
  highlightSelectionMatches,
  replaceAll,
  replaceNext,
  search,
  setSearchQuery,
} from "@codemirror/search";
import {
  autocompletion,
  closeBrackets,
  closeBracketsKeymap,
  completeAnyWord,
  completionKeymap,
  type CompletionContext,
} from "@codemirror/autocomplete";
import { lintGutter, setDiagnostics, type Diagnostic } from "@codemirror/lint";
import { aiApi } from "../api/tauri";
import { createCodeMirrorThemeExtension } from "../themes";
import type {
  DocumentSymbolItem,
  LspDiagnosticItem,
  RemoteEditorCursor,
  VeloxSettings,
} from "../types";
import { getBuiltinCompletionsForFile } from "../utils/completions";
import { computeJavaStaticInspections } from "../utils/javaEngine";
import { computePythonStaticInspections } from "../utils/pythonEngine";
import { computeAndroidStaticInspections } from "../utils/androidEngine";
import {
  createGhostTextExtension,
  setGhostTextEffect,
} from "../utils/ghostText";
import { detectLanguage } from "../utils/language";
import {
  ensureLspServer,
  extractSymbolsFromEditorState,
  getLspSpecForFile,
  queryLspCompletions,
  queryLspDefinition,
  queryLspHover,
  syncDocumentChange,
  syncDocumentOpen,
} from "../utils/lspClient";

class RemoteCaretWidget extends WidgetType {
  constructor(readonly name: string, readonly color: string) {
    super();
  }
  eq(other: RemoteCaretWidget) {
    return other.name === this.name && other.color === this.color;
  }
  toDOM() {
    const wrap = document.createElement("span");
    wrap.className = "cm-remote-caret";
    wrap.style.borderLeftColor = this.color;
    const badge = document.createElement("span");
    badge.className = "cm-remote-caret-label";
    badge.style.backgroundColor = this.color;
    badge.textContent = this.name;
    wrap.appendChild(badge);
    return wrap;
  }
  ignoreEvent() {
    return true;
  }
}

const setRemoteCursorsEffect = StateEffect.define<RemoteEditorCursor[]>();

const remoteCursorsField = StateField.define<DecorationSet>({
  create() {
    return Decoration.none;
  },
  update(decos, tr) {
    let list: RemoteEditorCursor[] | null = null;
    for (const eff of tr.effects) {
      if (eff.is(setRemoteCursorsEffect)) {
        list = eff.value;
      }
    }
    if (list === null) {
      return tr.docChanged ? decos.map(tr.changes) : decos;
    }
    if (list.length === 0) return Decoration.none;

    const doc = tr.state.doc;
    const lineColToOffset = (lineNum: number, colNum: number) => {
      const clampedLine = Math.min(Math.max(1, lineNum), doc.lines);
      const lineObj = doc.line(clampedLine);
      return Math.min(lineObj.from + Math.max(0, colNum - 1), lineObj.to);
    };

    const items: Array<{ from: number; to: number; deco: Decoration }> = [];
    for (const cur of list) {
      const headPos = lineColToOffset(cur.line, cur.col);
      if (
        cur.selEndLine !== undefined &&
        cur.selEndCol !== undefined &&
        (cur.selEndLine !== cur.line || cur.selEndCol !== cur.col)
      ) {
        const anchorPos = lineColToOffset(cur.selEndLine, cur.selEndCol);
        const selFrom = Math.min(headPos, anchorPos);
        const selTo = Math.max(headPos, anchorPos);
        if (selTo > selFrom) {
          items.push({
            from: selFrom,
            to: selTo,
            deco: Decoration.mark({
              class: "cm-remote-selection",
              attributes: {
                style: `background-color: ${cur.senderColor}33; border-bottom: 1px solid ${cur.senderColor};`,
              },
            }),
          });
        }
      }
      items.push({
        from: headPos,
        to: headPos,
        deco: Decoration.widget({
          widget: new RemoteCaretWidget(cur.senderName, cur.senderColor),
          side: 1,
        }),
      });
    }

    items.sort((a, b) => a.from - b.from || a.to - b.to);
    const builder = new RangeSetBuilder<Decoration>();
    for (const it of items) {
      builder.add(it.from, it.to, it.deco);
    }
    return builder.finish();
  },
  provide: (f) => EditorView.decorations.from(f),
});

interface CodeEditorProps {
  tabId: string;
  filePath: string;
  workspacePath: string | null;
  content: string;
  jumpLine?: number;
  jumpCol?: number;
  settings: VeloxSettings;
  diagnostics: LspDiagnosticItem[];
  remoteCursors?: RemoteEditorCursor[];
  onChange: (value: string) => void;
  onSave: () => void;
  onCursorChange: (
    line: number,
    col: number,
    selEndLine?: number,
    selEndCol?: number
  ) => void;
  onSymbolsChange: (symbols: DocumentSymbolItem[]) => void;
  onGoToLocation: (path: string, line: number, col: number) => void;
}

export function CodeEditor({
  tabId,
  filePath,
  workspacePath,
  content,
  jumpLine,
  jumpCol,
  settings,
  diagnostics,
  remoteCursors,
  onChange,
  onSave,
  onCursorChange,
  onSymbolsChange,
  onGoToLocation,
}: CodeEditorProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const findInputRef = useRef<HTMLInputElement | null>(null);
  const serverKeyRef = useRef<string | null>(null);
  const fimTimerRef = useRef<number | null>(null);
  const fimSeqRef = useRef(0);
  const isApplyingExternalRef = useRef(false);

  const [findOpen, setFindOpen] = useState(false);
  const [replaceOpen, setReplaceOpen] = useState(false);
  const [findText, setFindText] = useState("");
  const [replaceText, setReplaceText] = useState("");
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [useRegexp, setUseRegexp] = useState(false);
  const [wholeWord, setWholeWord] = useState(false);
  const [matchStats, setMatchStats] = useState<{
    current: number;
    total: number;
    invalidRegex: boolean;
  }>({ current: 0, total: 0, invalidRegex: false });

  const findOpenRef = useRef(findOpen);
  findOpenRef.current = findOpen;
  const openFindWidgetRef = useRef<(withReplace: boolean, view?: EditorView) => void>(() => {});
  const stepFindRef = useRef<(dir: "next" | "prev", view?: EditorView) => void>(() => {});

  const langCompartment = useRef(new Compartment());
  const themeCompartment = useRef(new Compartment());
  const gutterCompartment = useRef(new Compartment());
  const activeLineCompartment = useRef(new Compartment());
  const wrapCompartment = useRef(new Compartment());
  const tabSizeCompartment = useRef(new Compartment());
  const completionCompartment = useRef(new Compartment());

  const onChangeRef = useRef(onChange);
  const onSaveRef = useRef(onSave);
  const onCursorRef = useRef(onCursorChange);
  const onSymbolsRef = useRef(onSymbolsChange);
  const onGoToRef = useRef(onGoToLocation);
  const settingsRef = useRef(settings);
  const filePathRef = useRef(filePath);

  onChangeRef.current = onChange;
  onSaveRef.current = onSave;
  onCursorRef.current = onCursorChange;
  onSymbolsRef.current = onSymbolsChange;
  onGoToRef.current = onGoToLocation;
  settingsRef.current = settings;
  filePathRef.current = filePath;

  const buildCompletionExtension = (enabled: boolean) => {
    if (!enabled) return [];

    const extraSource = async (ctx: CompletionContext) => {
      const wordMatch = ctx.matchBefore(/[\w$#.-]+/);
      const dotMatch = ctx.matchBefore(/\.\w*/);
      if (!ctx.explicit && !wordMatch && !dotMatch) return null;

      const from = dotMatch
        ? dotMatch.from + 1
        : wordMatch
        ? wordMatch.from
        : ctx.pos;

      const builtins = getBuiltinCompletionsForFile(filePathRef.current);
      const wordRes = await completeAnyWord(ctx);
      const wordOptions = wordRes?.options ?? [];

      const srvKey = serverKeyRef.current;
      let lspOptions: Awaited<ReturnType<typeof queryLspCompletions>> = [];
      if (srvKey && settingsRef.current.lspEnabled) {
        const lineInfo = ctx.state.doc.lineAt(ctx.pos);
        lspOptions = await queryLspCompletions(
          srvKey,
          filePathRef.current,
          lineInfo.number - 1,
          ctx.pos - lineInfo.from
        );
      }

      const seen = new Set<string>();
      const combined = [];
      for (const item of [...lspOptions, ...builtins, ...wordOptions]) {
        if (!seen.has(item.label)) {
          seen.add(item.label);
          combined.push(item);
        }
      }
      if (combined.length === 0) return null;
      return {
        from,
        options: combined,
        validFor: /^[\w$#-]*$/,
      };
    };

    return [
      autocompletion({
        activateOnTyping: true,
        maxRenderedOptions: 40,
      }),
      EditorState.languageData.of(() => [{ autocomplete: extraSource }]),
    ];
  };

  // Mount editor once per tabId
  useEffect(() => {
    const parent = hostRef.current;
    if (!parent) return;

    const currentSettings = settingsRef.current;
    const langExt = detectLanguage(filePath).extension();

    const lspHoverExt = hoverTooltip(async (view, pos) => {
      const srvKey = serverKeyRef.current;
      if (!srvKey || !settingsRef.current.lspEnabled) return null;
      const lineInfo = view.state.doc.lineAt(pos);
      const text = await queryLspHover(
        srvKey,
        filePathRef.current,
        lineInfo.number - 1,
        pos - lineInfo.from
      );
      if (!text) return null;
      return {
        pos,
        above: true,
        create() {
          const dom = document.createElement("div");
          dom.className = "cm-lsp-hover";
          dom.textContent = text;
          return { dom };
        },
      };
    });

    const scheduleGhostText = (view: EditorView) => {
      if (fimTimerRef.current) {
        window.clearTimeout(fimTimerRef.current);
      }
      const cfg = settingsRef.current;
      if (!cfg.aiFimEnabled) return;
      if (cfg.aiProvider !== "ollama" && !cfg.aiApiKey.trim()) return;

      const model = cfg.aiFimModel.trim() || cfg.aiModel.trim();
      if (!model) return;

      const requestSeq = ++fimSeqRef.current;
      const cursorAtSchedule = view.state.selection.main.head;

      fimTimerRef.current = window.setTimeout(() => {
        const currentView = viewRef.current;
        if (!currentView || fimSeqRef.current !== requestSeq) return;
        const head = currentView.state.selection.main.head;
        if (head !== cursorAtSchedule) return;

        const doc = currentView.state.doc;
        const prefixStart = Math.max(0, head - 2400);
        const suffixEnd = Math.min(doc.length, head + 900);
        const prefix = doc.sliceString(prefixStart, head);
        const suffix = doc.sliceString(head, suffixEnd);
        if (!prefix.trim()) return;

        const langLabel = detectLanguage(filePathRef.current).label;
        void aiApi
          .completeFim({
            provider: cfg.aiProvider,
            baseUrl: cfg.aiBaseUrl,
            apiKey: cfg.aiApiKey,
            model,
            language: langLabel,
            prefix,
            suffix,
          })
          .then((suggestion) => {
            const v = viewRef.current;
            if (!v || fimSeqRef.current !== requestSeq) return;
            if (v.state.selection.main.head !== head) return;
            if (!suggestion || !suggestion.trim()) return;
            v.dispatch({
              effects: setGhostTextEffect.of({ pos: head, text: suggestion }),
            });
          })
          .catch(() => {
            // Silently ignore transient FIM errors while typing
          });
      }, Math.max(200, cfg.aiFimDelayMs));
    };

    const state = EditorState.create({
      doc: content,
      extensions: [
        createGhostTextExtension(),
        remoteCursorsField,
        gutterCompartment.current.of(
          currentSettings.editorLineNumbers ? [lineNumbers()] : []
        ),
        highlightActiveLineGutter(),
        history(),
        foldGutter(),
        lintGutter(),
        drawSelection(),
        indentOnInput(),
        bracketMatching(),
        closeBrackets(),
        completionCompartment.current.of(
          buildCompletionExtension(currentSettings.editorAutocomplete)
        ),
        activeLineCompartment.current.of(
          currentSettings.editorHighlightActiveLine
            ? [highlightActiveLine()]
            : []
        ),
        wrapCompartment.current.of(
          currentSettings.editorWordWrap ? [EditorView.lineWrapping] : []
        ),
        tabSizeCompartment.current.of([
          EditorState.tabSize.of(currentSettings.editorTabSize),
          indentUnit.of(" ".repeat(currentSettings.editorTabSize)),
        ]),
        search(),
        highlightSelectionMatches(),
        themeCompartment.current.of(
          createCodeMirrorThemeExtension(currentSettings)
        ),
        langCompartment.current.of(langExt ? [langExt] : []),
        lspHoverExt,
        keymap.of([
          {
            key: "Mod-s",
            run: () => {
              onSaveRef.current();
              return true;
            },
          },
          {
            key: "Mod-f",
            run: (view) => {
              openFindWidgetRef.current(false, view);
              return true;
            },
          },
          {
            key: "Mod-h",
            run: (view) => {
              openFindWidgetRef.current(true, view);
              return true;
            },
          },
          {
            key: "F3",
            run: (view) => {
              stepFindRef.current("next", view);
              return true;
            },
          },
          {
            key: "Shift-F3",
            run: (view) => {
              stepFindRef.current("prev", view);
              return true;
            },
          },
          {
            key: "Escape",
            run: () => {
              if (findOpenRef.current) {
                setFindOpen(false);
                return true;
              }
              return false;
            },
          },
          {
            key: "F12",
            run: (view) => {
              const srvKey = serverKeyRef.current;
              if (!srvKey || !settingsRef.current.lspEnabled) return false;
              const head = view.state.selection.main.head;
              const lineInfo = view.state.doc.lineAt(head);
              void queryLspDefinition(
                srvKey,
                filePathRef.current,
                lineInfo.number - 1,
                head - lineInfo.from
              ).then((loc) => {
                if (loc) {
                  onGoToRef.current(loc.path, loc.line, loc.col);
                }
              });
              return true;
            },
          },
          indentWithTab,
          ...closeBracketsKeymap,
          ...defaultKeymap,
          ...historyKeymap,
          ...foldKeymap,
          ...completionKeymap,
        ]),
        EditorView.updateListener.of((update) => {
          if (isApplyingExternalRef.current) {
            if (update.docChanged) {
              onSymbolsRef.current(extractSymbolsFromEditorState(update.state));
            }
            return;
          }
          if (update.docChanged) {
            const nextText = update.state.doc.toString();
            onChangeRef.current(nextText);
            onSymbolsRef.current(extractSymbolsFromEditorState(update.state));
            if (serverKeyRef.current && settingsRef.current.lspEnabled) {
              void syncDocumentChange(
                serverKeyRef.current,
                filePathRef.current,
                nextText
              );
            }
            scheduleGhostText(update.view);
          }
          if (update.selectionSet || update.docChanged) {
            const mainSel = update.state.selection.main;
            const lineInfo = update.state.doc.lineAt(mainSel.head);
            const col = mainSel.head - lineInfo.from + 1;
            if (!mainSel.empty) {
              const anchorLine = update.state.doc.lineAt(mainSel.anchor);
              onCursorRef.current(
                lineInfo.number,
                col,
                anchorLine.number,
                mainSel.anchor - anchorLine.from + 1
              );
            } else {
              onCursorRef.current(lineInfo.number, col);
            }
          }
        }),
      ],
    });

    const view = new EditorView({ state, parent });
    viewRef.current = view;

    const head = view.state.selection.main.head;
    const lineInfo = view.state.doc.lineAt(head);
    onCursorRef.current(lineInfo.number, head - lineInfo.from + 1);
    onSymbolsRef.current(extractSymbolsFromEditorState(view.state));

    return () => {
      if (fimTimerRef.current) {
        window.clearTimeout(fimTimerRef.current);
      }
      view.destroy();
      viewRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tabId]);

  useEffect(() => {
    const onInsert = (ev: Event) => {
      const view = viewRef.current;
      if (!view) return;
      const detail = (
        ev as CustomEvent<{
          kind: "text" | "undo" | "redo" | "tab" | "move_left" | "move_right";
          value?: string;
        }>
      ).detail;
      if (!detail) return;
      if (detail.kind === "undo") {
        undo(view);
        view.focus();
        return;
      }
      if (detail.kind === "redo") {
        redo(view);
        view.focus();
        return;
      }
      if (detail.kind === "move_left" || detail.kind === "move_right") {
        const cur = view.state.selection.main.head;
        const nextPos =
          detail.kind === "move_left"
            ? Math.max(0, cur - 1)
            : Math.min(view.state.doc.length, cur + 1);
        view.dispatch({
          selection: { anchor: nextPos },
          scrollIntoView: true,
        });
        view.focus();
        return;
      }
      const insertText =
        detail.kind === "tab"
          ? " ".repeat(settingsRef.current.editorTabSize || 2)
          : detail.value ?? "";
      if (!insertText) return;
      const sel = view.state.selection.main;
      const pairMap: Record<string, string> = {
        "{": "}",
        "(": ")",
        "[": "]",
        '"': '"',
        "'": "'",
      };
      const close = pairMap[insertText];
      if (close && sel.empty) {
        view.dispatch({
          changes: { from: sel.from, to: sel.to, insert: `${insertText}${close}` },
          selection: { anchor: sel.from + 1 },
        });
      } else {
        view.dispatch({
          changes: { from: sel.from, to: sel.to, insert: insertText },
          selection: { anchor: sel.from + insertText.length },
        });
      }
      view.focus();
    };
    window.addEventListener("velox-editor-insert", onInsert);
    return () => window.removeEventListener("velox-editor-insert", onInsert);
  }, []);

  // Connect LSP server for this file when enabled
  useEffect(() => {
    let cancelled = false;
    serverKeyRef.current = null;

    if (!settings.lspEnabled) return;
    const spec = getLspSpecForFile(filePath);
    if (!spec) return;

    void (async () => {
      const srvKey = await ensureLspServer(
        spec.serverGroup,
        workspacePath,
        settings.lspServers
      );
      if (cancelled || !srvKey) return;
      serverKeyRef.current = srvKey;
      const docText = viewRef.current?.state.doc.toString() ?? content;
      await syncDocumentOpen(srvKey, filePath, spec.languageId, docText);
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tabId, filePath, workspacePath, settings.lspEnabled]);

  // Live reconfigure editor options whenever settings change
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: [
        themeCompartment.current.reconfigure(
          createCodeMirrorThemeExtension(settings)
        ),
        gutterCompartment.current.reconfigure(
          settings.editorLineNumbers ? [lineNumbers()] : []
        ),
        activeLineCompartment.current.reconfigure(
          settings.editorHighlightActiveLine ? [highlightActiveLine()] : []
        ),
        wrapCompartment.current.reconfigure(
          settings.editorWordWrap ? [EditorView.lineWrapping] : []
        ),
        tabSizeCompartment.current.reconfigure([
          EditorState.tabSize.of(settings.editorTabSize),
          indentUnit.of(" ".repeat(settings.editorTabSize)),
        ]),
        completionCompartment.current.reconfigure(
          buildCompletionExtension(settings.editorAutocomplete)
        ),
      ],
    });
  }, [settings]);

  // Sync external content changes with minimal diff & cursor preservation (zero jitter)
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const current = view.state.doc.toString();
    if (current === content) return;

    let start = 0;
    const minLen = Math.min(current.length, content.length);
    while (start < minLen && current.charCodeAt(start) === content.charCodeAt(start)) {
      start++;
    }
    let endOld = current.length;
    let endNew = content.length;
    while (
      endOld > start &&
      endNew > start &&
      current.charCodeAt(endOld - 1) === content.charCodeAt(endNew - 1)
    ) {
      endOld--;
      endNew--;
    }

    const changeSpec = {
      from: start,
      to: endOld,
      insert: content.slice(start, endNew),
    };
    const changeSet = view.state.changes(changeSpec);
    const mappedSelection = view.state.selection.map(changeSet, 1);

    isApplyingExternalRef.current = true;
    try {
      view.dispatch({
        changes: changeSet,
        selection: mappedSelection,
        scrollIntoView: false,
      });
    } finally {
      isApplyingExternalRef.current = false;
    }
  }, [content]);

  // Update remote collaborators' carets & selections
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: setRemoteCursorsEffect.of(remoteCursors ?? []),
    });
  }, [remoteCursors, tabId]);

  // Update language extension if filename changed
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const langExt = detectLanguage(filePath).extension();
    view.dispatch({
      effects: langCompartment.current.reconfigure(langExt ? [langExt] : []),
    });
  }, [filePath]);

  // Push LSP diagnostics into CodeMirror lint layer
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    if (!settings.lspShowDiagnostics) {
      view.dispatch(setDiagnostics(view.state, []));
      return;
    }

    const doc = view.state.doc;
    const lowerPath = filePath.toLowerCase();
    const mergedDiags =
      settings.ideMode === "idea" && lowerPath.endsWith(".java")
        ? [...diagnostics, ...computeJavaStaticInspections(filePath, doc.toString())]
        : settings.ideMode === "pycharm" && lowerPath.endsWith(".py")
        ? [...diagnostics, ...computePythonStaticInspections(filePath, doc.toString())]
        : settings.ideMode === "android"
        ? [
            ...diagnostics,
            ...computeAndroidStaticInspections(filePath, doc.toString()),
            ...(lowerPath.endsWith(".java")
              ? computeJavaStaticInspections(filePath, doc.toString())
              : []),
          ]
        : diagnostics;
    const cmDiagnostics: Diagnostic[] = [];
    for (const d of mergedDiags) {
      const startLine = Math.min(Math.max(1, d.line), doc.lines);
      const endLine = Math.min(Math.max(startLine, d.endLine), doc.lines);
      const lineObj = doc.line(startLine);
      const endLineObj = doc.line(endLine);
      const from = Math.min(
        lineObj.from + Math.max(0, d.col - 1),
        lineObj.to
      );
      let to = Math.min(
        endLineObj.from + Math.max(0, d.endCol - 1),
        endLineObj.to
      );
      if (to <= from) {
        to = Math.min(from + 1, doc.length);
      }
      cmDiagnostics.push({
        from,
        to,
        severity:
          d.severity === "error"
            ? "error"
            : d.severity === "warning"
            ? "warning"
            : "info",
        message: d.source ? `[${d.source}] ${d.message}` : d.message,
      });
    }
    view.dispatch(setDiagnostics(view.state, cmDiagnostics));
  }, [diagnostics, content, settings.lspShowDiagnostics, settings.ideMode, filePath, tabId]);

  // Jump to line/col
  useEffect(() => {
    const view = viewRef.current;
    if (!view || !jumpLine || jumpLine < 1) return;
    const clampedLine = Math.min(jumpLine, view.state.doc.lines);
    const line = view.state.doc.line(clampedLine);
    const colOffset = Math.max(0, (jumpCol ?? 1) - 1);
    const pos = Math.min(line.from + colOffset, line.to);
    view.dispatch({
      selection: { anchor: pos },
      effects: EditorView.scrollIntoView(pos, { y: "center" }),
    });
    view.focus();
  }, [jumpLine, jumpCol, tabId]);

  const buildCurrentQuery = useCallback(
    (activeSearch = findText) =>
      new SearchQuery({
        search: findOpen ? activeSearch : "",
        replace: replaceText,
        caseSensitive,
        regexp: useRegexp,
        wholeWord,
      }),
    [findOpen, findText, replaceText, caseSensitive, useRegexp, wholeWord]
  );

  const syncMatchStats = useCallback(
    (view: EditorView, query: SearchQuery) => {
      if (!findOpen || !query.search) {
        setMatchStats({ current: 0, total: 0, invalidRegex: false });
        return;
      }
      if (!query.valid) {
        setMatchStats({ current: 0, total: 0, invalidRegex: true });
        return;
      }
      try {
        const cursor = query.getCursor(view.state.doc);
        const sel = view.state.selection.main;
        let total = 0;
        let current = 0;
        let step = cursor.next();
        while (!step.done) {
          total += 1;
          const m = step.value;
          if (m.from === sel.from && m.to === sel.to) {
            current = total;
          }
          if (total >= 9999) break;
          step = cursor.next();
        }
        setMatchStats({ current, total, invalidRegex: false });
      } catch {
        setMatchStats({ current: 0, total: 0, invalidRegex: true });
      }
    },
    [findOpen]
  );

  const openFindWidget = useCallback((withReplace: boolean, view?: EditorView) => {
    const targetView = view ?? viewRef.current;
    if (targetView) {
      const sel = targetView.state.selection.main;
      if (!sel.empty && sel.to - sel.from <= 120) {
        const selected = targetView.state.doc.sliceString(sel.from, sel.to);
        if (!selected.includes("\n") && !selected.includes("\r")) {
          setFindText(selected);
        }
      }
    }
    setFindOpen(true);
    if (withReplace) {
      setReplaceOpen(true);
    }
    window.setTimeout(() => {
      findInputRef.current?.focus();
      findInputRef.current?.select();
    }, 0);
  }, []);

  const closeFindWidget = useCallback(() => {
    setFindOpen(false);
    viewRef.current?.focus();
  }, []);

  const handleFindStep = useCallback(
    (dir: "next" | "prev", explicitView?: EditorView) => {
      const view = explicitView ?? viewRef.current;
      if (!view) return;
      if (!findOpen) {
        openFindWidget(false, view);
        return;
      }
      const query = buildCurrentQuery();
      if (!query.search || !query.valid) return;
      view.dispatch({ effects: setSearchQuery.of(query) });
      if (dir === "next") {
        findNext(view);
      } else {
        findPrevious(view);
      }
      syncMatchStats(view, query);
    },
    [findOpen, buildCurrentQuery, openFindWidget, syncMatchStats]
  );

  openFindWidgetRef.current = openFindWidget;
  stepFindRef.current = handleFindStep;

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const query = buildCurrentQuery();
    view.dispatch({ effects: setSearchQuery.of(query) });
    syncMatchStats(view, query);
  }, [buildCurrentQuery, syncMatchStats, content, tabId]);

  const handleReplaceOne = useCallback(() => {
    const view = viewRef.current;
    if (!view) return;
    const query = buildCurrentQuery();
    if (!query.search || !query.valid) return;
    view.dispatch({ effects: setSearchQuery.of(query) });
    replaceNext(view);
    syncMatchStats(view, query);
  }, [buildCurrentQuery, syncMatchStats]);

  const handleReplaceAllMatches = useCallback(() => {
    const view = viewRef.current;
    if (!view) return;
    const query = buildCurrentQuery();
    if (!query.search || !query.valid) return;
    view.dispatch({ effects: setSearchQuery.of(query) });
    replaceAll(view);
    syncMatchStats(view, query);
  }, [buildCurrentQuery, syncMatchStats]);

  const isRu = settings.language === "ru";

  return (
    <div className="velox-codemirror-wrap">
      {findOpen && (
        <div
          className="velox-find-widget"
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.preventDefault();
              closeFindWidget();
            } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "h") {
              e.preventDefault();
              setReplaceOpen((prev) => !prev);
            }
          }}
        >
          <button
            type="button"
            className="velox-find-expand-btn"
            onClick={() => setReplaceOpen((prev) => !prev)}
            title={isRu ? "Показать/скрыть замену (Ctrl+H)" : "Toggle Replace (Ctrl+H)"}
          >
            {replaceOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          </button>

          <div className="velox-find-rows">
            <div className="velox-find-row">
              <div
                className={`velox-find-input-box ${
                  matchStats.invalidRegex ? "is-invalid" : ""
                }`}
              >
                <input
                  ref={findInputRef}
                  type="text"
                  className="velox-find-input"
                  value={findText}
                  onChange={(e) => setFindText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleFindStep(e.shiftKey ? "prev" : "next");
                    }
                  }}
                  placeholder={isRu ? "Найти в файле..." : "Find in file..."}
                />
                <div className="velox-find-flags">
                  <button
                    type="button"
                    className={`velox-find-flag-btn ${caseSensitive ? "active" : ""}`}
                    onClick={() => setCaseSensitive((v) => !v)}
                    title={isRu ? "Учитывать регистр" : "Match Case"}
                  >
                    <CaseSensitive size={14} />
                  </button>
                  <button
                    type="button"
                    className={`velox-find-flag-btn ${wholeWord ? "active" : ""}`}
                    onClick={() => setWholeWord((v) => !v)}
                    title={isRu ? "Слово целиком" : "Match Whole Word"}
                  >
                    <WholeWord size={14} />
                  </button>
                  <button
                    type="button"
                    className={`velox-find-flag-btn ${useRegexp ? "active" : ""}`}
                    onClick={() => setUseRegexp((v) => !v)}
                    title={isRu ? "Регулярное выражение" : "Use Regular Expression"}
                  >
                    <Regex size={14} />
                  </button>
                </div>
              </div>

              <span
                className={`velox-find-counter ${
                  findText && matchStats.total === 0 ? "is-empty" : ""
                }`}
              >
                {matchStats.invalidRegex
                  ? isRu
                    ? "Ошибка RegExp"
                    : "Invalid regex"
                  : !findText
                  ? "0 / 0"
                  : matchStats.total === 0
                  ? isRu
                    ? "Не найдено"
                    : "No results"
                  : `${matchStats.current || 1} / ${matchStats.total}${
                      matchStats.total >= 9999 ? "+" : ""
                    }`}
              </span>

              <div className="velox-find-actions">
                <button
                  type="button"
                  className="velox-find-icon-btn"
                  disabled={!findText || matchStats.total === 0}
                  onClick={() => handleFindStep("prev")}
                  title={isRu ? "Предыдущее (Shift+Enter)" : "Previous Match (Shift+Enter)"}
                >
                  <ChevronUp size={15} />
                </button>
                <button
                  type="button"
                  className="velox-find-icon-btn"
                  disabled={!findText || matchStats.total === 0}
                  onClick={() => handleFindStep("next")}
                  title={isRu ? "Следующее (Enter)" : "Next Match (Enter)"}
                >
                  <ChevronDown size={15} />
                </button>
                <button
                  type="button"
                  className="velox-find-icon-btn"
                  onClick={closeFindWidget}
                  title={isRu ? "Закрыть (Esc)" : "Close (Esc)"}
                >
                  <X size={15} />
                </button>
              </div>
            </div>

            {replaceOpen && (
              <div className="velox-find-row">
                <div className="velox-find-input-box">
                  <input
                    type="text"
                    className="velox-find-input"
                    value={replaceText}
                    onChange={(e) => setReplaceText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleReplaceOne();
                      }
                    }}
                    placeholder={isRu ? "Заменить на..." : "Replace with..."}
                  />
                </div>
                <div className="velox-find-actions">
                  <button
                    type="button"
                    className="velox-find-icon-btn"
                    disabled={!findText || matchStats.total === 0}
                    onClick={handleReplaceOne}
                    title={isRu ? "Заменить (Enter)" : "Replace (Enter)"}
                  >
                    <Replace size={14} />
                  </button>
                  <button
                    type="button"
                    className="velox-find-icon-btn"
                    disabled={!findText || matchStats.total === 0}
                    onClick={handleReplaceAllMatches}
                    title={isRu ? "Заменить все" : "Replace All"}
                  >
                    <ReplaceAll size={14} />
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
      <div ref={hostRef} className="codemirror-host" />
    </div>
  );
}
