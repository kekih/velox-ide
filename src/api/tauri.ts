import { open, save } from "@tauri-apps/plugin-dialog";
import { invokeCmd as invoke, isVeloxWebClient } from "./bridge";
import type {
  AiModelEntry,
  WebSearchResult,
  AndroidProjectInfo,
  AntigravityStatus,
  BrowserFetchResult,
  CollabMemberAclOverride,
  CollabPresencePayload,
  CollabSnapshot,
  DetectedWorkspaceMode,
  DiscordRpcStatus,
  ExtensionRecord,
  FileEntry,
  GitDiffResult,
  GitStatusSummary,
  GithubAuthStatus,
  GithubDeviceCodeInfo,
  GithubDevicePollResult,
  GithubIssueItem,
  GithubRepoItem,
  JarDecompileResult,
  JavaProjectInfo,
  KnowledgeEntry,
  LinuxConfig,
  LinuxDiagnostics,
  LinuxExecResult,
  LinuxRunningTask,
  LinuxStatus,
  LspServerInfo,
  McpServerSnapshot,
  MinecraftPluginOptions,
  ProjectArchitectureGraph,
  ProxySettings,
  ProxyTestResult,
  PythonProjectInfo,
  QuickFileItem,
  RuntimeTwinSnapshot,
  SearchMatch,
  UpdateCheckResult,
  WebServerStatus,
} from "../types";

export async function webviewSetZoom(scale: number): Promise<void> {
  const clamped = Math.min(2.5, Math.max(0.5, scale));
  if (isVeloxWebClient()) {
    document.documentElement.style.zoom = String(clamped);
    return;
  }
  try {
    await invoke<void>("webview_set_zoom", { scale: clamped });
  } catch {
    document.documentElement.style.zoom = String(clamped);
  }
}

export async function pickWorkspaceFolder(): Promise<string | null> {
  if (isVeloxWebClient()) {
    const manual = window.prompt("Enter folder path on device:");
    return manual ? manual.replace(/\\/g, "/").trim() : null;
  }
  const selected = await open({
    directory: true,
    multiple: false,
    title: "Open Project Folder",
  });
  if (typeof selected === "string") {
    return selected.replace(/\\/g, "/");
  }
  return null;
}

export async function pickExtensionPackage(): Promise<string | null> {
  if (isVeloxWebClient()) {
    const manual = window.prompt("Enter path to extension folder or .zip/.vsix/.vxext:");
    return manual ? manual.replace(/\\/g, "/").trim() : null;
  }
  const selected = await open({
    directory: false,
    multiple: false,
    title: "Select Extension Archive (.vsix / .zip / .vxext)",
    filters: [
      {
        name: "Extension Packages",
        extensions: ["vsix", "zip", "vxext"],
      },
    ],
  });
  if (typeof selected === "string") {
    return selected.replace(/\\/g, "/");
  }
  return null;
}

export async function pickKnowledgeFile(): Promise<string | null> {
  if (isVeloxWebClient()) {
    const manual = window.prompt("Enter path to .md or .txt file:");
    return manual ? manual.replace(/\\/g, "/").trim() : null;
  }
  const selected = await open({
    directory: false,
    multiple: false,
    title: "Import File into AI Knowledge Base",
    filters: [
      {
        name: "Docs & Code",
        extensions: ["md", "txt", "json", "yaml", "yml", "ts", "tsx", "js", "py", "java", "rs"],
      },
    ],
  });
  if (typeof selected === "string") {
    return selected.replace(/\\/g, "/");
  }
  return null;
}

export async function pickJarFile(): Promise<string | null> {
  if (isVeloxWebClient()) return null;
  const selected = await open({
    directory: false,
    multiple: false,
    title: "Select .jar Archive to Decompile",
    filters: [
      {
        name: "Java Archives (.jar)",
        extensions: ["jar", "zip"],
      },
    ],
  });
  if (typeof selected === "string") {
    return selected.replace(/\\/g, "/");
  }
  return null;
}

