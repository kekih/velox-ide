import type { UiLanguage } from "../types";

export interface IdeStrings {
  langCode: string;
  langName: string;

  // Activity bar & sidebar headers
  explorerTitle: string;
  searchTitle: string;
  gitTitle: string;
  outlineTitle: string;
  aiTitle: string;
  mcpTitle: string;
  mavenTitle: string;
  terminalTooltip: string;
  openFolderTooltip: string;
  guidesTooltip: string;
  settingsTooltip: string;
  explorerTooltip: string;
  searchTooltip: string;
  gitTooltip: string;
  outlineTooltip: string;
  aiTooltip: string;
  mcpTooltip: string;
  collabTooltip: string;
  browserTooltip: string;
  mavenTooltip: string;
  pythonTooltip: string;
  androidTooltip: string;

  // Explorer
  newFile: string;
  newFolder: string;
  refresh: string;
  openFolderBtn: string;
  explorerEmpty: string;
  loadingWorkspace: string;
  rename: string;
  deleteItem: string;

  // Search
  searchEmpty: string;
  searchPlaceholder: string;
  matchCase: string;
  find: string;
  searching: string;

  // Git
  gitEmpty: string;
  gitNotRepo: string;
  stageAll: string;
  commitPlaceholder: string;
  commitBtn: string;
  stagedChanges: string;
  unstagedChanges: string;
  noChanges: string;

  // Outline
  outlineOpenFile: string;
  outlineNoSymbols: string;

  // AI Panel
  aiClearChat: string;
  aiSettings: string;
  aiAgentMode: string;
  aiAutonomyMode: string;
  aiAskMode: string;
  aiNoModel: string;
  aiEmptyDesc: string;
  aiConfigureBtn: string;
  aiYou: string;
  aiRunCommandQ: string;
  aiAllow: string;
  aiDeny: string;
  aiAddFile: string;
  aiAddProblems: string;
  aiPlaceholderAgent: string;
  aiPlaceholderAutonomy: string;
  aiPlaceholderAsk: string;

  // MCP Panel
  mcpAddServer: string;
  mcpEmptyDesc: string;
  mcpConnect: string;
  mcpDisconnect: string;
  mcpDelete: string;
  mcpTools: string;
  mcpResources: string;
  mcpCancel: string;
  mcpAddSubmit: string;

  // Bottom Panel
  problemsTab: string;
  runTab: string;
  buildTab: string;
  logcatTab: string;
  newTerminal: string;
  hidePanel: string;
  clearConsole: string;
  stopProcess: string;
  noProblems: string;
  runEmpty: string;
  buildEmpty: string;

  // StatusBar
  noWorkspace: string;
  modeStandard: string;
  modeIdea: string;
  modePycharm: string;
  modeAndroid: string;
  modeStandardDesc: string;
  modeIdeaDesc: string;
  modePycharmDesc: string;
  modeAndroidDesc: string;
  terminalBtn: string;
  guidesBtn: string;
  updateBtn: string;
  languageSwitchTooltip: string;

  // Welcome Screen (Standard & IDEA)
  welcomeSubtitle: string;
  welcomeOpenFolder: string;
  welcomeAiAgent: string;
  welcomeQuickOpen: string;
  welcomeTerminal: string;
  welcomeCustomize: string;
  welcomeGuides: string;
  ideaWelcomeBadge: string;
  ideaWelcomeSubtitle: string;
  ideaNewProject: string;
  ideaOpenProject: string;
  ideaNewClass: string;
  ideaSearchEverywhere: string;
  ideaMavenTool: string;
  ideaSwitchStandard: string;
  pycharmWelcomeBadge: string;
  pycharmWelcomeSubtitle: string;
  pycharmNewProject: string;
  pycharmOpenProject: string;
  pycharmNewFile: string;
  pycharmPackagesTool: string;
  pycharmConsole: string;
  androidWelcomeBadge: string;
  androidWelcomeSubtitle: string;
  androidNewProject: string;
  androidOpenProject: string;
  androidNewComponent: string;
  androidDeviceTool: string;

