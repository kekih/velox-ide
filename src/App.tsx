import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  checkWebPing,
  isTauriRuntime,
  isVeloxWebClient,
  listenEvent as listen,
  loginProxySso,
  loginTailscaleSso,
  loginWebPassword,
  logoutWebSession,
  type WebPingResult,
} from "./api/bridge";
import {
  BookOpen,
  Code2,
  Coffee,
  Download,
  Eye,
  FilePlus2,
  FlaskConical,
  FolderOpen,
  GitCompare,
  Globe,
  Hammer,
  Layers,
  Package,
  PanelLeft,
  Search,
  Settings,
  Smartphone,
  Sparkles,
  Terminal,
  Wand2,
  X,
} from "lucide-react";
import { androidApi, collabApi, discordRpcApi, experimentalApi, extensionsApi, fsApi, gitApi, javaApi, linuxApi, lspApi, mcpApi, pickWorkspaceFolder, proxyApi, pythonApi, updaterApi, webServerApi, webviewSetZoom } from "./api/tauri";
import { ActivityBar } from "./components/ActivityBar";
import { AiPanel } from "./components/AiPanel";
import { AndroidDevicePanel } from "./components/AndroidDevicePanel";
import { AndroidLayoutPreview } from "./components/AndroidLayoutPreview";
import {
  AndroidGenerateModal,
  NewAndroidComponentModal,
  NewAndroidProjectModal,
} from "./components/AndroidModals";
import { AndroidStudioToolbar } from "./components/AndroidStudioToolbar";
import { CodeEditor } from "./components/CodeEditor";
import { CollabPanel } from "./components/CollabPanel";
import { CollabPointerOverlay } from "./components/CollabPointerOverlay";
import { ContextMenu, type ContextMenuTargetInfo } from "./components/ContextMenu";
import { ExtensionsPanel } from "./components/ExtensionsPanel";
import { MarkdownPreview } from "./components/MarkdownPreview";
import {
  extensionRuntime,
  type RegisteredExtCommand,
} from "./utils/extensionRuntime";
import { DiffViewer } from "./components/DiffViewer";
import { FileTree } from "./components/FileTree";
import { GitPanel } from "./components/GitPanel";
import { HtmlPreview } from "./components/HtmlPreview";
import {
  GenerateJavaModal,
  NewJavaClassModal,
  NewJavaProjectModal,
  SearchEverywhereModal,
} from "./components/IdeaModals";
import { IdeaToolbar } from "./components/IdeaToolbar";
import { MavenGradlePanel } from "./components/MavenGradlePanel";
import { McpPanel } from "./components/McpPanel";
import {
  MobileBottomDock,
  MobileCodingBar,
  MobileDrawerHeader,
  MobileHeader,
  MobileMoreSheet,
  MobileProjectsModal,
  TabletNavRail,
} from "./components/MobileToolbar";
import { OutlinePanel } from "./components/OutlinePanel";
import {
  NewPythonFileModal,
  NewPythonProjectModal,
  PythonGenerateModal,
} from "./components/PyCharmModals";
import { PyCharmToolbar } from "./components/PyCharmToolbar";
import { PythonEnvPanel } from "./components/PythonEnvPanel";
import { QuickOpenModal } from "./components/QuickOpenModal";
import { SearchPanel } from "./components/SearchPanel";
import { StatusBar } from "./components/StatusBar";
import { TerminalPanel } from "./components/TerminalPanel";

const ArchitectureCanvasModal = lazy(() =>
  import("./components/ArchitectureCanvasModal").then((m) => ({
    default: m.ArchitectureCanvasModal,
  }))
);
const ApiPresetsModal = lazy(() =>
  import("./components/ApiPresetsModal").then((m) => ({
    default: m.ApiPresetsModal,
  }))
);
const AlternativesModal = lazy(() =>
  import("./components/AlternativesModal").then((m) => ({
    default: m.AlternativesModal,
  }))
);
const RuntimeMapModal = lazy(() =>
  import("./components/RuntimeMapModal").then((m) => ({
    default: m.RuntimeMapModal,
  }))
);
const JarDecompileModal = lazy(() =>
  import("./components/JarDecompileModal").then((m) => ({
    default: m.JarDecompileModal,
  }))
);
const BuiltInBrowser = lazy(() =>
  import("./components/BuiltInBrowser").then((m) => ({
    default: m.BuiltInBrowser,
  }))
);
const GuidesView = lazy(() =>
  import("./components/GuidesView").then((m) => ({
    default: m.GuidesView,
  }))
);
const SettingsView = lazy(() =>
  import("./components/SettingsView").then((m) => ({
    default: m.SettingsView,
  }))
);
import {
  applyCustomCssToDocument,
  applyThemeToDocument,
  WALLPAPER_PRESETS,
} from "./themes";
import type {
  AndroidLogcatEntry,
  AndroidProjectInfo,
  AndroidRunConfig,
  BottomPanelMode,
  CollabChatMessage,
  CollabPresenceEvent,
  CollabSnapshot,
  DiscordRpcStatus,
  DocumentSymbolItem,
  EditorTab,
  ExtensionRecord,
  ExtensionStatusItem,
  GitStatusSummary,
  IdeMode,
  JavaProjectInfo,
  JavaRunConfig,
  JavaRunLogLine,
  LspDiagnosticItem,
  McpServerSnapshot,
  PythonProjectInfo,
  PythonRunConfig,
  QuickFileItem,
  RemoteEditorCursor,
  RemoteScreenPointer,
  RemoteTapRipple,
  SidebarView,
  TerminalTab,
  UpdateCheckResult,
  UpdaterProgressEvent,
  VeloxSettings,
} from "./types";
import { FileIcon } from "./utils/icons";
import { getStrings } from "./utils/i18n";
import {
  buildJavaFileTemplate,
  formatJavaCode,
  generateJavaCodeSnippet,
  inferJavaPackageFromPath,
  insertIntoJavaClassBody,
  organizeJavaImports,
  parseJavaClassInfo,
  renameSymbolInCode,
  type JavaGenAction,
  type JavaNewKind,
} from "./utils/javaEngine";
import {
  buildPythonFileTemplate,
  formatPythonSource,
  generatePythonCode,
  organizePythonImports,
  parsePythonFile,
  type PythonGenAction,
  type PythonNewKind,
} from "./utils/pythonEngine";
import {
  buildAndroidComponentFiles,
  formatKotlinSource,
  generateAndroidCodeSnippet,
  inferAndroidPackage,
  organizeKotlinImports,
  type AndroidComponentKind,
  type AndroidGenAction,
} from "./utils/androidEngine";
import { detectLanguage } from "./utils/language";
import {
  getLspSpecForFile,
  makeServerKey,
  parseLspDiagnosticsParams,
  syncDocumentSave,
} from "./utils/lspClient";
import {
  DEFAULT_SETTINGS,
  loadPersistedSettings,
  persistSettings,
} from "./utils/settingsStore";

let terminalCounter = 1;

function createTerminalTab(shellOverride?: string): TerminalTab {
  const num = terminalCounter++;
  return {
    id: `term-${Date.now()}-${num}`,
    title: shellOverride === "linux" ? `Linux ${num}` : `Terminal ${num}`,
    exited: false,
    shellOverride,
  };
}