export async function pickSaveFile(
  defaultPath: string,
  title: string,
  filterName: string,
  extensions: string[]
): Promise<string | null> {
  if (isVeloxWebClient()) {
    return null;
  }
  const selected = await save({
    defaultPath,
    title,
    filters: [{ name: filterName, extensions }],
  });
  return typeof selected === "string" ? selected.replace(/\\/g, "/") : null;
}

export async function pickBackgroundImageFile(): Promise<string | null> {
  const selected = await open({
    directory: false,
    multiple: false,
    title: "Select Background Wallpaper",
    filters: [
      {
        name: "Images",
        extensions: ["png", "jpg", "jpeg", "webp", "gif", "bmp", "svg"],
      },
    ],
  });
  if (typeof selected === "string") {
    return selected.replace(/\\/g, "/");
  }
  return null;
}

export const fsApi = {
  listDirectory: (dirPath: string) =>
    invoke<FileEntry[]>("list_directory", { dirPath }),
  readFile: (filePath: string) =>
    invoke<string>("read_file_content", { filePath }),
  writeFile: (filePath: string, content: string) =>
    invoke<void>("write_file_content", { filePath, content }),
  createFile: (filePath: string) =>
    invoke<void>("create_file", { filePath }),
  createDirectory: (dirPath: string) =>
    invoke<void>("create_directory", { dirPath }),
  renameEntry: (oldPath: string, newPath: string) =>
    invoke<void>("rename_entry", { oldPath, newPath }),
  moveEntry: (sourcePath: string, targetDir: string) =>
    invoke<string>("move_entry", { sourcePath, targetDir }),
  deleteEntry: (targetPath: string) =>
    invoke<void>("delete_entry", { targetPath }),
  listWorkspaceFiles: (rootPath: string, limit?: number) =>
    invoke<QuickFileItem[]>("list_workspace_files", { rootPath, limit }),
  listWorkspaceDirs: (rootPath: string, limit?: number) =>
    invoke<QuickFileItem[]>("list_workspace_dirs", { rootPath, limit }),
  validateDirectoryPath: (dirPath: string, createIfMissing?: boolean) =>
    invoke<string>("validate_directory_path", { dirPath, createIfMissing }),
  searchInWorkspace: (
    rootPath: string,
    query: string,
    caseSensitive: boolean,
    maxResults?: number
  ) =>
    invoke<SearchMatch[]>("search_in_workspace", {
      rootPath,
      query,
      caseSensitive,
      maxResults,
    }),
  readImageDataUrl: (filePath: string) =>
    invoke<string>("read_image_data_url", { filePath }),
  isMobilePlatform: () => invoke<boolean>("is_mobile_platform"),
  getMobileProjectsRoot: () => invoke<string>("get_mobile_projects_root"),
  listMobileProjects: () => invoke<FileEntry[]>("list_mobile_projects"),
  createMobileProject: (name: string) =>
    invoke<string>("create_mobile_project", { name }),
};

export const ptyApi = {
  spawn: (
    id: string,
    cwd: string | null,
    cols: number,
    rows: number,
    shellOverride?: string
  ) =>
    invoke<void>("pty_spawn", {
      id,
      cwd,
      cols,
      rows,
      shellOverride: shellOverride ?? null,
    }),
  write: (id: string, data: string) =>
    invoke<void>("pty_write", { id, data }),
  resize: (id: string, cols: number, rows: number) =>
    invoke<void>("pty_resize", { id, cols, rows }),
  kill: (id: string) => invoke<void>("pty_kill", { id }),
};

export const gitApi = {
  status: (rootPath: string) =>
    invoke<GitStatusSummary>("git_status", { rootPath }),
  diff: (rootPath: string, filePath: string, staged: boolean) =>
    invoke<GitDiffResult>("git_diff", { rootPath, filePath, staged }),
  stage: (rootPath: string, filePath: string) =>
    invoke<void>("git_stage", { rootPath, filePath }),
  unstage: (rootPath: string, filePath: string) =>
    invoke<void>("git_unstage", { rootPath, filePath }),
  stageAll: (rootPath: string) =>
    invoke<void>("git_stage_all", { rootPath }),
  discard: (rootPath: string, filePath: string, untracked: boolean) =>
    invoke<void>("git_discard", { rootPath, filePath, untracked }),
  commit: (rootPath: string, message: string, stageAll?: boolean) =>
    invoke<string>("git_commit", {
      rootPath,
      message,
      stageAll: stageAll ?? false,
    }),
  init: (rootPath: string) => invoke<string>("git_init", { rootPath }),
  pull: (rootPath: string) => invoke<string>("git_pull", { rootPath }),
  push: (rootPath: string) => invoke<string>("git_push", { rootPath }),
};

