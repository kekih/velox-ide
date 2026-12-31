export interface FileEntry {
  name: string;
  path: string;
  isDir: boolean;
  size: number;
}

export interface QuickFileItem {
  name: string;
  relativePath: string;
  path: string;
}

export interface SearchMatch {
  path: string;
  relativePath: string;
  lineNumber: number;
  lineText: string;
}

export interface GitFileStatus {
  path: string;
  indexStatus: string;
  worktreeStatus: string;
  staged: boolean;
  unstaged: boolean;
  untracked: boolean;
}

export interface GitStatusSummary {
  isRepo: boolean;
  branch: string;
  files: GitFileStatus[];
}

export interface GitDiffResult {
  filePath: string;
  staged: boolean;
  diff: string;
}

export type TabKind = "file" | "diff" | "settings" | "guides" | "browser";

export interface EditorTab {
  id: string;
  kind: TabKind;
  title: string;
  path: string;
  content: string;
  savedContent: string;
  dirty: boolean;
  jumpLine?: number;
  jumpCol?: number;
  diffStaged?: boolean;
  htmlViewMode?: "code" | "split" | "preview";
  androidViewMode?: "code" | "split" | "design";
  isCollabRemote?: boolean;
  collabRelPath?: string;
  collabReadOnly?: boolean;
  browserUrl?: string;
}

export type IdeMode = "standard" | "idea" | "pycharm" | "android";
export type UiLanguage = "ru" | "en";

export type SidebarView =
  | "explorer"
  | "search"
  | "git"
  | "outline"
  | "maven"
  | "python"
  | "android"
  | "extensions"
  | "ai"
  | "mcp"
  | "collab";
export type BottomPanelMode = "terminal" | "problems" | "run" | "build" | "logcat";

export interface JavaEntryPoint {
  className: string;
  simpleName: string;
  packageName: string;
  filePath: string;
  line: number;
  isTest: boolean;
}

export interface MavenDependency {
  groupId: string;
  artifactId: string;
  version: string;
  scope: string;
}

export interface JavaProjectInfo {
  javaVersion: string | null;
  javacVersion: string | null;
  mavenVersion: string | null;
  gradleVersion: string | null;
  jdtlsAvailable: boolean;
  buildSystem: "maven" | "gradle" | "javac" | "none" | string;
  projectName: string;
  sourceRoots: string[];
  mainClasses: JavaEntryPoint[];
  testClasses: JavaEntryPoint[];
  dependencies: MavenDependency[];
  gradleTasks: string[];
}

export interface JavaRunConfig {
  id: string;
  label: string;
  kind: "main" | "test" | "currentFile" | "maven" | "gradle";
  target: string;
  extraArgs?: string;
}

export interface JavaRunLogLine {
  stream: "stdout" | "stderr" | "system";
  line: string;
}

export interface PythonEntryPoint {
  name: string;
  modulePath: string;
  filePath: string;
  line: number;
  kind: "script" | "test" | "fastapi" | "flask" | "django" | string;
}

export interface PythonPackageItem {
  name: string;
  version: string;
  source: "requirements" | "pyproject" | "installed" | string;
}

export interface PythonProjectInfo {
  pythonVersion: string | null;
  pythonPath: string | null;
  venvPath: string | null;
  venvActive: boolean;
  pipVersion: string | null;
  pytestAvailable: boolean;
  ruffAvailable: boolean;
  blackAvailable: boolean;
  pyrightAvailable: boolean;
  framework: "fastapi" | "flask" | "django" | "pytest" | "python" | string;
  projectName: string;
  requirementsFiles: string[];
  hasPyproject: boolean;
  entryPoints: PythonEntryPoint[];
  testFiles: PythonEntryPoint[];
  packages: PythonPackageItem[];
}

export interface PythonRunConfig {
  id: string;
  label: string;
  kind: "file" | "module" | "test" | "pytestAll" | "lint" | "currentFile";
  target: string;
}

export interface AndroidDeviceInfo {
  serial: string;
  model: string;
  product: string;
  state: string;
  androidVersion: string | null;
  isEmulator: boolean;
  transport: string;
}

export interface AndroidManifestComponent {
  kind: string;
  name: string;
  exported: string | null;
  intentActions: string[];
}

export interface AndroidDependencyItem {
  config: string;
  notation: string;
}