export function App() {
  const [settings, setSettings] = useState<VeloxSettings>(DEFAULT_SETTINGS);
  const [workspacePath, setWorkspacePath] = useState<string | null>(() => {
    return localStorage.getItem("velox.lastWorkspace");
  });
  const [sidebarView, setSidebarView] = useState<SidebarView>("explorer");
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [sidebarWidth, setSidebarWidth] = useState(290);
  const [aiRunning, setAiRunning] = useState(false);
  const [linuxSupported, setLinuxSupported] = useState(false);

  const [tabs, setTabs] = useState<EditorTab[]>([]);
  const [activeTabId, setActiveTabId] = useState<string | null>(null);
  const [cursorPos, setCursorPos] = useState({ line: 1, col: 1 });
  const [activeSymbols, setActiveSymbols] = useState<DocumentSymbolItem[]>([]);

  const [bottomPanelOpen, setBottomPanelOpen] = useState(false);
  const [bottomPanelMode, setBottomPanelMode] =
    useState<BottomPanelMode>("terminal");
  const [terminalHeight, setTerminalHeight] = useState(240);
  const [terminalTabs, setTerminalTabs] = useState<TerminalTab[]>(() => [
    createTerminalTab(),
  ]);
  const [activeTerminalId, setActiveTerminalId] = useState<string | null>(
    () => terminalTabs[0]?.id ?? null
  );

  const [quickOpenVisible, setQuickOpenVisible] = useState(false);
  const [workspaceFiles, setWorkspaceFiles] = useState<QuickFileItem[]>([]);
  const [gitStatus, setGitStatus] = useState<GitStatusSummary | null>(null);
  const [gitError, setGitError] = useState<string | null>(null);
  const [diagnosticsByFile, setDiagnosticsByFile] = useState<
    Record<string, LspDiagnosticItem[]>
  >({});
  const [connectedMcpServers, setConnectedMcpServers] = useState<
    McpServerSnapshot[]
  >([]);
  const [pendingAiAttachments, setPendingAiAttachments] = useState<
    Array<{ label: string; content: string }>
  >([]);

  const [refreshToken, setRefreshToken] = useState(0);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [wallpaperCssValue, setWallpaperCssValue] = useState<string>("none");

  const [javaInfo, setJavaInfo] = useState<JavaProjectInfo | null>(null);
  const [selectedRunConfigId, setSelectedRunConfigId] = useState<string>("");
  const [javaRunning, setJavaRunning] = useState(false);
  const [runLogs, setRunLogs] = useState<JavaRunLogLine[]>([]);
  const [buildLogs, setBuildLogs] = useState<JavaRunLogLine[]>([]);
  const [newProjectModalOpen, setNewProjectModalOpen] = useState(false);
  const [newClassModalOpen, setNewClassModalOpen] = useState(false);
  const [generateModalOpen, setGenerateModalOpen] = useState(false);
  const [searchEverywhereOpen, setSearchEverywhereOpen] = useState(false);
  const [jarDecompileSupported, setJarDecompileSupported] = useState(false);
  const [jarDecompileOpen, setJarDecompileOpen] = useState(false);
  const [jarDecompilePath, setJarDecompilePath] = useState<string | null>(null);
  const [archCanvasOpen, setArchCanvasOpen] = useState(false);
  const [apiPresetsOpen, setApiPresetsOpen] = useState(false);
  const [apiPresetsTargetDir, setApiPresetsTargetDir] = useState<string | null>(null);
  const [alternativesOpen, setAlternativesOpen] = useState(false);
  const [runtimeMapOpen, setRuntimeMapOpen] = useState(false);
  const [discordStatus, setDiscordStatus] = useState<DiscordRpcStatus | null>(null);
  const autoSwitchedForWsRef = useRef<string | null>(null);
  const [contextMenuTarget, setContextMenuTarget] = useState<ContextMenuTargetInfo | null>(null);
  const [externalDragHover, setExternalDragHover] = useState(false);
  const [installedExtensions, setInstalledExtensions] = useState<ExtensionRecord[]>([]);
  const [extCommands, setExtCommands] = useState<RegisteredExtCommand[]>([]);
  const [extStatusItems, setExtStatusItems] = useState<ExtensionStatusItem[]>([]);
  const zoomScaleRef = useRef<number>(
    (() => {
      const saved = Number(localStorage.getItem("velox.zoomScale") || "1");
      return Number.isFinite(saved) && saved >= 0.5 && saved <= 2.5 ? saved : 1;
    })()
  );

  const [pythonInfo, setPythonInfo] = useState<PythonProjectInfo | null>(null);
  const [selectedPyConfigId, setSelectedPyConfigId] = useState<string>("");
  const [newPyProjectOpen, setNewPyProjectOpen] = useState(false);
  const [newPyFileOpen, setNewPyFileOpen] = useState(false);
  const [pyGenerateOpen, setPyGenerateOpen] = useState(false);

  const [androidInfo, setAndroidInfo] = useState<AndroidProjectInfo | null>(null);
  const [selectedAndroidConfigId, setSelectedAndroidConfigId] =
    useState<string>("install_run");
  const [selectedDeviceSerial, setSelectedDeviceSerial] = useState<string>("");
  const [logcatLogs, setLogcatLogs] = useState<AndroidLogcatEntry[]>([]);
  const [logcatRunning, setLogcatRunning] = useState(false);
  const logcatRunIdRef = useRef<string | null>(null);
  const [newAndroidProjOpen, setNewAndroidProjOpen] = useState(false);
  const [newAndroidCompOpen, setNewAndroidCompOpen] = useState(false);
  const [androidGenOpen, setAndroidGenOpen] = useState(false);

  const [collabSnapshot, setCollabSnapshot] = useState<CollabSnapshot>({
    active: false,
    mode: "off",
    selfId: "",
    selfName: "",
    projectName: "",
    joinUrl: "",
    token: "",
    accessMode: "all",
    allowedPaths: [],
    allowedFiles: [],
    participants: [],
    chat: [],
  });
  const [unreadCollabChat, setUnreadCollabChat] = useState(0);
  const [showCollabPointers, setShowCollabPointers] = useState(
    () => localStorage.getItem("velox.collabPointers") !== "0"
  );
  const [remoteEditorCursors, setRemoteEditorCursors] = useState<
    Record<string, RemoteEditorCursor>
  >({});
  const [remoteScreenPointers, setRemoteScreenPointers] = useState<
    Record<string, RemoteScreenPointer>
  >({});
  const [remoteTapRipples, setRemoteTapRipples] = useState<RemoteTapRipple[]>([]);
  const [browserSnapshotHtml, setBrowserSnapshotHtml] = useState<string | undefined>(
    undefined
  );
  const collabStateRef = useRef(collabSnapshot);
  collabStateRef.current = collabSnapshot;
  const collabRevRef = useRef<Record<string, number>>({});
  const collabLocalEditAtRef = useRef<Record<string, number>>({});
  const collabDocSyncTimersRef = useRef<Record<string, number>>({});
  const lastCursorEmitRef = useRef(0);
  const lastPointerMoveEmitRef = useRef(0);

  const [currentVersion, setCurrentVersion] = useState("0.4.2");
  const [updateInfo, setUpdateInfo] = useState<UpdateCheckResult | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateProgress, setUpdateProgress] = useState<UpdaterProgressEvent | null>(null);
  const [updateError, setUpdateError] = useState<string | null>(null);
  const [dismissedUpdateBanner, setDismissedUpdateBanner] = useState(false);

  const [isAndroidNative, setIsAndroidNative] = useState(false);
  const isWebClient = isVeloxWebClient();
  const [webAuthRequired, setWebAuthRequired] = useState(false);
  const [webPingInfo, setWebPingInfo] = useState<WebPingResult | null>(null);
  const [webPasswordInput, setWebPasswordInput] = useState("");
  const [webAuthError, setWebAuthError] = useState("");
  const [viewportWidth, setViewportWidth] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth : 1280
  );
  const [isNarrowScreen, setIsNarrowScreen] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth <= 820 : false
  );
  const [isKeyboardOpen, setIsKeyboardOpen] = useState(false);
  const [mobileProjectsOpen, setMobileProjectsOpen] = useState(false);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
  const [terminalExpanded, setTerminalExpanded] = useState(false);
  const hasTouchPointer =
    typeof navigator !== "undefined" && navigator.maxTouchPoints > 0;
  const isMobileLayout =
    isAndroidNative ||
    isNarrowScreen ||
    (isWebClient && hasTouchPointer && viewportWidth <= 1180);
  const mobilePref = settings.mobileLayoutMode ?? "auto";
  const isTabletLayout =
    isMobileLayout &&
    (mobilePref === "tablet" || (mobilePref === "auto" && viewportWidth >= 680));
  const isPhoneLayout = isMobileLayout && !isTabletLayout;
  const isTabletLandscape = isTabletLayout && viewportWidth >= 920;

  const toastTimerRef = useRef<number | null>(null);
  const autoSaveTimerRef = useRef<number | null>(null);
  const activeRunIdRef = useRef<string | null>(null);
  const activeRunStreamKindRef = useRef<"run" | "build">("run");
  const lastShiftTapRef = useRef<number>(0);

  const refreshMcpServers = useCallback(async () => {
    try {
      const list = await mcpApi.listServers();
      setConnectedMcpServers(list);
    } catch {
      setConnectedMcpServers([]);
    }
  }, []);

  useEffect(() => {
    void refreshMcpServers();
  }, [refreshMcpServers]);

  useEffect(() => {
    applyThemeToDocument(settings);
    applyCustomCssToDocument(settings);
  }, [settings]);

  useEffect(() => {
    let cancelled = false;
    const raw = settings.backgroundImage.trim();
    if (!raw) {
      setWallpaperCssValue("none");
      return;
    }
    const preset = WALLPAPER_PRESETS.find((p) => p.id === raw);
    if (preset) {
      setWallpaperCssValue(preset.cssBackground);
      return;
    }
    if (
      raw.startsWith("http://") ||
      raw.startsWith("https://") ||
      raw.startsWith("data:")
    ) {
      setWallpaperCssValue(`url("${raw}")`);
      return;
    }
    void fsApi
      .readImageDataUrl(raw)
      .then((dataUrl) => {
        if (!cancelled) {
          setWallpaperCssValue(`url("${dataUrl}")`);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setWallpaperCssValue("none");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [settings.backgroundImage]);

  const updateSettings = useCallback((next: VeloxSettings) => {
    setSettings(next);
    applyThemeToDocument(next);
    applyCustomCssToDocument(next);
    void proxyApi.applyConfig(next.proxy).catch(() => {});
    void persistSettings(next);
  }, []);

  const notify = useCallback((msg: string) => {
    setStatusMessage(msg);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setStatusMessage(null);
    }, 4000);
  }, []);

  const checkForUpdates = useCallback(
    async (silent: boolean) => {
      setCheckingUpdate(true);
      setUpdateError(null);
      try {
        const res = await updaterApi.checkGithub();
        setUpdateInfo(res);
        setCurrentVersion(res.currentVersion);
        if (res.updateAvailable) {
          setDismissedUpdateBanner(false);
          if (!silent) {
            notify(`Доступно обновление Velox IDE v${res.latestVersion}!`);
          }
        } else if (!silent) {
          notify(`Установлена последняя версия (v${res.currentVersion})`);
        }
      } catch (err) {
        const msg = String(err);
        setUpdateError(msg);
        if (!silent) {
          notify(`Ошибка проверки обновлений: ${msg}`);
        }
      } finally {
        setCheckingUpdate(false);
      }
    },
    [notify]
  );

  const installAvailableUpdate = useCallback(async () => {
    if (!updateInfo?.downloadUrl || !updateInfo?.assetName) {
      notify("Для вашей ОС не найден установщик в релизе GitHub.");
      return;
    }
    setUpdateError(null);
    setUpdateProgress({
      downloaded: 0,
      total: updateInfo.assetSize ?? 0,
      percent: 0,
      stage: "Загрузка обновления с GitHub...",
    });
    try {
      await updaterApi.downloadAndInstall(
        updateInfo.downloadUrl,
        updateInfo.assetName
      );
      setUpdateProgress(null);
    } catch (err) {
      const msg = String(err);
      setUpdateError(msg);
      setUpdateProgress(null);
      notify(`Ошибка обновления: ${msg}`);
    }
  }, [updateInfo, notify]);

  useEffect(() => {
    let unlistenProg: (() => void) | undefined;
    let unlistenAndroidReady: (() => void) | undefined;
    void listen<UpdaterProgressEvent>("updater-progress", (ev) => {
      setUpdateProgress(ev.payload);
    }).then((fn) => {
      unlistenProg = fn;
    });
    void listen<{ filePath: string; fileName: string; downloadUrl: string }>(
      "updater-android-ready",
      (ev) => {
        setUpdateProgress(null);
        const bridge = (
          window as unknown as {
            VeloxAndroidUpdater?: {
              installApk?: (pathOrName: string) => void;
              openUrl?: (url: string) => void;
            };
          }
        ).VeloxAndroidUpdater;
        if (bridge?.installApk) {
          bridge.installApk(ev.payload.filePath || ev.payload.fileName);
          notify(`APK загружен (${ev.payload.fileName}). Запускаем установщик Android...`);
        } else if (bridge?.openUrl && ev.payload.downloadUrl) {
          bridge.openUrl(ev.payload.downloadUrl);
        } else {
          notify(`APK загружен: ${ev.payload.filePath}`);
        }
      }
    ).then((fn) => {
      unlistenAndroidReady = fn;
    });
    void updaterApi
      .currentVersion()
      .then((v) => setCurrentVersion(v))
      .catch(() => {});

    if (isVeloxWebClient()) {
      void checkWebPing()
        .then((res) => {
          setWebPingInfo(res);
          if (!res.authorized) {
            setWebAuthRequired(true);
          } else if (!localStorage.getItem("velox.lastWorkspace")) {
            void fsApi
              .getMobileProjectsRoot()
              .then((root) => setWorkspacePath(root))
              .catch(() => {});
          }
        })
        .catch((err) => {
          setWebAuthError(String(err));
        });
    }

    const onWebAuthReq = () => {
      setWebAuthRequired(true);
      void checkWebPing()
        .then((res) => setWebPingInfo(res))
        .catch(() => {});
    };
    window.addEventListener("velox-web-auth-required", onWebAuthReq);

    if (isTauriRuntime() && localStorage.getItem("velox.webAutoStart") === "1") {
      void webServerApi
        .isSupported()
        .then((ok) => {
          if (ok) {
            const port = Number(localStorage.getItem("velox.webPort")) || 8484;
            const bindAll = localStorage.getItem("velox.webBindAll") === "1";
            const pass = localStorage.getItem("velox.webPassword") || undefined;
            void webServerApi.start({ port, bindAll, password: pass }).catch(() => {});
          }
        })
        .catch(() => {});
    }

    void linuxApi
      .isSupported()
      .then((ok) => setLinuxSupported(ok))
      .catch(() => {});

    if (!isVeloxWebClient()) {
      void javaApi
        .decompileSupported()
        .then((ok) => setJarDecompileSupported(ok))
        .catch(() => {});
    }

    if (Math.abs(zoomScaleRef.current - 1) > 0.01) {
      void webviewSetZoom(zoomScaleRef.current);
    }

    void fsApi
      .isMobilePlatform()
      .then((android) => {
        setIsAndroidNative(android && !isVeloxWebClient());
        if (android) {
          if (!isVeloxWebClient()) {
            setSidebarOpen(window.innerWidth >= 920);
          }
          if (!localStorage.getItem("velox.lastWorkspace")) {
            void fsApi
              .getMobileProjectsRoot()
              .then((root) => setWorkspacePath(root))
              .catch(() => {});
          }
        }
      })
      .catch(() => {});

    const mq = window.matchMedia("(max-width: 820px)");
    const onResize = () => {
      setIsNarrowScreen(mq.matches);
      setViewportWidth(window.innerWidth);
      const vv = window.visualViewport;
      if (vv) {
        const diff = window.innerHeight - vv.height;
        setIsKeyboardOpen(diff > 130);
      }
    };
    onResize();
    mq.addEventListener("change", onResize);
    window.addEventListener("resize", onResize);
    window.visualViewport?.addEventListener("resize", onResize);

    void loadPersistedSettings().then(async (loaded) => {
      setSettings(loaded);
      applyThemeToDocument(loaded);
      applyCustomCssToDocument(loaded);
      await proxyApi.applyConfig(loaded.proxy).catch(() => {});
      if (loaded.autoCheckUpdates) {
        void checkForUpdates(true);
      }
    });

    return () => {
      unlistenProg?.();
      unlistenAndroidReady?.();
      mq.removeEventListener("change", onResize);
      window.removeEventListener("resize", onResize);
      window.visualViewport?.removeEventListener("resize", onResize);
      window.removeEventListener("velox-web-auth-required", onWebAuthReq);
    };
  }, [checkForUpdates]);

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    void listen<{
      serverKey: string;
      method: string;
      params: unknown;
    }>("lsp-notification", (event) => {
      if (event.payload.method === "textDocument/publishDiagnostics") {
        const parsed = parseLspDiagnosticsParams(event.payload.params);
        if (parsed) {
          setDiagnosticsByFile((prev) => ({
            ...prev,
            [parsed.path]: parsed.items,
          }));
        }
      }
    }).then((fn) => {
      unlisten = fn;
    });
    return () => {
      unlisten?.();
    };
  }, []);

  const allProblems = useMemo(
    () => Object.values(diagnosticsByFile).flat(),
    [diagnosticsByFile]
  );
  const errorCount = useMemo(
    () => allProblems.filter((p) => p.severity === "error").length,
    [allProblems]
  );
  const warningCount = useMemo(
    () => allProblems.filter((p) => p.severity === "warning").length,
    [allProblems]
  );

  const refreshGit = useCallback(async () => {
    if (!workspacePath) {
      setGitStatus(null);
      setGitError(null);
      return;
    }
    try {
      const status = await gitApi.status(workspacePath);
      setGitStatus(status);
      setGitError(null);
    } catch (err) {
      setGitStatus(null);
      setGitError(String(err));
    }
  }, [workspacePath]);

  useEffect(() => {
    if (!sidebarOpen || sidebarView !== "git") return;
    void refreshGit();
    const timer = window.setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      void refreshGit();
    }, 5000);
    return () => window.clearInterval(timer);
  }, [sidebarOpen, sidebarView, refreshGit]);

  useEffect(() => {
    const onFocus = () => {
      void refreshGit();
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [refreshGit]);

  const refreshWorkspaceIndex = useCallback(async () => {
    if (!workspacePath) {
      setWorkspaceFiles([]);
      return;
    }
    try {
      const items = await fsApi.listWorkspaceFiles(workspacePath, 5000);
      setWorkspaceFiles(items);
    } catch {
      setWorkspaceFiles([]);
    }
  }, [workspacePath]);

  useEffect(() => {
    localStorage.setItem("velox.collabPointers", showCollabPointers ? "1" : "0");
  }, [showCollabPointers]);

  useEffect(() => {
    let unlistenCollabState: (() => void) | undefined;
    let unlistenCollabFile: (() => void) | undefined;
    let unlistenCollabDoc: (() => void) | undefined;
    let unlistenCollabChat: (() => void) | undefined;
    let unlistenCollabPresence: (() => void) | undefined;
    let unlistenCollabFs: (() => void) | undefined;
    let unlistenCollabErr: (() => void) | undefined;

    void collabApi.status().then(setCollabSnapshot).catch(() => {});

    void listen<CollabSnapshot>("collab-state", (ev) => {
      const prevMode = collabStateRef.current.mode;
      const prevActive = collabStateRef.current.active;
      setCollabSnapshot(ev.payload);
      if (
        !prevActive &&
        ev.payload.active &&
        ev.payload.mode === "guest" &&
        prevMode !== "guest"
      ) {
        notify(`Общий Workspace «${ev.payload.projectName}» подключён в Проводнике!`);
      }
      if (!ev.payload.active) {
        setRemoteEditorCursors({});
        setRemoteScreenPointers({});
        setRemoteTapRipples([]);
        collabRevRef.current = {};
      }
    }).then((fn) => {
      unlistenCollabState = fn;
    });

    void listen<{
      kind: string;
      relPath?: string;
      oldRelPath?: string;
      newRelPath?: string;
    }>("collab-fs-event", (ev) => {
      const p = ev.payload;
      if (!p) return;
      if (collabStateRef.current.mode === "host") {
        setRefreshToken((t) => t + 1);
      }
      if (p.kind === "deleted" && p.relPath) {
        const delRel = p.relPath;
        setTabs((prev) =>
          prev.filter(
            (t) =>
              !(
                (t.isCollabRemote &&
                  (t.collabRelPath === delRel ||
                    t.collabRelPath?.startsWith(delRel + "/"))) ||
                (!t.isCollabRemote &&
                  (t.path.endsWith("/" + delRel) ||
                    t.path.includes("/" + delRel + "/")))
              )
          )
        );
      } else if ((p.kind === "renamed" || p.kind === "moved") && p.oldRelPath && p.newRelPath) {
        const oldR = p.oldRelPath;
        const newR = p.newRelPath;
        setTabs((prev) =>
          prev.map((t) => {
            if (t.kind !== "file") return t;
            if (t.isCollabRemote && t.collabRelPath === oldR) {
              const name = newR.split("/").pop() || newR;
              return {
                ...t,
                id: `collab:${newR}`,
                path: newR,
                collabRelPath: newR,
                title: `${name} [Collab]`,
              };
            }
            if (t.isCollabRemote && t.collabRelPath?.startsWith(oldR + "/")) {
              const updatedRel = newR + t.collabRelPath.slice(oldR.length);
              return {
                ...t,
                id: `collab:${updatedRel}`,
                path: updatedRel,
                collabRelPath: updatedRel,
              };
            }
            return t;
          })
        );
      }
    }).then((fn) => {
      unlistenCollabFs = fn;
    });

    void listen<{ relPath: string; content: string; readOnly: boolean; rev?: number }>(
      "collab-file-loaded",
      (ev) => {
        const { relPath, content, readOnly, rev } = ev.payload;
        if (typeof rev === "number" && rev > 0) {
          collabRevRef.current[relPath] = Math.max(
            collabRevRef.current[relPath] ?? 0,
            rev
          );
        }
        const tabId = `collab:${relPath}`;
        const title = relPath.split("/").pop() || relPath;
        setTabs((prev) => {
          const exists = prev.find((t) => t.id === tabId);
          if (exists) {
            return prev.map((t) =>
              t.id === tabId
                ? { ...t, content, savedContent: content, dirty: false, collabReadOnly: readOnly }
                : t
            );
          }
          return [
            ...prev,
            {
              id: tabId,
              kind: "file",
              title: `${title} [Collab]`,
              path: relPath,
              content,
              savedContent: content,
              dirty: false,
              isCollabRemote: true,
              collabRelPath: relPath,
              collabReadOnly: readOnly,
            },
          ];
        });
        setActiveTabId(tabId);
      }
    ).then((fn) => {
      unlistenCollabFile = fn;
    });

    void listen<{
      relPath: string;
      content: string;
      authorId: string;
      authorName: string;
      saved: boolean;
      rev?: number;
    }>("collab-doc-update", (ev) => {
      const { relPath, content, authorId, saved, rev } = ev.payload;
      if (typeof rev === "number" && rev > 0) {
        const prevRev = collabRevRef.current[relPath] ?? 0;
        if (rev <= prevRev) return;
        collabRevRef.current[relPath] = rev;
      }
      if (authorId === collabStateRef.current.selfId) return;
      if (
        !saved &&
        (collabDocSyncTimersRef.current[relPath] ||
          Date.now() - (collabLocalEditAtRef.current[relPath] ?? 0) < 160)
      ) {
        return;
      }
      setTabs((prev) =>
        prev.map((t) => {
          if (t.kind !== "file") return t;
          const matchesRemote = t.isCollabRemote && t.collabRelPath === relPath;
          const matchesLocal =
            !t.isCollabRemote &&
            (t.path.endsWith(`/${relPath}`) || t.path === relPath);
          if (!matchesRemote && !matchesLocal) return t;
          return {
            ...t,
            content,
            savedContent: saved ? content : t.savedContent,
            dirty: saved ? false : content !== t.savedContent,
          };
        })
      );
    }).then((fn) => {
      unlistenCollabDoc = fn;
    });

    void listen<CollabPresenceEvent>("collab-presence", (ev) => {
      const p = ev.payload;
      if (!p || p.senderId === collabStateRef.current.selfId) return;
      const now = Date.now();
      if (p.kind === "editor_cursor" && p.relPath && p.line && p.col) {
        setRemoteEditorCursors((prev) => ({
          ...prev,
          [p.senderId]: {
            senderId: p.senderId,
            senderName: p.senderName,
            senderColor: p.senderColor,
            relPath: p.relPath!,
            line: p.line!,
            col: p.col!,
            selEndLine: p.selEndLine,
            selEndCol: p.selEndCol,
            updatedAt: now,
          },
        }));
      } else if (
        (p.kind === "pointer_move" ||
          p.kind === "pointer_click" ||
          p.kind === "pointer_tap") &&
        typeof p.x === "number" &&
        typeof p.y === "number"
      ) {
        const clampedX = Math.min(1, Math.max(0, p.x));
        const clampedY = Math.min(1, Math.max(0, p.y));
        const pt =
          p.pointerType || (p.kind === "pointer_tap" ? "touch" : "mouse");
        setRemoteScreenPointers((prev) => ({
          ...prev,
          [p.senderId]: {
            senderId: p.senderId,
            senderName: p.senderName,
            senderColor: p.senderColor,
            x: clampedX,
            y: clampedY,
            pointerType: pt,
            updatedAt: now,
          },
        }));
        if (p.kind === "pointer_click" || p.kind === "pointer_tap") {
          const rippleId = `${p.senderId}-${now}-${Math.random()
            .toString(36)
            .slice(2, 6)}`;
          setRemoteTapRipples((prev) => [
            ...prev.slice(-14),
            {
              id: rippleId,
              senderId: p.senderId,
              senderName: p.senderName,
              senderColor: p.senderColor,
              x: clampedX,
              y: clampedY,
              pointerType: pt,
              createdAt: now,
            },
          ]);
        }
      }
    }).then((fn) => {
      unlistenCollabPresence = fn;
    });

    void listen<CollabChatMessage>("collab-chat-message", (ev) => {
      const msg = ev.payload;
      const selfName = collabStateRef.current.selfName.toLowerCase();
      if (msg.senderId !== collabStateRef.current.selfId) {
        setUnreadCollabChat((c) => c + 1);
        if (
          selfName &&
          msg.mentions.some((m) => m.toLowerCase() === selfName)
        ) {
          notify(`@${msg.senderName} упомянул вас в чате: ${msg.text}`);
        }
      }
    }).then((fn) => {
      unlistenCollabChat = fn;
    });

    void listen<{ message?: string }>("collab-error", (ev) => {
      if (ev.payload?.message) notify(ev.payload.message);
    }).then((fn) => {
      unlistenCollabErr = fn;
    });

    return () => {
      unlistenCollabState?.();
      unlistenCollabFile?.();
      unlistenCollabDoc?.();
      unlistenCollabChat?.();
      unlistenCollabPresence?.();
      unlistenCollabFs?.();
      unlistenCollabErr?.();
    };
  }, [notify]);

  useEffect(() => {
    if (!collabSnapshot.active) return;
    const timer = window.setInterval(() => {
      const now = Date.now();
      const validIds = new Set(
        collabStateRef.current.participants.map((m) => m.id)
      );
      setRemoteTapRipples((prev) =>
        prev.filter((r) => now - r.createdAt < 950)
      );
      setRemoteScreenPointers((prev) => {
        let changed = false;
        const next: Record<string, RemoteScreenPointer> = {};
        for (const [id, ptr] of Object.entries(prev)) {
          if (now - ptr.updatedAt < 5000 && validIds.has(id)) {
            next[id] = ptr;
          } else {
            changed = true;
          }
        }
        return changed ? next : prev;
      });
      setRemoteEditorCursors((prev) => {
        let changed = false;
        const next: Record<string, RemoteEditorCursor> = {};
        for (const [id, cur] of Object.entries(prev)) {
          if (validIds.has(id)) {
            next[id] = cur;
          } else {
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    }, 550);
    return () => window.clearInterval(timer);
  }, [collabSnapshot.active]);

  useEffect(() => {
    if (!collabSnapshot.active || !showCollabPointers) return;

    const emitPointer = (
      kind: "pointer_move" | "pointer_click" | "pointer_tap",
      clientX: number,
      clientY: number,
      pointerType: string
    ) => {
      const w = window.innerWidth || 1;
      const h = window.innerHeight || 1;
      const x = Math.min(1, Math.max(0, clientX / w));
      const y = Math.min(1, Math.max(0, clientY / h));
      void collabApi
        .sendPresence({
          kind,
          x,
          y,
          pointerType,
        })
        .catch(() => {});
    };

    const onPointerMove = (e: PointerEvent) => {
      const now = Date.now();
      if (now - lastPointerMoveEmitRef.current < 35) return;
      lastPointerMoveEmitRef.current = now;
      emitPointer("pointer_move", e.clientX, e.clientY, e.pointerType || "mouse");
    };

    const onPointerDown = (e: PointerEvent) => {
      const pt = e.pointerType || "mouse";
      const kind = pt === "touch" || pt === "pen" ? "pointer_tap" : "pointer_click";
      emitPointer(kind, e.clientX, e.clientY, pt);
    };

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("pointerdown", onPointerDown, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerdown", onPointerDown);
    };
  }, [collabSnapshot.active, showCollabPointers]);

  useEffect(() => {
    let unlistenOut: (() => void) | undefined;
    let unlistenExit: (() => void) | undefined;
    void listen<{ runId: string; stream: string; line: string }>(
      "java-run-output",
      (ev) => {
        if (ev.payload.runId !== activeRunIdRef.current) return;
        const entry: JavaRunLogLine = {
          stream: (ev.payload.stream as JavaRunLogLine["stream"]) || "stdout",
          line: ev.payload.line,
        };
        if (activeRunStreamKindRef.current === "build") {
          setBuildLogs((prev) => [...prev.slice(-800), entry]);
        } else {
          setRunLogs((prev) => [...prev.slice(-800), entry]);
        }
      }
    ).then((fn) => {
      unlistenOut = fn;
    });

    void listen<{ runId: string; exitCode: number; success: boolean }>(
      "java-run-exit",
      (ev) => {
        if (ev.payload.runId !== activeRunIdRef.current) return;
        setJavaRunning(false);
        const exitEntry: JavaRunLogLine = {
          stream: ev.payload.success ? "system" : "stderr",
          line: `Process finished with exit code ${ev.payload.exitCode}`,
        };
        if (activeRunStreamKindRef.current === "build") {
          setBuildLogs((prev) => [...prev, exitEntry]);
        } else {
          setRunLogs((prev) => [...prev, exitEntry]);
        }
      }
    ).then((fn) => {
      unlistenExit = fn;
    });

    return () => {
      unlistenOut?.();
      unlistenExit?.();
    };
  }, []);

  useEffect(() => {
    let unlistenPyOut: (() => void) | null = null;
    let unlistenPyExit: (() => void) | null = null;

    void listen<{ runId: string; stream: string; line: string }>(
      "python-run-output",
      (ev) => {
        if (ev.payload.runId !== activeRunIdRef.current) return;
        const entry: JavaRunLogLine = {
          stream: (ev.payload.stream as JavaRunLogLine["stream"]) || "stdout",
          line: ev.payload.line,
        };
        if (activeRunStreamKindRef.current === "build") {
          setBuildLogs((prev) => [...prev.slice(-800), entry]);
        } else {
          setRunLogs((prev) => [...prev.slice(-800), entry]);
        }
      }
    ).then((fn) => {
      unlistenPyOut = fn;
    });

    void listen<{ runId: string; exitCode: number; success: boolean }>(
      "python-run-exit",
      (ev) => {
        if (ev.payload.runId !== activeRunIdRef.current) return;
        setJavaRunning(false);
        const exitEntry: JavaRunLogLine = {
          stream: ev.payload.success ? "system" : "stderr",
          line: `Python process finished with exit code ${ev.payload.exitCode}`,
        };
        if (activeRunStreamKindRef.current === "build") {
          setBuildLogs((prev) => [...prev, exitEntry]);
        } else {
          setRunLogs((prev) => [...prev, exitEntry]);
        }
      }
    ).then((fn) => {
      unlistenPyExit = fn;
    });

    return () => {
      unlistenPyOut?.();
      unlistenPyExit?.();
    };
  }, []);

  const refreshPythonProject = useCallback(async () => {
    try {
      const info = await pythonApi.inspectProject(workspacePath, settings.pythonPath);
      setPythonInfo(info);
    } catch {
      setPythonInfo(null);
    }
  }, [workspacePath, settings.pythonPath]);

  useEffect(() => {
    void refreshPythonProject();
  }, [refreshPythonProject, refreshToken]);

  const refreshAndroidProject = useCallback(async () => {
    try {
      const info = await androidApi.inspectProject(
        workspacePath,
        settings.androidSdkPath
      );
      setAndroidInfo(info);
    } catch {
      setAndroidInfo(null);
    }
  }, [workspacePath, settings.androidSdkPath]);

  useEffect(() => {
    void refreshAndroidProject();
  }, [refreshAndroidProject, refreshToken]);

  useEffect(() => {
    let unlistenAndroidOut: (() => void) | null = null;
    let unlistenAndroidExit: (() => void) | null = null;
    let unlistenLogcat: (() => void) | null = null;

    void listen<{ runId: string; stream: string; line: string }>(
      "android-run-output",
      (ev) => {
        if (ev.payload.runId !== activeRunIdRef.current) return;
        const entry: JavaRunLogLine = {
          stream: (ev.payload.stream as JavaRunLogLine["stream"]) || "stdout",
          line: ev.payload.line,
        };
        if (activeRunStreamKindRef.current === "build") {
          setBuildLogs((prev) => [...prev.slice(-800), entry]);
        } else {
          setRunLogs((prev) => [...prev.slice(-800), entry]);
        }
      }
    ).then((fn) => {
      unlistenAndroidOut = fn;
    });

    void listen<{ runId: string; exitCode: number; success: boolean }>(
      "android-run-exit",
      (ev) => {
        if (ev.payload.runId === logcatRunIdRef.current) {
          setLogcatRunning(false);
          logcatRunIdRef.current = null;
          return;
        }
        if (ev.payload.runId !== activeRunIdRef.current) return;
        setJavaRunning(false);
        const exitEntry: JavaRunLogLine = {
          stream: ev.payload.success ? "system" : "stderr",
          line: `Android task finished with exit code ${ev.payload.exitCode}`,
        };
        if (activeRunStreamKindRef.current === "build") {
          setBuildLogs((prev) => [...prev, exitEntry]);
        } else {
          setRunLogs((prev) => [...prev, exitEntry]);
        }
      }
    ).then((fn) => {
      unlistenAndroidExit = fn;
    });

    void listen<AndroidLogcatEntry & { runId: string }>(
      "android-logcat-line",
      (ev) => {
        if (ev.payload.runId !== logcatRunIdRef.current) return;
        setLogcatLogs((prev) => [...prev.slice(-900), ev.payload]);
      }
    ).then((fn) => {
      unlistenLogcat = fn;
    });

    return () => {
      unlistenAndroidOut?.();
      unlistenAndroidExit?.();
      unlistenLogcat?.();
    };
  }, []);

  const refreshJavaProject = useCallback(async () => {
    try {
      const info = await javaApi.inspectProject(workspacePath, settings.javaHome);
      setJavaInfo(info);
    } catch {
      setJavaInfo(null);
    }
  }, [workspacePath, settings.javaHome]);

  useEffect(() => {
    void refreshJavaProject();
  }, [refreshJavaProject, refreshToken]);

  const handleWorkspaceChanged = useCallback(() => {
    setRefreshToken((t) => t + 1);
    void refreshGit();
    void refreshWorkspaceIndex();
    void refreshJavaProject();
    void refreshPythonProject();
    void refreshAndroidProject();
    if (collabStateRef.current.active && collabStateRef.current.mode === "host") {
      void collabApi.refreshWorkspace().catch(() => {});
    }
  }, [
    refreshGit,
    refreshWorkspaceIndex,
    refreshJavaProject,
    refreshPythonProject,
    refreshAndroidProject,
  ]);

  const handleAiModifiedFile = useCallback(
    async (modifiedPath: string) => {
      const normalized = modifiedPath.replace(/\\/g, "/");
      handleWorkspaceChanged();
      const openTab = tabs.find(
        (t) => t.kind === "file" && t.path === normalized
      );
      if (openTab) {
        try {
          const fresh = await fsApi.readFile(normalized);
          setTabs((prev) =>
            prev.map((t) =>
              t.id === openTab.id
                ? { ...t, content: fresh, savedContent: fresh, dirty: false }
                : t
            )
          );
        } catch {
          // Ignore
        }
      }
    },
    [tabs, handleWorkspaceChanged]
  );

  useEffect(() => {
    if (workspacePath) {
      localStorage.setItem("velox.lastWorkspace", workspacePath);
    }
    void refreshGit();
    void refreshWorkspaceIndex();
  }, [workspacePath, refreshGit, refreshWorkspaceIndex]);

  // Experimental (PC Only): Auto-switch IDE mode based on detected workspace project type
  useEffect(() => {
    if (isMobileLayout || isAndroidNative) return;
    if (!workspacePath) return;
    if (!settings.experimental?.enabled || !settings.experimental?.autoSwitchMode) return;
    if (autoSwitchedForWsRef.current === workspacePath) return;
    autoSwitchedForWsRef.current = workspacePath;

    let cancelled = false;
    void experimentalApi
      .detectWorkspaceMode(workspacePath)
      .then((detected) => {
        if (cancelled) return;
        const targetMode = detected.mode;
        if (
          (targetMode === "idea" ||
            targetMode === "pycharm" ||
            targetMode === "android" ||
            targetMode === "standard") &&
          targetMode !== settings.ideMode
        ) {
          updateSettings({ ...settings, ideMode: targetMode });
          const modeTitle =
            targetMode === "idea"
              ? "IDEA Java"
              : targetMode === "pycharm"
              ? "PyCharm"
              : targetMode === "android"
              ? "Android Studio"
              : settings.language === "ru"
              ? "Обычный"
              : "Standard";
          const reason =
            settings.language === "ru" ? detected.reasonRu : detected.reasonEn;
          notify(`🧪 Авто-режим: ${modeTitle} — ${reason}`);
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [
    workspacePath,
    isMobileLayout,
    isAndroidNative,
    settings,
    updateSettings,
    notify,
  ]);

  const openSystemFolderPicker = useCallback(async () => {
    try {
      const chosen = await pickWorkspaceFolder();
      if (chosen) {
        setWorkspacePath(chosen);
        setTabs((prev) => prev.filter((t) => t.kind === "settings"));
        setActiveTabId(null);
        setDiagnosticsByFile({});
        setSidebarOpen(!isMobileLayout);
        setSidebarView("explorer");
        setRefreshToken((t) => t + 1);
      }
    } catch (err) {
      notify(String(err));
    }
  }, [notify, isMobileLayout]);

  const handleOpenFolder = useCallback(async () => {
    if (isAndroidNative || isWebClient) {
      setMobileProjectsOpen(true);
      return;
    }
    await openSystemFolderPicker();
  }, [isAndroidNative, isWebClient, openSystemFolderPicker]);

  const openSettingsTab = useCallback(() => {
    const id = "settings:main";
    setTabs((prev) => {
      if (prev.some((t) => t.id === id)) return prev;
      return [
        ...prev,
        {
          id,
          kind: "settings",
          title: "Settings",
          path: "velox://settings",
          content: "",
          savedContent: "",
          dirty: false,
        },
      ];
    });
    setActiveTabId(id);
    if (isMobileLayout && !isTabletLandscape) {
      setSidebarOpen(false);
      setMobileMoreOpen(false);
    }
  }, [isMobileLayout, isTabletLandscape]);

  const openGuidesTab = useCallback(() => {
    const id = "guides:main";
    setTabs((prev) => {
      if (prev.some((t) => t.id === id)) return prev;
      return [
        ...prev,
        {
          id,
          kind: "guides",
          title: "IDE Guides",
          path: "velox://guides",
          content: "",
          savedContent: "",
          dirty: false,
        },
      ];
    });
    setActiveTabId(id);
    if (isMobileLayout && !isTabletLandscape) {
      setSidebarOpen(false);
      setMobileMoreOpen(false);
    }
  }, [isMobileLayout, isTabletLandscape]);

  const openBrowserTab = useCallback((initialUrl?: string, snapshotHtml?: string) => {
    setBrowserSnapshotHtml(snapshotHtml);
    const id = "browser:main";
    setTabs((prev) => {
      const exists = prev.find((t) => t.id === id);
      if (exists) {
        return prev.map((t) =>
          t.id === id
            ? { ...t, browserUrl: initialUrl || t.browserUrl || "http://localhost:5173" }
            : t
        );
      }
      return [
        ...prev,
        {
          id,
          kind: "browser",
          title: "Browser",
          path: initialUrl || "velox://browser",
          content: "",
          savedContent: "",
          dirty: false,
          browserUrl: initialUrl || "http://localhost:5173",
        },
      ];
    });
    setActiveTabId(id);
    if (isMobileLayout && !isTabletLandscape) {
      setSidebarOpen(false);
      setMobileMoreOpen(false);
    }
  }, [isMobileLayout, isTabletLandscape]);

  const openFileTabRef = useRef<
    (filePath: string, jumpLine?: number, jumpCol?: number) => Promise<void>
  >(async () => {});
  const workspacePathRef = useRef<string | null>(workspacePath);
  workspacePathRef.current = workspacePath;
  const activeTabRef = useRef<EditorTab | null>(null);

  const refreshExtensions = useCallback(
    async (forceReload = false) => {
      try {
        const list = await extensionsApi.list();
        setInstalledExtensions(list);
        await extensionRuntime.reconcile(list, forceReload);
      } catch {
        // Ignore if not available in pure browser mock
      }
    },
    []
  );

  useEffect(() => {
    extensionRuntime.setBridge({
      getWorkspacePath: () => workspacePathRef.current,
      getActiveFile: () => {
        const t = activeTabRef.current;
        if (!t || t.kind !== "file") return null;
        return { path: t.path, content: t.content };
      },
      insertEditorText: (text: string) => {
        window.dispatchEvent(
          new CustomEvent("velox-editor-insert", {
            detail: { kind: "text", value: text },
          })
        );
      },
      replaceEditorContent: (newContent: string) => {
        const t = activeTabRef.current;
        if (!t || t.kind !== "file") return;
        setTabs((prev) =>
          prev.map((tab) =>
            tab.id === t.id
              ? {
                  ...tab,
                  content: newContent,
                  dirty: newContent !== tab.savedContent,
                }
              : tab
          )
        );
      },
      readFile: (p: string) => fsApi.readFile(p),
      writeFile: async (p: string, content: string) => {
        await fsApi.writeFile(p, content);
        handleWorkspaceChanged();
      },
      findFiles: async (query: string) => {
        const root = workspacePathRef.current;
        if (!root) return [];
        const list = await fsApi.listWorkspaceFiles(root, 400);
        const q = query.trim().toLowerCase();
        return list
          .filter(
            (f) => !q || f.relativePath.toLowerCase().includes(q)
          )
          .map((f) => f.path);
      },
      notify,
      onRegistryUpdated: (cmds, items) => {
        setExtCommands(cmds);
        setExtStatusItems(items);
      },
    });
    void refreshExtensions();
  }, [notify, refreshExtensions, handleWorkspaceChanged]);

  const changeZoom = useCallback(
    (deltaOrReset: number | "reset") => {
      const next =
        deltaOrReset === "reset"
          ? 1.0
          : Math.min(
              2.5,
              Math.max(0.5, Math.round((zoomScaleRef.current + deltaOrReset) * 10) / 10)
            );
      zoomScaleRef.current = next;
      localStorage.setItem("velox.zoomScale", String(next));
      void webviewSetZoom(next);
      notify(
        settings.language === "ru"
          ? `Масштаб IDE: ${Math.round(next * 100)}%`
          : `IDE Zoom: ${Math.round(next * 100)}%`
      );
    },
    [notify, settings.language]
  );

  const openFileTab = useCallback(
    async (filePath: string, jumpLine?: number, jumpCol?: number) => {
      const normalized = filePath.replace(/\\/g, "/");
      const existing = tabs.find(
        (t) => t.kind === "file" && t.path === normalized
      );
      if (existing) {
        setActiveTabId(existing.id);
        if (jumpLine) {
          setTabs((prev) =>
            prev.map((t) =>
              t.id === existing.id ? { ...t, jumpLine, jumpCol } : t
            )
          );
        }
        if (isMobileLayout && !isTabletLandscape) {
          setSidebarOpen(false);
        }
        return;
      }

      try {
        const content = await fsApi.readFile(normalized);
        const title = normalized.split("/").pop() || normalized;
        const newTab: EditorTab = {
          id: `file:${normalized}`,
          kind: "file",
          title,
          path: normalized,
          content,
          savedContent: content,
          dirty: false,
          jumpLine,
          jumpCol,
        };
        setTabs((prev) => [...prev, newTab]);
        setActiveTabId(newTab.id);
        if (isMobileLayout && !isTabletLandscape) {
          setSidebarOpen(false);
        }
      } catch (err) {
        notify(String(err));
      }
    },
    [tabs, notify, isMobileLayout, isTabletLandscape]
  );
  openFileTabRef.current = openFileTab;

  const previewFileTab = useCallback(
    async (filePath: string) => {
      const normalized = filePath.replace(/\\/g, "/");
      const existing = tabs.find(
        (t) => t.kind === "file" && t.path === normalized
      );
      if (existing) {
        setTabs((prev) =>
          prev.map((t) =>
            t.id === existing.id ? { ...t, htmlViewMode: "preview" } : t
          )
        );
        setActiveTabId(existing.id);
        return;
      }
      try {
        const content = await fsApi.readFile(normalized);
        const title = normalized.split("/").pop() || normalized;
        const newTab: EditorTab = {
          id: `file:${normalized}`,
          kind: "file",
          title,
          path: normalized,
          content,
          savedContent: content,
          dirty: false,
          htmlViewMode: "preview",
        };
        setTabs((prev) => [...prev, newTab]);
        setActiveTabId(newTab.id);
      } catch (err) {
        notify(String(err));
      }
    },
    [tabs, notify]
  );

  useEffect(() => {
    if (!isTauriRuntime() || isVeloxWebClient() || isAndroidNative) return;
    const preventNativeDrop = (e: DragEvent) => {
      e.preventDefault();
    };
    window.addEventListener("dragover", preventNativeDrop);
    window.addEventListener("drop", preventNativeDrop);

    let unlistenDrop: (() => void) | undefined;
    void getCurrentWindow()
      .onDragDropEvent((event) => {
        if (event.payload.type === "enter" || event.payload.type === "over") {
          setExternalDragHover(true);
        } else if (event.payload.type === "leave") {
          setExternalDragHover(false);
        } else if (event.payload.type === "drop") {
          setExternalDragHover(false);
          const paths = event.payload.paths ?? [];
          for (const raw of paths) {
            const clean = raw.replace(/\\/g, "/");
            if (!clean) continue;
            void openFileTabRef.current(clean);
          }
        }
      })
      .then((fn) => {
        unlistenDrop = fn;
      })
      .catch(() => {});

    return () => {
      window.removeEventListener("dragover", preventNativeDrop);
      window.removeEventListener("drop", preventNativeDrop);
      unlistenDrop?.();
    };
  }, [isAndroidNative]);

  const openTaggedCollabFile = useCallback(
    async (relPath: string) => {
      const cleanRel = relPath.replace(/\\/g, "/").replace(/^\/+/, "");
      if (collabSnapshot.mode === "guest") {
        try {
          await collabApi.requestFile(cleanRel);
        } catch (err) {
          notify(String(err));
        }
        return;
      }
      if (!workspacePath) {
        notify("Open a project folder first.");
        return;
      }
      const exact = workspaceFiles.find(
        (f) => f.relativePath === cleanRel || f.path.endsWith(`/${cleanRel}`)
      );
      await openFileTab(exact ? exact.path : `${workspacePath}/${cleanRel}`);
    },
    [collabSnapshot.mode, workspacePath, workspaceFiles, openFileTab, notify]
  );

  const openDiffTab = useCallback(
    async (relPath: string, staged: boolean) => {
      if (!workspacePath) return;
      try {
        const res = await gitApi.diff(workspacePath, relPath, staged);
        const id = `diff:${staged ? "staged" : "unstaged"}:${relPath}`;
        const fileName = relPath.split("/").pop() || relPath;
        const title = `${fileName} (${staged ? "Staged" : "Diff"})`;

        setTabs((prev) => {
          const exists = prev.find((t) => t.id === id);
          if (exists) {
            return prev.map((t) =>
              t.id === id ? { ...t, content: res.diff, savedContent: res.diff } : t
            );
          }
          return [
            ...prev,
            {
              id,
              kind: "diff",
              title,
              path: relPath,
              content: res.diff,
              savedContent: res.diff,
              dirty: false,
              diffStaged: staged,
            },
          ];
        });
        setActiveTabId(id);
      } catch (err) {
        notify(String(err));
      }
    },
    [workspacePath, notify]
  );

  const activeTab = tabs.find((t) => t.id === activeTabId) ?? null;
  activeTabRef.current = activeTab;

  useEffect(() => {
    if (!activeTab || activeTab.kind !== "file") {
      extensionRuntime.notifyActiveEditorChange(null);
    } else {
      extensionRuntime.notifyActiveEditorChange({
        path: activeTab.path,
        content: activeTab.content,
      });
    }
  }, [activeTab?.id, activeTab?.path]);

  // Desktop PC: Sync Discord Rich Presence with build version, workspace folder & session timer
  useEffect(() => {
    if (isMobileLayout || isAndroidNative) return;
    const cfg = settings.discordRpc;
    const verLabel = currentVersion ? `v${currentVersion}` : "v0.7.6";
    const modeLabel =
      settings.ideMode === "idea"
        ? "IDEA Java"
        : settings.ideMode === "pycharm"
        ? "PyCharm"
        : settings.ideMode === "android"
        ? "Android Studio"
        : "Standard";

    const detailsParts = ["Velox IDE"];
    if (cfg?.showBuildVersion !== false) detailsParts.push(verLabel);
    if (cfg?.showIdeMode !== false) detailsParts.push(`(${modeLabel})`);
    const details = detailsParts.join(" ");

    const wsName = workspacePath
      ? workspacePath.split("/").filter(Boolean).pop() || workspacePath
      : null;
    let stateText =
      cfg?.showWorkspace !== false
        ? wsName
          ? `Workspace: ${wsName}`
          : settings.language === "ru"
          ? "Нет открытой папки"
          : "No folder open"
        : "Velox IDE";

    if (cfg?.showActiveFile && activeTab?.kind === "file") {
      stateText = `${stateText} · ${activeTab.title}`;
    }

    void discordRpcApi
      .update({
        enabled: cfg?.enabled ?? true,
        clientId: cfg?.clientId ?? "",
        details,
        stateText,
        largeImage: cfg?.largeImageKey ?? "velox_logo",
        largeText: `Velox IDE ${verLabel}`,
        showElapsed: cfg?.showElapsedTime ?? true,
      })
      .then(setDiscordStatus)
      .catch(() => {});
  }, [
    isMobileLayout,
    isAndroidNative,
    settings.discordRpc,
    settings.ideMode,
    settings.language,
    workspacePath,
    currentVersion,
    activeTab?.kind,
    activeTab?.title,
  ]);

  useEffect(() => {
    if (
      isMobileLayout ||
      isAndroidNative ||
      !isTauriRuntime() ||
      settings.discordRpc?.enabled === false
    ) {
      return;
    }
    const t = window.setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      void discordRpcApi.status().then(setDiscordStatus).catch(() => {});
    }, 6000);
    return () => window.clearInterval(t);
  }, [isMobileLayout, isAndroidNative, settings.discordRpc?.enabled]);

  const getCollabRelPath = useCallback(
    (tab: EditorTab) => {
      if (tab.collabRelPath) return tab.collabRelPath;
      if (workspacePath) {
        const prefix = `${workspacePath.replace(/\\/g, "/").replace(/\/$/, "")}/`;
        const norm = tab.path.replace(/\\/g, "/");
        if (norm.startsWith(prefix)) return norm.slice(prefix.length);
      }
      return tab.title;
    },
    [workspacePath]
  );

  const scheduleCollabDocSync = useCallback((relPath: string, content: string) => {
    collabLocalEditAtRef.current[relPath] = Date.now();
    const prevTimer = collabDocSyncTimersRef.current[relPath];
    if (prevTimer) {
      window.clearTimeout(prevTimer);
    }
    collabDocSyncTimersRef.current[relPath] = window.setTimeout(() => {
      delete collabDocSyncTimersRef.current[relPath];
      void collabApi.sendDocUpdate(relPath, content, false).catch(() => {});
    }, 75);
  }, []);

  const handleEditorCursorChange = useCallback(
    (line: number, col: number, selEndLine?: number, selEndCol?: number) => {
      setCursorPos({ line, col });
      if (!collabStateRef.current.active || !activeTab || activeTab.kind !== "file") {
        return;
      }
      const now = Date.now();
      if (now - lastCursorEmitRef.current < 45) return;
      lastCursorEmitRef.current = now;
      const relPath = getCollabRelPath(activeTab);
      void collabApi
        .sendPresence({
          kind: "editor_cursor",
          relPath,
          line,
          col,
          selEndLine,
          selEndCol,
        })
        .catch(() => {});
    },
    [activeTab, getCollabRelPath]
  );

  const activeRemoteEditorCursors = useMemo(() => {
    if (
      !collabSnapshot.active ||
      !showCollabPointers ||
      !activeTab ||
      activeTab.kind !== "file"
    ) {
      return [];
    }
    const rel = getCollabRelPath(activeTab);
    return Object.values(remoteEditorCursors).filter((c) => c.relPath === rel);
  }, [
    collabSnapshot.active,
    showCollabPointers,
    activeTab,
    getCollabRelPath,
    remoteEditorCursors,
  ]);

  const activeIsJava = Boolean(
    activeTab?.kind === "file" && activeTab.path.toLowerCase().endsWith(".java")
  );
  const activeIsPython = Boolean(
    activeTab?.kind === "file" && activeTab.path.toLowerCase().endsWith(".py")
  );
  const activeIsAndroidCode = Boolean(
    activeTab?.kind === "file" &&
      /\.(kt|kts|java|xml)$/i.test(activeTab.path)
  );
  const activeIsAndroidDesignable = Boolean(
    activeTab?.kind === "file" &&
      ((activeTab.path.toLowerCase().endsWith(".xml") &&
        (activeTab.path.includes("/res/layout") ||
          activeTab.content.includes("http://schemas.android.com/apk/res/android"))) ||
        (activeTab.path.toLowerCase().endsWith(".kt") &&
          (activeTab.content.includes("@Composable") ||
            activeTab.content.includes("@Preview"))))
  );

  const androidRunConfigs = useMemo<AndroidRunConfig[]>(() => {
    const list: AndroidRunConfig[] = [
      { id: "install_run", label: "app (Install & Launch)", kind: "install_run", target: "" },
      { id: "build_debug", label: "Gradle: assembleDebug", kind: "build_debug", target: "assembleDebug" },
      { id: "unit_test", label: "Tests: testDebugUnitTest", kind: "unit_test", target: "testDebugUnitTest" },
      { id: "connected_test", label: "Instrumented: connectedAndroidTest", kind: "connected_test", target: "connectedDebugAndroidTest" },
      { id: "lint", label: "Android Lint (lintDebug)", kind: "lint", target: "lintDebug" },
      { id: "build_release", label: "Release: assembleRelease", kind: "build_release", target: "assembleRelease" },
    ];
    return list;
  }, []);

  const pythonRunConfigs = useMemo<PythonRunConfig[]>(() => {
    const list: PythonRunConfig[] = [];
    if (pythonInfo) {
      for (const ep of pythonInfo.entryPoints) {
        list.push({
          id: `pyfile:${ep.filePath}`,
          label: `Run ${ep.name}`,
          kind: "file",
          target: ep.filePath,
        });
      }
      if (pythonInfo.testFiles.length > 0 || pythonInfo.pytestAvailable) {
        list.push({
          id: "pytest:all",
          label: "pytest (All Tests)",
          kind: "pytestAll",
          target: "",
        });
      }
      for (const tf of pythonInfo.testFiles) {
        list.push({
          id: `pytest:${tf.filePath}`,
          label: `Test ${tf.name}`,
          kind: "test",
          target: tf.filePath,
        });
      }
    }
    if (activeTab?.kind === "file" && activeTab.path.toLowerCase().endsWith(".py")) {
      list.push({
        id: `pycur:${activeTab.path}`,
        label: `Current File: ${activeTab.title}`,
        kind: "currentFile",
        target: activeTab.path,
      });
    }
    return list;
  }, [pythonInfo, activeTab?.id, activeTab?.kind, activeTab?.path, activeTab?.title]);

  useEffect(() => {
    if (pythonRunConfigs.length === 0) {
      if (selectedPyConfigId) setSelectedPyConfigId("");
      return;
    }
    if (!pythonRunConfigs.some((c) => c.id === selectedPyConfigId)) {
      setSelectedPyConfigId(pythonRunConfigs[0].id);
    }
  }, [pythonRunConfigs, selectedPyConfigId]);

  const runConfigs = useMemo<JavaRunConfig[]>(() => {
    const list: JavaRunConfig[] = [];
    if (javaInfo) {
      for (const mc of javaInfo.mainClasses) {
        list.push({
          id: `main:${mc.className}`,
          label: `Run ${mc.simpleName} (${mc.className})`,
          kind: "main",
          target: mc.className,
        });
      }
      for (const tc of javaInfo.testClasses) {
        list.push({
          id: `test:${tc.className}`,
          label: `Test ${tc.simpleName}`,
          kind: "test",
          target: tc.className,
        });
      }
      if (javaInfo.buildSystem === "maven") {
        list.push({
          id: "maven:test",
          label: "Maven: mvn test",
          kind: "maven",
          target: "test",
        });
      } else if (javaInfo.buildSystem === "gradle") {
        list.push({
          id: "gradle:run",
          label: "Gradle: gradle run",
          kind: "gradle",
          target: "run",
        });
      }
    }
    if (activeTab?.kind === "file" && activeTab.path.toLowerCase().endsWith(".java")) {
      list.push({
        id: `file:${activeTab.path}`,
        label: `Current File: ${activeTab.title}`,
        kind: "currentFile",
        target: activeTab.path,
      });
    }
    return list;
  }, [javaInfo, activeTab?.id, activeTab?.kind, activeTab?.path, activeTab?.title]);

  useEffect(() => {
    if (runConfigs.length === 0) {
      if (selectedRunConfigId) setSelectedRunConfigId("");
      return;
    }
    if (!runConfigs.some((c) => c.id === selectedRunConfigId)) {
      setSelectedRunConfigId(runConfigs[0].id);
    }
  }, [runConfigs, selectedRunConfigId]);

  const toggleIdeMode = useCallback(
    (explicit?: IdeMode) => {
      const next: IdeMode =
        explicit ??
        (settings.ideMode === "standard"
          ? "idea"
          : settings.ideMode === "idea"
          ? "pycharm"
          : settings.ideMode === "pycharm"
          ? "android"
          : "standard");
      updateSettings({ ...settings, ideMode: next });
      if (
        (next !== "idea" && sidebarView === "maven") ||
        (next !== "pycharm" && sidebarView === "python") ||
        (next !== "android" && sidebarView === "android")
      ) {
        setSidebarView(
          next === "idea"
            ? "maven"
            : next === "pycharm"
            ? "python"
            : next === "android"
            ? "android"
            : "explorer"
        );
      }
      if (
        next === "standard" &&
        (bottomPanelMode === "run" ||
          bottomPanelMode === "build" ||
          bottomPanelMode === "logcat")
      ) {
        setBottomPanelMode("terminal");
      }
      notify(
        next === "idea"
          ? "Switched to IntelliJ IDEA Java Mode"
          : next === "pycharm"
          ? "Switched to PyCharm Python Mode"
          : next === "android"
          ? "Switched to Android Studio Mode"
          : "Switched to Standard IDE Mode"
      );
    },
    [settings, updateSettings, sidebarView, bottomPanelMode, notify]
  );

  const launchPythonAction = useCallback(
    async (
      streamKind: "run" | "build",
      actionKind:
        | "run_file"
        | "run_module"
        | "test"
        | "create_venv"
        | "pip_install"
        | "pip_install_requirements"
        | "pip_uninstall"
        | "pip_freeze"
        | "lint_ruff"
        | "format_black",
      target?: string | null
    ) => {
      if (!workspacePath) {
        notify("Open a Python project folder first.");
        return;
      }
      if (activeTab?.dirty && activeTab.kind === "file") {
        await saveTab(activeTab.id);
      }
      const rid = `py-${Date.now()}`;
      activeRunIdRef.current = rid;
      activeRunStreamKindRef.current = streamKind;
      setJavaRunning(true);
      if (streamKind === "build") {
        setBuildLogs([]);
        setBottomPanelMode("build");
      } else {
        setRunLogs([]);
        setBottomPanelMode("run");
      }
      setBottomPanelOpen(true);
      try {
        await pythonApi.runAction({
          runId: rid,
          workspacePath,
          actionKind,
          target: target ?? null,
          pythonPathOverride: settings.pythonPath || null,
        });
        if (
          actionKind === "create_venv" ||
          actionKind === "pip_install" ||
          actionKind === "pip_install_requirements" ||
          actionKind === "pip_uninstall"
        ) {
          setTimeout(() => void refreshPythonProject(), 1800);
        }
      } catch (err) {
        setJavaRunning(false);
        const msg = String(err);
        if (streamKind === "build") {
          setBuildLogs((prev) => [...prev, { stream: "stderr", line: msg }]);
        } else {
          setRunLogs((prev) => [...prev, { stream: "stderr", line: msg }]);
        }
        notify(msg);
      }
    },
    [workspacePath, activeTab, settings.pythonPath, notify, refreshPythonProject]
  );

  const handleStopPythonOrJava = useCallback(async () => {
    if (!activeRunIdRef.current) return;
    if (activeRunIdRef.current.startsWith("py-")) {
      await pythonApi.stopRun(activeRunIdRef.current).catch(() => {});
    } else if (activeRunIdRef.current.startsWith("as-")) {
      await androidApi.stopRun(activeRunIdRef.current).catch(() => {});
    } else {
      await javaApi.stopRun(activeRunIdRef.current).catch(() => {});
    }
    setJavaRunning(false);
    notify("Process stopped.");
  }, [notify]);

  const launchAndroidAction = useCallback(
    async (
      streamKind: "run" | "build",
      actionKind:
        | "install_run"
        | "build_debug"
        | "build_release"
        | "unit_test"
        | "connected_test"
        | "lint"
        | "clean"
        | "gradle_sync"
        | "gradle_task"
        | "adb_screenshot"
        | "adb_install_apk"
        | "adb_uninstall"
        | "adb_reverse"
        | "adb_wifi_connect"
        | "launch_avd",
      target?: string | null,
      explicitDeviceSerial?: string | null
    ) => {
      if (activeTab?.dirty && activeTab.kind === "file") {
        await saveTab(activeTab.id);
      }
      const rid = `as-${Date.now()}`;
      activeRunIdRef.current = rid;
      activeRunStreamKindRef.current = streamKind;
      setJavaRunning(true);
      if (streamKind === "build") {
        setBuildLogs([]);
        setBottomPanelMode("build");
      } else {
        setRunLogs([]);
        setBottomPanelMode("run");
      }
      setBottomPanelOpen(true);
      const rawSerial = explicitDeviceSerial ?? selectedDeviceSerial;
      const serial = rawSerial && !rawSerial.startsWith("avd:") ? rawSerial : null;

      try {
        const res = await androidApi.runAction({
          runId: rid,
          workspacePath,
          actionKind,
          target: target ?? null,
          deviceSerial: serial,
          androidSdkOverride: settings.androidSdkPath || null,
        });
        if (actionKind === "adb_screenshot" && res.endsWith(".png")) {
          handleWorkspaceChanged();
          notify(`Screenshot saved: ${res.split("/").pop()}`);
        }
        if (actionKind === "adb_wifi_connect" || actionKind === "launch_avd") {
          setTimeout(() => void refreshAndroidProject(), 2500);
        }
      } catch (err) {
        setJavaRunning(false);
        const msg = String(err);
        if (streamKind === "build") {
          setBuildLogs((prev) => [...prev, { stream: "stderr", line: msg }]);
        } else {
          setRunLogs((prev) => [...prev, { stream: "stderr", line: msg }]);
        }
        notify(msg);
      }
    },
    [
      activeTab,
      workspacePath,
      selectedDeviceSerial,
      settings.androidSdkPath,
      handleWorkspaceChanged,
      refreshAndroidProject,
      notify,
    ]
  );

  const handleRunAndroidSelected = useCallback(() => {
    if (selectedDeviceSerial.startsWith("avd:")) {
      const avd = selectedDeviceSerial.slice(4);
      void launchAndroidAction("run", "launch_avd", avd);
      return;
    }
    const cfg =
      androidRunConfigs.find((c) => c.id === selectedAndroidConfigId) ??
      androidRunConfigs[0];
    if (cfg.kind === "install_run") {
      const appId = androidInfo?.applicationId || androidInfo?.namespace;
      const mainAct = androidInfo?.mainActivity;
      const component =
        appId && mainAct
          ? `${appId}/${mainAct.startsWith(".") ? `${appId}${mainAct}` : mainAct}`
          : null;
      void launchAndroidAction("run", "install_run", component);
    } else if (cfg.kind === "build_debug" || cfg.kind === "build_release" || cfg.kind === "lint") {
      void launchAndroidAction("build", cfg.kind, cfg.target);
    } else {
      void launchAndroidAction("run", cfg.kind, cfg.target);
    }
  }, [
    selectedDeviceSerial,
    androidRunConfigs,
    selectedAndroidConfigId,
    androidInfo,
    launchAndroidAction,
  ]);

  const handleStartLogcat = useCallback(
    async (explicitSerial?: string) => {
      if (logcatRunIdRef.current) {
        await androidApi.stopRun(logcatRunIdRef.current).catch(() => {});
      }
      const rid = `logcat-${Date.now()}`;
      logcatRunIdRef.current = rid;
      setLogcatRunning(true);
      setBottomPanelMode("logcat");
      setBottomPanelOpen(true);
      const rawSer = explicitSerial ?? selectedDeviceSerial;
      const serial = rawSer && !rawSer.startsWith("avd:") ? rawSer : null;
      try {
        await androidApi.runAction({
          runId: rid,
          workspacePath,
          actionKind: "logcat_start",
          deviceSerial: serial,
          androidSdkOverride: settings.androidSdkPath || null,
        });
      } catch (err) {
        setLogcatRunning(false);
        logcatRunIdRef.current = null;
        notify(String(err));
      }
    },
    [selectedDeviceSerial, workspacePath, settings.androidSdkPath, notify]
  );

  const handleStopLogcat = useCallback(async () => {
    if (!logcatRunIdRef.current) return;
    await androidApi.stopRun(logcatRunIdRef.current).catch(() => {});
    logcatRunIdRef.current = null;
    setLogcatRunning(false);
  }, []);

  const handleClearLogcat = useCallback(
    async (explicitSerial?: string) => {
      setLogcatLogs([]);
      const rawSer = explicitSerial ?? selectedDeviceSerial;
      const serial = rawSer && !rawSer.startsWith("avd:") ? rawSer : null;
      await androidApi
        .runAction({
          runId: `lc-clr-${Date.now()}`,
          workspacePath,
          actionKind: "logcat_clear",
          deviceSerial: serial,
          androidSdkOverride: settings.androidSdkPath || null,
        })
        .catch(() => {});
    },
    [selectedDeviceSerial, workspacePath, settings.androidSdkPath]
  );

  const handleCreateAndroidProject = useCallback(
    async (args: {
      parentDir: string;
      projectName: string;
      packageName: string;
      template: "compose" | "views_kt" | "views_java" | "bottom_nav";
      minSdk: number;
    }) => {
      try {
        const createdRoot = await androidApi.createProject(args);
        setNewAndroidProjOpen(false);
        setWorkspacePath(createdRoot);
        setTabs((prev) =>
          prev.filter((t) => t.kind === "settings" || t.kind === "guides")
        );
        setActiveTabId(null);
        setDiagnosticsByFile({});
        setSidebarView("android");
        setSidebarOpen(true);
        if (settings.ideMode !== "android") {
          updateSettings({ ...settings, ideMode: "android" });
        }
        setRefreshToken((t) => t + 1);
        const pkgRel = args.packageName.replace(/\./g, "/");
        const entry =
          args.template === "views_java"
            ? `${createdRoot}/app/src/main/java/${pkgRel}/MainActivity.java`
            : `${createdRoot}/app/src/main/kotlin/${pkgRel}/MainActivity.kt`;
        setTimeout(() => {
          void openFileTab(entry);
        }, 200);
        notify(`Created Android project: ${args.projectName}`);
      } catch (err) {
        notify(`Failed creating Android project: ${String(err)}`);
      }
    },
    [settings, updateSettings, openFileTab, notify]
  );

  const handleCreateAndroidComponent = useCallback(
    async (name: string, kind: AndroidComponentKind) => {
      if (!workspacePath) {
        notify("Open an Android project folder first.");
        return;
      }
      const pkg =
        androidInfo?.applicationId ||
        androidInfo?.namespace ||
        (activeTab?.kind === "file"
          ? inferAndroidPackage(activeTab.content)
          : "com.example.veloxapp");
      const files = buildAndroidComponentFiles(kind, name, pkg);
      try {
        let firstOpened: string | null = null;
        for (const f of files) {
          const full = `${workspacePath}/${f.relPath}`;
          await fsApi.writeFile(full, f.content);
          firstOpened = full;
        }
        setNewAndroidCompOpen(false);
        handleWorkspaceChanged();
        if (firstOpened) await openFileTab(firstOpened);
        notify(`Created Android ${kind}: ${name}`);
      } catch (err) {
        notify(String(err));
      }
    },
    [workspacePath, androidInfo, activeTab, handleWorkspaceChanged, openFileTab, notify]
  );

  const handleGenerateAndroidCode = useCallback(
    (action: AndroidGenAction) => {
      if (!activeTab || activeTab.kind !== "file") return;
      const hint = activeTab.title.replace(/\.(kt|java|xml)$/i, "");
      const snippet = generateAndroidCodeSnippet(action, hint);
      const sep = activeTab.content.endsWith("\n") ? "\n" : "\n\n";
      const nextContent = `${activeTab.content}${sep}${snippet}`;
      setTabs((prev) =>
        prev.map((t) =>
          t.id === activeTab.id
            ? { ...t, content: nextContent, dirty: nextContent !== t.savedContent }
            : t
        )
      );
      setAndroidGenOpen(false);
      notify(`Generated Android template (${action})`);
    },
    [activeTab, notify]
  );

  const handleOrganizeKotlinImports = useCallback(() => {
    if (!activeTab || activeTab.kind !== "file") return;
    const next = organizeKotlinImports(activeTab.content);
    setTabs((prev) =>
      prev.map((t) =>
        t.id === activeTab.id
          ? { ...t, content: next, dirty: next !== t.savedContent }
          : t
      )
    );
    notify("Optimized imports");
  }, [activeTab, notify]);

  const handleFormatKotlin = useCallback(() => {
    if (!activeTab || activeTab.kind !== "file") return;
    const next = formatKotlinSource(activeTab.content);
    setTabs((prev) =>
      prev.map((t) =>
        t.id === activeTab.id
          ? { ...t, content: next, dirty: next !== t.savedContent }
          : t
      )
    );
    notify(`Formatted ${activeTab.title}`);
  }, [activeTab, notify]);

  const handleRunPythonSelected = useCallback(() => {
    const cfg =
      pythonRunConfigs.find((c) => c.id === selectedPyConfigId) ?? pythonRunConfigs[0];
    if (!cfg) {
      notify("No runnable Python script or active .py file found.");
      return;
    }
    if (cfg.kind === "file" || cfg.kind === "currentFile") {
      void launchPythonAction("run", "run_file", cfg.target);
    } else if (cfg.kind === "pytestAll") {
      void launchPythonAction("run", "test", null);
    } else if (cfg.kind === "test") {
      void launchPythonAction("run", "test", cfg.target);
    } else if (cfg.kind === "module") {
      void launchPythonAction("run", "run_module", cfg.target);
    }
  }, [pythonRunConfigs, selectedPyConfigId, launchPythonAction, notify]);

  const handleCreatePythonProject = useCallback(
    async (args: {
      parentDir: string;
      projectName: string;
      template: "pure" | "pytest" | "fastapi" | "flask";
      createVenv: boolean;
    }) => {
      try {
        const createdDir = await pythonApi.createProject({
          ...args,
          pythonPathOverride: settings.pythonPath || null,
        });
        setNewPyProjectOpen(false);
        setWorkspacePath(createdDir);
        setTabs((prev) => prev.filter((t) => t.kind === "settings" || t.kind === "guides"));
        setActiveTabId(null);
        setDiagnosticsByFile({});
        setSidebarView("explorer");
        setSidebarOpen(true);
        if (settings.ideMode !== "pycharm") {
          updateSettings({ ...settings, ideMode: "pycharm" });
        }
        setRefreshToken((t) => t + 1);
        notify(`Created Python project ${args.projectName}`);
      } catch (err) {
        notify(`Failed to create Python project: ${String(err)}`);
      }
    },
    [settings, updateSettings, notify]
  );

  const handleCreatePythonFile = useCallback(
    async (args: { kind: PythonNewKind; name: string }) => {
      if (!workspacePath) {
        notify("Open a Python workspace folder first.");
        return;
      }
      const { fileName, content } = buildPythonFileTemplate(args.kind, args.name);
      const baseDir =
        activeTab?.kind === "file" && activeTab.path.includes("/")
          ? activeTab.path.slice(0, activeTab.path.lastIndexOf("/"))
          : workspacePath;
      const targetPath = `${baseDir}/${fileName}`;
      try {
        await fsApi.writeFile(targetPath, content);
        setNewPyFileOpen(false);
        handleWorkspaceChanged();
        await openFileTab(targetPath);
        notify(`Created ${fileName}`);
      } catch (err) {
        notify(String(err));
      }
    },
    [workspacePath, activeTab, handleWorkspaceChanged, openFileTab, notify]
  );

  const handleGeneratePythonCode = useCallback(
    (action: PythonGenAction) => {
      if (!activeTab || activeTab.kind !== "file") return;
      const parsed = parsePythonFile(activeTab.content);
      const snippet = generatePythonCode(action, parsed);
      const sep = activeTab.content.endsWith("\n") ? "\n" : "\n\n";
      const nextContent = `${activeTab.content}${sep}${snippet}`;
      setTabs((prev) =>
        prev.map((t) =>
          t.id === activeTab.id
            ? { ...t, content: nextContent, dirty: nextContent !== t.savedContent }
            : t
        )
      );
      setPyGenerateOpen(false);
      notify(`Generated Python ${action} in ${activeTab.title}`);
    },
    [activeTab, notify]
  );

  const handleOrganizePythonImports = useCallback(() => {
    if (!activeTab || !activeIsPython) return;
    const { updated, removedCount } = organizePythonImports(activeTab.content);
    setTabs((prev) =>
      prev.map((t) =>
        t.id === activeTab.id
          ? { ...t, content: updated, dirty: updated !== t.savedContent }
          : t
      )
    );
    notify(
      removedCount > 0
        ? `Optimized imports (${removedCount} duplicate(s) removed)`
        : "Python imports sorted (stdlib / 3rd-party / local)"
    );
  }, [activeTab, activeIsPython, notify]);

  const handleFormatPython = useCallback(() => {
    if (!activeTab || !activeIsPython) return;
    const formatted = formatPythonSource(activeTab.content);
    setTabs((prev) =>
      prev.map((t) =>
        t.id === activeTab.id
          ? { ...t, content: formatted, dirty: formatted !== t.savedContent }
          : t
      )
    );
    notify(`Formatted ${activeTab.title} (PEP 8)`);
  }, [activeTab, activeIsPython, notify]);

  const launchJavaAction = useCallback(
    async (
      streamKind: "run" | "build",
      actionKind:
        | "build"
        | "run_file"
        | "run_class"
        | "test"
        | "maven_goal"
        | "gradle_task"
        | "clean",
      target?: string | null
    ) => {
      if (!workspacePath) {
        notify("Open a Java project folder first.");
        return;
      }
      if (activeTab?.dirty && activeTab.kind === "file") {
        await saveTab(activeTab.id);
      }
      const rid = `java-${Date.now()}`;
      activeRunIdRef.current = rid;
      activeRunStreamKindRef.current = streamKind;
      setJavaRunning(true);
      if (streamKind === "build") {
        setBuildLogs([]);
        setBottomPanelMode("build");
      } else {
        setRunLogs([]);
        setBottomPanelMode("run");
      }
      setBottomPanelOpen(true);
      try {
        await javaApi.runAction({
          runId: rid,
          workspacePath,
          actionKind,
          target: target ?? null,
          javaHomeOverride: settings.javaHome || null,
        });
      } catch (err) {
        setJavaRunning(false);
        const msg = String(err);
        if (streamKind === "build") {
          setBuildLogs((prev) => [...prev, { stream: "stderr", line: msg }]);
        } else {
          setRunLogs((prev) => [...prev, { stream: "stderr", line: msg }]);
        }
        notify(msg);
      }
    },
    [workspacePath, activeTab, settings.javaHome, notify]
  );

  const handleStopJavaRun = useCallback(async () => {
    if (!activeRunIdRef.current) return;
    await javaApi.stopRun(activeRunIdRef.current).catch(() => {});
    setJavaRunning(false);
    notify("Java process stopped.");
  }, [notify]);

  const handleRunSelected = useCallback(() => {
    const cfg =
      runConfigs.find((c) => c.id === selectedRunConfigId) ?? runConfigs[0];
    if (!cfg) {
      notify("No runnable Java main class or active .java file found.");
      return;
    }
    if (cfg.kind === "main") {
      void launchJavaAction("run", "run_class", cfg.target);
    } else if (cfg.kind === "test") {
      void launchJavaAction("run", "test", cfg.target);
    } else if (cfg.kind === "currentFile") {
      void launchJavaAction("run", "run_file", cfg.target);
    } else if (cfg.kind === "maven") {
      void launchJavaAction("build", "maven_goal", cfg.target);
    } else if (cfg.kind === "gradle") {
      void launchJavaAction("run", "gradle_task", cfg.target);
    }
  }, [runConfigs, selectedRunConfigId, launchJavaAction, notify]);

  const handleCreateJavaProject = useCallback(
    async (args: {
      parentDir: string;
      projectName: string;
      groupId: string;
      template: "javac" | "maven" | "gradle" | "minecraft";
      minecraft?: import("./types").MinecraftPluginOptions | null;
    }) => {
      try {
        const createdDir = await javaApi.createProject(args);
        setNewProjectModalOpen(false);
        setWorkspacePath(createdDir);
        setTabs((prev) => prev.filter((t) => t.kind === "settings" || t.kind === "guides"));
        setActiveTabId(null);
        setDiagnosticsByFile({});
        setSidebarOpen(true);
        setSidebarView("explorer");
        if (settings.ideMode !== "idea") {
          updateSettings({ ...settings, ideMode: "idea" });
        }
        setRefreshToken((t) => t + 1);
        const pkgPath = (args.groupId || "com.example").replace(/\./g, "/");
        const entryFile =
          args.template === "minecraft"
            ? `${createdDir}/src/main/java/${pkgPath}/${
                args.minecraft?.mainClass || "MainPlugin"
              }.java`
            : args.template === "javac"
            ? `${createdDir}/src/${pkgPath}/Main.java`
            : `${createdDir}/src/main/java/${pkgPath}/Main.java`;
        window.setTimeout(() => {
          void openFileTab(entryFile);
        }, 180);
        notify(`Created Java project: ${args.projectName}`);
      } catch (err) {
        notify(String(err));
      }
    },
    [settings, updateSettings, openFileTab, notify]
  );

  const handleCreateJavaClass = useCallback(
    async (nameOrFqn: string, kind: JavaNewKind) => {
      if (!workspacePath) {
        notify("Open a Java project folder first.");
        return;
      }
      const clean = nameOrFqn.replace(/\.java$/i, "").trim();
      if (!clean) return;
      const parts = clean.split(".").filter(Boolean);
      const simpleName = parts[parts.length - 1];
      let pkgName = parts.slice(0, -1).join(".");

      let sourceRoot = `${workspacePath}/src/main/java`;
      if (kind === "test" && javaInfo?.sourceRoots.includes("src/test/java")) {
        sourceRoot = `${workspacePath}/src/test/java`;
      } else if (!javaInfo?.sourceRoots.includes("src/main/java")) {
        sourceRoot = javaInfo?.sourceRoots.includes("src")
          ? `${workspacePath}/src`
          : workspacePath;
      }

      if (!pkgName && activeTab?.kind === "file" && activeTab.path.endsWith(".java")) {
        pkgName = inferJavaPackageFromPath(activeTab.path, workspacePath);
      }

      const relDir = pkgName ? `/${pkgName.replace(/\./g, "/")}` : "";
      const targetPath = `${sourceRoot}${relDir}/${simpleName}.java`;
      const code = buildJavaFileTemplate(simpleName, pkgName, kind);

      try {
        await fsApi.writeFile(targetPath, code);
        setNewClassModalOpen(false);
        handleWorkspaceChanged();
        await openFileTab(targetPath);
        notify(`Created ${simpleName}.java`);
      } catch (err) {
        notify(String(err));
      }
    },
    [workspacePath, javaInfo, activeTab, handleWorkspaceChanged, openFileTab, notify]
  );

  const handleGenerateJavaCode = useCallback(
    (action: JavaGenAction, selectedFields: string[]) => {
      if (!activeTab || activeTab.kind !== "file") return;
      const info = parseJavaClassInfo(activeTab.content);
      const { snippet, requiredImport } = generateJavaCodeSnippet(
        info,
        action,
        selectedFields
      );
      if (!snippet.trim()) {
        notify("No matching fields selected for generation.");
        return;
      }
      const nextContent = insertIntoJavaClassBody(
        activeTab.content,
        snippet,
        requiredImport
      );
      setTabs((prev) =>
        prev.map((t) =>
          t.id === activeTab.id
            ? { ...t, content: nextContent, dirty: nextContent !== t.savedContent }
            : t
        )
      );
      setGenerateModalOpen(false);
      notify(`Generated ${action.replace("_", " & ")} in ${activeTab.title}`);
    },
    [activeTab, notify]
  );

  const handleOrganizeImports = useCallback(() => {
    if (!activeTab || !activeIsJava) return;
    const { code, added } = organizeJavaImports(activeTab.content);
    setTabs((prev) =>
      prev.map((t) =>
        t.id === activeTab.id
          ? { ...t, content: code, dirty: code !== t.savedContent }
          : t
      )
    );
    notify(
      added.length > 0
        ? `Auto-imported ${added.length} class(es) & organized imports`
        : "Imports organized & sorted"
    );
  }, [activeTab, activeIsJava, notify]);

  const handleFormatJava = useCallback(() => {
    if (!activeTab || !activeIsJava) return;
    const formatted = formatJavaCode(activeTab.content, settings.editorTabSize || 4);
    setTabs((prev) =>
      prev.map((t) =>
        t.id === activeTab.id
          ? { ...t, content: formatted, dirty: formatted !== t.savedContent }
          : t
      )
    );
    notify(`Formatted ${activeTab.title}`);
  }, [activeTab, activeIsJava, settings.editorTabSize, notify]);

  const handleRenameSymbol = useCallback(() => {
    if (!activeTab || activeTab.kind !== "file") return;
    const oldName = window.prompt("Rename symbol (current identifier):");
    if (!oldName || !oldName.trim()) return;
    const newName = window.prompt(`Rename '${oldName.trim()}' to:`, oldName.trim());
    if (!newName || !newName.trim() || newName.trim() === oldName.trim()) return;
    const { code, count } = renameSymbolInCode(
      activeTab.content,
      oldName.trim(),
      newName.trim()
    );
    if (count === 0) {
      notify(`Identifier '${oldName.trim()}' not found in ${activeTab.title}`);
      return;
    }
    setTabs((prev) =>
      prev.map((t) =>
        t.id === activeTab.id
          ? { ...t, content: code, dirty: code !== t.savedContent }
          : t
      )
    );
    notify(`Renamed ${count} occurrence(s) of '${oldName.trim()}'`);
  }, [activeTab, notify]);

  const handleOpenJavaLocation = useCallback(
    (fileHint: string, line: number) => {
      const clean = fileHint.replace(/\\/g, "/");
      const exact = workspaceFiles.find(
        (f) => f.path === clean || f.relativePath === clean || f.path.endsWith(`/${clean}`) || f.name === clean.split("/").pop()
      );
      if (exact) {
        void openFileTab(exact.path, line, 1);
      } else if (workspacePath) {
        const candidate = clean.startsWith("/") || /^[a-zA-Z]:/.test(clean)
          ? clean
          : `${workspacePath}/${clean}`;
        void openFileTab(candidate, line, 1);
      }
    },
    [workspaceFiles, workspacePath, openFileTab]
  );

  const saveTab = useCallback(
    async (tabId: string) => {
      const target = tabs.find((t) => t.id === tabId);
      if (!target || target.kind !== "file") return;
      try {
        if (target.isCollabRemote && target.collabRelPath) {
          if (target.collabReadOnly) {
            notify("У вас режим наблюдателя (только чтение).");
            return;
          }
          const pendingTimer = collabDocSyncTimersRef.current[target.collabRelPath];
          if (pendingTimer) {
            window.clearTimeout(pendingTimer);
            delete collabDocSyncTimersRef.current[target.collabRelPath];
          }
          await collabApi.sendDocUpdate(target.collabRelPath, target.content, true);
          setTabs((prev) =>
            prev.map((t) =>
              t.id === tabId
                ? { ...t, savedContent: t.content, dirty: false }
                : t
            )
          );
          notify(`Synced & saved ${target.collabRelPath}`);
          return;
        }

        await fsApi.writeFile(target.path, target.content);
        if (collabSnapshot.mode === "host" && workspacePath) {
          const prefix = `${workspacePath.replace(/\\/g, "/").replace(/\/$/, "")}/`;
          const norm = target.path.replace(/\\/g, "/");
          const rel = norm.startsWith(prefix) ? norm.slice(prefix.length) : target.title;
          const pendingTimer = collabDocSyncTimersRef.current[rel];
          if (pendingTimer) {
            window.clearTimeout(pendingTimer);
            delete collabDocSyncTimersRef.current[rel];
          }
          void collabApi.sendDocUpdate(rel, target.content, true).catch(() => {});
        }
        setTabs((prev) =>
          prev.map((t) =>
            t.id === tabId
              ? { ...t, savedContent: t.content, dirty: false }
              : t
          )
        );
        notify(`Saved ${target.title}`);
        void refreshGit();
        extensionRuntime.notifySave({
          path: target.path,
          content: target.content,
        });
        if (target.path.replace(/\\/g, "/").includes("/extensions/")) {
          void refreshExtensions(true);
        }

        if (workspacePath && settings.lspEnabled) {
          const spec = getLspSpecForFile(target.path);
          if (spec) {
            const key = makeServerKey(spec.serverGroup, workspacePath);
            const active = await lspApi.status().catch(() => []);
            if (active.some((s) => s.serverKey === key)) {
              void syncDocumentSave(key, target.path, target.content);
            }
          }
        }
      } catch (err) {
        notify(String(err));
      }
    },
    [tabs, notify, refreshGit, workspacePath, settings.lspEnabled, collabSnapshot.mode]
  );

  const saveAllDirtyTabs = useCallback(async (): Promise<number> => {
    const dirtyFileTabs = tabs.filter((t) => t.kind === "file" && t.dirty);
    for (const dt of dirtyFileTabs) {
      await saveTab(dt.id);
    }
    return dirtyFileTabs.length;
  }, [tabs, saveTab]);

  useEffect(() => {
    if (settings.autoSave !== "afterDelay") return;
    if (!activeTab || activeTab.kind !== "file" || !activeTab.dirty) return;

    if (autoSaveTimerRef.current) {
      window.clearTimeout(autoSaveTimerRef.current);
    }
    autoSaveTimerRef.current = window.setTimeout(() => {
      void saveTab(activeTab.id);
    }, settings.autoSaveDelayMs);

    return () => {
      if (autoSaveTimerRef.current) {
        window.clearTimeout(autoSaveTimerRef.current);
      }
    };
  }, [
    settings.autoSave,
    settings.autoSaveDelayMs,
    activeTab?.id,
    activeTab?.content,
    activeTab?.dirty,
    saveTab,
  ]);

  const closeTab = useCallback(
    (tabId: string) => {
      const target = tabs.find((t) => t.id === tabId);
      if (target?.dirty) {
        const ok = window.confirm(
          `"${target.title}" has unsaved changes. Close without saving?`
        );
        if (!ok) return;
      }
      setTabs((prev) => {
        const idx = prev.findIndex((t) => t.id === tabId);
        const next = prev.filter((t) => t.id !== tabId);
        if (activeTabId === tabId) {
          const fallback = next[Math.min(idx, next.length - 1)] ?? null;
          setActiveTabId(fallback ? fallback.id : null);
        }
        return next;
      });
    },
    [tabs, activeTabId]
  );

  const handleSelectSidebar = useCallback(
    (view: SidebarView) => {
      if (sidebarOpen && sidebarView === view) {
        setSidebarOpen(false);
      } else {
        setSidebarView(view);
        setSidebarOpen(true);
      }
    },
    [sidebarOpen, sidebarView]
  );

  const addTerminalTab = useCallback(() => {
    const next = createTerminalTab();
    setTerminalTabs((prev) => [...prev, next]);
    setActiveTerminalId(next.id);
    setBottomPanelMode("terminal");
    setBottomPanelOpen(true);
  }, []);

  const addLinuxTerminalTab = useCallback(() => {
    const next = createTerminalTab("linux");
    setTerminalTabs((prev) => [...prev, next]);
    setActiveTerminalId(next.id);
    setBottomPanelMode("terminal");
    setBottomPanelOpen(true);
  }, []);

  const closeTerminalTab = useCallback(
    (id: string) => {
      setTerminalTabs((prev) => {
        const filtered = prev.filter((t) => t.id !== id);
        if (filtered.length === 0) {
          const replacement = createTerminalTab();
          setActiveTerminalId(replacement.id);
          setBottomPanelOpen(false);
          return [replacement];
        }
        if (activeTerminalId === id) {
          setActiveTerminalId(filtered[filtered.length - 1].id);
        }
        return filtered;
      });
    },
    [activeTerminalId]
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Shift" && !e.ctrlKey && !e.altKey && !e.metaKey && !e.repeat) {
        const now = Date.now();
        if (
          (settings.ideMode === "idea" ||
            settings.ideMode === "pycharm" ||
            settings.ideMode === "android") &&
          now - lastShiftTapRef.current < 360
        ) {
          e.preventDefault();
          lastShiftTapRef.current = 0;
          if (workspacePath) {
            void refreshWorkspaceIndex();
          }
          setSearchEverywhereOpen(true);
          return;
        }
        lastShiftTapRef.current = now;
      } else if (e.key !== "Shift") {
        lastShiftTapRef.current = 0;
      }

      if (e.key === "F1") {
        e.preventDefault();
        openGuidesTab();
        return;
      }
      if (e.altKey && e.key === "Insert" && settings.ideMode === "idea") {
        e.preventDefault();
        if (activeIsJava) {
          setGenerateModalOpen(true);
        } else {
          setNewClassModalOpen(true);
        }
        return;
      }
      if (e.altKey && e.key === "Insert" && settings.ideMode === "pycharm") {
        e.preventDefault();
        if (activeIsPython) {
          setPyGenerateOpen(true);
        } else {
          setNewPyFileOpen(true);
        }
        return;
      }
      if (e.altKey && e.key === "Insert" && settings.ideMode === "android") {
        e.preventDefault();
        if (activeIsAndroidCode) {
          setAndroidGenOpen(true);
        } else {
          setNewAndroidCompOpen(true);
        }
        return;
      }
      if (e.shiftKey && e.key === "F10" && settings.ideMode === "idea") {
        e.preventDefault();
        handleRunSelected();
        return;
      }
      if (e.shiftKey && e.key === "F10" && settings.ideMode === "pycharm") {
        e.preventDefault();
        handleRunPythonSelected();
        return;
      }
      if (e.shiftKey && e.key === "F10" && settings.ideMode === "android") {
        e.preventDefault();
        handleRunAndroidSelected();
        return;
      }
      if (
        e.shiftKey &&
        e.key === "F6" &&
        (settings.ideMode === "idea" ||
          settings.ideMode === "pycharm" ||
          settings.ideMode === "android")
      ) {
        e.preventDefault();
        handleRenameSymbol();
        return;
      }

      const mod = e.ctrlKey || e.metaKey;
      if (!mod) return;

      if (
        !e.altKey &&
        (e.code === "Equal" ||
          e.code === "NumpadAdd" ||
          e.key === "+" ||
          e.key === "=")
      ) {
        e.preventDefault();
        changeZoom(0.1);
        return;
      }
      if (
        !e.altKey &&
        (e.code === "Minus" ||
          e.code === "NumpadSubtract" ||
          e.key === "-" ||
          e.key === "_")
      ) {
        e.preventDefault();
        changeZoom(-0.1);
        return;
      }
      if (
        !e.altKey &&
        !e.shiftKey &&
        (e.code === "Digit0" || e.code === "Numpad0" || e.key === "0")
      ) {
        e.preventDefault();
        changeZoom("reset");
        return;
      }

      const key = e.key.toLowerCase();
      if (e.key === "F9" && settings.ideMode === "idea") {
        e.preventDefault();
        void launchJavaAction("build", "build");
      } else if (e.key === "F9" && settings.ideMode === "pycharm") {
        e.preventDefault();
        void launchPythonAction("build", "lint_ruff");
      } else if (e.key === "F9" && settings.ideMode === "android") {
        e.preventDefault();
        void launchAndroidAction("build", "build_debug", "assembleDebug");
      } else if (e.altKey && key === "l" && settings.ideMode === "idea") {
        e.preventDefault();
        handleFormatJava();
      } else if (e.altKey && key === "l" && settings.ideMode === "pycharm") {
        e.preventDefault();
        handleFormatPython();
      } else if (e.altKey && key === "l" && settings.ideMode === "android") {
        e.preventDefault();
        handleFormatKotlin();
      } else if (e.altKey && key === "o" && settings.ideMode === "idea") {
        e.preventDefault();
        handleOrganizeImports();
      } else if (e.altKey && key === "o" && settings.ideMode === "pycharm") {
        e.preventDefault();
        handleOrganizePythonImports();
      } else if (e.altKey && key === "o" && settings.ideMode === "android") {
        e.preventDefault();
        handleOrganizeKotlinImports();
      } else if (key === "," && !e.shiftKey) {
        e.preventDefault();
        openSettingsTab();
      } else if (
        e.shiftKey &&
        key === "p" &&
        (settings.ideMode === "idea" ||
          settings.ideMode === "pycharm" ||
          settings.ideMode === "android")
      ) {
        e.preventDefault();
        if (workspacePath) void refreshWorkspaceIndex();
        setSearchEverywhereOpen(true);
      } else if (key === "p" && !e.shiftKey) {
        e.preventDefault();
        if (workspacePath || (collabSnapshot.active && collabSnapshot.mode === "guest")) {
          if (workspacePath) void refreshWorkspaceIndex();
          setQuickOpenVisible(true);
        } else {
          notify("Open a project folder first (Ctrl+O).");
        }
      } else if (key === "o" && !e.shiftKey) {
        e.preventDefault();
        void handleOpenFolder();
      } else if (key === "s" && !e.shiftKey) {
        e.preventDefault();
        if (activeTabId) {
          void saveTab(activeTabId);
        }
      } else if (key === "w" && !e.shiftKey) {
        e.preventDefault();
        if (activeTabId) {
          closeTab(activeTabId);
        }
      } else if (e.code === "Backquote") {
        e.preventDefault();
        setBottomPanelMode("terminal");
        setBottomPanelOpen((v) => !v);
      } else if (e.shiftKey && key === "e") {
        e.preventDefault();
        setSidebarView("explorer");
        setSidebarOpen(true);
      } else if (e.shiftKey && key === "f") {
        e.preventDefault();
        setSidebarView("search");
        setSidebarOpen(true);
      } else if (e.shiftKey && key === "g") {
        e.preventDefault();
        setSidebarView("git");
        setSidebarOpen(true);
        void refreshGit();
      } else if (e.shiftKey && key === "o") {
        e.preventDefault();
        setSidebarView("outline");
        setSidebarOpen(true);
      } else if (e.shiftKey && key === "a") {
        e.preventDefault();
        setSidebarView("ai");
        setSidebarOpen(true);
      } else if (e.shiftKey && key === "m") {
        e.preventDefault();
        setSidebarView("mcp");
        setSidebarOpen(true);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    workspacePath,
    activeTabId,
    saveTab,
    closeTab,
    handleOpenFolder,
    openSettingsTab,
    openGuidesTab,
    refreshWorkspaceIndex,
    refreshGit,
    notify,
    settings.ideMode,
    activeIsJava,
    handleRunSelected,
    handleRenameSymbol,
    handleFormatJava,
    handleOrganizeImports,
    launchJavaAction,
  ]);

  const startSidebarResize = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = sidebarWidth;
    const dir = settings.sidebarPosition === "right" ? -1 : 1;
    const onMove = (ev: MouseEvent) => {
      const next = Math.min(
        560,
        Math.max(200, startWidth + dir * (ev.clientX - startX))
      );
      setSidebarWidth(next);
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const startTerminalResize = (e: React.MouseEvent) => {
    e.preventDefault();
    const startY = e.clientY;
    const startHeight = terminalHeight;
    const onMove = (ev: MouseEvent) => {
      const next = Math.min(
        540,
        Math.max(120, startHeight + (startY - ev.clientY))
      );
      setTerminalHeight(next);
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const startTerminalTouchResize = (e: React.TouchEvent) => {
    const first = e.touches[0];
    if (!first) return;
    const startY = first.clientY;
    const startHeight = terminalHeight;
    const onMove = (ev: TouchEvent) => {
      const t = ev.touches[0];
      if (!t) return;
      const next = Math.min(
        Math.round(window.innerHeight * 0.72),
        Math.max(130, startHeight + (startY - t.clientY))
      );
      setTerminalExpanded(false);
      setTerminalHeight(next);
    };
    const onUp = () => {
      window.removeEventListener("touchmove", onMove);
      window.removeEventListener("touchend", onUp);
    };
    window.addEventListener("touchmove", onMove, { passive: true });
    window.addEventListener("touchend", onUp);
  };

  const activeLang =
    activeTab?.kind === "file"
      ? detectLanguage(activeTab.path).label
      : activeTab?.kind === "diff"
      ? "Git Diff"
      : activeTab?.kind === "settings"
      ? "Settings"
      : activeTab?.kind === "guides"
      ? "Guides"
      : activeTab?.kind === "browser"
      ? "Browser"
      : "Plain Text";

  const gitChangesCount = gitStatus?.files.length ?? 0;

  const breadcrumbs =
    activeTab?.kind === "file" && workspacePath
      ? activeTab.path.startsWith(workspacePath + "/")
        ? activeTab.path.slice(workspacePath.length + 1).split("/")
        : activeTab.path.split("/")
      : null;

  const ui = getStrings(settings.language);

  const isMacDockLayout =
    !isMobileLayout &&
    !isAndroidNative &&
    (settings.pcLayoutStyle ?? "macos-dock") === "macos-dock";

  const isPerfLite = useMemo(() => {
    const pref = settings.performanceMode ?? "auto";
    if (pref === "lite") return true;
    if (pref === "balanced") return false;
    if (isWebClient) return true;
    const cores =
      typeof navigator !== "undefined" ? navigator.hardwareConcurrency || 8 : 8;
    const mem =
      typeof navigator !== "undefined"
        ? (navigator as { deviceMemory?: number }).deviceMemory || 8
        : 8;
    return cores <= 2 || mem <= 2;
  }, [settings.performanceMode, isWebClient]);

  const resolvedWindowTitle = useMemo(() => {
    const rawTpl = settings.windowTitle?.trim() || "Velox IDE";
    const folder = workspacePath
      ? workspacePath.split("/").filter(Boolean).pop() || workspacePath
      : "";
    const file = activeTab?.title ?? "";
    const modeLabel =
      settings.ideMode === "idea"
        ? "IDEA Java"
        : settings.ideMode === "pycharm"
        ? "PyCharm"
        : settings.ideMode === "android"
        ? "Android Studio"
        : "Standard";
    const verLabel = currentVersion ? `v${currentVersion}` : "";
    const out = rawTpl
      .replace(/\{folder\}/gi, folder)
      .replace(/\{file\}/gi, file)
      .replace(/\{mode\}/gi, modeLabel)
      .replace(/\{version\}/gi, verLabel)
      .replace(/\s+[·\-—]\s+(?=[·\-—]|$)/g, " ")
      .replace(/^\s*[·\-—]\s*|\s*[·\-—]\s*$/g, "")
      .trim();
    return out || "Velox IDE";
  }, [
    settings.windowTitle,
    settings.ideMode,
    workspacePath,
    activeTab?.title,
    currentVersion,
  ]);

  useEffect(() => {
    document.title = resolvedWindowTitle;
    if (isTauriRuntime() && !isAndroidNative) {
      void getCurrentWindow().setTitle(resolvedWindowTitle).catch(() => {});
    }
  }, [resolvedWindowTitle, isAndroidNative]);

  const handleToggleStatusBarItem = useCallback(
    (itemId: string) => {
      const current = settings.statusBarHiddenIds ?? [];
      const next = current.includes(itemId)
        ? current.filter((x) => x !== itemId)
        : [...current, itemId];
      updateSettings({ ...settings, statusBarHiddenIds: next });
    },
    [settings, updateSettings]
  );

  const activityBarEl = settings.showActivityBar ? (
    <ActivityBar
      variant={isMacDockLayout ? "dock" : "sidebar"}
      perfLite={isPerfLite}
      activeView={sidebarView}
      sidebarOpen={sidebarOpen}
      terminalOpen={bottomPanelOpen}
      gitChangesCount={gitChangesCount}
      mcpConnectedCount={connectedMcpServers.length}
      extensionsCount={installedExtensions.filter((e) => e.enabled).length}
      collabBadgeCount={unreadCollabChat}
      collabActive={collabSnapshot.active}
      browserActive={activeTab?.kind === "browser"}
      settingsActive={activeTab?.kind === "settings"}
      guidesActive={activeTab?.kind === "guides"}
      ideaMode={settings.ideMode === "idea"}
      pycharmMode={settings.ideMode === "pycharm"}
      androidMode={settings.ideMode === "android"}
      aiRunning={aiRunning}
      language={settings.language}
      hiddenIds={settings.activityBarHiddenIds ?? []}
      onToggleHiddenId={(btnId) => {
        const current = settings.activityBarHiddenIds ?? [];
        const next = current.includes(btnId)
          ? current.filter((x) => x !== btnId)
          : [...current, btnId];
        updateSettings({ ...settings, activityBarHiddenIds: next });
      }}
      onResetHiddenIds={() =>
        updateSettings({ ...settings, activityBarHiddenIds: [] })
      }
      experimentalDesktop={
        !isMobileLayout && !isAndroidNative && settings.experimental?.enabled
          ? {
              canvas: settings.experimental.enableArchitectureCanvas,
              alternatives: settings.experimental.enableAlternatives,
              runtime: settings.experimental.enableRuntimeTwin,
            }
          : undefined
      }
      onOpenExperimental={(tool) => {
        if (tool === "canvas") setArchCanvasOpen(true);
        else if (tool === "alternatives") setAlternativesOpen(true);
        else if (tool === "runtime") setRuntimeMapOpen(true);
      }}
      onSelectView={(view) => {
        if (view === "collab") setUnreadCollabChat(0);
        handleSelectSidebar(view);
      }}
      onToggleTerminal={() => {
        setBottomPanelMode("terminal");
        setBottomPanelOpen((v) => !v);
      }}
      onOpenBrowser={() => openBrowserTab()}
      onOpenFolder={() => void handleOpenFolder()}
      onOpenSettings={openSettingsTab}
      onOpenGuides={openGuidesTab}
    />
  ) : null;

  const sidebarEl = (
    <>
      <aside
        className="sidebar"
        style={{
          width: `${sidebarWidth}px`,
          display: sidebarOpen || isMobileLayout ? undefined : "none",
        }}
      >
        {isMacDockLayout && (
          <div className="macos-window-bar">
            <div className="macos-traffic-lights" aria-label="Window Controls">
              <button
                type="button"
                className="macos-tl close"
                title={settings.language === "ru" ? "Скрыть панель" : "Hide Sidebar"}
                onClick={() => setSidebarOpen(false)}
              />
              <button
                type="button"
                className="macos-tl minimize"
                title={settings.language === "ru" ? "Компактная ширина" : "Compact Width"}
                onClick={() => setSidebarWidth(235)}
              />
              <button
                type="button"
                className="macos-tl zoom"
                title={settings.language === "ru" ? "Развернуть ширину" : "Expand Width"}
                onClick={() =>
                  setSidebarWidth((w) => (w >= 340 ? 275 : 370))
                }
              />
            </div>
            <span className="macos-window-title">
              {sidebarView === "ai"
                ? settings.language === "ru"
                  ? "ИИ-Агент"
                  : "AI Studio"
                : sidebarView === "git"
                ? "Git Control"
                : sidebarView === "search"
                ? settings.language === "ru"
                  ? "Поиск"
                  : "Find"
                : sidebarView === "mcp"
                ? "MCP"
                : sidebarView === "collab"
                ? "Collab"
                : sidebarView === "extensions"
                ? settings.language === "ru"
                  ? "Расширения"
                  : "Extensions"
                : settings.language === "ru"
                ? "Навигатор"
                : "Finder"}
            </span>
          </div>
        )}
        {sidebarView === "explorer" && (
          <FileTree
            workspacePath={workspacePath}
            activeFilePath={
              activeTab?.kind === "file"
                ? activeTab.isCollabRemote && activeTab.collabRelPath
                  ? activeTab.collabRelPath
                  : activeTab.path
                : null
            }
            gitFiles={gitStatus?.files ?? []}
            refreshToken={refreshToken}
            isMobile={isMobileLayout}
            settings={settings}
            collab={collabSnapshot}
            onOpenFile={(p) => void openFileTab(p)}
            onOpenCollabFile={(rel) => void openTaggedCollabFile(rel)}
            onDecompileJar={
              jarDecompileSupported && !isAndroidNative
                ? (jarPath) => {
                    setJarDecompilePath(jarPath);
                    setJarDecompileOpen(true);
                  }
                : undefined
            }
            onOpenFolder={() => void handleOpenFolder()}
            onSetWorkspacePath={(dir) => {
              setWorkspacePath(dir);
              setTabs((prev) =>
                prev.filter((t) => t.kind === "settings" || t.kind === "guides")
              );
              setActiveTabId(null);
              setDiagnosticsByFile({});
              setRefreshToken((t) => t + 1);
            }}
            onEntryMoved={(oldPath, newPath) => {
              setTabs((prev) =>
                prev.map((t) => {
                  if (t.kind === "file" && t.path === oldPath) {
                    return {
                      ...t,
                      path: newPath,
                      title: newPath.split("/").pop() || t.title,
                    };
                  }
                  if (t.kind === "file" && t.path.startsWith(oldPath + "/")) {
                    return {
                      ...t,
                      path: newPath + t.path.slice(oldPath.length),
                    };
                  }
                  return t;
                })
              );
            }}
            onNotify={notify}
            onWorkspaceChanged={handleWorkspaceChanged}
          />
        )}
        {sidebarView === "search" && (
          <SearchPanel
            workspacePath={workspacePath}
            language={settings.language}
            onOpenMatch={(p, line) => void openFileTab(p, line)}
            onNotify={notify}
          />
        )}
        {sidebarView === "git" && (
          <GitPanel
            workspacePath={workspacePath}
            gitStatus={gitStatus}
            gitError={gitError}
            dirtyTabsCount={tabs.filter((t) => t.kind === "file" && t.dirty).length}
            language={settings.language}
            onSaveAllDirty={saveAllDirtyTabs}
            onRefresh={() => void refreshGit()}
            onOpenDiff={(p, staged) => void openDiffTab(p, staged)}
            onNotify={notify}
          />
        )}
        {sidebarView === "outline" && (
          <OutlinePanel
            activeFileName={activeTab?.kind === "file" ? activeTab.title : null}
            symbols={activeTab?.kind === "file" ? activeSymbols : []}
            language={settings.language}
            onJumpToLine={(line) => {
              if (!activeTab || activeTab.kind !== "file") return;
              setTabs((prev) =>
                prev.map((t) =>
                  t.id === activeTab.id ? { ...t, jumpLine: line } : t
                )
              );
            }}
          />
        )}
        {sidebarView === "maven" && (
          <MavenGradlePanel
            workspacePath={workspacePath}
            javaInfo={javaInfo}
            running={javaRunning}
            language={settings.language}
            onRefresh={() => void refreshJavaProject()}
            onRunGoal={(kind, target) => void launchJavaAction("build", kind, target)}
            onRunClass={(fqn, isTest) =>
              void launchJavaAction("run", isTest ? "test" : "run_class", fqn)
            }
            onOpenFile={(p, line) => void openFileTab(p, line)}
            onOpenNewProject={() => setNewProjectModalOpen(true)}
            onDecompileJar={
              jarDecompileSupported && !isAndroidNative
                ? () => {
                    setJarDecompilePath(null);
                    setJarDecompileOpen(true);
                  }
                : undefined
            }
          />
        )}
        {sidebarView === "python" && (
          <PythonEnvPanel
            workspacePath={workspacePath}
            pythonInfo={pythonInfo}
            running={javaRunning}
            language={settings.language}
            onRefresh={() => void refreshPythonProject()}
            onCreateVenv={() => void launchPythonAction("build", "create_venv")}
            onInstallPackage={(pkg) =>
              void launchPythonAction("build", "pip_install", pkg)
            }
            onUninstallPackage={(pkg) =>
              void launchPythonAction("build", "pip_uninstall", pkg)
            }
            onInstallRequirements={(req) =>
              void launchPythonAction("build", "pip_install_requirements", req)
            }
            onRunPipFreeze={() => void launchPythonAction("build", "pip_freeze")}
            onRunLint={() => void launchPythonAction("build", "lint_ruff")}
            onRunTarget={(kind, fp) =>
              void launchPythonAction("run", kind === "test" ? "test" : "run_file", fp)
            }
            onOpenFile={(p, line) => void openFileTab(p, line)}
            onOpenNewProject={() => setNewPyProjectOpen(true)}
            onOpenConsole={() => {
              setBottomPanelMode("terminal");
              setBottomPanelOpen(true);
            }}
          />
        )}
        {sidebarView === "android" && (
          <AndroidDevicePanel
            workspacePath={workspacePath}
            androidInfo={androidInfo}
            selectedDeviceSerial={selectedDeviceSerial}
            running={javaRunning}
            language={settings.language}
            onSelectDevice={setSelectedDeviceSerial}
            onRefresh={() => void refreshAndroidProject()}
            onRunGradleTask={(kind, target) =>
              void launchAndroidAction(
                kind === "unit_test" || kind === "connected_test" || kind === "install_run"
                  ? "run"
                  : "build",
                kind,
                target
              )
            }
            onBootAvd={(avd) => void launchAndroidAction("run", "launch_avd", avd)}
            onTakeScreenshot={(serial) =>
              void launchAndroidAction("run", "adb_screenshot", null, serial)
            }
            onOpenLogcat={(serial) => void handleStartLogcat(serial)}
            onClearLogcat={(serial) => void handleClearLogcat(serial)}
            onWifiConnect={(addr) =>
              void launchAndroidAction("run", "adb_wifi_connect", addr)
            }
            onReversePort={(port) =>
              void launchAndroidAction("run", "adb_reverse", port)
            }
            onInstallApkPrompt={() => {
              const p = window.prompt("Path to .apk file on disk:");
              if (p?.trim()) {
                void launchAndroidAction("run", "adb_install_apk", p.trim());
              }
            }}
            onOpenFile={(fp) => void openFileTab(fp)}
            onOpenNewProject={() => setNewAndroidProjOpen(true)}
          />
        )}
        <div
          className={`ai-keepalive-slot ${sidebarView === "ai" ? "active" : ""}`}
        >
          <AiPanel
            workspacePath={workspacePath}
            activeTab={activeTab}
            problems={allProblems}
            settings={settings}
            jarDecompileSupported={jarDecompileSupported && !isAndroidNative}
            connectedMcpServers={connectedMcpServers}
            pendingAttachments={pendingAiAttachments}
            onConsumeAttachments={() => setPendingAiAttachments([])}
            onUpdateSettings={updateSettings}
            onOpenSettings={() => {
              openSettingsTab();
              window.setTimeout(() => {
                window.dispatchEvent(
                  new CustomEvent("velox-open-settings-category", {
                    detail: { category: "ai" },
                  })
                );
              }, 40);
            }}
            onFileModified={(p) => void handleAiModifiedFile(p)}
            onOpenFolderPath={(dir) => {
              setWorkspacePath(dir);
              setTabs((prev) =>
                prev.filter((t) => t.kind === "settings" || t.kind === "guides")
              );
              setActiveTabId(null);
              setDiagnosticsByFile({});
              setSidebarView("explorer");
              setSidebarOpen(true);
              setRefreshToken((t) => t + 1);
            }}
            onWorkspaceChanged={handleWorkspaceChanged}
            onSwitchMode={(m) => toggleIdeMode(m)}
            onRunningChange={setAiRunning}
            onNotify={notify}
          />
        </div>
        {sidebarView === "mcp" && (
          <McpPanel
            settings={settings}
            connectedServers={connectedMcpServers}
            onUpdateSettings={updateSettings}
            onRefreshServers={refreshMcpServers}
            onAttachResourceToAi={(label, content) => {
              setPendingAiAttachments((prev) => [...prev, { label, content }]);
              setSidebarView("ai");
              setSidebarOpen(true);
            }}
            onNotify={notify}
          />
        )}
        {sidebarView === "collab" && (
          <CollabPanel
            workspacePath={workspacePath}
            workspaceFiles={workspaceFiles}
            collab={collabSnapshot}
            unreadChatCount={unreadCollabChat}
            showPointers={showCollabPointers}
            language={settings.language}
            onToggleShowPointers={() => setShowCollabPointers((v) => !v)}
            onClearUnread={() => setUnreadCollabChat(0)}
            onOpenTaggedFile={(rel) => void openTaggedCollabFile(rel)}
            onOpenExplorer={() => {
              setSidebarView("explorer");
              setSidebarOpen(true);
            }}
            onNotify={notify}
          />
        )}
        {sidebarView === "extensions" && (
          <ExtensionsPanel
            extensions={installedExtensions}
            commands={extCommands}
            language={settings.language}
            onRefresh={() => refreshExtensions(true)}
            onRunCommand={(cmdId) => void extensionRuntime.executeCommand(cmdId)}
            onOpenFile={(p) => void openFileTab(p)}
            onOpenGuides={openGuidesTab}
            onNotify={notify}
          />
        )}
      </aside>
      {sidebarOpen && !isMobileLayout && (
        <div
          className="resizer-vertical"
          onMouseDown={startSidebarResize}
          role="separator"
        />
      )}
    </>
  );

  const hasWallpaper = wallpaperCssValue !== "none";

  const parsedActiveJavaClass = useMemo(() => {
    if (!activeTab || !activeIsJava) return null;
    return parseJavaClassInfo(activeTab.content);
  }, [activeTab, activeIsJava]);

  const parsedActivePythonInfo = useMemo(() => {
    if (!activeTab || activeTab.kind !== "file" || !activeIsPython) return null;
    return parsePythonFile(activeTab.content);
  }, [activeTab, activeIsPython]);

  const searchEverywhereActions = useMemo(() => {
    const extActionList = extCommands.map((cmd) => ({
      id: `ext:${cmd.id}`,
      label: `[Ext] ${cmd.title}`,
      run: () => void extensionRuntime.executeCommand(cmd.id),
    }));
    const base =
      settings.ideMode === "android"
        ? [
            {
              id: "as-run-app",
              label: "Run Android App (installDebug + Launch)",
              shortcut: "Shift+F10",
              run: handleRunAndroidSelected,
            },
            {
              id: "as-build-apk",
              label: "Build Debug APK (./gradlew assembleDebug)",
              shortcut: "Ctrl+F9",
              run: () => void launchAndroidAction("build", "build_debug", "assembleDebug"),
            },
            {
              id: "as-gradle-sync",
              label: "Sync Project with Gradle Files",
              run: () => void launchAndroidAction("build", "gradle_sync"),
            },
            {
              id: "as-logcat",
              label: "Open & Start Android Logcat",
              run: () => void handleStartLogcat(),
            },
            {
              id: "as-screenshot",
              label: "Capture ADB Device Screenshot",
              run: () => void launchAndroidAction("run", "adb_screenshot"),
            },
            {
              id: "as-new-project",
              label: "New Android Project (Compose / XML)...",
              run: () => setNewAndroidProjOpen(true),
            },
            {
              id: "as-new-component",
              label: "New Screen / Activity / ViewModel / Layout XML...",
              shortcut: "Alt+Insert",
              run: () => setNewAndroidCompOpen(true),
            },
            {
              id: "as-generate",
              label: "Generate Composable / ViewModel / Retrofit / Room...",
              shortcut: "Alt+Insert",
              run: () => {
                if (activeIsAndroidCode) setAndroidGenOpen(true);
                else notify("Open a .kt, .java, or .xml file first.");
              },
            },
            {
              id: "as-open-devices",
              label: "Open Android SDK, ADB Devices & AVD Manager",
              run: () => {
                setSidebarView("android");
                setSidebarOpen(true);
              },
            },
            {
              id: "mode-standard",
              label: "Switch to Standard IDE Mode",
              run: () => toggleIdeMode("standard"),
            },
            {
              id: "open-settings",
              label: "Open IDE Settings",
              shortcut: "Ctrl+,",
              run: openSettingsTab,
            },
          ]
        : settings.ideMode === "pycharm"
        ? [
            {
              id: "py-run-selected",
              label: "Run Active Python Configuration",
              shortcut: "Shift+F10",
              run: handleRunPythonSelected,
            },
            {
              id: "py-run-tests",
              label: "Run Pytest / Unittest Suite",
              run: () => void launchPythonAction("run", "test", null),
            },
            {
              id: "py-create-venv",
              label: "Create Virtual Environment (.venv)",
              run: () => void launchPythonAction("build", "create_venv"),
            },
            {
              id: "py-lint",
              label: "Run Ruff Lint / Syntax Check",
              shortcut: "Ctrl+F9",
              run: () => void launchPythonAction("build", "lint_ruff"),
            },
            {
              id: "py-new-project",
              label: "New Python Project Wizard...",
              run: () => setNewPyProjectOpen(true),
            },
            {
              id: "py-new-file",
              label: "New Python File / Dataclass / Test...",
              shortcut: "Alt+Insert",
              run: () => setNewPyFileOpen(true),
            },
            {
              id: "py-generate",
              label: "Generate @dataclass / __init__ / __repr__ / pytest",
              shortcut: "Alt+Insert",
              run: () => {
                if (activeIsPython) setPyGenerateOpen(true);
                else notify("Open a .py file first.");
              },
            },
            {
              id: "py-organize-imports",
              label: "Optimize Python Imports",
              shortcut: "Ctrl+Alt+O",
              run: handleOrganizePythonImports,
            },
            {
              id: "py-format",
              label: "Reformat Python File (PEP 8)",
              shortcut: "Ctrl+Alt+L",
              run: handleFormatPython,
            },
            {
              id: "py-rename-symbol",
              label: "Rename Symbol in Current File",
              shortcut: "Shift+F6",
              run: handleRenameSymbol,
            },
            {
              id: "open-python-panel",
              label: "Open Python Interpreter & Packages Tool Window",
              run: () => {
                setSidebarView("python");
                setSidebarOpen(true);
              },
            },
            {
              id: "mode-standard",
              label: "Switch to Standard IDE Mode",
              run: () => toggleIdeMode("standard"),
            },
            {
              id: "mode-idea",
              label: "Switch to IntelliJ IDEA Java Mode",
              run: () => toggleIdeMode("idea"),
            },
            {
              id: "open-settings",
              label: "Open IDE Settings",
              shortcut: "Ctrl+,",
              run: openSettingsTab,
            },
            {
              id: "open-guides",
              label: "Open IDE Guides",
              shortcut: "F1",
              run: openGuidesTab,
            },
          ]
        : [
            {
              id: "run-selected",
              label: "Run Active Java Configuration",
              shortcut: "Shift+F10",
              run: handleRunSelected,
            },
            {
              id: "build-project",
              label: "Build Java Project (javac / Maven / Gradle)",
              shortcut: "Ctrl+F9",
              run: () => void launchJavaAction("build", "build"),
            },
            {
              id: "run-tests",
              label: "Run JUnit Tests",
              run: () => void launchJavaAction("run", "test", null),
            },
            {
              id: "new-java-project",
              label: "New Java Project Wizard...",
              run: () => setNewProjectModalOpen(true),
            },
            {
              id: "new-java-class",
              label: "New Java Class / Interface / Record...",
              run: () => setNewClassModalOpen(true),
            },
            {
              id: "generate-code",
              label: "Generate Constructor / Getters / Setters / toString",
              shortcut: "Alt+Insert",
              run: () => {
                if (activeIsJava) setGenerateModalOpen(true);
                else notify("Open a .java file first.");
              },
            },
            {
              id: "organize-imports",
              label: "Auto-Import & Optimize Java Imports",
              shortcut: "Ctrl+Alt+O",
              run: handleOrganizeImports,
            },
            {
              id: "format-java",
              label: "Reformat Java Code",
              shortcut: "Ctrl+Alt+L",
              run: handleFormatJava,
            },
            {
              id: "rename-symbol",
              label: "Rename Symbol in Current File",
              shortcut: "Shift+F6",
              run: handleRenameSymbol,
            },
            {
              id: "mode-standard",
              label: "Switch to Standard IDE Mode",
              run: () => toggleIdeMode("standard"),
            },
            {
              id: "mode-pycharm",
              label: "Switch to PyCharm Python Mode",
              run: () => toggleIdeMode("pycharm"),
            },
            {
              id: "open-maven",
              label: "Open Maven / Gradle / JDK Tool Window",
              run: () => {
                setSidebarView("maven");
                setSidebarOpen(true);
              },
            },
            {
              id: "open-settings",
              label: "Open IDE Settings",
              shortcut: "Ctrl+,",
              run: openSettingsTab,
            },
            {
              id: "open-guides",
              label: "Open IDE Guides",
              shortcut: "F1",
              run: openGuidesTab,
            },
          ];
    return [...base, ...extActionList];
  },
    [
      extCommands,
      handleRunSelected,
      launchJavaAction,
      activeIsJava,
      notify,
      handleOrganizeImports,
      handleFormatJava,
      handleRenameSymbol,
      settings.ideMode,
      toggleIdeMode,
      openSettingsTab,
      openGuidesTab,
      handleRunPythonSelected,
      launchPythonAction,
      activeIsPython,
      handleOrganizePythonImports,
      handleFormatPython,
      handleRunAndroidSelected,
      launchAndroidAction,
      handleStartLogcat,
      activeIsAndroidCode,
    ]
  );

  const completeWebLogin = useCallback(async () => {
    setWebAuthRequired(false);
    setWebPasswordInput("");
    const pingRes = await checkWebPing().catch(() => null);
    if (pingRes) setWebPingInfo(pingRes);
    const loaded = await loadPersistedSettings().catch(() => settings);
    setSettings(loaded);
    applyThemeToDocument(loaded);
    applyCustomCssToDocument(loaded);
    if (!workspacePath) {
      void fsApi
        .getMobileProjectsRoot()
        .then((root) => setWorkspacePath(root))
        .catch(() => {});
    }
    setRefreshToken((t) => t + 1);
  }, [settings, workspacePath]);

  const handleWebAuthSubmit = useCallback(async () => {
    setWebAuthError("");
    const ok = await loginWebPassword(webPasswordInput).catch(() => false);
    if (!ok) {
      setWebAuthError(
        settings.language === "ru"
          ? "Неверный пароль или токен доступа."
          : "Invalid password or access token."
      );
      return;
    }
    await completeWebLogin();
  }, [webPasswordInput, settings.language, completeWebLogin]);

  const handleTailscaleSso = useCallback(async () => {
    setWebAuthError("");
    const res = await loginTailscaleSso().catch((err) => ({
      ok: false,
      error: String(err),
    }));
    if (!res.ok) {
      setWebAuthError(res.error || "Tailscale SSO failed");
      return;
    }
    await completeWebLogin();
  }, [completeWebLogin]);

  const handleProxySso = useCallback(async () => {
    setWebAuthError("");
    const res = await loginProxySso().catch((err) => ({
      ok: false,
      error: String(err),
    }));
    if (!res.ok) {
      setWebAuthError(res.error || "Proxy SSO failed");
      return;
    }
    await completeWebLogin();
  }, [completeWebLogin]);

  return (
    <div
      className={`ide-shell ${isMacDockLayout ? "macos-layout" : ""} ${
        isPerfLite ? "perf-lite" : ""
      } ${hasWallpaper ? "has-wallpaper" : ""} ${
        settings.ideMode === "idea"
          ? "idea-mode"
          : settings.ideMode === "pycharm"
          ? "pycharm-mode"
          : settings.ideMode === "android"
          ? "android-mode"
          : ""
      } ${isMobileLayout ? "is-mobile" : ""} ${
        isPhoneLayout ? "is-phone" : ""
      } ${isTabletLayout ? "is-tablet" : ""} ${
        isTabletLandscape ? "is-tablet-landscape" : ""
      } ${isKeyboardOpen ? "is-keyboard-open" : ""}`}
      onContextMenu={(e) => {
        if (isAndroidNative) return;
        e.preventDefault();
        const el = e.target as HTMLElement | null;
        const treeRow = el?.closest("[data-ctx-path]") as HTMLElement | null;
        const selectedText = window.getSelection()?.toString() || "";
        const activeEl = document.activeElement as HTMLElement | null;
        const isEditableInput = Boolean(
          el?.closest("input, textarea, .cm-editor") ||
            (activeEl &&
              (activeEl.tagName === "INPUT" ||
                activeEl.tagName === "TEXTAREA" ||
                activeEl.isContentEditable))
        );
        setContextMenuTarget({
          x: e.clientX,
          y: e.clientY,
          inExplorer: Boolean(el?.closest(".tree-scroll, .sidebar-pane")),
          treePath: treeRow?.getAttribute("data-ctx-path") || undefined,
          treeIsDir: treeRow?.getAttribute("data-ctx-isdir") === "1",
          treeName: treeRow?.getAttribute("data-ctx-name") || undefined,
          selectedText: selectedText.trim() ? selectedText : undefined,
          isEditableInput,
        });
      }}
    >
      {webAuthRequired && (
        <div className="velox-web-login-overlay">
          <div className="velox-web-login-card">
            <div className="velox-web-login-top">
              <div className="velox-web-login-badge">
                {webPingInfo?.mode === "velox-server"
                  ? "VELOX SERVER · VPS/VDS"
                  : "VELOX WEB · CODE-SERVER"}
              </div>
              {webPingInfo?.clientNetwork && (
                <div className="velox-web-net-pill">
                  {webPingInfo.clientNetwork === "tailscale"
                    ? `Tailscale${webPingInfo.clientIp ? ` · ${webPingInfo.clientIp}` : ""}`
                    : webPingInfo.clientNetwork === "loopback"
                    ? "Localhost"
                    : `LAN${webPingInfo.clientIp ? ` · ${webPingInfo.clientIp}` : ""}`}
                </div>
              )}
            </div>
            <h2>
              {settings.language === "ru"
                ? "Вход в Velox IDE (Браузер)"
                : "Sign In to Velox IDE"}
            </h2>
            <p className="setting-desc">
              {webPingInfo?.mode === "velox-server"
                ? settings.language === "ru"
                  ? "Доступ разрешён только через локальную сеть и Tailscale. Войдите через SSO или пароль сервера."
                  : "Restricted to Local Network & Tailscale. Sign in with SSO or your server password."
                : settings.language === "ru"
                ? "Введите пароль или токен доступа для входа в браузерную версию Velox IDE."
                : "Enter your access password or token to unlock Velox IDE."}
            </p>

            {(webPingInfo?.sso?.oidcEnabled ||
              (webPingInfo?.sso?.tailscaleSsoEnabled &&
                webPingInfo?.sso?.tailscaleEligible) ||
              webPingInfo?.sso?.proxySsoEnabled) && (
              <div className="velox-web-sso-stack">
                {webPingInfo?.sso?.tailscaleSsoEnabled &&
                  webPingInfo?.sso?.tailscaleEligible && (
                    <button
                      type="button"
                      className="velox-sso-btn tailscale"
                      onClick={() => void handleTailscaleSso()}
                    >
                      {settings.language === "ru"
                        ? "Войти через Tailscale SSO"
                        : "Sign in with Tailscale SSO"}
                    </button>
                  )}
                {webPingInfo?.sso?.oidcEnabled && (
                  <button
                    type="button"
                    className="velox-sso-btn oidc"
                    onClick={() =>
                      window.location.assign("/api/velox/sso/oidc/login")
                    }
                  >
                    {settings.language === "ru"
                      ? `Войти через ${webPingInfo.sso.oidcProviderName || "OIDC SSO"}`
                      : `Sign in with ${webPingInfo.sso.oidcProviderName || "OIDC SSO"}`}
                  </button>
                )}
                {webPingInfo?.sso?.proxySsoEnabled && (
                  <button
                    type="button"
                    className="velox-sso-btn"
                    onClick={() => void handleProxySso()}
                  >
                    {settings.language === "ru"
                      ? "Войти через Proxy SSO"
                      : "Sign in with Trusted Proxy SSO"}
                  </button>
                )}
                {webPingInfo?.sso?.passwordEnabled !== false && (
                  <div className="velox-login-divider">
                    <span>
                      {settings.language === "ru"
                        ? "или пароль сервера"
                        : "or server password"}
                    </span>
                  </div>
                )}
              </div>
            )}

            {webPingInfo?.sso?.passwordEnabled !== false && (
              <>
                <input
                  type="password"
                  className="setting-text-input"
                  placeholder={
                    settings.language === "ru"
                      ? "Пароль / токен..."
                      : "Password / token..."
                  }
                  value={webPasswordInput}
                  autoFocus
                  onChange={(e) => setWebPasswordInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") void handleWebAuthSubmit();
                  }}
                />
                <button
                  className="primary-btn full-width"
                  disabled={!webPasswordInput.trim()}
                  onClick={() => void handleWebAuthSubmit()}
                >
                  {settings.language === "ru"
                    ? "Войти по паролю"
                    : "Sign In with Password"}
                </button>
              </>
            )}

            {webAuthError && (
              <div className="update-error-text">{webAuthError}</div>
            )}
          </div>
        </div>
      )}
      {(isMobileLayout || isAndroidNative) &&
        updateInfo?.updateAvailable &&
        !dismissedUpdateBanner && (
        <div className="update-banner">
          <div className="update-banner-left">
            <Download size={14} color="var(--accent)" />
            <strong>
              Доступно обновление Velox IDE v{updateInfo.latestVersion}
            </strong>
            <span>(текущая v{updateInfo.currentVersion})</span>
            {updateProgress && (
              <span className="update-banner-progress">
                {updateProgress.stage} ({Math.round(updateProgress.percent)}%)
              </span>
            )}
          </div>
          <div className="update-banner-actions">
            {updateInfo.downloadUrl ? (
              <>
                <button
                  className="primary-btn"
                  disabled={Boolean(updateProgress)}
                  onClick={() => void installAvailableUpdate()}
                >
                  {updateProgress
                    ? `Загрузка ${Math.round(updateProgress.percent)}%`
                    : updateInfo.platform === "android"
                    ? "Установить APK"
                    : "Обновить и перезапустить"}
                </button>
                {updateInfo.platform === "android" && (
                  <button
                    className="secondary-btn"
                    onClick={() => {
                      const url = updateInfo.downloadUrl || updateInfo.htmlUrl;
                      const bridge = (
                        window as unknown as {
                          VeloxAndroidUpdater?: { openUrl?: (u: string) => void };
                        }
                      ).VeloxAndroidUpdater;
                      if (bridge?.openUrl) bridge.openUrl(url);
                      else window.open(url, "_blank", "noopener,noreferrer");
                    }}
                  >
                    Браузер
                  </button>
                )}
              </>
            ) : (
              <a
                className="secondary-btn"
                href={updateInfo.htmlUrl}
                target="_blank"
                rel="noreferrer"
              >
                Открыть релиз на GitHub
              </a>
            )}
            <button
              className="icon-btn"
              onClick={() => setDismissedUpdateBanner(true)}
              title="Скрыть баннер"
            >
              <X size={13} />
            </button>
          </div>
        </div>
      )}
      {isMacDockLayout && settings.showStatusBar && (
        <StatusBar
          position="top"
          brandText={settings.statusBarBrandText}
          hiddenIds={settings.statusBarHiddenIds ?? []}
          onToggleHiddenId={handleToggleStatusBarItem}
          onResetHiddenIds={() =>
            updateSettings({ ...settings, statusBarHiddenIds: [] })
          }
          ideMode={settings.ideMode}
          language={settings.language}
          workspacePath={workspacePath}
          branch={gitStatus?.branch ?? ""}
          isGitRepo={Boolean(gitStatus?.isRepo)}
          cursorLine={cursorPos.line}
          cursorCol={cursorPos.col}
          tabSize={settings.editorTabSize}
          languageLabel={activeLang}
          errorCount={errorCount}
          warningCount={warningCount}
          statusMessage={statusMessage}
          currentVersion={currentVersion}
          updateAvailableVersion={
            updateInfo?.updateAvailable ? updateInfo.latestVersion : null
          }
          proxyEnabled={Boolean(settings.proxy?.enabled && settings.proxy?.host)}
          discordStatus={discordStatus}
          collabActive={collabSnapshot.active}
          collabCount={collabSnapshot.participants.length}
          webSessionInfo={
            isWebClient && webPingInfo?.authorized
              ? {
                  userLabel:
                    webPingInfo.user?.login ||
                    webPingInfo.user?.name ||
                    "Session",
                  networkLabel:
                    webPingInfo.clientNetwork === "tailscale"
                      ? "Tailscale"
                      : webPingInfo.clientNetwork === "loopback"
                      ? "Local"
                      : "LAN",
                  method: webPingInfo.user?.method || "Auth",
                }
              : null
          }
          onLogoutWeb={() => void logoutWebSession()}
          extensionStatusItems={extStatusItems}
          onRunExtensionCommand={(cmdId) =>
            void extensionRuntime.executeCommand(cmdId)
          }
          onSelectMode={(m) => toggleIdeMode(m)}
          onToggleLanguage={() =>
            updateSettings({
              ...settings,
              language: settings.language === "ru" ? "en" : "ru",
            })
          }
          onInstallOrCheckUpdate={() => {
            if (updateInfo?.updateAvailable) {
              openSettingsTab();
              window.setTimeout(() => {
                window.dispatchEvent(
                  new CustomEvent("velox-open-settings-category", {
                    detail: { category: "updates" },
                  })
                );
              }, 40);
            } else {
              void checkForUpdates(false);
            }
          }}
          onToggleTerminal={() => {
            setBottomPanelMode("terminal");
            setBottomPanelOpen((v) => !v);
          }}
          onOpenBrowser={() => openBrowserTab()}
          onOpenCollab={() => {
            setSidebarView("collab");
            setSidebarOpen(true);
            setUnreadCollabChat(0);
          }}
          onOpenDiscordSettings={() => {
            openSettingsTab();
            window.setTimeout(() => {
              window.dispatchEvent(
                new CustomEvent("velox-open-settings-category", {
                  detail: { category: "discord" },
                })
              );
            }, 40);
          }}
          onOpenProblems={() => {
            setBottomPanelMode("problems");
            setBottomPanelOpen(true);
          }}
          onOpenGit={() => {
            setSidebarView("git");
            setSidebarOpen(true);
            void refreshGit();
          }}
          onOpenSettings={openSettingsTab}
          onOpenGuides={openGuidesTab}
          onOpenQuickOpen={() => {
            if (
              workspacePath ||
              (collabSnapshot.active && collabSnapshot.mode === "guest")
            ) {
              if (workspacePath) void refreshWorkspaceIndex();
              setQuickOpenVisible(true);
            } else {
              void handleOpenFolder();
            }
          }}
        />
      )}
      {isMobileLayout && (
        <MobileHeader
          isTablet={isTabletLayout}
          workspacePath={workspacePath}
          gitBranch={gitStatus?.branch ?? ""}
          activeTitle={activeTab?.title ?? null}
          activeDirty={Boolean(activeTab?.dirty)}
          ideMode={settings.ideMode}
          language={settings.language}
          sidebarOpen={sidebarOpen}
          javaRunning={javaRunning}
          aiRunning={aiRunning}
          linuxSupported={linuxSupported}
          errorCount={errorCount}
          warningCount={warningCount}
          onToggleSidebar={() =>
            setSidebarOpen((v) => {
              const next = !v;
              if (next) setRefreshToken((t) => t + 1);
              return next;
            })
          }
          onOpenQuickOpen={() => {
            if (workspacePath || (collabSnapshot.active && collabSnapshot.mode === "guest")) {
              if (workspacePath) void refreshWorkspaceIndex();
              setQuickOpenVisible(true);
            } else {
              void handleOpenFolder();
            }
          }}
          onSave={() => {
            if (activeTabId) void saveTab(activeTabId);
          }}
          onOpenAi={() => {
            setSidebarView("ai");
            setSidebarOpen(true);
          }}
          onSelectMode={(m) => toggleIdeMode(m)}
          onOpenProjects={() => void handleOpenFolder()}
          onRunJava={() => {
            if (settings.ideMode === "pycharm") {
              handleRunPythonSelected();
            } else if (settings.ideMode === "android") {
              handleRunAndroidSelected();
            } else {
              handleRunSelected();
            }
          }}
          onStopRun={() => void handleStopPythonOrJava()}
          onOpenLinuxTerminal={() => {
            const existing = terminalTabs.find(
              (t) => t.shellOverride === "linux" && !t.exited
            );
            if (existing) {
              setActiveTerminalId(existing.id);
              setBottomPanelMode("terminal");
              setBottomPanelOpen(true);
            } else {
              addLinuxTerminalTab();
            }
          }}
          onOpenProblems={() => {
            setBottomPanelMode("problems");
            setBottomPanelOpen(true);
          }}
        />
      )}
      {settings.ideMode === "android" && !isMobileLayout && (
        <AndroidStudioToolbar
          workspacePath={workspacePath}
          androidInfo={androidInfo}
          runConfigs={androidRunConfigs}
          selectedConfigId={selectedAndroidConfigId}
          selectedDeviceSerial={selectedDeviceSerial}
          running={javaRunning}
          gitBranch={gitStatus?.branch ?? ""}
          isGitRepo={Boolean(gitStatus?.isRepo)}
          activeIsAndroidCode={activeIsAndroidCode}
          settings={settings}
          onSelectConfig={setSelectedAndroidConfigId}
          onSelectDevice={setSelectedDeviceSerial}
          onRunSelected={handleRunAndroidSelected}
          onStopRun={() => void handleStopPythonOrJava()}
          onBuildDebugApk={() =>
            void launchAndroidAction("build", "build_debug", "assembleDebug")
          }
          onGradleSync={() => void launchAndroidAction("build", "gradle_sync")}
          onOpenLogcat={() => void handleStartLogcat()}
          onTakeScreenshot={() => void launchAndroidAction("run", "adb_screenshot")}
          onOpenSearchEverywhere={() => {
            if (workspacePath) void refreshWorkspaceIndex();
            setSearchEverywhereOpen(true);
          }}
          onOpenNewProject={() => setNewAndroidProjOpen(true)}
          onOpenNewComponent={() => setNewAndroidCompOpen(true)}
          onOpenGenerate={() => setAndroidGenOpen(true)}
          onOrganizeImports={handleOrganizeKotlinImports}
          onFormatKotlin={handleFormatKotlin}
          onOpenRename={handleRenameSymbol}
          onOpenDeviceManager={() => {
            setSidebarView("android");
            setSidebarOpen(true);
          }}
          onRefreshAndroid={() => void refreshAndroidProject()}
          onOpenGit={() => {
            setSidebarView("git");
            setSidebarOpen(true);
            void refreshGit();
          }}
          onOpenAi={() => {
            setSidebarView("ai");
            setSidebarOpen(true);
          }}
          onOpenSettings={openSettingsTab}
          onSwitchMode={(m) => toggleIdeMode(m)}
        />
      )}
      {settings.ideMode === "pycharm" && !isMobileLayout && (
        <PyCharmToolbar
          workspacePath={workspacePath}
          pythonInfo={pythonInfo}
          runConfigs={pythonRunConfigs}
          selectedConfigId={selectedPyConfigId}
          running={javaRunning}
          gitBranch={gitStatus?.branch ?? ""}
          isGitRepo={Boolean(gitStatus?.isRepo)}
          activeIsPython={activeIsPython}
          settings={settings}
          onSelectConfig={setSelectedPyConfigId}
          onRunSelected={handleRunPythonSelected}
          onStopRun={() => void handleStopPythonOrJava()}
          onRunTests={() => void launchPythonAction("run", "test", null)}
          onLintWorkspace={() => void launchPythonAction("build", "lint_ruff")}
          onCreateVenv={() => void launchPythonAction("build", "create_venv")}
          onOpenSearchEverywhere={() => {
            if (workspacePath) void refreshWorkspaceIndex();
            setSearchEverywhereOpen(true);
          }}
          onOpenNewProject={() => setNewPyProjectOpen(true)}
          onOpenNewPythonFile={() => setNewPyFileOpen(true)}
          onOpenGenerate={() => setPyGenerateOpen(true)}
          onOrganizeImports={handleOrganizePythonImports}
          onFormatPython={handleFormatPython}
          onOpenRename={handleRenameSymbol}
          onOpenPythonPackages={() => {
            setSidebarView("python");
            setSidebarOpen(true);
          }}
          onOpenPythonConsole={() => {
            setBottomPanelMode("terminal");
            setBottomPanelOpen(true);
          }}
          onRefreshPython={() => void refreshPythonProject()}
          onOpenGit={() => {
            setSidebarView("git");
            setSidebarOpen(true);
            void refreshGit();
          }}
          onOpenAi={() => {
            setSidebarView("ai");
            setSidebarOpen(true);
          }}
          onOpenSettings={openSettingsTab}
          onSwitchMode={(m) => toggleIdeMode(m)}
        />
      )}
      {settings.ideMode === "idea" && !isMobileLayout && (
        <IdeaToolbar
          workspacePath={workspacePath}
          javaInfo={javaInfo}
          runConfigs={runConfigs}
          selectedConfigId={selectedRunConfigId}
          running={javaRunning}
          gitBranch={gitStatus?.branch ?? ""}
          isGitRepo={Boolean(gitStatus?.isRepo)}
          activeIsJava={activeIsJava}
          settings={settings}
          onSelectConfig={setSelectedRunConfigId}
          onRunSelected={handleRunSelected}
          onStopRun={() => void handleStopJavaRun()}
          onBuildProject={() => void launchJavaAction("build", "build")}
          onRunTests={() => void launchJavaAction("run", "test", null)}
          onOpenSearchEverywhere={() => {
            if (workspacePath) void refreshWorkspaceIndex();
            setSearchEverywhereOpen(true);
          }}
          onOpenNewProject={() => setNewProjectModalOpen(true)}
          onOpenNewJavaClass={() => setNewClassModalOpen(true)}
          onOpenGenerate={() => setGenerateModalOpen(true)}
          onOrganizeImports={handleOrganizeImports}
          onFormatJava={handleFormatJava}
          onOpenRename={handleRenameSymbol}
          onRefreshJava={() => void refreshJavaProject()}
          onOpenGit={() => {
            setSidebarView("git");
            setSidebarOpen(true);
            void refreshGit();
          }}
          onOpenAi={() => {
            setSidebarView("ai");
            setSidebarOpen(true);
          }}
          onOpenSettings={openSettingsTab}
          onSwitchMode={(m) => toggleIdeMode(m)}
        />
      )}
      {hasWallpaper && (
        <div
          className="ide-wallpaper-layer"
          style={{
            backgroundImage: wallpaperCssValue,
            backgroundSize:
              settings.backgroundImage === "preset:cybergrid"
                ? "48px 48px, 48px 48px, 100% 100%, 100% 100%"
                : settings.backgroundSize,
            backgroundPosition: "center",
            backgroundRepeat:
              settings.backgroundImage === "preset:cybergrid"
                ? "repeat, repeat, no-repeat, no-repeat"
                : "no-repeat",
            filter: `blur(${settings.backgroundBlur}px) brightness(${settings.backgroundBrightness})`,
          }}
        />
      )}
      <div
        className={`ide-main ${
          !isMobileLayout && settings.sidebarPosition === "right"
            ? "sidebar-right"
            : ""
        }`}
      >
        {!isMobileLayout && (
          <>
            {!isMacDockLayout && activityBarEl}
            {sidebarEl}
          </>
        )}

        {isTabletLayout && (
          <>
            <TabletNavRail
              activeView={sidebarView}
              sidebarOpen={sidebarOpen}
              terminalOpen={bottomPanelOpen}
              gitChangesCount={gitChangesCount}
              mcpConnectedCount={connectedMcpServers.length}
              extensionsCount={installedExtensions.filter((e) => e.enabled).length}
              collabBadgeCount={unreadCollabChat}
              collabActive={collabSnapshot.active}
              browserActive={activeTab?.kind === "browser"}
              settingsActive={activeTab?.kind === "settings"}
              guidesActive={activeTab?.kind === "guides"}
              ideaMode={settings.ideMode === "idea"}
              pycharmMode={settings.ideMode === "pycharm"}
              androidMode={settings.ideMode === "android"}
              aiRunning={aiRunning}
              linuxSupported={linuxSupported}
              language={settings.language}
              onSelectView={(view) => {
                if (view === "collab") setUnreadCollabChat(0);
                handleSelectSidebar(view);
              }}
              onToggleTerminal={() => {
                setBottomPanelMode("terminal");
                setBottomPanelOpen((v) => !v);
              }}
              onOpenLinuxTerminal={() => {
                const existing = terminalTabs.find(
                  (t) => t.shellOverride === "linux" && !t.exited
                );
                if (existing) {
                  setActiveTerminalId(existing.id);
                  setBottomPanelMode("terminal");
                  setBottomPanelOpen(true);
                } else {
                  addLinuxTerminalTab();
                }
              }}
              onOpenBrowser={() => openBrowserTab()}
              onOpenFolder={() => void handleOpenFolder()}
              onOpenSettings={openSettingsTab}
              onOpenGuides={openGuidesTab}
            />
            {isTabletLandscape ? (
              sidebarEl
            ) : (
              <div
                className={`mobile-drawer-overlay tablet-sheet ${
                  sidebarOpen ? "open" : "closed"
                }`}
                onClick={() => setSidebarOpen(false)}
              >
                <div
                  className="mobile-drawer"
                  onClick={(e) => e.stopPropagation()}
                >
                  <MobileDrawerHeader
                    activeView={sidebarView}
                    ideMode={settings.ideMode}
                    language={settings.language}
                    gitChangesCount={gitChangesCount}
                    aiRunning={aiRunning}
                    onSelectView={(view) => {
                      if (view === "collab") setUnreadCollabChat(0);
                      setSidebarView(view);
                    }}
                    onClose={() => setSidebarOpen(false)}
                  />
                  {sidebarEl}
                </div>
              </div>
            )}
          </>
        )}

        {isPhoneLayout && (
          <div
            className={`mobile-drawer-overlay ${sidebarOpen ? "open" : "closed"}`}
            onClick={() => setSidebarOpen(false)}
          >
            <div
              className="mobile-drawer"
              onClick={(e) => e.stopPropagation()}
            >
              <MobileDrawerHeader
                activeView={sidebarView}
                ideMode={settings.ideMode}
                language={settings.language}
                gitChangesCount={gitChangesCount}
                aiRunning={aiRunning}
                onSelectView={(view) => {
                  if (view === "collab") setUnreadCollabChat(0);
                  setSidebarView(view);
                }}
                onClose={() => setSidebarOpen(false)}
              />
              {sidebarEl}
            </div>
          </div>
        )}

        <main className="workspace-column">
          <div className="editor-area">
            {isMacDockLayout && tabs.length === 0 && (
              <div className="macos-editor-windowbar">
                <div className="macos-tabs-leading">
                  <div className="macos-traffic-lights" aria-label="Editor Window Controls">
                    <button
                      type="button"
                      className="macos-tl close"
                      title={settings.language === "ru" ? "Скрыть терминал" : "Close Drawer"}
                      onClick={() => setBottomPanelOpen(false)}
                    />
                    <button
                      type="button"
                      className="macos-tl minimize"
                      title={settings.language === "ru" ? "Скрыть/показать боковую панель" : "Toggle Sidebar"}
                      onClick={() => setSidebarOpen((v) => !v)}
                    />
                    <button
                      type="button"
                      className="macos-tl zoom"
                      title={settings.language === "ru" ? "Фокус на редакторе" : "Focus Editor"}
                      onClick={() => {
                        setSidebarOpen((v) => !v);
                        setBottomPanelOpen(false);
                      }}
                    />
                  </div>
                  <button
                    type="button"
                    className={`macos-sidebar-toggle ${sidebarOpen ? "active" : ""}`}
                    onClick={() => setSidebarOpen((v) => !v)}
                    title={settings.language === "ru" ? "Боковая панель" : "Toggle Sidebar"}
                  >
                    <PanelLeft size={14} />
                  </button>
                </div>
                <div className="macos-editor-windowtitle">
                  {settings.windowTitle &&
                  settings.windowTitle.trim() !== "Velox IDE"
                    ? resolvedWindowTitle
                    : workspacePath
                    ? workspacePath.split("/").pop() || "Velox Studio"
                    : "Velox Studio"}
                </div>
                <div style={{ width: 72 }} />
              </div>
            )}
            {tabs.length > 0 && (
              <div className="editor-tabs">
                {isMacDockLayout && (
                  <div className="macos-tabs-leading">
                    <div className="macos-traffic-lights" aria-label="Editor Window Controls">
                      <button
                        type="button"
                        className="macos-tl close"
                        title={settings.language === "ru" ? "Закрыть вкладку" : "Close Active Tab"}
                        onClick={() => {
                          if (activeTabId) closeTab(activeTabId);
                        }}
                      />
                      <button
                        type="button"
                        className="macos-tl minimize"
                        title={settings.language === "ru" ? "Свернуть терминал" : "Toggle Terminal"}
                        onClick={() => setBottomPanelOpen((v) => !v)}
                      />
                      <button
                        type="button"
                        className="macos-tl zoom"
                        title={settings.language === "ru" ? "Режим фокуса" : "Focus Mode"}
                        onClick={() => {
                          setSidebarOpen((v) => !v);
                          setBottomPanelOpen(false);
                        }}
                      />
                    </div>
                    <button
                      type="button"
                      className={`macos-sidebar-toggle ${sidebarOpen ? "active" : ""}`}
                      onClick={() => setSidebarOpen((v) => !v)}
                      title={settings.language === "ru" ? "Боковая панель" : "Toggle Sidebar"}
                    >
                      <PanelLeft size={14} />
                    </button>
                  </div>
                )}
                {tabs.map((tab) => (
                  <div
                    key={tab.id}
                    className={`editor-tab ${
                      tab.id === activeTabId ? "active" : ""
                    }`}
                    onClick={() => setActiveTabId(tab.id)}
                    onMouseDown={(e) => {
                      if (e.button === 1) {
                        e.preventDefault();
                        closeTab(tab.id);
                      }
                    }}
                    title={tab.path}
                  >
                    {tab.kind === "diff" ? (
                      <GitCompare size={13} color="#e5c07b" />
                    ) : tab.kind === "settings" ? (
                      <Settings size={13} color="var(--accent)" />
                    ) : tab.kind === "guides" ? (
                      <BookOpen size={13} color="var(--accent)" />
                    ) : tab.kind === "browser" ? (
                      <Globe size={13} color="var(--accent)" />
                    ) : (
                      <FileIcon
                        name={tab.title}
                        isDir={false}
                        pack={settings.iconPack}
                        size="small"
                      />
                    )}
                    <span className="editor-tab-title">{tab.title}</span>
                    {tab.dirty && <span className="dirty-dot" />}
                    {settings.showTabCloseButtons && (
                      <button
                        className="tab-close-btn"
                        onClick={(e) => {
                          e.stopPropagation();
                          closeTab(tab.id);
                        }}
                        title="Close (Ctrl+W)"
                      >
                        <X size={12} />
                      </button>
                    )}
                  </div>
                ))}

                {activeTab?.kind === "file" &&
                  /\.(html?|svg|md|markdown)$/i.test(activeTab.path) && (
                    <div className="html-mode-switcher">
                      {(
                        [
                          ["code", ui.langCode === "RU" ? "Код" : "Code"],
                          ["split", "Split"],
                          ["preview", ui.langCode === "RU" ? "Превью" : "Preview"],
                        ] as const
                      ).map(([modeId, lbl]) => {
                        const cur = activeTab.htmlViewMode ?? "code";
                        return (
                          <button
                            key={modeId}
                            className={`html-mode-btn ${cur === modeId ? "active" : ""}`}
                            onClick={() =>
                              setTabs((prev) =>
                                prev.map((t) =>
                                  t.id === activeTab.id
                                    ? { ...t, htmlViewMode: modeId }
                                    : t
                                )
                              )
                            }
                            title={
                              /\.(md|markdown)$/i.test(activeTab.path)
                                ? "Markdown Live Preview Mode"
                                : "HTML Live Preview Mode"
                            }
                          >
                            {modeId === "preview" && <Eye size={11} />}
                            <span>{lbl}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                {activeIsAndroidDesignable && activeTab && (
                  <div className="html-mode-switcher">
                    {(
                      [
                        ["code", ui.langCode === "RU" ? "Код" : "Code"],
                        ["split", "Split"],
                        ["design", "Design"],
                      ] as const
                    ).map(([modeId, lbl]) => {
                      const cur = activeTab.androidViewMode ?? "code";
                      return (
                        <button
                          key={modeId}
                          className={`html-mode-btn ${cur === modeId ? "active" : ""}`}
                          onClick={() =>
                            setTabs((prev) =>
                              prev.map((t) =>
                                t.id === activeTab.id
                                  ? { ...t, androidViewMode: modeId }
                                  : t
                              )
                            )
                          }
                          title="Android Studio Compose / XML Layout Preview"
                        >
                          {modeId === "design" && <Smartphone size={11} color="#3ddc84" />}
                          <span>{lbl}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {settings.showBreadcrumbs && breadcrumbs && (
              <div className="breadcrumbs-bar">
                {breadcrumbs.map((segment, idx) => (
                  <span key={`${segment}-${idx}`} className="breadcrumb-seg">
                    {idx > 0 && <span className="breadcrumb-sep">/</span>}
                    <span>{segment}</span>
                  </span>
                ))}
              </div>
            )}

            <div className="editor-stage">
              {!activeTab ? (
                  settings.ideMode === "android" ? (
                    <div className="welcome-screen">
                      <div className="idea-welcome-badge android">
                        <Smartphone size={15} />
                        <span>{ui.androidWelcomeBadge}</span>
                      </div>
                      <div className="welcome-logo">VELOX ANDROID STUDIO</div>
                      <p className="welcome-subtitle">{ui.androidWelcomeSubtitle}</p>
                      <div className="idea-env-strip">
                        <span>SDK: {androidInfo?.sdkPath ? "Ready" : "Not set"}</span>
                        <span>·</span>
                        <span>ADB: {androidInfo?.devices.length ?? 0} device(s)</span>
                        <span>·</span>
                        <span>AVD: {androidInfo?.avds.length ?? 0}</span>
                        <span>·</span>
                        <span>
                          UI: {(androidInfo?.uiToolkit || "none").toUpperCase()}
                        </span>
                      </div>
                      <div className="welcome-actions">
                        <button
                          className="welcome-card"
                          onClick={() => setNewAndroidProjOpen(true)}
                        >
                          <Hammer size={18} color="#3ddc84" />
                          <div>
                            <strong>{ui.androidNewProject}</strong>
                            <span>Jetpack Compose / Views XML</span>
                          </div>
                        </button>
                        <button
                          className="welcome-card"
                          onClick={() => void handleOpenFolder()}
                        >
                          <FolderOpen size={18} />
                          <div>
                            <strong>{ui.androidOpenProject}</strong>
                            <span>Ctrl+O</span>
                          </div>
                        </button>
                        <button
                          className="welcome-card"
                          onClick={() => setNewAndroidCompOpen(true)}
                        >
                          <FilePlus2 size={18} />
                          <div>
                            <strong>{ui.androidNewComponent}</strong>
                            <span>Activity / Composable / Layout XML</span>
                          </div>
                        </button>
                        <button
                          className="welcome-card"
                          onClick={() => {
                            setSidebarView("android");
                            setSidebarOpen(true);
                          }}
                        >
                          <Smartphone size={18} color="#3ddc84" />
                          <div>
                            <strong>{ui.androidDeviceTool}</strong>
                            <span>ADB / AVD / Gradle Tasks</span>
                          </div>
                        </button>
                        <button
                          className="welcome-card"
                          onClick={() => void handleStartLogcat()}
                        >
                          <Terminal size={18} color="#3ddc84" />
                          <div>
                            <strong>Logcat Monitor</strong>
                            <span>Live Device & App Logs</span>
                          </div>
                        </button>
                        <button
                          className="welcome-card"
                          onClick={() => {
                            if (workspacePath) void refreshWorkspaceIndex();
                            setSearchEverywhereOpen(true);
                          }}
                        >
                          <Search size={18} />
                          <div>
                            <strong>{ui.ideaSearchEverywhere}</strong>
                            <span>Shift+Shift</span>
                          </div>
                        </button>
                      </div>
                    </div>
                  ) : settings.ideMode === "pycharm" ? (
                    <div className="welcome-screen">
                      <div className="idea-welcome-badge pycharm">
                        <Code2 size={15} />
                        <span>{ui.pycharmWelcomeBadge}</span>
                      </div>
                      <div className="welcome-logo">VELOX PYCHARM</div>
                      <p className="welcome-subtitle">{ui.pycharmWelcomeSubtitle}</p>
                      <div className="idea-env-strip">
                        <span>Python: {pythonInfo?.pythonVersion || "—"}</span>
                        <span>·</span>
                        <span>{pythonInfo?.venvActive ? ".venv Active" : "Global Env"}</span>
                        <span>·</span>
                        <span>
                          Packages: {pythonInfo?.packages.length ?? 0} · Tests:{" "}
                          {pythonInfo?.testFiles.length ?? 0}
                        </span>
                      </div>
                      <div className="welcome-actions">
                        <button
                          className="welcome-card"
                          onClick={() => setNewPyProjectOpen(true)}
                        >
                          <Hammer size={18} />
                          <div>
                            <strong>{ui.pycharmNewProject}</strong>
                            <span>Pure / FastAPI / Flask / Pytest</span>
                          </div>
                        </button>
                        <button
                          className="welcome-card"
                          onClick={() => void handleOpenFolder()}
                        >
                          <FolderOpen size={18} />
                          <div>
                            <strong>{ui.pycharmOpenProject}</strong>
                            <span>Ctrl+O</span>
                          </div>
                        </button>
                        <button
                          className="welcome-card"
                          onClick={() => setNewPyFileOpen(true)}
                        >
                          <FilePlus2 size={18} />
                          <div>
                            <strong>{ui.pycharmNewFile}</strong>
                            <span>Script / Dataclass / Pytest</span>
                          </div>
                        </button>
                        <button
                          className="welcome-card"
                          onClick={() => {
                            if (workspacePath) void refreshWorkspaceIndex();
                            setSearchEverywhereOpen(true);
                          }}
                        >
                          <Search size={18} />
                          <div>
                            <strong>{ui.ideaSearchEverywhere}</strong>
                            <span>Shift+Shift</span>
                          </div>
                        </button>
                        <button
                          className="welcome-card"
                          onClick={() => {
                            setSidebarView("python");
                            setSidebarOpen(true);
                          }}
                        >
                          <Package size={18} />
                          <div>
                            <strong>{ui.pycharmPackagesTool}</strong>
                            <span>pip / .venv / pytest</span>
                          </div>
                        </button>
                        <button
                          className="welcome-card"
                          onClick={() => {
                            setBottomPanelMode("terminal");
                            setBottomPanelOpen(true);
                          }}
                        >
                          <FlaskConical size={18} />
                          <div>
                            <strong>{ui.pycharmConsole}</strong>
                            <span>Python REPL / Terminal</span>
                          </div>
                        </button>
                      </div>
                    </div>
                  ) : settings.ideMode === "idea" ? (
                  <div className="welcome-screen">
                    <div className="idea-welcome-badge">
                      <Coffee size={15} />
                      <span>{ui.ideaWelcomeBadge}</span>
                    </div>
                    <div className="welcome-logo">VELOX IDEA</div>
                    <p className="welcome-subtitle">{ui.ideaWelcomeSubtitle}</p>
                    <div className="idea-env-strip">
                      <span>JDK: {javaInfo?.javacVersion || "—"}</span>
                      <span>·</span>
                      <span>Build: {(javaInfo?.buildSystem || "none").toUpperCase()}</span>
                      <span>·</span>
                      <span>
                        Main: {javaInfo?.mainClasses.length ?? 0} · Tests:{" "}
                        {javaInfo?.testClasses.length ?? 0}
                      </span>
                    </div>
                    <div className="welcome-actions">
                      <button
                        className="welcome-card"
                        onClick={() => setNewProjectModalOpen(true)}
                      >
                        <Hammer size={18} />
                        <div>
                          <strong>{ui.ideaNewProject}</strong>
                          <span>Maven / Gradle / JDK</span>
                        </div>
                      </button>
                      <button
                        className="welcome-card"
                        onClick={() => void handleOpenFolder()}
                      >
                        <FolderOpen size={18} />
                        <div>
                          <strong>{ui.ideaOpenProject}</strong>
                          <span>Ctrl+O</span>
                        </div>
                      </button>
                      <button
                        className="welcome-card"
                        onClick={() => setNewClassModalOpen(true)}
                      >
                        <FilePlus2 size={18} />
                        <div>
                          <strong>{ui.ideaNewClass}</strong>
                          <span>Class / Record / Test</span>
                        </div>
                      </button>
                      <button
                        className="welcome-card"
                        onClick={() => {
                          if (workspacePath) void refreshWorkspaceIndex();
                          setSearchEverywhereOpen(true);
                        }}
                      >
                        <Search size={18} />
                        <div>
                          <strong>{ui.ideaSearchEverywhere}</strong>
                          <span>Shift+Shift</span>
                        </div>
                      </button>
                      <button
                        className="welcome-card"
                        onClick={() => {
                          setSidebarView("maven");
                          setSidebarOpen(true);
                        }}
                      >
                        <Layers size={18} />
                        <div>
                          <strong>{ui.ideaMavenTool}</strong>
                          <span>Maven / Gradle</span>
                        </div>
                      </button>
                      <button
                        className="welcome-card"
                        onClick={() => toggleIdeMode("standard")}
                      >
                        <Wand2 size={18} />
                        <div>
                          <strong>{ui.ideaSwitchStandard}</strong>
                          <span>VS Code Mode</span>
                        </div>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="welcome-screen">
                    {isMacDockLayout && (
                      <div className="macos-welcome-eyebrow">
                        <span>macOS Sequoia Edition</span>
                      </div>
                    )}
                    <div className="welcome-logo">VELOX IDE</div>
                    <p className="welcome-subtitle">{ui.welcomeSubtitle}</p>
                    <div className="welcome-actions">
                    <button
                      className="welcome-card"
                      onClick={() => void handleOpenFolder()}
                    >
                      <FolderOpen size={18} />
                      <div>
                        <strong>{ui.welcomeOpenFolder}</strong>
                        <span>
                          {isMobileLayout
                            ? settings.language === "ru"
                              ? "Проводник и проекты"
                              : "Projects & storage"
                            : "Ctrl+O"}
                        </span>
                      </div>
                    </button>
                    <button
                      className="welcome-card"
                      onClick={() => {
                        setSidebarView("ai");
                        setSidebarOpen(true);
                      }}
                    >
                      <Sparkles size={18} />
                      <div>
                        <strong>{ui.welcomeAiAgent}</strong>
                        <span>
                          {isMobileLayout
                            ? settings.language === "ru"
                              ? "Код, автономный режим и MCP"
                              : "Coding assistant & MCP"
                            : "Ctrl+Shift+A"}
                        </span>
                      </div>
                    </button>
                    <button
                      className="welcome-card"
                      onClick={() => {
                        if (workspacePath || (collabSnapshot.active && collabSnapshot.mode === "guest")) {
                          if (workspacePath) void refreshWorkspaceIndex();
                          setQuickOpenVisible(true);
                        } else {
                          notify(ui.searchEmpty);
                        }
                      }}
                    >
                      <Search size={18} />
                      <div>
                        <strong>{ui.welcomeQuickOpen}</strong>
                        <span>
                          {isMobileLayout
                            ? settings.language === "ru"
                              ? "Быстрый переход к файлу"
                              : "Jump to file"
                            : "Ctrl+P"}
                        </span>
                      </div>
                    </button>
                    <button
                      className="welcome-card"
                      onClick={() => {
                        setBottomPanelMode("terminal");
                        setBottomPanelOpen(true);
                      }}
                    >
                      <Terminal size={18} />
                      <div>
                        <strong>{ui.welcomeTerminal}</strong>
                        <span>
                          {isMobileLayout
                            ? settings.language === "ru"
                              ? "Shell и Linux-контейнер"
                              : "Shell & Linux container"
                            : "Ctrl+`"}
                        </span>
                      </div>
                    </button>
                    <button className="welcome-card" onClick={openSettingsTab}>
                      <Settings size={18} />
                      <div>
                        <strong>{ui.welcomeCustomize}</strong>
                        <span>
                          {isMobileLayout
                            ? settings.language === "ru"
                              ? "Темы, шрифты, прокси, Linux"
                              : "Themes, fonts, proxy, Linux"
                            : "Ctrl+,"}
                        </span>
                      </div>
                    </button>
                    <button className="welcome-card" onClick={openGuidesTab}>
                      <BookOpen size={18} />
                      <div>
                        <strong>{ui.welcomeGuides}</strong>
                        <span>
                          {isMobileLayout
                            ? settings.language === "ru"
                              ? "Справка по всем возможностям"
                              : "Built-in documentation"
                            : "F1"}
                        </span>
                      </div>
                    </button>
                  </div>
                </div>
                )
              ) : activeTab.kind === "settings" ? (
                <Suspense fallback={null}>
                <SettingsView
                  settings={settings}
                  workspacePath={workspacePath}
                  updateInfo={updateInfo}
                  checkingUpdate={checkingUpdate}
                  updateProgress={updateProgress}
                  updateError={updateError}
                  onCheckUpdates={() => void checkForUpdates(false)}
                  onInstallUpdate={() => void installAvailableUpdate()}
                  onUpdateSettings={updateSettings}
                  onOpenWorkspace={(dir) => {
                    setWorkspacePath(dir);
                    setTabs((prev) =>
                      prev.filter((t) => t.kind === "settings" || t.kind === "guides")
                    );
                    setActiveTabId(null);
                    setDiagnosticsByFile({});
                    setSidebarView("explorer");
                    setSidebarOpen(true);
                    setRefreshToken((t) => t + 1);
                  }}
                  onWorkspaceChanged={handleWorkspaceChanged}
                  isDesktop={!isMobileLayout && !isAndroidNative}
                  onOpenExperimental={(tool) => {
                    if (tool === "canvas") setArchCanvasOpen(true);
                    else if (tool === "presets") {
                      setApiPresetsTargetDir(workspacePath);
                      setApiPresetsOpen(true);
                    } else if (tool === "alternatives") setAlternativesOpen(true);
                    else if (tool === "runtime") setRuntimeMapOpen(true);
                  }}
                  onOpenFile={(p) => void openFileTab(p)}
                  onOpenLinuxTerminal={() => {
                    const existing = terminalTabs.find(
                      (t) => t.shellOverride === "linux" && !t.exited
                    );
                    if (existing) {
                      setActiveTerminalId(existing.id);
                      setBottomPanelMode("terminal");
                      setBottomPanelOpen(true);
                    } else {
                      addLinuxTerminalTab();
                    }
                  }}
                  onNotify={notify}
                />
                </Suspense>
              ) : activeTab.kind === "guides" ? (
                <Suspense fallback={null}>
                <GuidesView
                  onOpenSettings={openSettingsTab}
                  onOpenAi={() => {
                    setSidebarView("ai");
                    setSidebarOpen(true);
                  }}
                  onOpenMcp={() => {
                    setSidebarView("mcp");
                    setSidebarOpen(true);
                  }}
                  onOpenTerminal={() => {
                    setBottomPanelMode("terminal");
                    setBottomPanelOpen(true);
                  }}
                  onOpenGit={() => {
                    setSidebarView("git");
                    setSidebarOpen(true);
                    void refreshGit();
                  }}
                  onOpenFolder={() => void handleOpenFolder()}
                />
                </Suspense>
              ) : activeTab.kind === "browser" ? (
                <Suspense fallback={null}>
                <BuiltInBrowser
                  initialUrl={activeTab.browserUrl}
                  initialHtmlSnapshot={browserSnapshotHtml}
                  language={settings.language}
                />
                </Suspense>
              ) : activeTab.kind === "diff" ? (
                <DiffViewer
                  filePath={activeTab.path}
                  staged={Boolean(activeTab.diffStaged)}
                  diff={activeTab.content}
                  language={settings.language}
                />
              ) : /\.(html?|svg|md|markdown)$/i.test(activeTab.path) &&
                (activeTab.htmlViewMode ?? "code") !== "code" ? (
                <div
                  className={`html-split-container mode-${
                    activeTab.htmlViewMode ?? "code"
                  }`}
                >
                  {activeTab.htmlViewMode === "split" && (
                    <div className="html-split-code">
                      <CodeEditor
                        tabId={activeTab.id}
                        filePath={activeTab.path}
                        workspacePath={workspacePath}
                        content={activeTab.content}
                        jumpLine={activeTab.jumpLine}
                        jumpCol={activeTab.jumpCol}
                        settings={settings}
                        diagnostics={diagnosticsByFile[activeTab.path] ?? []}
                        remoteCursors={activeRemoteEditorCursors}
                        onChange={(value) => {
                          setTabs((prev) =>
                            prev.map((t) =>
                              t.id === activeTab.id
                                ? {
                                    ...t,
                                    content: value,
                                    dirty: value !== t.savedContent,
                                  }
                                : t
                            )
                          );
                          if (collabSnapshot.active) {
                            scheduleCollabDocSync(getCollabRelPath(activeTab), value);
                          }
                        }}
                        onSave={() => void saveTab(activeTab.id)}
                        onCursorChange={handleEditorCursorChange}
                        onSymbolsChange={setActiveSymbols}
                        onGoToLocation={(p, l, c) => void openFileTab(p, l, c)}
                      />
                    </div>
                  )}
                  <div className="html-split-preview">
                    {/\.(md|markdown)$/i.test(activeTab.path) ? (
                      <MarkdownPreview
                        filePath={activeTab.path}
                        content={activeTab.content}
                        language={settings.language}
                        onOpenExternal={(url) => openBrowserTab(url)}
                        onNotify={notify}
                      />
                    ) : (
                      <HtmlPreview
                        filePath={activeTab.path}
                        workspacePath={workspacePath}
                        htmlContent={activeTab.content}
                        language={settings.language}
                        onOpenInBrowser={(url, snap) => openBrowserTab(url, snap)}
                      />
                    )}
                  </div>
                </div>
              ) : activeIsAndroidDesignable &&
                (activeTab.androidViewMode ?? "code") !== "code" ? (
                <div
                  className={`html-split-container mode-${
                    activeTab.androidViewMode === "design" ? "preview" : "split"
                  }`}
                >
                  {activeTab.androidViewMode === "split" && (
                    <div className="html-split-code">
                      <CodeEditor
                        tabId={activeTab.id}
                        filePath={activeTab.path}
                        workspacePath={workspacePath}
                        content={activeTab.content}
                        jumpLine={activeTab.jumpLine}
                        jumpCol={activeTab.jumpCol}
                        settings={settings}
                        diagnostics={diagnosticsByFile[activeTab.path] ?? []}
                        remoteCursors={activeRemoteEditorCursors}
                        onChange={(value) => {
                          setTabs((prev) =>
                            prev.map((t) =>
                              t.id === activeTab.id
                                ? {
                                    ...t,
                                    content: value,
                                    dirty: value !== t.savedContent,
                                  }
                                : t
                            )
                          );
                          if (collabSnapshot.active) {
                            scheduleCollabDocSync(getCollabRelPath(activeTab), value);
                          }
                        }}
                        onSave={() => void saveTab(activeTab.id)}
                        onCursorChange={handleEditorCursorChange}
                        onSymbolsChange={setActiveSymbols}
                        onGoToLocation={(p, l, c) => void openFileTab(p, l, c)}
                      />
                    </div>
                  )}
                  <div className="html-split-preview">
                    <AndroidLayoutPreview
                      filePath={activeTab.path}
                      source={activeTab.content}
                      language={settings.language}
                    />
                  </div>
                </div>
              ) : (
                <CodeEditor
                  tabId={activeTab.id}
                  filePath={activeTab.path}
                  workspacePath={workspacePath}
                  content={activeTab.content}
                  jumpLine={activeTab.jumpLine}
                  jumpCol={activeTab.jumpCol}
                  settings={settings}
                  diagnostics={diagnosticsByFile[activeTab.path] ?? []}
                  remoteCursors={activeRemoteEditorCursors}
                  onChange={(value) => {
                    setTabs((prev) =>
                      prev.map((t) =>
                        t.id === activeTab.id
                          ? {
                              ...t,
                              content: value,
                              dirty: value !== t.savedContent,
                            }
                          : t
                      )
                    );
                    if (collabSnapshot.active) {
                      scheduleCollabDocSync(getCollabRelPath(activeTab), value);
                    }
                  }}
                  onSave={() => void saveTab(activeTab.id)}
                  onCursorChange={handleEditorCursorChange}
                  onSymbolsChange={setActiveSymbols}
                  onGoToLocation={(p, l, c) => void openFileTab(p, l, c)}
                />
              )}
            </div>
          </div>

          {bottomPanelOpen && (
            <div
              className="resizer-horizontal"
              onMouseDown={startTerminalResize}
              onTouchStart={startTerminalTouchResize}
              role="separator"
            />
          )}

          <TerminalPanel
            visible={bottomPanelOpen}
            mode={bottomPanelMode}
            height={terminalHeight}
            tabs={terminalTabs}
            activeTabId={activeTerminalId}
            workspacePath={workspacePath}
            settings={settings}
            problems={allProblems}
            runLogs={runLogs}
            buildLogs={buildLogs}
            javaRunning={javaRunning}
            logcatLogs={logcatLogs}
            logcatRunning={logcatRunning}
            onStartLogcat={() => void handleStartLogcat()}
            onStopLogcat={() => void handleStopLogcat()}
            onClearLogcat={() => void handleClearLogcat()}
            onStopJavaRun={() => void handleStopPythonOrJava()}
            onClearJavaLogs={(kind) => {
              if (kind === "run") setRunLogs([]);
              else setBuildLogs([]);
            }}
            onOpenJavaLocation={handleOpenJavaLocation}
            onChangeMode={setBottomPanelMode}
            onSelectTab={setActiveTerminalId}
            onAddTab={addTerminalTab}
            linuxSupported={linuxSupported}
            onAddLinuxTab={addLinuxTerminalTab}
            onCloseTab={closeTerminalTab}
            onMarkExited={(id) =>
              setTerminalTabs((prev) =>
                prev.map((t) => (t.id === id ? { ...t, exited: true } : t))
              )
            }
            onHidePanel={() => {
              setBottomPanelOpen(false);
              setTerminalExpanded(false);
            }}
            onOpenProblem={(p, l, c) => void openFileTab(p, l, c)}
            isTouchLayout={isMobileLayout}
            expanded={terminalExpanded}
            onToggleExpand={() => setTerminalExpanded((v) => !v)}
          />
        </main>
      </div>

      <MobileCodingBar
        visible={isMobileLayout && activeTab?.kind === "file"}
        isJava={activeIsJava || activeIsPython || activeIsAndroidCode}
        onOpenGenerate={() => {
          if (activeIsPython) setPyGenerateOpen(true);
          else if (settings.ideMode === "android" || activeIsAndroidCode) {
            setAndroidGenOpen(true);
          } else {
            setGenerateModalOpen(true);
          }
        }}
        onFormatJava={() => {
          if (activeIsPython) handleFormatPython();
          else if (activeIsAndroidCode) handleFormatKotlin();
          else handleFormatJava();
        }}
      />

      {isPhoneLayout && (
        <>
          <MobileBottomDock
            visible={!isKeyboardOpen}
            sidebarOpen={sidebarOpen}
            sidebarView={sidebarView}
            bottomPanelOpen={bottomPanelOpen}
            moreOpen={mobileMoreOpen}
            openTabsCount={tabs.length}
            gitChangesCount={gitChangesCount}
            collabBadgeCount={unreadCollabChat}
            aiRunning={aiRunning}
            hasUpdate={Boolean(updateInfo?.updateAvailable)}
            language={settings.language}
            onSelectFiles={() => {
              setMobileMoreOpen(false);
              if (sidebarOpen && sidebarView !== "ai") {
                setSidebarOpen(false);
              } else {
                if (sidebarView === "ai") setSidebarView("explorer");
                setSidebarOpen(true);
                setRefreshToken((t) => t + 1);
              }
            }}
            onSelectCode={() => {
              setMobileMoreOpen(false);
              setSidebarOpen(false);
              setBottomPanelOpen(false);
            }}
            onSelectAi={() => {
              setMobileMoreOpen(false);
              if (sidebarOpen && sidebarView === "ai") {
                setSidebarOpen(false);
              } else {
                setSidebarView("ai");
                setSidebarOpen(true);
              }
            }}
            onSelectTerminal={() => {
              setMobileMoreOpen(false);
              setSidebarOpen(false);
              setBottomPanelMode("terminal");
              setBottomPanelOpen((v) => !v);
            }}
            onOpenMore={() => setMobileMoreOpen((v) => !v)}
          />
          <MobileMoreSheet
            open={mobileMoreOpen}
            ideMode={settings.ideMode}
            language={settings.language}
            currentVersion={currentVersion}
            updateAvailableVersion={
              updateInfo?.updateAvailable ? updateInfo.latestVersion : null
            }
            cursorLine={cursorPos.line}
            cursorCol={cursorPos.col}
            languageLabel={activeLang}
            gitBranch={gitStatus?.branch ?? ""}
            gitChangesCount={gitChangesCount}
            collabBadgeCount={unreadCollabChat}
            mcpConnectedCount={connectedMcpServers.length}
            extensionsCount={installedExtensions.filter((e) => e.enabled).length}
            linuxSupported={linuxSupported}
            onClose={() => setMobileMoreOpen(false)}
            onSelectSidebarView={(view) => {
              if (view === "collab") setUnreadCollabChat(0);
              setSidebarView(view);
              setSidebarOpen(true);
              setRefreshToken((t) => t + 1);
            }}
            onSelectMode={(m) => toggleIdeMode(m)}
            onOpenProjects={() => void handleOpenFolder()}
            onOpenBrowser={() => openBrowserTab()}
            onOpenLinuxTerminal={() => {
              const existing = terminalTabs.find(
                (t) => t.shellOverride === "linux" && !t.exited
              );
              if (existing) {
                setActiveTerminalId(existing.id);
                setBottomPanelMode("terminal");
                setBottomPanelOpen(true);
              } else {
                addLinuxTerminalTab();
              }
            }}
            onOpenSettings={openSettingsTab}
            onOpenUpdates={() => {
              openSettingsTab();
              window.setTimeout(() => {
                window.dispatchEvent(
                  new CustomEvent("velox-open-settings-category", {
                    detail: { category: "updates" },
                  })
                );
              }, 40);
            }}
            onOpenGuides={openGuidesTab}
            onToggleLanguage={() =>
              updateSettings({
                ...settings,
                language: settings.language === "ru" ? "en" : "ru",
              })
            }
          />
        </>
      )}

      {isMacDockLayout && activityBarEl}

      {!isMacDockLayout && !isMobileLayout && settings.showStatusBar && (
        <StatusBar
          position="bottom"
          brandText={settings.statusBarBrandText}
          hiddenIds={settings.statusBarHiddenIds ?? []}
          onToggleHiddenId={handleToggleStatusBarItem}
          onResetHiddenIds={() =>
            updateSettings({ ...settings, statusBarHiddenIds: [] })
          }
          ideMode={settings.ideMode}
          language={settings.language}
          workspacePath={workspacePath}
          branch={gitStatus?.branch ?? ""}
          isGitRepo={Boolean(gitStatus?.isRepo)}
          cursorLine={cursorPos.line}
          cursorCol={cursorPos.col}
          tabSize={settings.editorTabSize}
          languageLabel={activeLang}
          errorCount={errorCount}
          warningCount={warningCount}
          statusMessage={statusMessage}
          currentVersion={currentVersion}
          updateAvailableVersion={
            updateInfo?.updateAvailable ? updateInfo.latestVersion : null
          }
          proxyEnabled={Boolean(settings.proxy?.enabled && settings.proxy?.host)}
          discordStatus={discordStatus}
          collabActive={collabSnapshot.active}
          collabCount={collabSnapshot.participants.length}
          webSessionInfo={
            isWebClient && webPingInfo?.authorized
              ? {
                  userLabel:
                    webPingInfo.user?.login ||
                    webPingInfo.user?.name ||
                    "Session",
                  networkLabel:
                    webPingInfo.clientNetwork === "tailscale"
                      ? "Tailscale"
                      : webPingInfo.clientNetwork === "loopback"
                      ? "Local"
                      : "LAN",
                  method: webPingInfo.user?.method || "Auth",
                }
              : null
          }
          onLogoutWeb={() => void logoutWebSession()}
          extensionStatusItems={extStatusItems}
          onRunExtensionCommand={(cmdId) =>
            void extensionRuntime.executeCommand(cmdId)
          }
          onSelectMode={(m) => toggleIdeMode(m)}
          onToggleLanguage={() =>
            updateSettings({
              ...settings,
              language: settings.language === "ru" ? "en" : "ru",
            })
          }
          onInstallOrCheckUpdate={() => {
            if (updateInfo?.updateAvailable) {
              setDismissedUpdateBanner(false);
              openSettingsTab();
            } else {
              void checkForUpdates(false);
            }
          }}
          onToggleTerminal={() => {
            setBottomPanelMode("terminal");
            setBottomPanelOpen((v) => !v);
          }}
          onOpenBrowser={() => openBrowserTab()}
          onOpenCollab={() => {
            setSidebarView("collab");
            setSidebarOpen(true);
            setUnreadCollabChat(0);
          }}
          onOpenDiscordSettings={() => {
            openSettingsTab();
            window.setTimeout(() => {
              window.dispatchEvent(
                new CustomEvent("velox-open-settings-category", {
                  detail: { category: "discord" },
                })
              );
            }, 40);
          }}
          onOpenProblems={() => {
            setBottomPanelMode("problems");
            setBottomPanelOpen(true);
          }}
          onOpenGit={() => {
            setSidebarView("git");
            setSidebarOpen(true);
            void refreshGit();
          }}
          onOpenSettings={openSettingsTab}
          onOpenGuides={openGuidesTab}
          onOpenQuickOpen={() => {
            if (
              workspacePath ||
              (collabSnapshot.active && collabSnapshot.mode === "guest")
            ) {
              if (workspacePath) void refreshWorkspaceIndex();
              setQuickOpenVisible(true);
            } else {
              void handleOpenFolder();
            }
          }}
        />
      )}

      <QuickOpenModal
        open={quickOpenVisible}
        files={
          collabSnapshot.active && collabSnapshot.mode === "guest"
            ? collabSnapshot.allowedFiles.map((rel) => ({
                name: rel.split("/").pop() || rel,
                relativePath: rel,
                path: rel,
              }))
            : workspaceFiles
        }
        settings={settings}
        onClose={() => setQuickOpenVisible(false)}
        onSelect={(p) => {
          if (collabSnapshot.active && collabSnapshot.mode === "guest") {
            void openTaggedCollabFile(p);
          } else {
            void openFileTab(p);
          }
        }}
      />

      <NewJavaProjectModal
        open={newProjectModalOpen}
        defaultParentDir={workspacePath ?? ""}
        language={settings.language}
        onClose={() => setNewProjectModalOpen(false)}
        onCreate={(args) => void handleCreateJavaProject(args)}
      />

      <NewJavaClassModal
        open={newClassModalOpen}
        onClose={() => setNewClassModalOpen(false)}
        onCreate={(name, kind) => void handleCreateJavaClass(name, kind)}
      />

      <GenerateJavaModal
        open={generateModalOpen}
        classInfo={parsedActiveJavaClass}
        onClose={() => setGenerateModalOpen(false)}
        onGenerate={handleGenerateJavaCode}
      />

      <NewPythonProjectModal
        open={newPyProjectOpen}
        defaultParentDir={workspacePath ?? ""}
        onClose={() => setNewPyProjectOpen(false)}
        onCreate={(args) => void handleCreatePythonProject(args)}
      />

      <NewPythonFileModal
        open={newPyFileOpen}
        onClose={() => setNewPyFileOpen(false)}
        onCreate={(args) => void handleCreatePythonFile(args)}
      />

      <PythonGenerateModal
        open={pyGenerateOpen}
        parsed={parsedActivePythonInfo}
        onClose={() => setPyGenerateOpen(false)}
        onGenerate={handleGeneratePythonCode}
      />

      <NewAndroidProjectModal
        open={newAndroidProjOpen}
        defaultParentDir={workspacePath ?? ""}
        onClose={() => setNewAndroidProjOpen(false)}
        onCreate={(args) => void handleCreateAndroidProject(args)}
      />

      <NewAndroidComponentModal
        open={newAndroidCompOpen}
        onClose={() => setNewAndroidCompOpen(false)}
        onCreate={(name, kind) => void handleCreateAndroidComponent(name, kind)}
      />

      <AndroidGenerateModal
        open={androidGenOpen}
        fileName={activeTab?.title ?? ""}
        onClose={() => setAndroidGenOpen(false)}
        onGenerate={handleGenerateAndroidCode}
      />

      <SearchEverywhereModal
        open={searchEverywhereOpen}
        files={workspaceFiles}
        actions={searchEverywhereActions}
        onClose={() => setSearchEverywhereOpen(false)}
        onOpenFile={(p) => void openFileTab(p)}
      />

      <MobileProjectsModal
        open={mobileProjectsOpen}
        workspacePath={workspacePath}
        language={settings.language}
        onClose={() => setMobileProjectsOpen(false)}
        onSelectProject={(path) => {
          setWorkspacePath(path);
          setTabs((prev) => prev.filter((t) => t.kind === "settings" || t.kind === "guides"));
          setActiveTabId(null);
          setDiagnosticsByFile({});
          setSidebarView("explorer");
          setSidebarOpen(true);
          setRefreshToken((t) => t + 1);
        }}
        onOpenNewJavaProject={() => {
          setMobileProjectsOpen(false);
          setNewProjectModalOpen(true);
        }}
        onPickSystemFolder={() => {
          setMobileProjectsOpen(false);
          void openSystemFolderPicker();
        }}
      />

      <CollabPointerOverlay
        pointers={Object.values(remoteScreenPointers)}
        ripples={remoteTapRipples}
        visible={collabSnapshot.active && showCollabPointers}
        language={settings.language}
      />

      {jarDecompileSupported && !isAndroidNative && jarDecompileOpen && (
        <Suspense fallback={null}>
          <JarDecompileModal
            open={jarDecompileOpen}
            workspacePath={workspacePath}
            initialJarPath={jarDecompilePath}
            javaHomeOverride={settings.javaHome}
            language={settings.language}
            onClose={() => setJarDecompileOpen(false)}
            onCompleted={(res) => {
              handleWorkspaceChanged();
              notify(
                settings.language === "ru"
                  ? `Декомпилировано ${res.decompiledFiles} .java файлов в ${res.outputDir}`
                  : `Decompiled ${res.decompiledFiles} .java files into ${res.outputDir}`
              );
            }}
            onOpenFile={(p) => void openFileTab(p)}
          />
        </Suspense>
      )}

      <ContextMenu
        target={contextMenuTarget}
        ideMode={settings.ideMode}
        language={settings.language}
        workspacePath={workspacePath}
        activeTabPath={activeTab?.kind === "file" ? activeTab.path : null}
        activeIsJava={activeIsJava}
        activeIsPython={activeIsPython}
        activeIsAndroidCode={activeIsAndroidCode}
        jarDecompileSupported={jarDecompileSupported && !isAndroidNative}
        experimentalEnabled={
          !isMobileLayout && !isAndroidNative && Boolean(settings.experimental?.enabled)
        }
        showApiPresets={Boolean(settings.experimental?.showExplorerApiPresets)}
        onOpenApiPresets={(dir) => {
          setApiPresetsTargetDir(dir);
          setApiPresetsOpen(true);
        }}
        onOpenArchitectureCanvas={() => setArchCanvasOpen(true)}
        onOpenAlternatives={() => setAlternativesOpen(true)}
        onOpenRuntimeMap={() => setRuntimeMapOpen(true)}
        onClose={() => setContextMenuTarget(null)}
        onOpenFile={(p) => void openFileTab(p)}
        onPreviewFile={(p) => void previewFileTab(p)}
        onDecompileJar={(p) => {
          setJarDecompilePath(p);
          setJarDecompileOpen(true);
        }}
        onTreeAction={(action, path, isDir, name) => {
          window.dispatchEvent(
            new CustomEvent("velox-tree-ctx-action", {
              detail: { action, path, isDir, name },
            })
          );
        }}
        onSetWorkspacePath={(dir) => {
          setWorkspacePath(dir);
          setTabs((prev) =>
            prev.filter((t) => t.kind === "settings" || t.kind === "guides")
          );
          setActiveTabId(null);
          setDiagnosticsByFile({});
          setRefreshToken((t) => t + 1);
        }}
        onCreateFileRoot={() => {
          setSidebarView("explorer");
          setSidebarOpen(true);
          window.setTimeout(() => {
            window.dispatchEvent(
              new CustomEvent("velox-tree-ctx-action", {
                detail: { action: "create-file-root" },
              })
            );
          }, 30);
        }}
        onCreateDirRoot={() => {
          setSidebarView("explorer");
          setSidebarOpen(true);
          window.setTimeout(() => {
            window.dispatchEvent(
              new CustomEvent("velox-tree-ctx-action", {
                detail: { action: "create-dir-root" },
              })
            );
          }, 30);
        }}
        onNewJavaClass={() => setNewClassModalOpen(true)}
        onNewJavaProject={() => setNewProjectModalOpen(true)}
        onNewPythonFile={() => setNewPyFileOpen(true)}
        onNewPythonProject={() => setNewPyProjectOpen(true)}
        onNewAndroidComponent={() => setNewAndroidCompOpen(true)}
        onNewAndroidProject={() => setNewAndroidProjOpen(true)}
        onOpenGenerate={() => {
          if (settings.ideMode === "idea") setGenerateModalOpen(true);
          else if (settings.ideMode === "pycharm") setPyGenerateOpen(true);
          else if (settings.ideMode === "android") setAndroidGenOpen(true);
        }}
        onOpenQuickOpen={() => {
          if (workspacePath) void refreshWorkspaceIndex();
          setQuickOpenVisible(true);
        }}
        onToggleTerminal={() => {
          setBottomPanelMode("terminal");
          setBottomPanelOpen((v) => !v);
        }}
        onOpenSettings={openSettingsTab}
        onRefreshWorkspace={handleWorkspaceChanged}
        onZoomChange={changeZoom}
        onNotify={notify}
      />

      {!isMobileLayout && !isAndroidNative && (
        <Suspense fallback={null}>
          {archCanvasOpen && (
            <ArchitectureCanvasModal
              open={archCanvasOpen}
              workspacePath={workspacePath}
              language={settings.language}
              onClose={() => setArchCanvasOpen(false)}
              onOpenFile={(p) => void openFileTab(p)}
              onNotify={notify}
            />
          )}
          {apiPresetsOpen && (
            <ApiPresetsModal
              open={apiPresetsOpen}
              targetDir={apiPresetsTargetDir}
              workspacePath={workspacePath}
              language={settings.language}
              onClose={() => setApiPresetsOpen(false)}
              onCreatedFiles={(primaryPath) => {
                handleWorkspaceChanged();
                if (primaryPath) void openFileTab(primaryPath);
              }}
              onNotify={notify}
            />
          )}
          {alternativesOpen && (
            <AlternativesModal
              open={alternativesOpen}
              workspacePath={workspacePath}
              activeTab={activeTab}
              settings={settings}
              onClose={() => setAlternativesOpen(false)}
              onApplyToActiveFile={(nextCode) => {
                if (!activeTab || activeTab.kind !== "file") return;
                setTabs((prev) =>
                  prev.map((t) =>
                    t.id === activeTab.id
                      ? { ...t, content: nextCode, dirty: nextCode !== t.savedContent }
                      : t
                  )
                );
              }}
              onOpenNewFile={(p) => {
                handleWorkspaceChanged();
                void openFileTab(p);
              }}
              onNotify={notify}
            />
          )}
          {runtimeMapOpen && (
            <RuntimeMapModal
              open={runtimeMapOpen}
              workspacePath={workspacePath}
              language={settings.language}
              onClose={() => setRuntimeMapOpen(false)}
              onOpenFile={(p) => void openFileTab(p)}
              onNotify={notify}
            />
          )}
        </Suspense>
      )}

      {externalDragHover && (
        <div className="external-drop-overlay">
          <div className="external-drop-card">
            <FolderOpen size={28} color="var(--accent)" />
            <strong>
              {settings.language === "ru"
                ? "Отпустите файл для открытия в IDE"
                : "Drop file to open in IDE"}
            </strong>
            <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
              {settings.language === "ru"
                ? "Файл откроется во вкладке без копирования и перемещения в workspace"
                : "Opens directly in a tab without moving or copying into workspace"}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
export default App;