export const lspApi = {
  start: (
    serverKey: string,
    rootPath: string,
    rootUri: string,
    command: string,
    args: string[]
  ) =>
    invoke<unknown>("lsp_start", {
      serverKey,
      rootPath,
      rootUri,
      command,
      args,
    }),
  stop: (serverKey: string) => invoke<void>("lsp_stop", { serverKey }),
  status: () => invoke<LspServerInfo[]>("lsp_status"),
  notify: (serverKey: string, method: string, params: unknown) =>
    invoke<void>("lsp_notify", { serverKey, method, params }),
  request: <T = unknown>(
    serverKey: string,
    method: string,
    params: unknown,
    timeoutMs?: number
  ) =>
    invoke<T>("lsp_request", {
      serverKey,
      method,
      params,
      timeoutMs,
    }),
};

export const settingsApi = {
  getPath: () => invoke<string>("get_settings_path"),
  loadJson: () => invoke<string | null>("load_settings_json"),
  saveJson: (json: string) => invoke<void>("save_settings_json", { json }),
};

export const aiApi = {
  chatStream: (req: {
    requestId: string;
    provider: string;
    baseUrl: string;
    apiKey: string;
    model: string;
    messages: unknown[];
    tools: unknown[];
    reasoningEffort?: string;
    workspacePath?: string | null;
    conversationId?: string | null;
    agentMode?: string;
  }) => invoke<void>("ai_chat_stream", { req }),
  cancel: (requestId: string) =>
    invoke<void>("ai_chat_cancel", { requestId }),
  listModels: (args: {
    provider: string;
    baseUrl: string;
    apiKey: string;
  }) => invoke<AiModelEntry[]>("ai_list_models", args),
  webSearch: (query: string, maxResults?: number) =>
    invoke<WebSearchResult[]>("ai_web_search", { query, maxResults }),
  fetchWebpage: (url: string, maxChars?: number) =>
    invoke<string>("ai_fetch_webpage", { url, maxChars }),
  completeFim: (req: {
    provider: string;
    baseUrl: string;
    apiKey: string;
    model: string;
    language: string;
    prefix: string;
    suffix: string;
  }) => invoke<string>("ai_complete_fim", { req }),
  runCommand: (cwd: string | null, command: string) =>
    invoke<{ exitCode: number; stdout: string; stderr: string }>(
      "ai_run_command",
      { cwd, command }
    ),
};

export const mcpApi = {
  connect: (args: {
    serverId: string;
    transport: string;
    command?: string;
    args?: string[];
    env?: Record<string, string>;
    url?: string;
    headers?: Record<string, string>;
  }) => invoke<McpServerSnapshot>("mcp_connect", { args }),
  disconnect: (serverId: string) =>
    invoke<void>("mcp_disconnect", { serverId }),
  listServers: () => invoke<McpServerSnapshot[]>("mcp_list_servers"),
  callTool: (serverId: string, toolName: string, args: unknown) =>
    invoke<unknown>("mcp_call_tool", {
      serverId,
      toolName,
      arguments: args,
    }),
  readResource: (serverId: string, uri: string) =>
    invoke<unknown>("mcp_read_resource", { serverId, uri }),
};