  // Quick Open & Diff
  quickOpenPlaceholder: string;
  quickOpenEmpty: string;
  diffStaged: string;
  diffWorking: string;
  diffEmpty: string;

  // IDEA Toolbar & Maven
  newProject: string;
  newClass: string;
  searchEverywherePlaceholder: string;
  generate: string;
  imports: string;
  renameAction: string;
  runConfigTooltip: string;
  buildProjectTooltip: string;
  runTooltip: string;
  stopTooltip: string;
  runTestsTooltip: string;
  sdkAndTooling: string;
  entryPoints: string;
  tests: string;
  dependencies: string;
  mavenLifecycle: string;
  gradleTasks: string;

  // Settings
  settingsTitle: string;
  filterSettings: string;
  resetDefaults: string;
  catAppearance: string;
  catCss: string;
  catEditor: string;
  catIcons: string;
  catLayout: string;
  catTerminal: string;
  catAi: string;
  catProxy: string;
  catGithub: string;
  catVeloxWeb: string;
  catLinux: string;
  catLsp: string;
  catUpdates: string;
  catJson: string;
  uiLanguageLabel: string;
  uiLanguageDesc: string;
}

const EN_STRINGS: IdeStrings = {
  langCode: "EN",
  langName: "English",

  explorerTitle: "EXPLORER",
  searchTitle: "SEARCH",
  gitTitle: "SOURCE CONTROL",
  outlineTitle: "OUTLINE",
  aiTitle: "AI AGENT",
  mcpTitle: "MCP SERVERS",
  mavenTitle: "MAVEN / GRADLE / JDK",
  terminalTooltip: "Toggle Bottom Panel (Ctrl+`)",
  openFolderTooltip: "Open Folder (Ctrl+O)",
  guidesTooltip: "IDE Guides & Documentation (F1)",
  settingsTooltip: "Settings & Customization (Ctrl+,)",
  explorerTooltip: "Explorer (Ctrl+Shift+E)",
  searchTooltip: "Search in Files (Ctrl+Shift+F)",
  gitTooltip: "Source Control (Ctrl+Shift+G)",
  outlineTooltip: "Outline / Symbols (Ctrl+Shift+O)",
  aiTooltip: "AI Agent (Ctrl+Shift+A)",
  mcpTooltip: "MCP Servers (Ctrl+Shift+M)",
  collabTooltip: "Team Collaboration & Chat",
  browserTooltip: "Built-in Browser",
  mavenTooltip: "Maven / Gradle / JDK Tool Window",
  pythonTooltip: "Python Packages, Venv & Interpreter",
  androidTooltip: "Android Studio SDK, ADB Devices & AVD Manager",

  newFile: "New File",
  newFolder: "New Folder",
  refresh: "Refresh",
  openFolderBtn: "Open Folder",
  explorerEmpty: "Open a project folder to browse files, edit code, run terminal, and track Git changes.",
  loadingWorkspace: "Loading workspace...",
  rename: "Rename",
  deleteItem: "Delete",

  searchEmpty: "Open a folder first to search across project files.",
  searchPlaceholder: "Search in project...",
  matchCase: "Match Case",
  find: "Find",
  searching: "Searching...",

  gitEmpty: "Open a folder to inspect Git status, stage changes, view diffs, and commit.",
  gitNotRepo: "This folder is not a Git repository.",
  stageAll: "Stage All Changes",
  commitPlaceholder: "Commit message (Ctrl+Enter to commit)",
  commitBtn: "Commit",
  stagedChanges: "Staged Changes",
  unstagedChanges: "Changes",
  noChanges: "Working tree clean.",

  outlineOpenFile: "Open a source file to inspect functions, classes, structs, and headings.",
  outlineNoSymbols: "No AST symbols found in this file.",

  aiClearChat: "Clear Chat",
  aiSettings: "AI & MCP Settings",
  aiAgentMode: "Agent",
  aiAutonomyMode: "Autonomy",
  aiAskMode: "Ask",
  aiNoModel: "No model",
  aiEmptyDesc: "Ask questions, generate or edit code across your project, run commands, and call connected MCP tools.",
  aiConfigureBtn: "Configure AI Provider & Key",
  aiYou: "You",
  aiRunCommandQ: "Run shell command?",
  aiAllow: "Allow",
  aiDeny: "Deny",
  aiAddFile: "+ File",
  aiAddProblems: "+ Problems",
  aiPlaceholderAgent: "Ask Velox Agent to build, edit, or debug...",
  aiPlaceholderAutonomy: "Set a goal — Velox Autonomy will code, test, fix errors, and verify until it passes...",
  aiPlaceholderAsk: "Ask a question...",

  mcpAddServer: "Add MCP Server",
  mcpEmptyDesc: "Connect Model Context Protocol (MCP) servers to give the AI Agent external tools and resources.",
  mcpConnect: "Connect",
  mcpDisconnect: "Disconnect",
  mcpDelete: "Delete Server",
  mcpTools: "Tools",
  mcpResources: "Resources",
  mcpCancel: "Cancel",
  mcpAddSubmit: "Add Server",

  problemsTab: "Problems",
  runTab: "Run",
  buildTab: "Build",
  logcatTab: "Logcat",
  newTerminal: "New Terminal",
  hidePanel: "Hide Bottom Panel (Ctrl+`)",
  clearConsole: "Clear Console",
  stopProcess: "Stop Java Process",
  noProblems: "No problems detected by active language servers.",
  runEmpty: "Press Run (Shift+F10) to execute your Java application or tests.",
  buildEmpty: "Press Build (Ctrl+F9) to compile with javac, Maven, or Gradle.",

  noWorkspace: "No Workspace",
  modeStandard: "Standard",
  modeIdea: "IDEA Java",
  modePycharm: "PyCharm",
  modeAndroid: "Android Studio",
  modeStandardDesc: "Universal VS Code workflow, AI & MCP",
  modeIdeaDesc: "Java JDK, Maven, Gradle, JUnit & Alt+Insert",
  modePycharmDesc: "Python, .venv, pip, pytest, FastAPI/Django",
  modeAndroidDesc: "Kotlin, Jetpack Compose, Gradle, ADB, Logcat & AVD",
  terminalBtn: "Terminal",
  guidesBtn: "Guides",
  updateBtn: "Update",
  languageSwitchTooltip: "Switch IDE Language (RU / EN)",

  welcomeSubtitle: "Fast, customizable AI-native IDE with LSP, Ghost Text, Agents, and MCP",
  welcomeOpenFolder: "Open Folder",
  welcomeAiAgent: "AI Agent & MCP",
  welcomeQuickOpen: "Quick Open File",
  welcomeTerminal: "Integrated Terminal",
  welcomeCustomize: "Customize IDE",
  welcomeGuides: "IDE Guides",
  ideaWelcomeBadge: "INTELLIJ IDEA JAVA MODE",
  ideaWelcomeSubtitle: "Java JDK · Maven & Gradle · JUnit Runner · Alt+Insert Generator · Eclipse JDT LS",
  ideaNewProject: "New Java Project",
  ideaOpenProject: "Open Java Project",
  ideaNewClass: "New Java Class",
  ideaSearchEverywhere: "Search Everywhere",
  ideaMavenTool: "Maven / Gradle Tool",
  ideaSwitchStandard: "Switch to Standard IDE",
  pycharmWelcomeBadge: "PYCHARM PYTHON MODE",
  pycharmWelcomeSubtitle: "Python 3 · .venv & pip · Pytest Runner · Alt+Insert Generator · PEP 8 & Pyright LSP",
  pycharmNewProject: "New Python Project",
  pycharmOpenProject: "Open Python Project",
  pycharmNewFile: "New Python File",
  pycharmPackagesTool: "Python Packages & Venv",
  pycharmConsole: "Python Console (REPL)",
  androidWelcomeBadge: "ANDROID STUDIO MODE",
  androidWelcomeSubtitle: "Kotlin & Java · Jetpack Compose & XML Design Preview · Gradle · ADB & Logcat · AVD Emulator",
  androidNewProject: "New Android Project",
  androidOpenProject: "Open Android Project",
  androidNewComponent: "New Component / Layout",
  androidDeviceTool: "ADB Devices, SDK & AVD",

  quickOpenPlaceholder: "Type a file name or path to open...",
  quickOpenEmpty: "No matching files found.",
  diffStaged: "Staged (Index)",
  diffWorking: "Working Tree",
  diffEmpty: "No textual differences to display.",

  newProject: "New Project",
  newClass: "New Class",
  searchEverywherePlaceholder: "Search Everywhere — Classes, Files, Actions...",
  generate: "Generate",
  imports: "Imports",
  renameAction: "Rename",
  runConfigTooltip: "Select Run/Debug Configuration",
  buildProjectTooltip: "Build Project (Ctrl+F9)",
  runTooltip: "Run Selected Configuration (Shift+F10)",
  stopTooltip: "Stop Running Process",
  runTestsTooltip: "Run JUnit Tests",
  sdkAndTooling: "SDK & Tooling",
  entryPoints: "Entry Points",
  tests: "Tests",
  dependencies: "Dependencies",
  mavenLifecycle: "Maven Lifecycle",
  gradleTasks: "Gradle Tasks",

  settingsTitle: "Settings & Customization",
  filterSettings: "Filter settings...",
  resetDefaults: "Reset Defaults",
  catAppearance: "Themes & Wallpaper",
  catCss: "Custom CSS Design",
  catEditor: "Editor & Fonts",
  catIcons: "Icons & Explorer",
  catLayout: "Mode, Language & Layout",
  catTerminal: "Terminal",
  catAi: "AI & Autocomplete",
  catProxy: "Proxy (IDE Only)",
  catGithub: "GitHub Account & Repos",
  catVeloxWeb: "Velox Web (Mobile)",
  catLinux: "Linux (Debian / Ubuntu)",
  catLsp: "LSP & Intelligence",
  catUpdates: "GitHub Updates",
  catJson: "settings.json",
  uiLanguageLabel: "Interface Language",
  uiLanguageDesc: "Choose Russian or English for all menus, panels, and tooltips.",
};