export interface AndroidProjectInfo {
  sdkPath: string | null;
  adbPath: string | null;
  emulatorPath: string | null;
  gradleVersion: string | null;
  javaVersion: string | null;
  projectName: string;
  applicationId: string | null;
  namespace: string | null;
  compileSdk: string | null;
  minSdk: string | null;
  targetSdk: string | null;
  versionName: string | null;
  versionCode: string | null;
  uiToolkit: "compose" | "views" | "hybrid" | "none" | string;
  isAndroidProject: boolean;
  hasGradles?: boolean;
  hasGradlew: boolean;
  modules: string[];
  gradleTasks: string[];
  avds: string[];
  devices: AndroidDeviceInfo[];
  manifestComponents: AndroidManifestComponent[];
  dependencies: AndroidDependencyItem[];
  mainActivity: string | null;
  layoutFiles: string[];
  composeFiles: string[];
}

export interface AndroidRunConfig {
  id: string;
  label: string;
  kind: "install_run" | "build_debug" | "build_release" | "unit_test" | "connected_test" | "lint" | "gradle_task";
  target: string;
}

export interface AndroidLogcatEntry {
  timestamp: string;
  pid: string;
  level: "V" | "D" | "I" | "W" | "E" | "F" | "A" | string;
  tag: string;
  message: string;
  raw: string;
}

export interface TerminalTab {
  id: string;
  title: string;
  exited: boolean;
  shellOverride?: string;
}

export type ThemeId =
  | "velox-midnight"
  | "vscode-dark-modern"
  | "obsidian-noir"
  | "nord-frost"
  | "monokai-pro"
  | "catppuccin-mocha"
  | "velox-daylight";

export type IconPackId =
  | "velox-color"
  | "material-icons"
  | "vscode-seti"
  | "catppuccin-icons"
  | "vibrant-badges"
  | "neon-outline"
  | "nerd-glyphs"
  | "pixel-blocks"
  | "monochrome"
  | "minimal-text";

export type UiDensity = "compact" | "comfortable" | "spacious";
export type SidebarPosition = "left" | "right";
export type FolderArrowStyle = "chevron" | "plusminus" | "none";
export type TerminalCursorStyle = "block" | "underline" | "bar";
export type TerminalThemeId = "sync" | "midnight" | "matrix" | "solarized";
export type ProxyProtocol = "socks5h" | "socks5" | "http" | "https";

export interface ProxySettings {
  enabled: boolean;
  protocol: ProxyProtocol;
  host: string;
  port: number;
  username: string;
  password: string;
  bypassLocal: boolean;
  scopeAi: boolean;
  scopeMcp: boolean;
  scopeUpdater: boolean;
}

export interface ProxyTestResult {
  ok: boolean;
  status: number | null;
  latencyMs: number;
  proxyUsed: string;
  message: string;
}

export interface CollabParticipant {
  id: string;
  name: string;
  color: string;
  role: "host" | "editor" | "viewer" | string;
  customAccessMode: "all" | "selected" | null;
  customPaths: string[];
  activeFile: string | null;
}

export interface CollabChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  senderColor: string;
  text: string;
  mentions: string[];
  fileTags: string[];
  timestamp: number;
}

export interface CollabSnapshot {
  active: boolean;
  reconnecting?: boolean;
  mode: "off" | "host" | "guest" | string;
  selfId: string;
  selfName: string;
  projectName: string;
  joinUrl: string;
  token: string;
  accessMode: "all" | "selected" | string;
  allowedPaths: string[];
  allowedFiles: string[];
  allowedDirs?: string[];
  participants: CollabParticipant[];
  chat: CollabChatMessage[];
}

export type CollabPresenceKind =
  | "editor_cursor"
  | "pointer_move"
  | "pointer_click"
  | "pointer_tap";

export interface CollabPresencePayload {
  kind: CollabPresenceKind;
  relPath?: string;
  line?: number;
  col?: number;
  selEndLine?: number;
  selEndCol?: number;
  x?: number;
  y?: number;
  pointerType?: string;
}

export interface CollabPresenceEvent extends CollabPresencePayload {
  senderId: string;
  senderName: string;
  senderColor: string;
  timestamp: number;
}

export interface RemoteEditorCursor {
  senderId: string;
  senderName: string;
  senderColor: string;
  relPath: string;
  line: number;
  col: number;
  selEndLine?: number;
  selEndCol?: number;
  updatedAt: number;
}

export interface RemoteScreenPointer {
  senderId: string;
  senderName: string;
  senderColor: string;
  x: number;
  y: number;
  pointerType: string;
  updatedAt: number;
}