export const javaApi = {
  inspectProject: (workspacePath: string | null, javaHomeOverride?: string) =>
    invoke<JavaProjectInfo>("java_inspect_project", {
      workspacePath,
      javaHomeOverride: javaHomeOverride || null,
    }),
  createProject: (args: {
    parentDir: string;
    projectName: string;
    groupId: string;
    template: "javac" | "maven" | "gradle" | "minecraft";
    minecraft?: MinecraftPluginOptions | null;
  }) =>
    invoke<string>("java_create_project", {
      parentDir: args.parentDir,
      projectName: args.projectName,
      groupId: args.groupId,
      template: args.template,
      minecraft: args.minecraft ?? null,
    }),
  runAction: (args: {
    runId: string;
    workspacePath: string;
    actionKind:
      | "build"
      | "run_file"
      | "run_class"
      | "test"
      | "maven_goal"
      | "gradle_task"
      | "clean";
    target?: string | null;
    extraArgs?: string | null;
    javaHomeOverride?: string | null;
  }) => invoke<string>("java_run_action", args),
  stopRun: (runId: string) => invoke<void>("java_stop_run", { runId }),
  decompileSupported: () => invoke<boolean>("java_decompile_supported"),
  decompileJar: (args: {
    workspacePath: string;
    jarPath: string;
    outputDir?: string | null;
    engine?: "auto" | "vineflower" | "cfr" | string;
    extractResources?: boolean;
    javaHomeOverride?: string | null;
  }) =>
    invoke<JarDecompileResult>("java_decompile_jar", {
      workspacePath: args.workspacePath,
      jarPath: args.jarPath,
      outputDir: args.outputDir ?? null,
      engine: args.engine ?? "auto",
      extractResources: args.extractResources ?? true,
      javaHomeOverride: args.javaHomeOverride ?? null,
    }),
};

export const pythonApi = {
  inspectProject: (workspacePath: string | null, pythonPathOverride?: string) =>
    invoke<PythonProjectInfo>("python_inspect_project", {
      workspacePath,
      pythonPathOverride: pythonPathOverride || null,
    }),
  createProject: (args: {
    parentDir: string;
    projectName: string;
    template: "pure" | "pytest" | "fastapi" | "flask";
    createVenv: boolean;
    pythonPathOverride?: string | null;
  }) => invoke<string>("python_create_project", args),
  runAction: (args: {
    runId: string;
    workspacePath: string;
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
      | "format_black";
    target?: string | null;
    extraArgs?: string | null;
    pythonPathOverride?: string | null;
  }) => invoke<string>("python_run_action", args),
  stopRun: (runId: string) => invoke<void>("python_stop_run", { runId }),
};

export const androidApi = {
  inspectProject: (
    workspacePath: string | null,
    androidSdkOverride?: string
  ) =>
    invoke<AndroidProjectInfo>("android_inspect_project", {
      workspacePath,
      androidSdkOverride: androidSdkOverride || null,
    }),
  createProject: (args: {
    parentDir: string;
    projectName: string;
    packageName: string;
    template: "compose" | "views_kt" | "views_java" | "bottom_nav";
    minSdk: number;
  }) => invoke<string>("android_create_project", args),
  runAction: (args: {
    runId: string;
    workspacePath: string | null;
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
      | "launch_avd"
      | "logcat_start"
      | "logcat_clear";
    target?: string | null;
    deviceSerial?: string | null;
    extraArgs?: string | null;
    androidSdkOverride?: string | null;
  }) => invoke<string>("android_run_action", args),
  stopRun: (runId: string) => invoke<void>("android_stop_run", { runId }),
};

export const proxyApi = {
  applyConfig: (config: ProxySettings) =>
    invoke<void>("proxy_apply_config", { config }),
  testConnection: (config: ProxySettings, testUrl?: string) =>
    invoke<ProxyTestResult>("proxy_test_connection", {
      config,
      testUrl: testUrl || null,
    }),
};