const RU_STRINGS: IdeStrings = {
  langCode: "RU",
  langName: "Русский",

  explorerTitle: "ПРОВОДНИК",
  searchTitle: "ПОИСК ПО ПРОЕКТУ",
  gitTitle: "GIT / КОНТРОЛЬ ВЕРСИЙ",
  outlineTitle: "СТРУКТУРА",
  aiTitle: "ИИ-АГЕНТ",
  mcpTitle: "MCP-СЕРВЕРЫ",
  mavenTitle: "MAVEN / GRADLE / JDK",
  terminalTooltip: "Нижняя панель / Терминал (Ctrl+`)",
  openFolderTooltip: "Открыть папку проекта (Ctrl+O)",
  guidesTooltip: "Гайды и документация (F1)",
  settingsTooltip: "Настройки и оформление (Ctrl+,)",
  explorerTooltip: "Проводник (Ctrl+Shift+E)",
  searchTooltip: "Поиск по проекту (Ctrl+Shift+F)",
  gitTooltip: "Git (Ctrl+Shift+G)",
  outlineTooltip: "Структура / Символы (Ctrl+Shift+O)",
  aiTooltip: "ИИ-агент (Ctrl+Shift+A)",
  mcpTooltip: "MCP-серверы (Ctrl+Shift+M)",
  collabTooltip: "Коллаборация и чат команды",
  browserTooltip: "Встроенный браузер",
  mavenTooltip: "Панель Maven / Gradle / JDK",
  pythonTooltip: "Пакеты Python, .venv и интерпретатор",
  androidTooltip: "Android Studio: SDK, устройства ADB, эмуляторы AVD",

  newFile: "Новый файл",
  newFolder: "Новая папка",
  refresh: "Обновить",
  openFolderBtn: "Открыть папку",
  explorerEmpty: "Откройте папку проекта для просмотра файлов, редактирования кода, терминала и Git.",
  loadingWorkspace: "Загрузка файлов...",
  rename: "Переименовать",
  deleteItem: "Удалить",

  searchEmpty: "Сначала откройте папку проекта для поиска по файлам.",
  searchPlaceholder: "Поиск по проекту...",
  matchCase: "Учитывать регистр",
  find: "Найти",
  searching: "Поиск...",

  gitEmpty: "Откройте папку проекта для работы с Git, просмотра diff и коммитов.",
  gitNotRepo: "Текущая папка не является Git-репозиторием.",
  stageAll: "Добавить все в индекс",
  commitPlaceholder: "Сообщение коммита (Ctrl+Enter для отправки)",
  commitBtn: "Коммит",
  stagedChanges: "В индексе",
  unstagedChanges: "Изменения",
  noChanges: "Рабочее дерево чистое.",

  outlineOpenFile: "Откройте файл с кодом, чтобы увидеть классы, методы и заголовки.",
  outlineNoSymbols: "Символы структуры в файле не найдены.",

  aiClearChat: "Очистить чат",
  aiSettings: "Настройки ИИ и MCP",
  aiAgentMode: "Агент",
  aiAutonomyMode: "Автономия",
  aiAskMode: "Чат",
  aiNoModel: "Модель не задана",
  aiEmptyDesc: "Задавайте вопросы, создавайте и правьте код по всему проекту, запускайте команды и MCP-инструменты.",
  aiConfigureBtn: "Настроить ИИ-провайдера и ключ",
  aiYou: "Вы",
  aiRunCommandQ: "Выполнить команду в терминале?",
  aiAllow: "Разрешить",
  aiDeny: "Отклонить",
  aiAddFile: "+ Файл",
  aiAddProblems: "+ Ошибки",
  aiPlaceholderAgent: "Попросите ИИ-агента написать, изменить или исправить код...",
  aiPlaceholderAutonomy: "Поставьте задачу — в режиме Автономии ИИ сам проверит, протестит и исправит ошибки до результата...",
  aiPlaceholderAsk: "Задайте вопрос...",

  mcpAddServer: "Добавить MCP-сервер",
  mcpEmptyDesc: "Подключайте MCP-серверы (Model Context Protocol), чтобы дать ИИ-агенту внешние инструменты и ресурсы.",
  mcpConnect: "Подключить",
  mcpDisconnect: "Отключить",
  mcpDelete: "Удалить сервер",
  mcpTools: "Инструменты",
  mcpResources: "Ресурсы",
  mcpCancel: "Отмена",
  mcpAddSubmit: "Добавить сервер",

  problemsTab: "Проблемы",
  runTab: "Запуск",
  buildTab: "Сборка",
  logcatTab: "Logcat",
  newTerminal: "Новый терминал",
  hidePanel: "Скрыть нижнюю панель (Ctrl+`)",
  clearConsole: "Очистить консоль",
  stopProcess: "Остановить Java-процесс",
  noProblems: "Ошибок и предупреждений не обнаружено.",
  runEmpty: "Нажмите Запуск (Shift+F10), чтобы выполнить Java-приложение или тесты.",
  buildEmpty: "Нажмите Сборка (Ctrl+F9), чтобы скомпилировать через javac, Maven или Gradle.",

  noWorkspace: "Нет папки",
  modeStandard: "Обычный",
  modeIdea: "IDEA Java",
  modePycharm: "PyCharm",
  modeAndroid: "Android Studio",
  modeStandardDesc: "Универсальный редактор в стиле VS Code",
  modeIdeaDesc: "Java JDK, Maven, Gradle, JUnit и Alt+Insert",
  modePycharmDesc: "Python, .venv, pip, pytest, FastAPI и Django",
  modeAndroidDesc: "Kotlin, Jetpack Compose, XML-превью, Gradle, ADB, Logcat и AVD",
  terminalBtn: "Терминал",
  guidesBtn: "Гайды",
  updateBtn: "Обновить до",
  languageSwitchTooltip: "Переключить язык интерфейса (RU / EN)",

  welcomeSubtitle: "Быстрая настраиваемая IDE с ИИ-агентами, Ghost Text, LSP и MCP",
  welcomeOpenFolder: "Открыть папку",
  welcomeAiAgent: "ИИ-агент и MCP",
  welcomeQuickOpen: "Быстрый поиск файла",
  welcomeTerminal: "Встроенный терминал",
  welcomeCustomize: "Настройки и Обои",
  welcomeGuides: "Гайды по IDE",
  ideaWelcomeBadge: "РЕЖИМ INTELLIJ IDEA (JAVA)",
  ideaWelcomeSubtitle: "Java JDK · Maven и Gradle · JUnit-тесты · Генератор Alt+Insert · Eclipse JDT LS",
  ideaNewProject: "Новый Java-проект",
  ideaOpenProject: "Открыть Java-проект",
  ideaNewClass: "Новый Java-класс",
  ideaSearchEverywhere: "Search Everywhere",
  ideaMavenTool: "Окно Maven / Gradle",
  ideaSwitchStandard: "Обычный режим IDE",
  pycharmWelcomeBadge: "РЕЖИМ PYCHARM (PYTHON)",
  pycharmWelcomeSubtitle: "Python 3 · .venv и pip · Pytest · Генератор Alt+Insert · PEP 8 и Pyright LSP",
  pycharmNewProject: "Новый Python-проект",
  pycharmOpenProject: "Открыть Python-проект",
  pycharmNewFile: "Новый Python-файл",
  pycharmPackagesTool: "Пакеты Python и .venv",
  pycharmConsole: "Консоль Python (REPL)",
  androidWelcomeBadge: "РЕЖИМ ANDROID STUDIO",
  androidWelcomeSubtitle: "Kotlin и Java · Compose и XML Design Preview · Gradle · ADB и Logcat · Эмуляторы AVD",
  androidNewProject: "Новый Android-проект",
  androidOpenProject: "Открыть Android-проект",
  androidNewComponent: "Новый экран / Layout",
  androidDeviceTool: "ADB-устройства, SDK и AVD",

  quickOpenPlaceholder: "Введите имя или путь к файлу...",
  quickOpenEmpty: "Подходящие файлы не найдены.",
  diffStaged: "В индексе (Staged)",
  diffWorking: "Рабочая копия",
  diffEmpty: "Текстовых отличий нет.",

  newProject: "Новый проект",
  newClass: "Новый класс",
  searchEverywherePlaceholder: "Search Everywhere — классы, файлы, действия...",
  generate: "Генерация",
  imports: "Импорты",
  renameAction: "Переименовать",
  runConfigTooltip: "Выбрать конфигурацию запуска",
  buildProjectTooltip: "Собрать проект (Ctrl+F9)",
  runTooltip: "Запустить выбранную конфигурацию (Shift+F10)",
  stopTooltip: "Остановить выполнение",
  runTestsTooltip: "Запустить JUnit-тесты",
  sdkAndTooling: "SDK и инструменты",
  entryPoints: "Точки входа (main)",
  tests: "Тесты (@Test)",
  dependencies: "Зависимости",
  mavenLifecycle: "Жизненный цикл Maven",
  gradleTasks: "Задачи Gradle",

  settingsTitle: "Настройки и кастомизация",
  filterSettings: "Поиск по настройкам...",
  resetDefaults: "Сбросить всё",
  catAppearance: "Темы, обои и стекло",
  catCss: "Свой CSS-дизайн",
  catEditor: "Редактор и шрифты",
  catIcons: "Иконки и проводник",
  catLayout: "Язык, режим и панели",
  catTerminal: "Терминал",
  catAi: "ИИ-агент и автодополнение",
  catProxy: "Прокси (только IDE)",
  catGithub: "GitHub аккаунт и репо",
  catVeloxWeb: "Velox Web (сервер в браузере)",
  catLinux: "Linux (Debian / Ubuntu)",
  catLsp: "LSP и анализ кода",
  catUpdates: "Обновления GitHub",
  catJson: "settings.json",
  uiLanguageLabel: "Язык интерфейса (Language)",
  uiLanguageDesc: "Выберите русский или английский язык для меню, кнопок, панелей и подсказок.",
};

export function getStrings(lang: UiLanguage | undefined): IdeStrings {
  return lang === "en" ? EN_STRINGS : RU_STRINGS;
}