export interface RemoteTapRipple {
  id: string;
  senderId: string;
  senderName: string;
  senderColor: string;
  x: number;
  y: number;
  pointerType: string;
  createdAt: number;
}

export interface CollabMemberAclOverride {
  memberId: string;
  role: "editor" | "viewer";
  customAccessMode: "all" | "selected" | null;
  customPaths: string[];
}

export interface BrowserFetchResult {
  url: string;
  status: number;
  contentType: string;
  html: string;
}

export interface LspServerConfig {
  command: string;
  args: string[];
  enabled: boolean;
}

export type AiProviderKind = "openai" | "anthropic" | "ollama" | "antigravity";

export type AiReasoningEffort = "none" | "low" | "medium" | "high" | "xhigh";

export interface WebSearchResult {
  title: string;
  url: string;
  snippet: string;
}

export interface AiModelEntry {
  id: string;
  label: string;
  provider: string;
  contextWindow: number;
  supportsThinking: boolean;
}

export interface AntigravityQuotaItem {
  group: string;
  limitName: string;
  remainingPercent: number | null;
  resetsAt: string | null;
  raw: string;
}

export interface AntigravityStatus {
  cliAvailable: boolean;
  cliPath: string | null;
  cliVersion: string | null;
  signedIn: boolean;
  email: string | null;
  authMethod: string | null;
  quotas: AntigravityQuotaItem[];
  error: string | null;
}

export interface AiUsageInfo {
  inputTokens?: number;
  outputTokens?: number;
  thinkingTokens?: number;
  totalTokens?: number;
  conversationId?: string;
}

export interface McpServerConfig {
  id: string;
  name: string;
  transport: "stdio" | "http";
  command: string;
  args: string[];
  env: Record<string, string>;
  url: string;
  enabled: boolean;
}

export interface McpServerSnapshot {
  id: string;
  transport: string;
  tools: Array<{
    name: string;
    description?: string;
    inputSchema?: Record<string, unknown>;
  }>;
  resources: Array<{
    uri: string;
    name?: string;
    description?: string;
    mimeType?: string;
  }>;
}

export interface VeloxSettings {
  ideMode: IdeMode;
  language: UiLanguage;
  javaHome: string;
  pythonPath: string;
  androidSdkPath: string;

  theme: ThemeId;
  accentColor: string;
  uiDensity: UiDensity;
  uiBorderRadius: number;
  uiFontFamily: string;
  uiFontSize: number;

  backgroundImage: string;
  backgroundSize: "cover" | "contain" | "auto";
  backgroundBlur: number;
  backgroundBrightness: number;
  surfaceOpacity: number;
  panelBlur: number;

  customCssEnabled: boolean;
  customCss: string;
  pcLayoutStyle?: "macos-dock" | "classic";
  mobileLayoutMode?: "auto" | "phone" | "tablet";

  sidebarPosition: SidebarPosition;
  showActivityBar: boolean;
  activityBarHiddenIds?: string[];
  showStatusBar: boolean;
  showBreadcrumbs: boolean;
  showTabCloseButtons: boolean;

  iconPack: IconPackId;
  iconSize: "small" | "medium" | "large";
  folderArrowStyle: FolderArrowStyle;

  editorFontFamily: string;
  editorFontSize: number;
  editorLineHeight: number;
  editorTabSize: 2 | 4 | 8;
  editorWordWrap: boolean;
  editorFontLigatures: boolean;
  editorLineNumbers: boolean;
  editorHighlightActiveLine: boolean;
  editorAutocomplete: boolean;
  autoSave: "off" | "afterDelay";
  autoSaveDelayMs: number;

  terminalShell: string;
  terminalFontFamily: string;
  terminalFontSize: number;
  terminalLineHeight: number;
  terminalCursorStyle: TerminalCursorStyle;
  terminalCursorBlink: boolean;
  terminalScrollback: number;
  terminalTheme: TerminalThemeId;

  lspEnabled: boolean;
  lspShowDiagnostics: boolean;
  lspServers: Record<string, LspServerConfig>;

  aiProvider: AiProviderKind;
  aiBaseUrl: string;
  aiApiKey: string;
  aiModel: string;
  aiReasoningEffort: AiReasoningEffort;
  aiFimEnabled: boolean;
  aiFimModel: string;
  aiFimDelayMs: number;
  aiAutoApproveSafeTools: boolean;

