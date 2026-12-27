import { useEffect, useRef, useState } from "react";
import { listenEvent as listen } from "../api/bridge";
import {
  BarChart3,
  BookMarked,
  Bot,
  Brain,
  Check,
  ChevronDown,
  ChevronRight,
  Cpu,
  FileCode2,
  History,
  MessageSquare,
  Paperclip,
  Plus,
  RefreshCw,
  Search,
  Send,
  Settings,
  ShieldCheck,
  Sparkles,
  Square,
  Terminal,
  Trash2,
  Wrench,
  X,
  Zap,
} from "lucide-react";
import { aiApi, antigravityApi, fsApi, gitApi, githubApi, javaApi, kbApi, linuxApi, mcpApi } from "../api/tauri";
import type {
  AiModelEntry,
  AiReasoningEffort,
  AiUsageInfo,
  AntigravityStatus,
  EditorTab,
  GithubAuthStatus,
  IdeMode,
  KnowledgeEntry,
  LspDiagnosticItem,
  McpServerSnapshot,
  VeloxSettings,
} from "../types";
import { getStrings } from "../utils/i18n";
import { KnowledgeModal } from "./KnowledgeModal";

interface AiPanelProps {
  workspacePath: string | null;
  activeTab: EditorTab | null;
  problems: LspDiagnosticItem[];
  settings: VeloxSettings;
  jarDecompileSupported?: boolean;
  connectedMcpServers: McpServerSnapshot[];
  pendingAttachments: Array<{ label: string; content: string }>;
  onConsumeAttachments: () => void;
  onUpdateSettings?: (next: VeloxSettings) => void;
  onOpenSettings: () => void;
  onFileModified: (path: string) => void;
  onOpenFolderPath?: (path: string) => void;
  onWorkspaceChanged?: () => void;
  onSwitchMode?: (mode: IdeMode) => void;
  onRunningChange?: (running: boolean) => void;
  onNotify: (msg: string) => void;
}

interface ChatMessage {
  id: string;
  role: "user" | "assistant" | "tool";
  content: string;
  reasoning?: string;
  toolName?: string;
}

const FUN_STATUS_PHRASES_RU = [
  "Думает",
  "Печатает",
  "Мурлычет",
  "Гавкает",
  "Приседает",
  "Чешет за ухом",
  "Шуршит нейронами",
  "Варит кофе",
  "Читает код",
  "Точит когти",
];

const FUN_STATUS_PHRASES_EN = [
  "Thinking",
  "Typing",
  "Purring",
  "Barking",
  "Doing squats",
  "Reading code",
  "Crunching neurons",
  "Brewing coffee",
  "Sharpening claws",
];

function splitInlineThinkTags(rawText: string): {
  extractedThinking: string;
  visibleContent: string;
} {
  if (!rawText.includes("<think>")) {
    return { extractedThinking: "", visibleContent: rawText };
  }
  const thoughtParts: string[] = [];
  let visible = "";
  let cursor = 0;

  while (cursor < rawText.length) {
    const startIdx = rawText.indexOf("<think>", cursor);
    if (startIdx === -1) {
      visible += rawText.slice(cursor);
      break;
    }
    visible += rawText.slice(cursor, startIdx);
    const bodyStart = startIdx + "<think>".length;
    const endIdx = rawText.indexOf("</think>", bodyStart);
    if (endIdx === -1) {
      thoughtParts.push(rawText.slice(bodyStart));
      break;
    }
    thoughtParts.push(rawText.slice(bodyStart, endIdx));
    cursor = endIdx + "</think>".length;
  }

  return {
    extractedThinking: thoughtParts.join("\n").trim(),
    visibleContent: visible.trimStart(),
  };
}

type AiChatMode = "agent" | "autonomy" | "ask";

interface AiChatSession {
  id: string;
  title: string;
  mode: AiChatMode;
  updatedAt: number;
  messages: ChatMessage[];
  agyConversationId?: string;
}

const REASONING_OPTIONS: Array<{ id: AiReasoningEffort; labelRu: string; labelEn: string }> = [
  { id: "none", labelRu: "Выкл", labelEn: "None" },
  { id: "low", labelRu: "Низкий (Low)", labelEn: "Low" },
  { id: "medium", labelRu: "Средний (Med)", labelEn: "Medium" },
  { id: "high", labelRu: "Высокий (High)", labelEn: "High" },
  { id: "xhigh", labelRu: "Ультра (XHigh)", labelEn: "XHigh" },
];

function guessContextWindow(modelId: string, catalog: AiModelEntry[]): number {
  const hit = catalog.find((m) => m.id === modelId);
  if (hit) return hit.contextWindow;
  const lower = modelId.toLowerCase();
  if (lower.includes("gemini")) return 1_000_000;
  if (lower.includes("claude") || lower.startsWith("o1") || lower.startsWith("o3") || lower.startsWith("o4")) return 200_000;
  if (lower.includes("deepseek")) return 64_000;
  return 128_000;
}

function formatTokenCount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

const AI_SESSIONS_STORAGE_KEY = "velox.aiChatSessions.v1";
const AI_ACTIVE_CHAT_STORAGE_KEY = "velox.aiActiveChatId.v1";