export const collabApi = {
  status: () => invoke<CollabSnapshot>("collab_status"),
  stop: () => invoke<void>("collab_stop"),
  hostStart: (args: {
    workspacePath: string;
    displayName: string;
    port: number;
    token: string;
    accessMode: "all" | "selected";
    allowedPaths: string[];
  }) => invoke<CollabSnapshot>("collab_host_start", args),
  hostUpdateAcl: (args: {
    accessMode: "all" | "selected";
    allowedPaths: string[];
    memberOverrides: CollabMemberAclOverride[];
  }) => invoke<void>("collab_host_update_acl", args),
  join: (args: { url: string; displayName: string; token: string }) =>
    invoke<void>("collab_join", args),
  requestFile: (relPath: string) =>
    invoke<void>("collab_request_file", { relPath }),
  sendDocUpdate: (relPath: string, content: string, save: boolean) =>
    invoke<void>("collab_send_doc_update", { relPath, content, save }),
  sendPresence: (payload: CollabPresencePayload) =>
    invoke<void>("collab_send_presence", { payload }),
  sendChat: (text: string, mentions: string[], fileTags: string[]) =>
    invoke<void>("collab_send_chat", { text, mentions, fileTags }),
  createFile: (relPath: string) =>
    invoke<void>("collab_create_file", { relPath }),
  createDir: (relPath: string) =>
    invoke<void>("collab_create_dir", { relPath }),
  renameEntry: (oldRelPath: string, newRelPath: string) =>
    invoke<void>("collab_rename_entry", { oldRelPath, newRelPath }),
  moveEntry: (sourceRelPath: string, targetRelDir: string) =>
    invoke<void>("collab_move_entry", { sourceRelPath, targetRelDir }),
  deleteEntry: (relPath: string) =>
    invoke<void>("collab_delete_entry", { relPath }),
  refreshWorkspace: () =>
    invoke<void>("collab_refresh_workspace"),
};

export const browserApi = {
  fetchPreview: (url: string) =>
    invoke<BrowserFetchResult>("browser_fetch_preview", { url }),
};

export const updaterApi = {
  currentVersion: () => invoke<string>("updater_current_version"),
  checkGithub: () => invoke<UpdateCheckResult>("updater_check_github"),
  downloadAndInstall: (downloadUrl: string, assetName: string) =>
    invoke<void>("updater_download_and_install", { downloadUrl, assetName }),
};

export const githubApi = {
  authStatus: () => invoke<GithubAuthStatus>("github_auth_status"),
  loginPat: (token: string) =>
    invoke<GithubAuthStatus>("github_login_pat", { token }),
  importGhCli: () => invoke<GithubAuthStatus>("github_import_gh_cli"),
  autoConnect: (allowInteractive = true) =>
    invoke<GithubAuthStatus>("github_auto_connect", { allowInteractive }),
  deviceStart: (clientId: string) =>
    invoke<GithubDeviceCodeInfo>("github_device_start", { clientId }),
  devicePoll: (clientId: string, deviceCode: string) =>
    invoke<GithubDevicePollResult>("github_device_poll", {
      clientId,
      deviceCode,
    }),
  logout: () => invoke<void>("github_logout"),
  listRepos: (query?: string) =>
    invoke<GithubRepoItem[]>("github_list_repos", { query: query || null }),
  createRepo: (args: {
    name: string;
    description?: string;
    private: boolean;
    autoInit: boolean;
  }) =>
    invoke<GithubRepoItem>("github_create_repo", {
      name: args.name,
      description: args.description || null,
      private: args.private,
      autoInit: args.autoInit,
    }),
  deleteRepo: (fullName: string) =>
    invoke<void>("github_delete_repo", { fullName }),
  cloneRepo: (args: {
    repoOrUrl: string;
    targetParentDir: string;
    folderName?: string;
  }) =>
    invoke<string>("github_clone_repo", {
      repoOrUrl: args.repoOrUrl,
      targetParentDir: args.targetParentDir,
      folderName: args.folderName || null,
    }),
  pullRepo: (repoPath: string) =>
    invoke<string>("github_pull_repo", { repoPath }),
  pushRepo: (args: {
    repoPath: string;
    commitMessage?: string;
    stageAll: boolean;
    remote?: string;
    branch?: string;
  }) =>
    invoke<string>("github_push_repo", {
      repoPath: args.repoPath,
      commitMessage: args.commitMessage || null,
      stageAll: args.stageAll,
      remote: args.remote || null,
      branch: args.branch || null,
    }),
  publishWorkspace: (args: {
    workspacePath: string;
    repoName: string;
    description?: string;
    private: boolean;
  }) =>
    invoke<GithubRepoItem>("github_publish_workspace", {
      workspacePath: args.workspacePath,
      repoName: args.repoName,
      description: args.description || null,
      private: args.private,
    }),
  createIssue: (args: { fullName: string; title: string; body?: string }) =>
    invoke<GithubIssueItem>("github_create_issue", {
      fullName: args.fullName,
      title: args.title,
      body: args.body || null,
    }),
  createPullRequest: (args: {
    fullName: string;
    title: string;
    head: string;
    base: string;
    body?: string;
  }) =>
    invoke<GithubIssueItem>("github_create_pull_request", {
      fullName: args.fullName,
      title: args.title,
      head: args.head,
      base: args.base,
      body: args.body || null,
    }),
  readRemoteFile: (args: {
    fullName: string;
    filePath: string;
    gitRef?: string;
  }) =>
    invoke<string>("github_read_remote_file", {
      fullName: args.fullName,
      filePath: args.filePath,
      gitRef: args.gitRef || null,
    }),
  writeRemoteFile: (args: {
    fullName: string;
    filePath: string;
    content: string;
    commitMessage: string;
    branch?: string;
  }) =>
    invoke<string>("github_write_remote_file", {
      fullName: args.fullName,
      filePath: args.filePath,
      content: args.content,
      commitMessage: args.commitMessage,
      branch: args.branch || null,
    }),
};