  mcpServers: McpServerConfig[];
  proxy: ProxySettings;
  autoCheckUpdates: boolean;
  experimental: ExperimentalSettings;
  discordRpc: DiscordRpcSettings;
}

export interface DiscordRpcSettings {
  enabled: boolean;
  clientId: string;
  largeImageKey: string;
  showWorkspace: boolean;
  showBuildVersion: boolean;
  showElapsedTime: boolean;
  showActiveFile: boolean;
  showIdeMode: boolean;
}

export interface DiscordRpcStatus {
  supported: boolean;
  enabled: boolean;
  discordDetected: boolean;
  connected: boolean;
  needsClientId: boolean;
  username?: string | null;
  activeDetails: string;
  activeState: string;
  startedAtSec: number;
  lastError?: string | null;
}

export interface ExperimentalSettings {
  enabled: boolean;
  autoSwitchMode: boolean;
  showExplorerApiPresets: boolean;
  enableArchitectureCanvas: boolean;
  enableAlternatives: boolean;
  enableRuntimeTwin: boolean;
}

export interface DetectedWorkspaceMode {
  mode: IdeMode;
  confidence: number;
  reasonRu: string;
  reasonEn: string;
  detectedStack: string[];
}

export interface ArchNode {
  id: string;
  label: string;
  relPath: string;
  absPath: string;
  ext: string;
  layer: string;
  groupName: string;
  lines: number;
  sizeBytes: number;
  symbols: string[];
  importsRaw: string[];
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ArchEdge {
  id: string;
  from: string;
  to: string;
  label: string;
}

export interface ProjectArchitectureGraph {
  workspaceName: string;
  rootPath: string;
  totalFiles: number;
  totalEdges: number;
  totalLines: number;
  layers: Record<string, number>;
  languages: Record<string, number>;
  nodes: ArchNode[];
  edges: ArchEdge[];
  obsidianCanvasJson: string;
  markdownSummary: string;
}

export interface RuntimeTraceSpan {
  id: string;
  sourceModule: string;
  targetModule: string;
  kind: string;
  method: string;
  routeOrOp: string;
  status: number;
  latencyMs: number;
  payloadBytes: number;
  error?: string | null;
  timestampMs: number;
}

export interface RuntimeProcessInfo {
  pid: number;
  name: string;
  cpuOrMem: string;
  commandLine: string;
  ports: number[];
}

export interface RuntimeModuleStats {
  moduleId: string;
  label: string;
  active: boolean;
  requests: number;
  errors: number;
  avgLatencyMs: number;
  maxLatencyMs: number;
  hotspot: boolean;
  lastOp: string;
}

export interface RuntimeTwinSnapshot {
  collectorRunning: boolean;
  collectorUrl: string | null;
  port: number | null;
  processes: RuntimeProcessInfo[];
  modules: RuntimeModuleStats[];
  recentSpans: RuntimeTraceSpan[];
  activeEdgeKeys: string[];
}

export interface LspDiagnosticItem {
  path: string;
  line: number;
  col: number;
  endLine: number;
  endCol: number;
  severity: "error" | "warning" | "info" | "hint";
  message: string;
  source?: string;
}

export interface DocumentSymbolItem {
  name: string;
  kind: string;
  line: number;
  detail?: string;
}

export interface LspServerInfo {
  serverKey: string;
  command: string;
}

export interface UpdateCheckResult {
  currentVersion: string;
  latestVersion: string;
  updateAvailable: boolean;
  platform?: string;
  channel?: string;
  releaseName: string;
  notes: string;
  htmlUrl: string;
  publishedAt: string;
  assetName: string | null;
  downloadUrl: string | null;
  assetSize: number | null;
}

export interface UpdaterProgressEvent {
  downloaded: number;
  total: number;
  percent: number;
  stage: string;
}

export interface GithubAuthStatus {
  connected: boolean;
  username: string;
  name: string | null;
  avatarUrl: string | null;
  htmlUrl: string | null;
  authSource: string;
  ghCliAvailable: boolean;
  gitCliAvailable: boolean;
}

export interface GithubRepoItem {
  id: number;
  name: string;
  fullName: string;
  description: string | null;
  private: boolean;
  htmlUrl: string;
  cloneUrl: string;
  defaultBranch: string;
  language: string | null;
  stargazersCount: number;
  forksCount: number;
  updatedAt: string;
  canPush: boolean;
}

export interface GithubIssueItem {
  number: number;
  title: string;
  state: string;
  htmlUrl: string;
  user: string;
  isPullRequest: boolean;
  updatedAt: string;
}

export interface GithubDeviceCodeInfo {
  deviceCode: string;
  userCode: string;
  verificationUri: string;
  expiresIn: number;
  interval: number;
}

export interface GithubDevicePollResult {
  status: "authorized" | "pending" | "slow_down" | "expired" | "error" | string;
  auth: GithubAuthStatus | null;
  message: string | null;
}

export interface WebServerStatus {
  supported: boolean;
  running: boolean;
  port: number;
  bindAll: boolean;
  password: string;
  localUrl: string;
  lanUrl: string | null;
  activeClients: number;
}

export type LinuxDistro = "ubuntu" | "debian";

export interface LinuxConfig {
  distro: LinuxDistro | string;
  dnsPreset: string;
  customDns: string;
  vpnMode: string;
  vpnMtu: number;
  vpnAllowLan: boolean;
  proxyEnabled: boolean;
  proxyUrl: string;
  syncIdeProxy: boolean;
  rootPassword: string;
  aptMirror: string;
  mountWorkspace: boolean;
  mountSdcard: boolean;
  noSeccomp: boolean;
  shell: string;
  hostname: string;
  startupEnv: string;
}

export interface LinuxStatus {
  supported: boolean;
  activeDistro: string;
  ubuntuInstalled: boolean;
  debianInstalled: boolean;
  ubuntuSizeMb: number;
  debianSizeMb: number;
  rootfsPath: string;
  prootPath: string | null;
  loaderPath: string | null;
  prootReady: boolean;
  config: LinuxConfig;
}

export interface LinuxRunningTask {
  runId: string;
  distro: string;
  command: string;
  startedAtSec: number;
  detectedPort?: number | null;
}

export interface LinuxToolInfo {
  name: string;
  installed: boolean;
  version?: string | null;
}

export interface LinuxDiagnostics {
  distro: string;
  prootReady: boolean;
  rootfsReady: boolean;
  kernelUname: string;
  dnsOk: boolean;
  internetOk: boolean;
  internetMessage: string;
  proxyActive?: string | null;
  diskUsedMb: number;
  tools: LinuxToolInfo[];
}

export interface LinuxInstallProgress {
  distro: string;
  stage: string;
  percent: number;
  message: string;
}

export interface LinuxExecOutput {
  runId: string;
  stream: string;
  text: string;
}

export interface LinuxExecResult {
  runId: string;
  exitCode: number;
  stdout: string;
  stderr: string;
  background: boolean;
}

export interface JarDecompileResult {
  outputDir: string;
  engineUsed: string;
  totalClasses: number;
  decompiledFiles: number;
  extractedResources: number;
  javaVersion: string;
  elapsedMs: number;
  sampleFiles: string[];
}

export interface JarDecompileProgress {
  stage: string;
  progress: number;
  message: string;
}

export type MinecraftProjectCategory = "plugin" | "proxy" | "mod";

export interface MinecraftPluginOptions {
  category?: MinecraftProjectCategory;
  core:
    | "paper"
    | "spigot"
    | "purpur"
    | "folia"
    | "velocity"
    | "bungeecord"
    | "fabric"
    | "forge"
    | "neoforge"
    | string;
  mcVersion: string;
  buildTool: "maven" | "gradle";
  mainClass: string;
  modId?: string;
  author: string;
  description: string;
  includeCommand: boolean;
  includeListener: boolean;
  includeConfig: boolean;
}

export interface ExtensionCommandDecl {
  id: string;
  title: string;
}

export interface ExtensionContributes {
  commands: ExtensionCommandDecl[];
  snippetsCount: number;
  hasTheme: boolean;
}

export interface ExtensionRecord {
  id: string;
  name: string;
  version: string;
  publisher: string;
  description: string;
  entryFile: string;
  installPath: string;
  manifestPath: string;
  entryPath: string;
  enabled: boolean;
  code: string;
  readme: string;
  categories: string[];
  contributes: ExtensionContributes;
}

export interface ExtensionStatusItem {
  id: string;
  extId: string;
  text: string;
  tooltip?: string;
  commandId?: string;
}

export interface KnowledgeEntry {
  id: string;
  title: string;
  category: string;
  tags: string[];
  content: string;
  scope: "global" | "workspace" | string;
  enabled: boolean;
  updatedAt: number;
}