function createEmptySession(mode: AiChatMode = "agent"): AiChatSession {
  return {
    id: `chat-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: "",
    mode,
    updatedAt: Date.now(),
    messages: [],
  };
}

function loadStoredSessions(): { sessions: AiChatSession[]; activeId: string } {
  try {
    const raw = localStorage.getItem(AI_SESSIONS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as AiChatSession[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        const storedActive = localStorage.getItem(AI_ACTIVE_CHAT_STORAGE_KEY);
        const activeId =
          storedActive && parsed.some((s) => s.id === storedActive)
            ? storedActive
            : parsed[0].id;
        return { sessions: parsed, activeId };
      }
    }
  } catch {
    // ignore storage errors
  }
  const initial = createEmptySession();
  return { sessions: [initial], activeId: initial.id };
}

function saveStoredSessions(sessions: AiChatSession[], activeId: string): void {
  try {
    const trimmed = sessions.slice(0, 40).map((s) => ({
      ...s,
      messages: s.messages.slice(-100),
    }));
    localStorage.setItem(AI_SESSIONS_STORAGE_KEY, JSON.stringify(trimmed));
    localStorage.setItem(AI_ACTIVE_CHAT_STORAGE_KEY, activeId);
  } catch {
    // ignore quota errors
  }
}

interface PendingCommandApproval {
  command: string;
  resolve: (approved: boolean) => void;
}

const BUILTIN_TOOLS = [
  {
    type: "function",
    function: {
      name: "read_file",
      description: "Read the text contents of a file in the workspace.",
      parameters: {
        type: "object",
        properties: {
          path: {
            type: "string",
            description: "Absolute or workspace-relative file path.",
          },
        },
        required: ["path"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "write_file",
      description: "Create or overwrite a file in the workspace.",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string" },
          content: { type: "string" },
        },
        required: ["path", "content"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "edit_file",
      description: "Replace an exact text target inside an existing file.",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string" },
          target: { type: "string" },
          replacement: { type: "string" },
        },
        required: ["path", "target", "replacement"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "move_file",
      description:
        "Move a file or directory into another target folder (preserving filename).",
      parameters: {
        type: "object",
        properties: {
          sourcePath: { type: "string", description: "Path of file or directory to move." },
          targetDir: { type: "string", description: "Destination folder path." },
        },
        required: ["sourcePath", "targetDir"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "list_directory",
      description: "List files and folders inside a directory.",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string" },
        },
        required: ["path"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "search_files",
      description: "Search for a text query across workspace files.",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string" },
        },
        required: ["query"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "run_command",
      description:
        "Execute a shell command in the workspace directory (requires user confirmation).",
      parameters: {
        type: "object",
        properties: {
          command: { type: "string" },
        },
        required: ["command"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "set_ide_mode",
      description:
        "Switch Velox IDE mode between Standard (VS Code style), IDEA (Java), PyCharm (Python), and Android Studio (Kotlin/Compose/ADB/Gradle).",
      parameters: {
        type: "object",
        properties: {
          mode: {
            type: "string",
            enum: ["standard", "idea", "pycharm", "android"],
            description: "Target IDE mode.",
          },
        },
        required: ["mode"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "github_list_repos",
      description:
        "List or search repositories from the user's connected GitHub account.",
      parameters: {
        type: "object",
        properties: {
          query: {
            type: "string",
            description: "Optional filter query by repository name or description.",
          },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "github_clone_repo",
      description:
        "Clone a GitHub repository locally (using signed-in GitHub credentials) and optionally open it as the IDE workspace.",
      parameters: {
        type: "object",
        properties: {
          repoOrUrl: {
            type: "string",
            description: "owner/repo, repo name, or https://github.com/owner/repo.git",
          },
          targetParentDir: {
            type: "string",
            description: "Directory inside which the repo folder will be created.",
          },
          folderName: { type: "string" },
          openInWorkspace: {
            type: "boolean",
            description: "Whether to switch the IDE workspace to the cloned repo.",
          },
        },
        required: ["repoOrUrl", "targetParentDir"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "github_create_repo",
      description: "Create a new repository on the user's GitHub account.",
      parameters: {
        type: "object",
        properties: {
          name: { type: "string" },
          description: { type: "string" },
          private: { type: "boolean" },
          autoInit: { type: "boolean" },
        },
        required: ["name"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "github_git_status",
      description: "Check Git branch and changed/untracked files in the active workspace.",
      parameters: { type: "object", properties: {} },
    },
  },
  {
    type: "function",
    function: {
      name: "github_pull",
      description: "Pull latest commits from GitHub origin into the local repo.",
      parameters: {
        type: "object",
        properties: {
          repoPath: { type: "string", description: "Defaults to active workspacePath." },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "github_commit_and_push",
      description:
        "Stage changes, create a Git commit, and push to GitHub using the signed-in GitHub account.",
      parameters: {
        type: "object",
        properties: {
          commitMessage: { type: "string" },
          stageAll: { type: "boolean" },
          branch: { type: "string" },
          repoPath: { type: "string" },
        },
        required: ["commitMessage"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "github_publish_workspace",
      description:
        "Initialize Git (if needed), create a GitHub repository, commit all workspace files, and push to origin.",
      parameters: {
        type: "object",
        properties: {
          repoName: { type: "string" },
          description: { type: "string" },
          private: { type: "boolean" },
        },
        required: ["repoName"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "github_create_issue",
      description: "Create a GitHub Issue on a repository.",
      parameters: {
        type: "object",
        properties: {
          fullName: { type: "string", description: "owner/repo" },
          title: { type: "string" },
          body: { type: "string" },
        },
        required: ["fullName", "title"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "github_create_pull_request",
      description: "Create a GitHub Pull Request.",
      parameters: {
        type: "object",
        properties: {
          fullName: { type: "string", description: "owner/repo" },
          title: { type: "string" },
          head: { type: "string" },
          base: { type: "string" },
          body: { type: "string" },
        },
        required: ["fullName", "title", "head", "base"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "github_read_remote_file",
      description: "Read a file directly from a GitHub repository via API without cloning.",
      parameters: {
        type: "object",
        properties: {
          fullName: { type: "string", description: "owner/repo" },
          filePath: { type: "string" },
          gitRef: { type: "string" },
        },
        required: ["fullName", "filePath"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "github_write_remote_file",
      description:
        "Create or update a file directly in a GitHub repository via API commit.",
      parameters: {
        type: "object",
        properties: {
          fullName: { type: "string", description: "owner/repo" },
          filePath: { type: "string" },
          content: { type: "string" },
          commitMessage: { type: "string" },
          branch: { type: "string" },
        },
        required: ["fullName", "filePath", "content", "commitMessage"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "linux_status",
      description:
        "Check Android Linux container status (whether running on Android, whether Ubuntu/Debian rootfs is installed, PRoot readiness, DNS/VPN/proxy config).",
      parameters: { type: "object", properties: {} },
    },
  },
  {
    type: "function",
    function: {
      name: "linux_exec",
      description:
        "Execute a shell command inside the installed Android Debian/Ubuntu Linux container (e.g. apt install, python3, npm, cargo, gcc, hosting web servers). Current workspace is mounted at /workspace.",
      parameters: {
        type: "object",
        properties: {
          command: { type: "string", description: "Shell command to execute inside Debian/Ubuntu container." },
          cwd: { type: "string", description: "Working directory inside container (default /workspace)." },
          distro: { type: "string", enum: ["ubuntu", "debian"] },
          background: { type: "boolean", description: "Run as background hosting server process." },
        },
        required: ["command"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "linux_stop_server",
      description: "Stop a background server/process started via linux_exec.",
      parameters: {
        type: "object",
        properties: {
          runId: { type: "string" },
        },
        required: ["runId"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "linux_list_files",
      description: "List files inside the Android Linux container rootfs (e.g. '/', '/etc', '/root', '/home').",
      parameters: {
        type: "object",
        properties: {
          subPath: { type: "string", description: "Path inside container, default '/'." },
          distro: { type: "string", enum: ["ubuntu", "debian"] },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "decompile_jar",
      description:
        "PC-only: Completely decompile a Java .jar archive (all .class files -> readable .java source files + resources) into a subfolder inside the active workspace.",
      parameters: {
        type: "object",
        properties: {
          jarPath: {
            type: "string",
            description: "Path to the .jar file (absolute or relative to workspace).",
          },
          outputDir: {
            type: "string",
            description:
              "Target folder name inside workspace (optional, defaults to <jar_name>-sources).",
          },
          engine: {
            type: "string",
            enum: ["auto", "vineflower", "cfr"],
            description: "Decompiler engine (auto uses Vineflower 1.12.0 on JDK 17+ or CFR 0.152).",
          },
          extractResources: {
            type: "boolean",
            description: "Extract non-class resources like plugin.yml and configs (default true).",
          },
        },
        required: ["jarPath"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "kb_search",
      description:
        "Search the user's AI Knowledge Base (global + current project notes, rules, architecture docs) by keywords.",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string", description: "Search keywords or topic." },
          limit: { type: "number", description: "Max results (default 6)." },
        },
        required: ["query"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "kb_save",
      description:
        "Save or update an entry in the user's AI Knowledge Base (global or workspace-scoped Markdown note).",
      parameters: {
        type: "object",
        properties: {
          title: { type: "string" },
          content: { type: "string" },
          category: { type: "string", description: "e.g. Architecture, Rules, API" },
          tags: { type: "array", items: { type: "string" } },
          scope: { type: "string", enum: ["global", "workspace"] },
        },
        required: ["title", "content"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "web_search",
      description:
        "Search the internet (web) for up-to-date documentation, API references, error solutions, libraries, or general information.",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string", description: "Search query." },
          maxResults: { type: "number", description: "Number of results (1-15, default 6)." },
        },
        required: ["query"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "web_fetch",
      description:
        "Fetch and read readable plain text content from any public http:// or https:// web page URL.",
      parameters: {
        type: "object",
        properties: {
          url: { type: "string", description: "Webpage URL starting with http:// or https://" },
          maxChars: { type: "number", description: "Max characters to read (default 14000)." },
        },
        required: ["url"],
      },
    },
  },
];

function resolveWorkspacePath(workspacePath: string | null, rawPath: string): string {
  const clean = rawPath.replace(/\\/g, "/").trim();
  if (!workspacePath) return clean;
  if (/^[a-zA-Z]:\//.test(clean) || clean.startsWith("/")) return clean;
  return `${workspacePath.replace(/\/$/, "")}/${clean.replace(/^\.\//, "")}`;
}

export function AiPanel({
  workspacePath,
  activeTab,
  problems: _problems,
  settings,
  jarDecompileSupported = false,
  connectedMcpServers,
  pendingAttachments,
  onConsumeAttachments,
  onUpdateSettings,
  onOpenSettings,
  onFileModified,
  onOpenFolderPath,
  onWorkspaceChanged,
  onSwitchMode,
  onRunningChange,
  onNotify,
}: AiPanelProps) {
  const initialStore = useRef(loadStoredSessions());
  const [sessions, setSessions] = useState<AiChatSession[]>(
    () => initialStore.current.sessions
  );
  const [activeChatId, setActiveChatId] = useState<string>(
    () => initialStore.current.activeId
  );
  const [historyOpen, setHistoryOpen] = useState(false);

  const activeSession =
    sessions.find((s) => s.id === activeChatId) ?? sessions[0];
  const mode = activeSession?.mode ?? "agent";
  const messages = activeSession?.messages ?? [];

  const setMessagesForChat = (
    targetChatId: string,
    updater: ChatMessage[] | ((prev: ChatMessage[]) => ChatMessage[])
  ) => {
    setSessions((prevSessions) => {
      return prevSessions.map((sess) => {
        if (sess.id !== targetChatId) return sess;
        const nextMsgs =
          typeof updater === "function" ? updater(sess.messages) : updater;
        const firstUser = nextMsgs.find((m) => m.role === "user");
        const autoTitle =
          sess.title ||
          (firstUser
            ? firstUser.content.replace(/\s+/g, " ").trim().slice(0, 44)
            : "");
        return {
          ...sess,
          title: autoTitle,
          updatedAt: Date.now(),
          messages: nextMsgs,
        };
      });
    });
  };

  const setMode = (nextMode: AiChatMode) => {
    setSessions((prev) =>
      prev.map((sess) =>
        sess.id === activeChatId ? { ...sess, mode: nextMode } : sess
      )
    );
  };

  const [input, setInput] = useState("");
  const [attachments, setAttachments] = useState<
    Array<{ label: string; content: string }>
  >([]);
  const [running, setRunning] = useState(false);
  const [kbOpen, setKbOpen] = useState(false);
  const [kbEntries, setKbEntries] = useState<KnowledgeEntry[]>([]);
  const [modelsOpen, setModelsOpen] = useState(false);
  const [modelSearch, setModelSearch] = useState("");
  const [availableModels, setAvailableModels] = useState<AiModelEntry[]>([]);
  const [modelsLoading, setModelsLoading] = useState(false);
  const [limitsOpen, setLimitsOpen] = useState(false);
  const [agyStatus, setAgyStatus] = useState<AntigravityStatus | null>(null);
  const [agyLoading, setAgyLoading] = useState(false);
  const [lastUsage, setLastUsage] = useState<AiUsageInfo | null>(null);
  const modelSearchInputRef = useRef<HTMLInputElement | null>(null);
  const [canContinue, setCanContinue] = useState(false);
  const [autonomyStats, setAutonomyStats] = useState<{
    turn: number;
    maxTurns: number;
    editsCount: number;
    checksRun: number;
    verifyRounds: number;
  } | null>(null);
  const [statusIndex, setStatusIndex] = useState(() =>
    Math.floor(Math.random() * FUN_STATUS_PHRASES_RU.length)
  );
  const [expandedThinking, setExpandedThinking] = useState<Record<string, boolean>>({});
  const [expandedTools, setExpandedTools] = useState<Record<string, boolean>>({});
  const [approval, setApproval] = useState<PendingCommandApproval | null>(null);

  const activeChatIdRef = useRef<string>(activeChatId);
  activeChatIdRef.current = activeChatId;
  const activeRequestIdRef = useRef<string | null>(null);
  const cancelledRef = useRef(false);
  const continueHistoryRef = useRef<{
    chatId: string;
    history: unknown[];
    mode: AiChatMode;
  } | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    onRunningChange?.(running);
  }, [running, onRunningChange]);

  useEffect(() => {
    if (!running) return;
    setStatusIndex(Math.floor(Math.random() * FUN_STATUS_PHRASES_RU.length));
    const timer = window.setInterval(() => {
      setStatusIndex((prev) => prev + 1);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [running]);

  useEffect(() => {
    saveStoredSessions(sessions, activeChatId);
  }, [sessions, activeChatId]);

  useEffect(() => {
    void kbApi
      .list(workspacePath)
      .then((list) => setKbEntries(list))
      .catch(() => setKbEntries([]));
  }, [workspacePath]);

  const handleNewChat = () => {
    if (running) return;
    const fresh = createEmptySession(mode);
    setSessions((prev) => [fresh, ...prev]);
    setActiveChatId(fresh.id);
    activeChatIdRef.current = fresh.id;
    setHistoryOpen(false);
  };

  const handleSelectChat = (id: string) => {
    if (running) {
      onNotify(
        settings.language === "ru"
          ? "Дождитесь завершения ответа или остановите генерацию."
          : "Wait for response or stop generation before switching chats."
      );
      return;
    }
    setActiveChatId(id);
    activeChatIdRef.current = id;
    setHistoryOpen(false);
  };

  const handleDeleteChat = (id: string) => {
    if (running && id === activeChatId) return;
    setSessions((prev) => {
      const filtered = prev.filter((s) => s.id !== id);
      if (filtered.length === 0) {
        const fresh = createEmptySession(mode);
        setActiveChatId(fresh.id);
        activeChatIdRef.current = fresh.id;
        return [fresh];
      }
      if (id === activeChatId) {
        setActiveChatId(filtered[0].id);
        activeChatIdRef.current = filtered[0].id;
      }
      return filtered;
    });
  };

  useEffect(() => {
    if (pendingAttachments.length > 0) {
      setAttachments((prev) => [...prev, ...pendingAttachments]);
      onConsumeAttachments();
    }
  }, [pendingAttachments, onConsumeAttachments]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, running, approval]);

  const attachActiveFile = () => {
    if (!activeTab || activeTab.kind !== "file") {
      onNotify("No active source file tab to attach.");
      return;
    }
    setAttachments((prev) => [
      ...prev,
      {
        label: activeTab.title,
        content: `File: ${activeTab.path}\n\`\`\`\n${activeTab.content.slice(0, 12000)}\n\`\`\``,
      },
    ]);
  };

  const refreshModelsList = async () => {
    setModelsLoading(true);
    try {
      const hasApiKey = Boolean(settings.aiApiKey.trim());
      const st = await antigravityApi.getStatus(false).catch(() => null);
      if (st) setAgyStatus(st);
      const agyConnected = Boolean(st?.signedIn);

      let collected: AiModelEntry[] = [];

      if (settings.aiProvider === "antigravity") {
        if (agyConnected) {
          collected = await aiApi
            .listModels({
              provider: "antigravity",
              baseUrl: settings.aiBaseUrl,
              apiKey: "",
            })
            .catch(() => []);
        }
      } else if (settings.aiProvider === "ollama") {
        collected = await aiApi
          .listModels({
            provider: "ollama",
            baseUrl: settings.aiBaseUrl,
            apiKey: "",
          })
          .catch(() => []);
        if (agyConnected) {
          const agyModels = await aiApi
            .listModels({ provider: "antigravity", baseUrl: "", apiKey: "" })
            .catch(() => []);
          for (const am of agyModels) {
            if (!collected.some((m) => m.id === am.id && m.provider === am.provider)) {
              collected.push(am);
            }
          }
        }
      } else {
        if (hasApiKey) {
          collected = await aiApi
            .listModels({
              provider: settings.aiProvider,
              baseUrl: settings.aiBaseUrl,
              apiKey: settings.aiApiKey,
            })
            .catch(() => []);
        }
        if (agyConnected) {
          const agyModels = await aiApi
            .listModels({ provider: "antigravity", baseUrl: "", apiKey: "" })
            .catch(() => []);
          for (const am of agyModels) {
            if (!collected.some((m) => m.id === am.id && m.provider === am.provider)) {
              collected.push(am);
            }
          }
        }
      }

      setAvailableModels(collected);
    } catch {
      setAvailableModels([]);
    } finally {
      setModelsLoading(false);
    }
  };

  const refreshAgyLimits = async () => {
    setAgyLoading(true);
    try {
      const st = await antigravityApi.getStatus(true);
      setAgyStatus(st);
    } catch {
      // ignore if unsupported
    } finally {
      setAgyLoading(false);
    }
  };

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void refreshModelsList();
    }, 180);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.aiProvider, settings.aiBaseUrl, settings.aiApiKey]);

  useEffect(() => {
    if (modelsOpen) {
      void refreshModelsList();
      window.setTimeout(() => modelSearchInputRef.current?.focus(), 20);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modelsOpen]);

  useEffect(() => {
    if (limitsOpen || settings.aiProvider === "antigravity") {
      void refreshAgyLimits();
    }
  }, [limitsOpen, settings.aiProvider]);

  const askCommandApproval = (command: string): Promise<boolean> => {
    return new Promise((resolve) => {
      setApproval({
        command,
        resolve: (ok) => {
          setApproval(null);
          resolve(ok);
        },
      });
    });
  };

  const executeTool = async (
    name: string,
    rawArgs: string,
    runMode: AiChatMode
  ): Promise<string> => {
    let args: Record<string, unknown> = {};
    try {
      args = JSON.parse(rawArgs || "{}") as Record<string, unknown>;
    } catch {
      return `Invalid JSON tool arguments: ${rawArgs}`;
    }

    try {
      if (name === "read_file") {
        const target = resolveWorkspacePath(workspacePath, String(args.path ?? ""));
        const txt = await fsApi.readFile(target);
        return txt.slice(0, 24000);
      }
      if (name === "write_file") {
        const target = resolveWorkspacePath(workspacePath, String(args.path ?? ""));
        await fsApi.writeFile(target, String(args.content ?? ""));
        onFileModified(target);
        return `Wrote file: ${target}`;
      }
      if (name === "edit_file") {
        const target = resolveWorkspacePath(workspacePath, String(args.path ?? ""));
        const current = await fsApi.readFile(target);
        const search = String(args.target ?? "");
        const repl = String(args.replacement ?? "");
        if (!current.includes(search)) {
          return `Target text not found in ${target}`;
        }
        await fsApi.writeFile(target, current.replace(search, repl));
        onFileModified(target);
        return `Edited file: ${target}`;
      }
      if (name === "move_file") {
        const src = resolveWorkspacePath(workspacePath, String(args.sourcePath ?? ""));
        const dstDir = resolveWorkspacePath(workspacePath, String(args.targetDir ?? ""));
        const moved = await fsApi.moveEntry(src, dstDir);
        onWorkspaceChanged?.();
        return `Moved to: ${moved}`;
      }
      if (name === "list_directory") {
        const target = resolveWorkspacePath(
          workspacePath,
          String(args.path ?? workspacePath ?? ".")
        );
        const entries = await fsApi.listDirectory(target);
        return entries
          .map((e) => `${e.isDir ? "[DIR]" : "[FILE]"} ${e.name}`)
          .join("\n");
      }
      if (name === "search_files") {
        if (!workspacePath) return "No workspace folder open.";
        const matches = await fsApi.searchInWorkspace(
          workspacePath,
          String(args.query ?? ""),
          false,
          50
        );
        return matches
          .map((m) => `${m.relativePath}:${m.lineNumber}: ${m.lineText}`)
          .join("\n");
      }
      if (name === "run_command") {
        const command = String(args.command ?? "");
        if (runMode !== "autonomy") {
          const ok = await askCommandApproval(command);
          if (!ok) {
            return "User denied running this command.";
          }
        }
        const res = await aiApi.runCommand(workspacePath, command);
        return `Exit code: ${res.exitCode}\nSTDOUT:\n${res.stdout.slice(0, 8000)}\nSTDERR:\n${res.stderr.slice(0, 4000)}`;
      }
      if (name === "set_ide_mode") {
        const raw = String(args.mode ?? "").toLowerCase().trim();
        const mapped: IdeMode | null =
          raw === "standard" || raw === "vscode"
            ? "standard"
            : raw === "idea" || raw === "java"
            ? "idea"
            : raw === "pycharm" || raw === "python"
            ? "pycharm"
            : raw === "android" || raw === "android_studio" || raw === "android-studio"
            ? "android"
            : null;
        if (!mapped) {
          return `Unsupported IDE mode "${raw}". Valid options: standard, idea, pycharm, android.`;
        }
        if (!onSwitchMode) {
          return "Mode switcher callback is not connected.";
        }
        onSwitchMode(mapped);
        return `Switched Velox IDE mode to: ${mapped}`;
      }
      if (name === "github_list_repos") {
        const repos = await githubApi.listRepos(
          args.query ? String(args.query) : undefined
        );
        return JSON.stringify(
          repos.map((r) => ({
            fullName: r.fullName,
            private: r.private,
            defaultBranch: r.defaultBranch,
            language: r.language,
            description: r.description,
            cloneUrl: r.cloneUrl,
            htmlUrl: r.htmlUrl,
          })),
          null,
          2
        ).slice(0, 20000);
      }
      if (name === "github_clone_repo") {
        let targetDir = String(args.targetParentDir ?? "");
        if (!targetDir || targetDir === ".") {
          const isMob = await fsApi.isMobilePlatform().catch(() => false);
          if (isMob) {
            targetDir = await fsApi.getMobileProjectsRoot();
          } else {
            targetDir = workspacePath ?? ".";
          }
        }
        const cloned = await githubApi.cloneRepo({
          repoOrUrl: String(args.repoOrUrl ?? ""),
          targetParentDir: targetDir,
          folderName: args.folderName ? String(args.folderName) : undefined,
        });
        if (args.openInWorkspace && onOpenFolderPath) {
          onOpenFolderPath(cloned);
        }
        onWorkspaceChanged?.();
        return `Cloned repository into: ${cloned}`;
      }
      if (name === "github_create_repo") {
        const repo = await githubApi.createRepo({
          name: String(args.name ?? ""),
          description: args.description ? String(args.description) : undefined,
          private: Boolean(args.private ?? false),
          autoInit: Boolean(args.autoInit ?? true),
        });
        return `Created GitHub repository ${repo.fullName} (${repo.htmlUrl})`;
      }
      if (name === "github_git_status") {
        if (!workspacePath) return "No workspace folder open.";
        const status = await gitApi.status(workspacePath);
        return JSON.stringify(status, null, 2);
      }
      if (name === "github_pull") {
        const targetRepo = String(args.repoPath ?? workspacePath ?? "");
        if (!targetRepo) return "No repository path provided or open.";
        const out = await githubApi.pullRepo(targetRepo);
        onWorkspaceChanged?.();
        return out;
      }
      if (name === "github_commit_and_push") {
        const targetRepo = String(args.repoPath ?? workspacePath ?? "");
        if (!targetRepo) return "No repository path provided or open.";
        const msg = String(args.commitMessage ?? "Update from Velox AI");
        if (!settings.aiAutoApproveSafeTools) {
          const ok = await askCommandApproval(`git commit "${msg}" && git push`);
          if (!ok) return "User denied committing & pushing to GitHub.";
        }
        const out = await githubApi.pushRepo({
          repoPath: targetRepo,
          commitMessage: msg,
          stageAll: args.stageAll !== false,
          branch: args.branch ? String(args.branch) : undefined,
        });
        onWorkspaceChanged?.();
        return out;
      }
      if (name === "github_publish_workspace") {
        if (!workspacePath) return "No workspace folder open.";
        const repoName = String(args.repoName ?? "");
        if (runMode !== "autonomy" && !settings.aiAutoApproveSafeTools) {
          const ok = await askCommandApproval(
            `Create GitHub repo "${repoName}" and push workspace`
          );
          if (!ok) return "User denied publishing workspace to GitHub.";
        }
        const created = await githubApi.publishWorkspace({
          workspacePath,
          repoName,
          description: args.description ? String(args.description) : undefined,
          private: Boolean(args.private ?? false),
        });
        onWorkspaceChanged?.();
        return `Published workspace to ${created.htmlUrl}`;
      }
      if (name === "github_create_issue") {
        const issue = await githubApi.createIssue({
          fullName: String(args.fullName ?? ""),
          title: String(args.title ?? ""),
          body: args.body ? String(args.body) : undefined,
        });
        return `Created Issue #${issue.number}: ${issue.htmlUrl}`;
      }
      if (name === "github_create_pull_request") {
        const pr = await githubApi.createPullRequest({
          fullName: String(args.fullName ?? ""),
          title: String(args.title ?? ""),
          head: String(args.head ?? ""),
          base: String(args.base ?? "main"),
          body: args.body ? String(args.body) : undefined,
        });
        return `Created Pull Request #${pr.number}: ${pr.htmlUrl}`;
      }
      if (name === "github_read_remote_file") {
        const txt = await githubApi.readRemoteFile({
          fullName: String(args.fullName ?? ""),
          filePath: String(args.filePath ?? ""),
          gitRef: args.gitRef ? String(args.gitRef) : undefined,
        });
        return txt.slice(0, 24000);
      }
      if (name === "github_write_remote_file") {
        const msg = String(args.commitMessage ?? "Update via Velox AI");
        if (runMode !== "autonomy" && !settings.aiAutoApproveSafeTools) {
          const ok = await askCommandApproval(
            `Commit ${String(args.filePath)} to ${String(args.fullName)}: "${msg}"`
          );
          if (!ok) return "User denied committing remote file.";
        }
        return await githubApi.writeRemoteFile({
          fullName: String(args.fullName ?? ""),
          filePath: String(args.filePath ?? ""),
          content: String(args.content ?? ""),
          commitMessage: msg,
          branch: args.branch ? String(args.branch) : undefined,
        });
      }

      if (name === "linux_status") {
        const st = await linuxApi.status();
        return JSON.stringify(st, null, 2);
      }
      if (name === "linux_exec") {
        const cmd = String(args.command ?? "");
        if (runMode !== "autonomy" && !settings.aiAutoApproveSafeTools) {
          const ok = await askCommandApproval(`[Linux Container] ${cmd}`);
          if (!ok) return "User denied running Linux container command.";
        }
        const res = await linuxApi.exec({
          command: cmd,
          cwd: args.cwd ? String(args.cwd) : undefined,
          distro:
            args.distro === "debian" || args.distro === "ubuntu"
              ? args.distro
              : undefined,
          workspacePath,
          background: Boolean(args.background ?? false),
        });
        return JSON.stringify(res, null, 2).slice(0, 18000);
      }
      if (name === "linux_stop_server") {
        await linuxApi.stopExec(String(args.runId ?? ""));
        return "Stopped Linux background process.";
      }
      if (name === "linux_list_files") {
        const entries = await linuxApi.listFs(
          args.distro === "debian" || args.distro === "ubuntu"
            ? args.distro
            : undefined,
          args.subPath ? String(args.subPath) : "/"
        );
        return entries
          .map((e) => `${e.isDir ? "[DIR]" : "[FILE]"} ${e.name}`)
          .join("\n");
      }
      if (name === "decompile_jar") {
        if (!jarDecompileSupported) {
          return "Full .jar decompilation is only supported on PC (Desktop).";
        }
        if (!workspacePath) {
          return "No workspace folder open.";
        }
        const resolvedJar = resolveWorkspacePath(
          workspacePath,
          String(args.jarPath ?? "")
        );
        const res = await javaApi.decompileJar({
          workspacePath,
          jarPath: resolvedJar,
          outputDir: args.outputDir ? String(args.outputDir) : null,
          engine: args.engine ? String(args.engine) : "auto",
          extractResources:
            args.extractResources === undefined
              ? true
              : Boolean(args.extractResources),
          javaHomeOverride: settings.javaHome || null,
        });
        onWorkspaceChanged?.();
        return JSON.stringify(res, null, 2);
      }
      if (name === "kb_search") {
        const hits = await kbApi.search(
          workspacePath,
          String(args.query ?? ""),
          typeof args.limit === "number" ? args.limit : 6
        );
        if (hits.length === 0) {
          return "No matching Knowledge Base entries found.";
        }
        return JSON.stringify(
          hits.map((h) => ({
            id: h.id,
            title: h.title,
            category: h.category,
            scope: h.scope,
            tags: h.tags,
            content: h.content.slice(0, 4000),
          })),
          null,
          2
        );
      }
      if (name === "kb_save") {
        const saved = await kbApi.upsert(workspacePath, {
          id: `kb-ai-${Date.now()}`,
          title: String(args.title ?? "Untitled Note"),
          category: args.category ? String(args.category) : "Agent Notes",
          tags: Array.isArray(args.tags) ? args.tags.map((t) => String(t)) : [],
          content: String(args.content ?? ""),
          scope:
            args.scope === "workspace" && workspacePath ? "workspace" : "global",
          enabled: true,
          updatedAt: Math.floor(Date.now() / 1000),
        });
        const refreshed = await kbApi.list(workspacePath).catch(() => kbEntries);
        setKbEntries(refreshed);
        return `Saved Knowledge Base entry [${saved.scope}] "${saved.title}" (id: ${saved.id}).`;
      }
      if (name === "web_search") {
        const hits = await aiApi.webSearch(
          String(args.query ?? ""),
          typeof args.maxResults === "number" ? args.maxResults : 6
        );
        if (hits.length === 0) {
          return "No web search results found. Check internet connection or Proxy settings in Velox IDE.";
        }
        return JSON.stringify(hits, null, 2).slice(0, 18000);
      }
      if (name === "web_fetch") {
        const text = await aiApi.fetchWebpage(
          String(args.url ?? ""),
          typeof args.maxChars === "number" ? args.maxChars : 14000
        );
        return text.slice(0, 18000);
      }

      // Route MCP tools: mcp__<serverId>__<toolName>
      if (name.startsWith("mcp__")) {
        const rest = name.slice("mcp__".length);
        const sep = rest.indexOf("__");
        if (sep > 0) {
          const serverId = rest.slice(0, sep);
          const toolName = rest.slice(sep + 2);
          const res = await mcpApi.callTool(serverId, toolName, args);
          return JSON.stringify(res, null, 2).slice(0, 16000);
        }
      }

      return `Unknown tool: ${name}`;
    } catch (err) {
      return `Tool error: ${String(err)}`;
    }
  };

  const runSingleModelTurn = async (
    targetChatId: string,
    apiMessages: unknown[],
    tools: unknown[],
    assistantUiId: string
  ): Promise<{
    text: string;
    finishReason?: string;
    toolCalls: Array<{
      id: string;
      type: string;
      function: { name: string; arguments: string };
    }>;
  }> => {
    const requestId = `ai-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    activeRequestIdRef.current = requestId;

    let accText = "";
    let accReasoning = "";
    let finishReason: string | undefined;
    let finalToolCalls: Array<{
      id: string;
      type: string;
      function: { name: string; arguments: string };
    }> = [];

    return await new Promise((resolve, reject) => {
      let unlisten: (() => void) | undefined;
      let settled = false;

      const cleanup = () => {
        unlisten?.();
        activeRequestIdRef.current = null;
      };

      void listen<{
        requestId: string;
        kind: string;
        text?: string;
        finishReason?: string;
        usage?: {
          input_tokens?: number;
          inputTokens?: number;
          prompt_tokens?: number;
          output_tokens?: number;
          outputTokens?: number;
          completion_tokens?: number;
          thinking_tokens?: number;
          thinkingTokens?: number;
          total_tokens?: number;
          totalTokens?: number;
          conversation_id?: string;
          conversationId?: string;
        };
        toolCalls?: Array<{
          id: string;
          type: string;
          function: { name: string; arguments: string };
        }>;
        error?: string;
      }>("ai-stream", (event) => {
        if (event.payload.requestId !== requestId || settled) return;
        const { kind, text, toolCalls, error, finishReason: fr, usage } = event.payload;
        if (kind === "reasoning" && text) {
          accReasoning += text;
          setMessagesForChat(targetChatId, (prev) =>
            prev.map((m) =>
              m.id === assistantUiId ? { ...m, reasoning: accReasoning } : m
            )
          );
        } else if (kind === "text" && text) {
          accText += text;
          setMessagesForChat(targetChatId, (prev) =>
            prev.map((m) =>
              m.id === assistantUiId ? { ...m, content: accText } : m
            )
          );
        } else if (kind === "done") {
          settled = true;
          finalToolCalls = toolCalls ?? [];
          finishReason = fr;
          if (usage) {
            const inTok = usage.input_tokens ?? usage.inputTokens ?? usage.prompt_tokens ?? 0;
            const outTok = usage.output_tokens ?? usage.outputTokens ?? usage.completion_tokens ?? 0;
            const thinkTok = usage.thinking_tokens ?? usage.thinkingTokens ?? 0;
            const totTok = usage.total_tokens ?? usage.totalTokens ?? (inTok + outTok + thinkTok);
            const convId = usage.conversation_id ?? usage.conversationId;
            setLastUsage({
              inputTokens: inTok,
              outputTokens: outTok,
              thinkingTokens: thinkTok,
              totalTokens: totTok,
              conversationId: convId,
            });
            if (convId) {
              setSessions((prev) =>
                prev.map((sess) =>
                  sess.id === targetChatId ? { ...sess, agyConversationId: convId } : sess
                )
              );
            }
          }
          cleanup();
          resolve({ text: accText, toolCalls: finalToolCalls, finishReason });
        } else if (kind === "error") {
          settled = true;
          cleanup();
          reject(new Error(error ?? "AI request failed"));
        }
      }).then((fn) => {
        unlisten = fn;
        const currentSess = sessions.find((s) => s.id === targetChatId);
        void aiApi
          .chatStream({
            requestId,
            provider: settings.aiProvider,
            baseUrl: settings.aiBaseUrl,
            apiKey: settings.aiApiKey,
            model: settings.aiModel,
            messages: apiMessages,
            tools,
            reasoningEffort:
              (settings.aiReasoningEffort as string) === "max"
                ? "xhigh"
                : settings.aiReasoningEffort || "medium",
            workspacePath,
            conversationId: currentSess?.agyConversationId ?? null,
            agentMode: mode,
          })
          .catch((err) => {
            if (settled) return;
            settled = true;
            cleanup();
            reject(err);
          });
      });
    });
  };

  const buildActiveTools = (runMode: AiChatMode = mode) => {
    const mcpTools = connectedMcpServers.flatMap((srv) =>
      srv.tools.map((t) => ({
        type: "function",
        function: {
          name: `mcp__${srv.id}__${t.name}`,
          description: `[MCP:${srv.id}] ${t.description ?? t.name}`,
          parameters: t.inputSchema ?? { type: "object", properties: {} },
        },
      }))
    );
    const builtin = jarDecompileSupported
      ? BUILTIN_TOOLS
      : BUILTIN_TOOLS.filter((t) => t.function.name !== "decompile_jar");
    return runMode === "agent" || runMode === "autonomy"
      ? [...builtin, ...mcpTools]
      : [];
  };

  const runAgentTurns = async (
    targetChatId: string,
    apiHistory: unknown[],
    activeTools: unknown[],
    runMode: AiChatMode
  ) => {
    const MAX_TURNS = runMode === "autonomy" ? 120 : 40;
    let editsCount = 0;
    let checksRun = 0;
    let editsSinceLastCheck = 0;
    let verifyRounds = 0;
    let usedAnyTool = false;

    try {
      let hitLimit = false;
      for (let turn = 0; turn < MAX_TURNS; turn++) {
        if (cancelledRef.current) break;

        if (runMode === "autonomy") {
          setAutonomyStats({
            turn: turn + 1,
            maxTurns: MAX_TURNS,
            editsCount,
            checksRun,
            verifyRounds,
          });
        }

        // Bound very old tool outputs so context window does not blow up mid-task
        const trimmedHistory = apiHistory.map((item, idx) => {
          if (idx < apiHistory.length - 8) {
            const msg = item as { role?: string; content?: unknown };
            if (
              msg?.role === "tool" &&
              typeof msg.content === "string" &&
              msg.content.length > 6000
            ) {
              return {
                ...msg,
                content: `${msg.content.slice(0, 6000)}\n...[truncated old tool output]`,
              };
            }
          }
          return item;
        });

        const assistantUiId = `a-${Date.now()}-${turn}`;
        setMessagesForChat(targetChatId, (prev) => [
          ...prev,
          { id: assistantUiId, role: "assistant", content: "" },
        ]);

        let result: Awaited<ReturnType<typeof runSingleModelTurn>> | null = null;
        let lastErr: unknown = null;
        for (let attempt = 0; attempt < 2; attempt++) {
          if (cancelledRef.current) break;
          try {
            result = await runSingleModelTurn(
              targetChatId,
              trimmedHistory,
              activeTools,
              assistantUiId
            );
            lastErr = null;
            break;
          } catch (err) {
            lastErr = err;
            if (cancelledRef.current || attempt === 1) break;
            await new Promise((r) => setTimeout(r, 1500));
          }
        }

        if (lastErr) throw lastErr;
        if (!result || cancelledRef.current) break;

        if (
          result.toolCalls.length === 0 ||
          (runMode !== "agent" && runMode !== "autonomy")
        ) {
          // If output got cut off by max tokens, automatically ask the model to continue
          if (
            (result.finishReason === "length" ||
              result.finishReason === "max_tokens") &&
            result.text.trim().length > 0 &&
            turn < MAX_TURNS - 1
          ) {
            apiHistory.push({ role: "assistant", content: result.text });
            apiHistory.push({
              role: "user",
              content: "Continue from where you stopped without repeating.",
            });
            continue;
          }

          // Autonomous Self-Check / Test / Fix Loop
          if (runMode === "autonomy" && turn < MAX_TURNS - 2) {
            const hasVerifiedTag = result.text.includes("[VERIFIED]");
            const needsCheck =
              editsSinceLastCheck > 0 ||
              (usedAnyTool && checksRun === 0) ||
              (!hasVerifiedTag && verifyRounds < 3 && (usedAnyTool || Boolean(workspacePath)));

            if (needsCheck && verifyRounds < 5) {
              verifyRounds += 1;
              setAutonomyStats({
                turn: turn + 1,
                maxTurns: MAX_TURNS,
                editsCount,
                checksRun,
                verifyRounds,
              });
              setMessagesForChat(targetChatId, (prev) => [
                ...prev,
                {
                  id: `autonomy-check-${Date.now()}-${verifyRounds}`,
                  role: "tool",
                  toolName: "autonomy_verify",
                  content:
                    settings.language === "ru"
                      ? `Автономная проверка #${verifyRounds}: запускаю проверку кода, сборки и тестов; при ошибках исправлю автоматически.`
                      : `Autonomy verification round #${verifyRounds}: checking modified files, running build/tests, and fixing any failures.`,
                },
              ]);
              apiHistory.push({ role: "assistant", content: result.text });
              apiHistory.push({
                role: "user",
                content:
                  `[AUTONOMY SELF-CHECK #${verifyRounds}] Do not stop until thoroughly verified:\n` +
                  `1. Inspect any modified or created files if unsure.\n` +
                  `2. Run real build / typecheck / linter / test suite commands using tools (run_command or linux_exec) and inspect ALL output.\n` +
                  `3. If anything fails or shows errors, fix the issues immediately and re-run tests until clean pass.\n` +
                  `4. Once every check passes cleanly, write your final concise summary ending with exact marker [VERIFIED].`,
              });
              continue;
            }
          }
          break;
        }

        apiHistory.push({
          role: "assistant",
          content: result.text || null,
          tool_calls: result.toolCalls,
        });

        for (const tc of result.toolCalls) {
          if (cancelledRef.current) break;
          usedAnyTool = true;
          if (
            tc.function.name === "write_file" ||
            tc.function.name === "edit_file" ||
            tc.function.name === "move_entry" ||
            tc.function.name === "create_directory"
          ) {
            editsCount += 1;
            editsSinceLastCheck += 1;
          } else if (
            tc.function.name === "run_command" ||
            tc.function.name === "linux_exec"
          ) {
            checksRun += 1;
            editsSinceLastCheck = 0;
          }

          const toolUiId = `t-${Date.now()}-${tc.id}`;
          setMessagesForChat(targetChatId, (prev) => [
            ...prev,
            {
              id: toolUiId,
              role: "tool",
              toolName: tc.function.name,
              content: `Running ${tc.function.name}...`,
            },
          ]);

          const toolOutput = await executeTool(
            tc.function.name,
            tc.function.arguments,
            runMode
          );

          setMessagesForChat(targetChatId, (prev) =>
            prev.map((m) =>
              m.id === toolUiId
                ? {
                    ...m,
                    content: toolOutput.slice(0, 600),
                  }
                : m
            )
          );

          apiHistory.push({
            role: "tool",
            tool_call_id: tc.id,
            content: toolOutput,
          });
        }

        if (turn === MAX_TURNS - 1) {
          hitLimit = true;
        }
      }

      if (hitLimit && !cancelledRef.current) {
        continueHistoryRef.current = {
          chatId: targetChatId,
          history: apiHistory,
          mode: runMode,
        };
        setCanContinue(true);
        setMessagesForChat(targetChatId, (prev) => [
          ...prev,
          {
            id: `limit-${Date.now()}`,
            role: "assistant",
            content:
              settings.language === "ru"
                ? `Достигнут лимит ${MAX_TURNS} шагов за один запуск. Нажмите «Продолжить задачу», чтобы агент продолжил с того же места.`
                : `Reached the ${MAX_TURNS}-step turn cap for one run. Click Continue Task to resume right where it left off.`,
          },
        ]);
      } else {
        continueHistoryRef.current = null;
        setCanContinue(false);
      }
    } catch (err) {
      setMessagesForChat(targetChatId, (prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: "assistant",
          content: `Error: ${String(err)}`,
        },
      ]);
    } finally {
      setAutonomyStats(null);
      setRunning(false);
    }
  };

  const handleContinueTask = async () => {
    const saved = continueHistoryRef.current;
    if (!saved || running) return;
    setCanContinue(false);
    setRunning(true);
    cancelledRef.current = false;
    saved.history.push({
      role: "user",
      content: "Continue completing, testing, and verifying the task until all checks pass.",
    });
    await runAgentTurns(
      saved.chatId,
      saved.history,
      buildActiveTools(saved.mode),
      saved.mode
    );
  };

  const handleSend = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const promptText = input.trim();
    if (!promptText || running) return;

    if (settings.aiProvider === "antigravity" && !agyStatus?.signedIn) {
      onNotify(
        settings.language === "ru"
          ? "Войдите в аккаунт Google Antigravity в Настройках."
          : "Sign in to Google Antigravity in Settings."
      );
      onOpenSettings();
      return;
    }

    if (
      settings.aiProvider !== "ollama" &&
      settings.aiProvider !== "antigravity" &&
      !settings.aiApiKey.trim()
    ) {
      onNotify("Set your AI API key or connect Antigravity in Settings (Ctrl+,).");
      onOpenSettings();
      return;
    }

    const targetChatId = activeChatIdRef.current;
    setCanContinue(false);
    continueHistoryRef.current = null;

    const fullUserText =
      attachments.length > 0
        ? `${promptText}\n\n---\nAttached Context:\n${attachments
            .map((a) => `### ${a.label}\n${a.content}`)
            .join("\n\n")}`
        : promptText;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: "user",
      content: promptText,
    };
    setMessagesForChat(targetChatId, (prev) => [...prev, userMsg]);
    setInput("");
    setAttachments([]);
    setRunning(true);
    cancelledRef.current = false;

    const activeTools = buildActiveTools(mode);

    let ghAuth: GithubAuthStatus | null = null;
    try {
      ghAuth = await githubApi.authStatus();
    } catch {
      ghAuth = null;
    }
    const ghLine = ghAuth?.connected
      ? `GitHub connected as @${ghAuth.username}. You can use github_* tools (list repos, clone, create repo, commit & push, pull, issues, PRs, remote file API).`
      : "GitHub not signed in (user can sign in via Settings -> GitHub).";

    let kbContextBlock = "";
    try {
      const relevantKb = await kbApi.search(workspacePath, promptText, 4);
      const fallbackEnabled =
        relevantKb.length > 0
          ? relevantKb
          : kbEntries.filter((e) => e.enabled).slice(0, 3);
      if (fallbackEnabled.length > 0) {
        const formatted = fallbackEnabled
          .map(
            (e) =>
              `### [${e.scope}:${e.category}] ${e.title}\n${e.content.slice(0, 1800)}`
          )
          .join("\n\n");
        kbContextBlock = `\n\n[USER KNOWLEDGE BASE CONTEXT]\n${formatted}\n`;
      }
    } catch {
      kbContextBlock = "";
    }

    const systemPrompt =
      mode === "autonomy"
        ? `You are Velox AUTONOMY Agent embedded inside Velox IDE (Full Self-Verify, Fix & Test Loop). Current IDE Mode: ${
            settings.ideMode
          } (can switch via set_ide_mode to standard | idea | pycharm | android). Workspace root: ${
            workspacePath ?? "(none)"
          }. Active file: ${
            activeTab?.kind === "file" ? activeTab.path : "(none)"
          }. ${ghLine} Use kb_search / kb_save to inspect or store notes in the Knowledge Base. Use web_search and web_fetch whenever you need up-to-date online documentation, APIs, package versions, or internet information.
RULES FOR AUTONOMY MODE:
- You operate autonomously end-to-end: inspect codebase, implement all required changes, run builds/typechecks/linters/tests via \`run_command\` (or \`linux_exec\` inside Android Linux container when on Android), read ALL errors/logs, fix every failure, and re-run checks until everything passes cleanly with zero errors.
- Never stop halfway or ask the user to run tests for you. Keep iterating until verified.
- Only when you have verified everything passes, conclude with a clear concise summary ending with [VERIFIED].${kbContextBlock}`
        : mode === "agent"
        ? `You are Velox AI Agent embedded inside Velox IDE. Current IDE Mode: ${
            settings.ideMode
          } (can switch via set_ide_mode to standard | idea | pycharm | android). Workspace root: ${
            workspacePath ?? "(none)"
          }. Active file: ${
            activeTab?.kind === "file" ? activeTab.path : "(none)"
          }. ${ghLine} Use tools to inspect files, move or edit code, search the project, search the internet (web_search, web_fetch), switch IDE modes, query/save Knowledge Base entries (kb_search, kb_save), manage GitHub repositories, use the Linux container on Android (when available), or invoke connected MCP tools. Keep responses concise and accurate.${kbContextBlock}`
        : `You are Velox AI Assistant inside Velox IDE. Current IDE Mode: ${
            settings.ideMode
          }. Workspace root: ${
            workspacePath ?? "(none)"
          }. ${ghLine} Answer clearly and concisely.${kbContextBlock}`;

    const apiHistory: unknown[] = [
      { role: "system", content: systemPrompt },
      ...messages
        .filter((m) => m.role === "user" || m.role === "assistant")
        .slice(-14)
        .map((m) => ({ role: m.role, content: m.content })),
      { role: "user", content: fullUserText },
    ];

    await runAgentTurns(targetChatId, apiHistory, activeTools, mode);
  };

  const stopGeneration = () => {
    cancelledRef.current = true;
    if (activeRequestIdRef.current) {
      void aiApi.cancel(activeRequestIdRef.current);
    }
    setRunning(false);
  };

  const s = getStrings(settings.language);
  const totalMcpTools = connectedMcpServers.reduce(
    (sum, srv) => sum + srv.tools.length,
    0
  );
  const phrases =
    settings.language === "ru" ? FUN_STATUS_PHRASES_RU : FUN_STATUS_PHRASES_EN;
  const activePhrase = phrases[statusIndex % phrases.length];

  return (
    <div className="sidebar-pane ai-panel">
      <div className="sidebar-header">
        <span className="sidebar-title">
          <Sparkles size={12} /> {s.aiTitle}
        </span>
        <div className="sidebar-actions">
          <button
            className="kb-header-btn"
            title={
              settings.language === "ru"
                ? "База знаний ИИ-агента"
                : "AI Knowledge Base"
            }
            onClick={() => setKbOpen(true)}
          >
            <BookMarked size={12} />
            <span>
              {settings.language === "ru" ? "БЗ" : "KB"} ({kbEntries.length})
            </span>
          </button>
          <button
            className="icon-btn"
            title={settings.language === "ru" ? "Новый чат" : "New Chat"}
            onClick={handleNewChat}
            disabled={running}
          >
            <Plus size={14} />
          </button>
          <button
            className={`icon-btn ${historyOpen ? "active" : ""}`}
            title={
              settings.language === "ru"
                ? `История чатов (${sessions.length})`
                : `Chat History (${sessions.length})`
            }
            onClick={() => setHistoryOpen((v) => !v)}
          >
            <History size={13} />
          </button>
          <button
            className="icon-btn"
            title={s.aiClearChat}
            onClick={() => {
              if (running) return;
              setSessions((prev) =>
                prev.map((sess) =>
                  sess.id === activeChatId
                    ? { ...sess, title: "", messages: [], updatedAt: Date.now() }
                    : sess
                )
              );
            }}
          >
            <Trash2 size={13} />
          </button>
          <button
            className="icon-btn"
            title={s.aiSettings}
            onClick={onOpenSettings}
          >
            <Settings size={13} />
          </button>
        </div>
      </div>

      <div className="ai-chat-bar">
        <button
          className="ai-chat-trigger"
          onClick={() => setHistoryOpen((v) => !v)}
          title={
            settings.language === "ru"
              ? "Переключить сохранённый чат"
              : "Switch saved chat"
          }
        >
          <MessageSquare size={12} />
          <span className="ai-chat-trigger-title">
            {activeSession?.title ||
              (settings.language === "ru" ? "Новый чат" : "New Chat")}
          </span>
          <span className="ai-chat-count">{sessions.length}</span>
          <ChevronDown
            size={12}
            style={{
              transform: historyOpen ? "rotate(180deg)" : "rotate(0deg)",
              transition: "transform 0.2s cubic-bezier(0.16, 1, 0.3, 1)",
            }}
          />
        </button>
      </div>

      {historyOpen && (
        <div className="ai-history-drawer">
          <div className="ai-history-head">
            <span>
              {settings.language === "ru"
                ? `Сохранённые чаты (${sessions.length})`
                : `Saved Chats (${sessions.length})`}
            </span>
            <button className="secondary-btn mini" onClick={handleNewChat} disabled={running}>
              <Plus size={11} />
              <span>{settings.language === "ru" ? "Новый" : "New"}</span>
            </button>
          </div>
          <div className="ai-history-list">
            {sessions.map((sess) => {
              const active = sess.id === activeChatId;
              const label =
                sess.title ||
                (settings.language === "ru" ? "Новый чат" : "New Chat");
              const timeStr = new Date(sess.updatedAt).toLocaleTimeString([], {
                hour: "2-digit",
                minute: "2-digit",
              });
              return (
                <div
                  key={sess.id}
                  className={`ai-history-item ${active ? "active" : ""}`}
                >
                  <button
                    className="ai-history-select"
                    onClick={() => handleSelectChat(sess.id)}
                  >
                    <strong>{label}</strong>
                    <span className="ai-history-meta">
                      {sess.mode.toUpperCase()} · {sess.messages.length}{" "}
                      {settings.language === "ru" ? "сообщ." : "msgs"} · {timeStr}
                    </span>
                  </button>
                  <button
                    className="icon-btn"
                    title={settings.language === "ru" ? "Удалить чат" : "Delete chat"}
                    onClick={() => handleDeleteChat(sess.id)}
                  >
                    <X size={12} />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="ai-meta-bar">
        <div className="ai-mode-switch">
          <button
            className={`ai-mode-btn ${mode === "agent" ? "active" : ""}`}
            onClick={() => setMode("agent")}
          >
            {s.aiAgentMode}
          </button>
          <button
            className={`ai-mode-btn autonomy ${mode === "autonomy" ? "active" : ""}`}
            onClick={() => setMode("autonomy")}
            title={
              settings.language === "ru"
                ? "Полная автономия: сам кодит, тестит, чинит ошибки и проверяет до результата"
                : "Full Autonomy: edits, runs tests, fixes failures, and verifies automatically"
            }
          >
            <Zap size={11} />
            <span>{s.aiAutonomyMode}</span>
          </button>
          <button
            className={`ai-mode-btn ${mode === "ask" ? "active" : ""}`}
            onClick={() => setMode("ask")}
          >
            {s.aiAskMode}
          </button>
        </div>
        <button
          type="button"
          className="ai-model-pill clickable"
          onClick={() => setModelsOpen((v) => !v)}
          title={
            settings.language === "ru"
              ? "Выбрать ИИ-модель (клик)"
              : "Switch AI model"
          }
        >
          <span>
            {(() => {
              const configured =
                (settings.aiProvider === "antigravity" && Boolean(agyStatus?.signedIn)) ||
                (settings.aiProvider === "ollama" &&
                  availableModels.some((m) => m.provider === "ollama")) ||
                (settings.aiProvider !== "antigravity" &&
                  settings.aiProvider !== "ollama" &&
                  Boolean(settings.aiApiKey.trim()));
              if (!configured && availableModels.length === 0) {
                return `${settings.language === "ru" ? "Не подключено" : "Not connected"} · MCP: ${totalMcpTools}`;
              }
              return `${settings.aiProvider === "antigravity" ? "AGY · " : ""}${settings.aiModel || s.aiNoModel} · MCP: ${totalMcpTools}`;
            })()}
          </span>
        </button>
      </div>

      {(() => {
        const totalChars =
          messages.reduce((sum, m) => sum + (m.content?.length || 0) + (m.reasoning?.length || 0), 0) +
          attachments.reduce((sum, a) => sum + a.content.length, 0);
        const estTokens = Math.max(
          Math.round(totalChars / 3.8),
          lastUsage?.totalTokens ?? 0
        );
        const ctxMax = guessContextWindow(settings.aiModel || "", availableModels);
        const ctxPct = Math.min(100, Math.round((estTokens / Math.max(1, ctxMax)) * 100));
        const primaryQuota = agyStatus?.quotas?.[0];

        return (
          <div className="ai-context-bar-row">
            <button
              type="button"
              className="ai-context-pill"
              onClick={() => setLimitsOpen((v) => !v)}
              title={
                settings.language === "ru"
                  ? "Посмотреть контекст и лимиты"
                  : "View Context & Quotas"
              }
            >
              <BarChart3 size={11} />
              <span>
                {settings.language === "ru" ? "Контекст" : "Ctx"}:{" "}
                {formatTokenCount(estTokens)} / {formatTokenCount(ctxMax)} ({ctxPct}%)
                {primaryQuota?.remainingPercent != null
                  ? ` · ${settings.language === "ru" ? "Лимит" : "Quota"} ${primaryQuota.remainingPercent}%`
                  : ""}
              </span>
              <ChevronDown size={11} />
            </button>

            <div className="ai-effort-inline" title={settings.language === "ru" ? "Режим рассуждения" : "Reasoning Effort"}>
              <Brain size={11} color="#a855f7" />
              <select
                className="ai-effort-select"
                value={
                  (settings.aiReasoningEffort as string) === "max"
                    ? "xhigh"
                    : settings.aiReasoningEffort || "medium"
                }
                onChange={(e) => {
                  onUpdateSettings?.({
                    ...settings,
                    aiReasoningEffort: e.target.value as AiReasoningEffort,
                  });
                }}
              >
                {REASONING_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {settings.language === "ru" ? opt.labelRu : opt.labelEn}
                  </option>
                ))}
              </select>
            </div>
          </div>
        );
      })()}

      {limitsOpen && (
        <div className="ai-limits-popover">
          <div className="ai-popover-head">
            <strong>
              {settings.language === "ru"
                ? "Контекст и лимиты ИИ"
                : "AI Context & Quotas"}
            </strong>
            <div style={{ display: "flex", gap: 4 }}>
              <button
                type="button"
                className="icon-mini-btn"
                disabled={agyLoading}
                onClick={() => void refreshAgyLimits()}
                title={settings.language === "ru" ? "Обновить лимиты" : "Refresh Quotas"}
              >
                <RefreshCw size={12} />
              </button>
              <button
                type="button"
                className="icon-mini-btn"
                onClick={() => setLimitsOpen(false)}
              >
                <X size={12} />
              </button>
            </div>
          </div>

          {(() => {
            const totalChars =
              messages.reduce((sum, m) => sum + (m.content?.length || 0) + (m.reasoning?.length || 0), 0) +
              attachments.reduce((sum, a) => sum + a.content.length, 0);
            const estTokens = Math.max(
              Math.round(totalChars / 3.8),
              lastUsage?.totalTokens ?? 0
            );
            const ctxMax = guessContextWindow(settings.aiModel || "", availableModels);
            const ctxPct = Math.min(100, (estTokens / Math.max(1, ctxMax)) * 100);
            return (
              <div className="ai-limit-card">
                <div className="ai-limit-row-top">
                  <span>{settings.language === "ru" ? "Контекст чата" : "Chat Context"}</span>
                  <strong>
                    {formatTokenCount(estTokens)} / {formatTokenCount(ctxMax)} ({ctxPct.toFixed(1)}%)
                  </strong>
                </div>
                <div className="ai-limit-track">
                  <div className="ai-limit-fill" style={{ width: `${ctxPct}%` }} />
                </div>
                {lastUsage && (
                  <small style={{ color: "var(--text-muted)", fontSize: 10.5 }}>
                    In: {lastUsage.inputTokens ?? 0} · Out: {lastUsage.outputTokens ?? 0} · Think:{" "}
                    {lastUsage.thinkingTokens ?? 0}
                  </small>
                )}
              </div>
            );
          })()}

          <div className="ai-limit-card">
            <div className="ai-limit-row-top">
              <span>Antigravity</span>
              <span style={{ fontSize: 11, color: agyStatus?.signedIn ? "#4ade80" : "#fbbf24" }}>
                {agyStatus?.signedIn
                  ? agyStatus.email || "Google OAuth"
                  : settings.language === "ru"
                  ? "Не выполнен вход"
                  : "Not signed in"}
              </span>
            </div>
            {(agyStatus?.quotas ?? []).length === 0 ? (
              <small style={{ color: "var(--text-muted)", fontSize: 11 }}>
                {agyStatus?.error
                  ? agyStatus.error
                  : settings.language === "ru"
                  ? "Войдите в Antigravity в Настройках для просмотра квот."
                  : "Sign in to Antigravity in Settings to view limits."}
              </small>
            ) : (
              agyStatus!.quotas.map((q, i) => (
                <div key={`${q.limitName}-${i}`} style={{ marginTop: 6 }}>
                  <div className="ai-limit-row-top" style={{ fontSize: 11 }}>
                    <span>{q.limitName}</span>
                    <strong>{q.remainingPercent ?? "?"}%</strong>
                  </div>
                  {q.remainingPercent != null && (
                    <div className="ai-limit-track">
                      <div
                        className="ai-limit-fill"
                        style={{
                          width: `${q.remainingPercent}%`,
                          background:
                            q.remainingPercent > 25 ? "#22c55e" : "#ef4444",
                        }}
                      />
                    </div>
                  )}
                  {q.resetsAt && (
                    <small style={{ color: "var(--text-muted)", fontSize: 10 }}>
                      {settings.language === "ru" ? "Сброс:" : "Resets:"} {q.resetsAt}
                    </small>
                  )}
                </div>
              ))
            )}
            <button
              type="button"
              className="secondary-btn mini"
              style={{ marginTop: 6 }}
              onClick={() => {
                setLimitsOpen(false);
                onOpenSettings();
              }}
            >
              <Settings size={11} />
              <span>
                {settings.language === "ru"
                  ? "Аккаунт Antigravity в Настройках"
                  : "Manage Antigravity Account"}
              </span>
            </button>
          </div>
        </div>
      )}

      {mode === "autonomy" && (
        <div className="ai-autonomy-banner">
          <ShieldCheck size={12} color="#34d399" />
          <span>
            {autonomyStats
              ? settings.language === "ru"
                ? `Автономия · Шаг ${autonomyStats.turn}/${autonomyStats.maxTurns} · Правок: ${autonomyStats.editsCount} · Проверок: ${autonomyStats.checksRun}`
                : `Autonomy · Step ${autonomyStats.turn}/${autonomyStats.maxTurns} · Edits: ${autonomyStats.editsCount} · Checks: ${autonomyStats.checksRun}`
              : settings.language === "ru"
              ? "Автономия: авто-запуск команд, тесты и фиксы до результата"
              : "Autonomy active: self-testing, fixing & verifying until pass"}
          </span>
        </div>
      )}

      <div className="ai-messages-scroll">
        {messages.length === 0 ? (
          <div className="ai-empty">
            <Bot size={26} color="var(--accent)" />
            <strong>Velox {s.aiTitle}</strong>
            <p>{s.aiEmptyDesc}</p>
            {settings.aiProvider !== "ollama" &&
              settings.aiProvider !== "antigravity" &&
              !settings.aiApiKey.trim() && (
              <button className="primary-btn" onClick={onOpenSettings}>
                {s.aiConfigureBtn}
              </button>
            )}
          </div>
        ) : (
          messages.map((m, idx) => {
            const isLast = idx === messages.length - 1;
            if (m.role === "tool") {
              const isToolOpen = Boolean(expandedTools[m.id]);
              return (
                <div key={m.id} className="ai-msg ai-msg-tool">
                  <div className="ai-tool-card">
                    <button
                      type="button"
                      className="ai-tool-toggle"
                      onClick={() =>
                        setExpandedTools((prev) => ({
                          ...prev,
                          [m.id]: !isToolOpen,
                        }))
                      }
                    >
                      <span className="ai-tool-title">
                        {isToolOpen ? (
                          <ChevronDown size={12} />
                        ) : (
                          <ChevronRight size={12} />
                        )}
                        <Wrench size={12} />
                        <span>{m.toolName}</span>
                      </span>
                      <span className="ai-fold-hint">
                        {isToolOpen
                          ? settings.language === "ru"
                            ? "Свернуть"
                            : "Collapse"
                          : settings.language === "ru"
                          ? "Развернуть"
                          : "Expand"}
                      </span>
                    </button>
                    {isToolOpen && (
                      <pre className="ai-tool-output">{m.content}</pre>
                    )}
                  </div>
                </div>
              );
            }

            const { extractedThinking, visibleContent } =
              m.role === "assistant"
                ? splitInlineThinkTags(m.content || "")
                : { extractedThinking: "", visibleContent: m.content || "" };
            const isAutonomyVerified =
              m.role === "assistant" && visibleContent.includes("[VERIFIED]");
            const cleanVisibleContent = isAutonomyVerified
              ? visibleContent.replace(/\[VERIFIED\]/g, "").trim()
              : visibleContent;
            const combinedThinking = [m.reasoning?.trim(), extractedThinking]
              .filter(Boolean)
              .join("\n\n");
            const isThinkingExpanded =
              expandedThinking[m.id] !== undefined
                ? expandedThinking[m.id]
                : Boolean(
                    running && isLast && combinedThinking && !cleanVisibleContent
                  );

            return (
              <div key={m.id} className={`ai-msg ai-msg-${m.role}`}>
                <div className="ai-msg-bubble">
                  <div className="ai-msg-role-row">
                    <span className="ai-msg-role">
                      {m.role === "user" ? s.aiYou : "Velox AI"}
                    </span>
                    {m.role === "assistant" && running && isLast && (
                      <span
                        key={activePhrase}
                        className="ai-live-status-pill"
                      >
                        <span className="ai-live-dot" />
                        <span>{activePhrase}...</span>
                      </span>
                    )}
                  </div>

                  {combinedThinking && (
                    <div className="ai-thinking-box">
                      <button
                        type="button"
                        className="ai-thinking-toggle"
                        onClick={() =>
                          setExpandedThinking((prev) => ({
                            ...prev,
                            [m.id]: !isThinkingExpanded,
                          }))
                        }
                      >
                        <span className="ai-thinking-title">
                          {isThinkingExpanded ? (
                            <ChevronDown size={13} />
                          ) : (
                            <ChevronRight size={13} />
                          )}
                          <Brain size={13} />
                          <span>
                            {settings.language === "ru"
                              ? "Ход мыслей"
                              : "Thought Process"}
                          </span>
                        </span>
                        <span className="ai-fold-hint">
                          {isThinkingExpanded
                            ? settings.language === "ru"
                              ? "Свернуть"
                              : "Collapse"
                            : settings.language === "ru"
                            ? "Развернуть"
                            : "Expand"}{" "}
                          · {combinedThinking.length}
                        </span>
                      </button>

                      {isThinkingExpanded && (
                        <div className="ai-thinking-body">{combinedThinking}</div>
                      )}
                    </div>
                  )}

                  {cleanVisibleContent ? (
                    <div className="ai-msg-text">
                      {cleanVisibleContent}
                      {isAutonomyVerified && (
                        <div className="ai-verified-pill">
                          <ShieldCheck size={12} />
                          <span>
                            {settings.language === "ru"
                              ? "Проверено автономно"
                              : "Autonomously Verified"}
                          </span>
                        </div>
                      )}
                    </div>
                  ) : m.role === "assistant" && running && isLast ? (
                    <div key={activePhrase} className="ai-fun-typing-line">
                      <span className="ai-fun-dots">
                        <i />
                        <i />
                        <i />
                      </span>
                      <span className="ai-fun-phrase">{activePhrase}...</span>
                    </div>
                  ) : !combinedThinking ? (
                    <div className="ai-msg-text">—</div>
                  ) : null}
                </div>
              </div>
            );
          })
        )}

        {canContinue && !running && (
          <div style={{ padding: "6px 0", display: "flex", justifyContent: "center" }}>
            <button
              type="button"
              className="primary-btn mini"
              onClick={() => void handleContinueTask()}
            >
              <Sparkles size={12} />
              <span>
                {settings.language === "ru"
                  ? "Продолжить задачу"
                  : "Continue Task"}
              </span>
            </button>
          </div>
        )}

        {approval && (
          <div className="ai-approval-card">
            <div className="ai-approval-title">
              <Terminal size={13} />
              <span>{s.aiRunCommandQ}</span>
            </div>
            <code className="ai-approval-cmd">{approval.command}</code>
            <div className="ai-approval-actions">
              <button
                className="primary-btn"
                onClick={() => approval.resolve(true)}
              >
                <Check size={13} />
                <span>{s.aiAllow}</span>
              </button>
              <button
                className="secondary-btn"
                onClick={() => approval.resolve(false)}
              >
                <X size={13} />
                <span>{s.aiDeny}</span>
              </button>
            </div>
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      <form className="ai-composer" onSubmit={handleSend}>
        {attachments.length > 0 && (
          <div className="ai-attachments">
            {attachments.map((att, idx) => (
              <span key={`${att.label}-${idx}`} className="ai-attachment-chip">
                <Paperclip size={11} />
                <span>{att.label}</span>
                <button
                  type="button"
                  onClick={() =>
                    setAttachments((prev) => prev.filter((_, i) => i !== idx))
                  }
                >
                  <X size={11} />
                </button>
              </span>
            ))}
          </div>
        )}

        <div className="ai-composer-tools">
          <button
            type="button"
            className="secondary-btn mini"
            onClick={attachActiveFile}
          >
            <FileCode2 size={12} />
            <span>{s.aiAddFile}</span>
          </button>
          <button
            type="button"
            className={`secondary-btn mini ${modelsOpen ? "active" : ""}`}
            onClick={() => setModelsOpen((v) => !v)}
          >
            <Cpu size={12} color="var(--accent)" />
            <span>{settings.language === "ru" ? "Модели" : "Models"}</span>
          </button>
        </div>

        {modelsOpen && (
          <div className="ai-models-popover">
            <div className="ai-popover-head">
              <strong>
                {settings.language === "ru" ? "Выбор ИИ-модели" : "Select AI Model"}
              </strong>
              <div style={{ display: "flex", gap: 4 }}>
                <button
                  type="button"
                  className="icon-mini-btn"
                  disabled={modelsLoading}
                  onClick={() => void refreshModelsList()}
                  title={settings.language === "ru" ? "Обновить список" : "Refresh list"}
                >
                  <RefreshCw size={12} />
                </button>
                <button
                  type="button"
                  className="icon-mini-btn"
                  onClick={() => setModelsOpen(false)}
                >
                  <X size={12} />
                </button>
              </div>
            </div>

            <div className="ai-model-search-box">
              <Search size={12} />
              <input
                ref={modelSearchInputRef}
                type="text"
                value={modelSearch}
                onChange={(e) => setModelSearch(e.target.value)}
                placeholder={
                  settings.language === "ru"
                    ? "Быстрый поиск модели (neon, claude, gpt, deepseek)..."
                    : "Quick search model..."
                }
              />
            </div>

            <div className="ai-models-list">
              {(() => {
                const filtered = availableModels.filter((m) => {
                  const q = modelSearch.trim().toLowerCase();
                  if (!q) return true;
                  return (
                    m.id.toLowerCase().includes(q) ||
                    m.label.toLowerCase().includes(q) ||
                    m.provider.toLowerCase().includes(q)
                  );
                });
                if (availableModels.length === 0) {
                  return (
                    <div className="ai-models-empty">
                      <span>
                        {settings.language === "ru"
                          ? "Нет доступных моделей. Вставьте API-ключ или подключите аккаунт Antigravity."
                          : "No models available. Enter an API key or connect Antigravity in Settings."}
                      </span>
                      <button
                        type="button"
                        className="primary-btn mini"
                        onClick={() => {
                          setModelsOpen(false);
                          onOpenSettings();
                        }}
                      >
                        <Settings size={11} />
                        <span>
                          {settings.language === "ru"
                            ? "Открыть настройки"
                            : "Open Settings"}
                        </span>
                      </button>
                    </div>
                  );
                }
                if (filtered.length === 0) {
                  return (
                    <div className="ai-models-empty">
                      <span>
                        {settings.language === "ru"
                          ? "Модель не найдена по запросу."
                          : "No matching models."}
                      </span>
                    </div>
                  );
                }
                return filtered.map((m) => {
                  const selected = settings.aiModel === m.id;
                  return (
                    <button
                      key={`${m.provider}-${m.id}`}
                      type="button"
                      className={`ai-model-item ${selected ? "selected" : ""}`}
                      onClick={() => {
                        onUpdateSettings?.({
                          ...settings,
                          aiModel: m.id,
                          ...(m.provider === "antigravity"
                            ? { aiProvider: "antigravity" }
                            : m.provider === "anthropic"
                            ? {
                                aiProvider: "anthropic",
                                aiBaseUrl: "https://api.anthropic.com/v1",
                              }
                            : {}),
                        });
                        setModelsOpen(false);
                        onNotify(`Модель выбрана: ${m.label}`);
                      }}
                    >
                      <div className="ai-model-item-main">
                        <strong>{m.label}</strong>
                        <code>{m.id}</code>
                      </div>
                      <div className="ai-model-item-badges">
                        <span className="exp-badge">{m.provider}</span>
                        <span>{formatTokenCount(m.contextWindow)}</span>
                      </div>
                    </button>
                  );
                });
              })()}
            </div>
          </div>
        )}

        <div className="ai-input-row">
          <textarea
            className="ai-textarea"
            rows={3}
            placeholder={
              mode === "autonomy"
                ? s.aiPlaceholderAutonomy
                : mode === "agent"
                ? s.aiPlaceholderAgent
                : s.aiPlaceholderAsk
            }
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void handleSend();
              }
            }}
          />
          {running ? (
            <button
              type="button"
              className="ai-send-btn stop"
              onClick={stopGeneration}
              title="Stop"
            >
              <Square size={14} />
            </button>
          ) : (
            <button
              type="submit"
              className="ai-send-btn"
              disabled={!input.trim()}
              title="Send (Enter)"
            >
              <Send size={14} />
            </button>
          )}
        </div>
      </form>

      <KnowledgeModal
        open={kbOpen}
        workspacePath={workspacePath}
        activeTab={activeTab}
        language={settings.language}
        onClose={() => setKbOpen(false)}
        onUpdated={setKbEntries}
        onNotify={onNotify}
      />
    </div>
  );
}