export const webServerApi = {
  isSupported: () => invoke<boolean>("web_server_is_supported"),
  status: () => invoke<WebServerStatus>("web_server_status"),
  start: (args: { port: number; bindAll: boolean; password?: string }) =>
    invoke<WebServerStatus>("web_server_start", {
      port: args.port,
      bindAll: args.bindAll,
      password: args.password || null,
    }),
  stop: () => invoke<WebServerStatus>("web_server_stop"),
};

export const linuxApi = {
  isSupported: () => invoke<boolean>("linux_is_supported"),
  status: () => invoke<LinuxStatus>("linux_status"),
  install: (distro: "ubuntu" | "debian", customUrl?: string) =>
    invoke<LinuxStatus>("linux_install", {
      distro,
      customUrl: customUrl || null,
    }),
  remove: (distro: "ubuntu" | "debian") =>
    invoke<LinuxStatus>("linux_remove", { distro }),
  saveConfig: (config: LinuxConfig) =>
    invoke<LinuxStatus>("linux_save_config", { config }),
  exec: (args: {
    command: string;
    cwd?: string;
    distro?: "ubuntu" | "debian";
    workspacePath?: string | null;
    background?: boolean;
    timeoutSecs?: number;
  }) =>
    invoke<LinuxExecResult>("linux_exec", {
      command: args.command,
      cwd: args.cwd ?? null,
      distro: args.distro ?? null,
      workspacePath: args.workspacePath ?? null,
      background: args.background ?? false,
      timeoutSecs: args.timeoutSecs ?? null,
    }),
  stopExec: (runId: string) =>
    invoke<void>("linux_stop_exec", { runId }),
  listRunning: () =>
    invoke<LinuxRunningTask[]>("linux_list_running"),
  diagnostics: (distro?: "ubuntu" | "debian") =>
    invoke<LinuxDiagnostics>("linux_diagnostics", { distro: distro ?? null }),
  bootstrapDev: (distro: "ubuntu" | "debian" | undefined, stack: string) =>
    invoke<LinuxExecResult>("linux_bootstrap_dev", {
      distro: distro ?? null,
      stack,
    }),
  aptClean: (distro?: "ubuntu" | "debian") =>
    invoke<LinuxExecResult>("linux_apt_clean", { distro: distro ?? null }),
  listFs: (distro?: "ubuntu" | "debian", subPath?: string) =>
    invoke<FileEntry[]>("linux_list_fs", {
      distro: distro ?? null,
      subPath: subPath ?? "/",
    }),
  createEntry: (distro: "ubuntu" | "debian" | undefined, subPath: string, isDir: boolean) =>
    invoke<void>("linux_create_entry", {
      distro: distro ?? null,
      subPath,
      isDir,
    }),
  deleteEntry: (distro: "ubuntu" | "debian" | undefined, subPath: string) =>
    invoke<void>("linux_delete_entry", {
      distro: distro ?? null,
      subPath,
    }),
};

export const extensionsApi = {
  list: () => invoke<ExtensionRecord[]>("ext_list"),
  installBundle: (manifestJson: string, code: string, readme?: string) =>
    invoke<ExtensionRecord>("ext_install_bundle", {
      manifestJson,
      code,
      readme: readme ?? null,
    }),
  createTemplate: (args: {
    id: string;
    name: string;
    description: string;
    publisher?: string;
  }) =>
    invoke<ExtensionRecord>("ext_create_template", {
      id: args.id,
      name: args.name,
      description: args.description,
      publisher: args.publisher ?? null,
    }),
  importPackage: (sourcePath: string) =>
    invoke<ExtensionRecord>("ext_import_package", { sourcePath }),
  setEnabled: (id: string, enabled: boolean) =>
    invoke<void>("ext_set_enabled", { id, enabled }),
  uninstall: (id: string) => invoke<void>("ext_uninstall", { id }),
};

export const kbApi = {
  list: (workspacePath?: string | null) =>
    invoke<KnowledgeEntry[]>("kb_list", {
      workspacePath: workspacePath || null,
    }),
  upsert: (workspacePath: string | null | undefined, entry: KnowledgeEntry) =>
    invoke<KnowledgeEntry>("kb_upsert", {
      workspacePath: workspacePath || null,
      entry,
    }),
  remove: (workspacePath: string | null | undefined, id: string, scope: string) =>
    invoke<void>("kb_delete", {
      workspacePath: workspacePath || null,
      id,
      scope,
    }),
  search: (workspacePath: string | null | undefined, query: string, limit?: number) =>
    invoke<KnowledgeEntry[]>("kb_search", {
      workspacePath: workspacePath || null,
      query,
      limit: limit ?? 8,
    }),
  importFile: (args: {
    workspacePath?: string | null;
    filePath: string;
    scope?: string;
    category?: string;
    tags?: string[];
  }) =>
    invoke<KnowledgeEntry>("kb_import_file", {
      workspacePath: args.workspacePath || null,
      filePath: args.filePath,
      scope: args.scope ?? null,
      category: args.category ?? null,
      tags: args.tags ?? null,
    }),
};

export const experimentalApi = {
  detectWorkspaceMode: (rootPath: string) =>
    invoke<DetectedWorkspaceMode>("exp_detect_workspace_mode", { rootPath }),
  analyzeProjectGraph: (rootPath: string) =>
    invoke<ProjectArchitectureGraph>("exp_analyze_project_graph", { rootPath }),
  exportObsidianCanvas: (rootPath: string, targetPath?: string | null) =>
    invoke<string>("exp_export_obsidian_canvas", {
      rootPath,
      targetPath: targetPath ?? null,
    }),
  runtimeStart: () => invoke<number>("exp_runtime_start"),
  runtimeStop: () => invoke<void>("exp_runtime_stop"),
  runtimeClear: () => invoke<void>("exp_runtime_clear"),
  runtimeEmitDemo: (modules?: string[]) =>
    invoke<number>("exp_runtime_emit_demo", { modules: modules ?? null }),
  runtimePoll: (rootPath?: string | null) =>
    invoke<RuntimeTwinSnapshot>("exp_runtime_poll", {
      rootPath: rootPath ?? null,
    }),
};

export const antigravityApi = {
  getStatus: (includeUsage?: boolean) =>
    invoke<AntigravityStatus>("agy_get_status", {
      includeUsage: includeUsage ?? true,
    }),
  login: () => invoke<AntigravityStatus>("agy_login"),
  logout: () => invoke<AntigravityStatus>("agy_logout"),
  listModels: () => invoke<AiModelEntry[]>("agy_list_models"),
};

export const discordRpcApi = {
  update: (payload: {
    enabled: boolean;
    clientId: string;
    details: string;
    stateText: string;
    largeImage: string;
    largeText: string;
    showElapsed: boolean;
  }) => invoke<DiscordRpcStatus>("discord_rpc_update", { payload }),
  status: () => invoke<DiscordRpcStatus>("discord_rpc_status"),
  reconnect: () => invoke<void>("discord_rpc_reconnect"),
};
