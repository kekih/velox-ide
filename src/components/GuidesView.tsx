import { useState } from "react";
import {
  Blocks,
  BookOpen,
  Braces,
  Code2,
  Coffee,
  Cpu,
  FolderOpen,
  GitBranch,
  Keyboard,
  Palette,
  Plug,
  Search,
  Sparkles,
  Terminal,
} from "lucide-react";

interface GuidesViewProps {
  onOpenSettings: () => void;
  onOpenAi: () => void;
  onOpenMcp: () => void;
  onOpenTerminal: () => void;
  onOpenGit: () => void;
  onOpenFolder: () => void;
}

interface GuideSection {
  id: string;
  title: string;
  icon: React.ReactNode;
  tags: string[];
  content: React.ReactNode;
}

export function GuidesView({
  onOpenSettings,
  onOpenAi,
  onOpenMcp,
  onOpenTerminal,
  onOpenGit,
  onOpenFolder,
}: GuidesViewProps) {
  const [activeId, setActiveId] = useState<string>("overview");
  const [query, setQuery] = useState("");

  const sections: GuideSection[] = [
    {
      id: "overview",
      title: "Быстрый старт и файлы",
      icon: <FolderOpen size={15} />,
      tags: ["старт", "файлы", "проводник", "поиск", "ctrl+p", "ctrl+o"],
      content: (
        <div className="guide-article">
          <h3>Работа с проектом и проводником</h3>
          <p>
            <strong>Velox IDE</strong> построена на Rust (Tauri v2) и CodeMirror 6, поэтому быстро открывает большие репозитории и не расходует лишнюю память.
          </p>
          <ul>
            <li>
              <strong>Открыть папку проекта:</strong> нажмите <kbd>Ctrl+O</kbd> или кнопку с папкой на боковой панели.
            </li>
            <li>
              <strong>Проводник (Explorer, <kbd>Ctrl+Shift+E</kbd>):</strong> ленивая загрузка директорий. При наведении на папку или файл появляются кнопки создания файла, создания папки, переименования и удаления. Рядом с изменёнными файлами показываются статусы Git (<code>M</code>, <code>U</code>, <code>D</code>).
            </li>
            <li>
              <strong>Quick Open (<kbd>Ctrl+P</kbd>):</strong> мгновенный нечёткий поиск файлов по всему проекту с учётом <code>.gitignore</code> (пропускает <code>node_modules</code>, <code>target</code>, <code>.git</code>).
            </li>
            <li>
              <strong>Поиск по всему проекту (<kbd>Ctrl+Shift+F</kbd>):</strong> полнотекстовый поиск с поддержкой регистра (<code>Aa</code>) и переходом к нужной строке по клику.
            </li>
          </ul>
          <button className="primary-btn" onClick={onOpenFolder}>
            Открыть папку проекта
          </button>
        </div>
      ),
    },
    {
      id: "idea-java",
      title: "Режим IntelliJ IDEA (Java)",
      icon: <Coffee size={15} />,
      tags: [
        "idea",
        "java",
        "maven",
        "gradle",
        "jdk",
        "psvm",
        "sout",
        "generate",
        "refactor",
      ],
      content: (
        <div className="guide-article">
          <h3>Режим IntelliJ IDEA для разработки на Java</h3>
          <p>
            В нижней панели статуса (или в <em>Settings → Interface Mode</em>) можно в один клик переключаться между обычным режимом <strong>Standard</strong> и режимом <strong>IDEA Java</strong>.
          </p>
          <ul>
            <li>
              <strong>Верхняя панель IntelliJ IDEA:</strong> выбор конфигурации запуска (автоматически находит все классы с <code>main()</code> и тесты <code>@Test</code>), кнопки <strong>Build</strong> (<kbd>Ctrl+F9</kbd>), <strong>Run</strong> (<kbd>Shift+F10</kbd>), <strong>Stop</strong> и <strong>JUnit Tests</strong>.
            </li>
            <li>
              <strong>New Java Project &amp; New Java Class:</strong> мастер создания проектов (Pure JDK, Maven с <code>pom.xml</code> и Gradle с <code>build.gradle</code>) и создания <code>Class / Interface / Record / Enum / @Annotation / JUnit Test</code> с авто-пакетами.
            </li>
            <li>
              <strong>Generate (<kbd>Alt+Insert</kbd>):</strong> мгновенная генерация <em>Constructor</em>, <em>Getters / Setters</em>, <code>equals() &amp; hashCode()</code>, <code>toString()</code>, <code>main()</code> и <code>@Test</code>.
            </li>
            <li>
              <strong>Рефакторинг и инспекции:</strong> Auto-Import и сортировка импортов (<kbd>Ctrl+Alt+O</kbd>), форматирование Java (<kbd>Ctrl+Alt+L</kbd>), переименование символа в файле (<kbd>Shift+F6</kbd>), встроенная проверка <code>==</code> для строк и недостающих импортов.
            </li>
            <li>
              <strong>Live Templates в редакторе:</strong> набирайте <code>psvm</code>, <code>sout</code>, <code>soutf</code>, <code>serr</code>, <code>fori</code>, <code>iter</code>, <code>ifn</code>, <code>inn</code>, <code>psf</code>, <code>test</code> для автоподстановки шаблонов IntelliJ.
            </li>
            <li>
              <strong>Панель Maven / Gradle / JDK:</strong> показывает обнаруженные <code>javac</code>, Maven, Gradle, <code>jdtls</code>, список зависимостей из <code>pom.xml</code> / <code>build.gradle</code> и цели сборки в один клик, а ошибки в консолях <strong>Run / Build</strong> кликабельны и переходят к нужной строке <code>.java</code>.
            </li>
            <li>
              <strong>Search Everywhere (<kbd>Shift+Shift</kbd>):</strong> единый поиск классов, файлов и действий IDEA.
            </li>
          </ul>
        </div>
      ),
    },
    {
      id: "editor",
      title: "Редактор кода и вкладки",
      icon: <Code2 size={15} />,
      tags: ["редактор", "вкладки", "автосохранение", "лигатуры", "подсветка"],
      content: (
        <div className="guide-article">
          <h3>Редактор кода (CodeMirror 6)</h3>
          <ul>
            <li>
              <strong>Вкладки:</strong> поддерживается неограниченное число вкладок. Точка рядом с именем означает несохранённые изменения. Закрыть вкладку можно по <kbd>Ctrl+W</kbd> или нажатием средней кнопки мыши (колёсиком).
            </li>
            <li>
              <strong>Сохранение:</strong> <kbd>Ctrl+S</kbd> или включите <em>Auto Save</em> в настройках (автоматическое сохранение после паузы ввода).
            </li>
            <li>
              <strong>Поиск и замена внутри файла:</strong> <kbd>Ctrl+F</kbd> внутри редактора.
            </li>
            <li>
              <strong>Подсветка синтаксиса:</strong> TypeScript, JavaScript, TSX/JSX, Rust, Python, Go, C/C++, JSON, HTML, CSS, Markdown, YAML, TOML.
            </li>
            <li>
              <strong>Хлебные крошки (Breadcrumbs):</strong> показывают точный путь открытого файла над редактором (включаются/выключаются в Настройках).
            </li>
          </ul>
        </div>
      ),
    },
    {
      id: "intelligence",
      title: "Автодополнение, LSP и Outline",
      icon: <Cpu size={15} />,
      tags: ["lsp", "autocomplete", "автодополнение", "ошибки", "f12", "outline"],
      content: (
        <div className="guide-article">
          <h3>Умный код: Autocomplete, LSP и Outline</h3>
          <p>
            В Velox IDE работают сразу три уровня подсказок при написании кода:
          </p>
          <ol>
            <li>
              <strong>Встроенное автодополнение и словари языков:</strong> подсказывает ключевые слова, типы, популярные методы, слова из документа и синтаксические конструкции прямо при вводе (вызов вручную — <kbd>Ctrl+Space</kbd>).
            </li>
            <li>
              <strong>LSP-серверы (Language Server Protocol):</strong> при открытии <code>.ts</code>, <code>.tsx</code>, <code>.js</code>, <code>.rs</code>, <code>.py</code>, <code>.go</code>, <code>.c</code>, <code>.cpp</code> IDE автоматически запускает установленный в системе языковой сервер (<code>typescript-language-server</code>, <code>rust-analyzer</code>, <code>pyright-langserver</code>, <code>gopls</code>, <code>clangd</code>).
            </li>
            <li>
              <strong>AI Ghost Text:</strong> серые inline-подсказки ИИ прямо в строке (подробнее в разделе про ИИ).
            </li>
          </ol>
          <h4>Возможности LSP:</h4>
          <ul>
            <li><strong>Диагностика и панель Problems:</strong> красные/жёлтые подчёркивания ошибок в коде + список всех ошибок в нижней панели <em>Problems</em> и в статус-баре.</li>
            <li><strong>Hover-подсказки:</strong> наведите курсор на переменную или функцию, чтобы увидеть тип и документацию.</li>
            <li><strong>Переход к определению:</strong> нажмите <kbd>F12</kbd> на символе, чтобы перейти к его объявлению.</li>
            <li><strong>Панель Outline (<kbd>Ctrl+Shift+O</kbd>):</strong> дерево всех функций, классов, структур и заголовков текущего файла на базе инкрементального AST-парсера.</li>
          </ul>
        </div>
      ),
    },
    {
      id: "ai",
      title: "ИИ-агент и AI Ghost Text",
      icon: <Sparkles size={15} />,
      tags: ["ии", "ai", "агент", "ghost text", "ollama", "openai", "claude"],
      content: (
        <div className="guide-article">
          <h3>ИИ-агент и AI-автодополнение</h3>
          <p>
            Откройте панель ИИ-агента через иконку искр на боковой панели или сочетанием <kbd>Ctrl+Shift+A</kbd>.
          </p>
          <h4>1. Подключение моделей</h4>
          <p>
            Перейдите в <strong>Settings → AI &amp; Autocomplete</strong> (<kbd>Ctrl+,</kbd>). Доступны готовые пресеты: <strong>OpenAI</strong>, <strong>Anthropic (Claude)</strong>, <strong>OpenRouter</strong>, <strong>DeepSeek</strong>, <strong>Groq</strong>, а также локальный <strong>Ollama</strong> (без API-ключа).
          </p>
          <h4>2. Режимы Agent и Ask</h4>
          <ul>
            <li>
              <strong>Agent:</strong> автономный цикл с инструментами! Агент умеет сам читать файлы (<code>read_file</code>), создавать/править код (<code>write_file</code>, <code>edit_file</code>), искать по проекту (<code>search_files</code>), смотреть папки (<code>list_directory</code>), запускать команды в терминале (<code>run_command</code> — с кнопками <em>Allow / Deny</em>) и вызывать любые подключённые <strong>MCP-инструменты</strong>.
            </li>
            <li>
              <strong>Ask:</strong> быстрый чат без изменения файлов.
            </li>
            <li>
              <strong>Прикрепление контекста:</strong> кнопки <code>+ File</code> (добавит открытый файл) и <code>+ Problems</code> (добавит ошибки LSP).
            </li>
          </ul>
          <h4>3. AI Ghost Text (серые подсказки в коде)</h4>
          <p>
            Включите <strong>AI Ghost Text Autocomplete</strong> в настройках. При паузе ввода (по умолчанию 450 мс) модель предложит продолжение строки полупрозрачным текстом: нажмите <kbd>Tab</kbd>, чтобы принять подсказку, или <kbd>Esc</kbd>, чтобы скрыть.
          </p>
          <div className="guide-btn-row">
            <button className="primary-btn" onClick={onOpenAi}>
              Открыть ИИ-агента
            </button>
            <button className="secondary-btn" onClick={onOpenSettings}>
              Настроить API / модель
            </button>
          </div>
        </div>
      ),
    },
    {
      id: "mcp",
      title: "MCP-серверы (Model Context Protocol)",
      icon: <Plug size={15} />,
      tags: ["mcp", "stdio", "http", "инструменты", "tools", "resources"],
      content: (
        <div className="guide-article">
          <h3>Подключение MCP-серверов</h3>
          <p>
            Нажмите на иконку вилки на боковой панели или <kbd>Ctrl+Shift+M</kbd>, чтобы открыть менеджер <strong>MCP Servers</strong>.
          </p>
          <ul>
            <li>
              <strong>Stdio-серверы (локальные):</strong> например, команда <code>npx</code> с аргументами <code>-y @modelcontextprotocol/server-filesystem .</code> или любой Python/Node/Rust MCP-сервер.
            </li>
            <li>
              <strong>HTTP-серверы (удалённые):</strong> укажите URL эндпоинта (например, <code>http://localhost:3000/mcp</code>).
            </li>
            <li>
              <strong>Автоматическая интеграция с агентом:</strong> после нажатия кнопки подключения IDE получает список <code>Tools</code> и <code>Resources</code>. Все MCP-инструменты автоматически передаются ИИ-агенту (как <code>mcp__имяСервера__имяТула</code>), а любой ресурс можно одним кликом прикрепить к чату с ИИ.
            </li>
          </ul>
          <button className="primary-btn" onClick={onOpenMcp}>
            Открыть MCP-серверы
          </button>
        </div>
      ),
    },
    {
      id: "terminal",
      title: "Встроенный терминал",
      icon: <Terminal size={15} />,
      tags: ["терминал", "pty", "powershell", "bash", "wsl", "shell"],
      content: (
        <div className="guide-article">
          <h3>Встроенный PTY-терминал</h3>
          <p>
            Открывается и скрывается по <kbd>Ctrl+`</kbd>. Работает поверх настоящего системного псевдотерминала (<code>portable-pty</code> + <code>xterm.js</code>).
          </p>
          <ul>
            <li>Поддерживает несколько вкладок терминала (<kbd>+</kbd> создать, <kbd>×</kbd> закрыть).</li>
            <li>Автоматически открывается в корневой папке вашего проекта.</li>
            <li>
              В <strong>Settings → Terminal</strong> можно выбрать оболочку (<code>Auto</code>, <code>Windows PowerShell</code>, <code>PowerShell 7 (pwsh)</code>, <code>cmd.exe</code>, <code>wsl.exe</code>, <code>/bin/bash</code>, <code>/bin/zsh</code> или свой путь), цветовую схему, шрифт, размер, форму и мигание курсора и размер буфера scrollback.
            </li>
          </ul>
          <button className="primary-btn" onClick={onOpenTerminal}>
            Открыть терминал
          </button>
        </div>
      ),
    },
    {
      id: "git",
      title: "Git и просмотр Diff",
      icon: <GitBranch size={15} />,
      tags: ["git", "commit", "diff", "stage", "ветка"],
      content: (
        <div className="guide-article">
          <h3>Встроенная работа с Git</h3>
          <p>
            Панель Source Control открывается по <kbd>Ctrl+Shift+G</kbd>.
          </p>
          <ul>
            <li>Отображает текущую ветку, разделы <strong>Staged Changes</strong> и <strong>Changes</strong> (включая новые untracked-файлы).</li>
            <li>Кнопка <code>+</code> добавляет файл в индекс (Stage), <code>-</code> убирает из индекса (Unstage), стрелка отката сбрасывает изменения файла.</li>
            <li>Клик по любому файлу в списке открывает встроенный <strong>Diff-просмотрщик</strong> с подсветкой добавленных (<code>+</code>) и удалённых (<code>-</code>) строк.</li>
            <li>Введите сообщение коммита и нажмите <strong>Commit Staged</strong> или <kbd>Ctrl+Enter</kbd>.</li>
          </ul>
          <button className="primary-btn" onClick={onOpenGit}>
            Открыть Git-панель
          </button>
        </div>
      ),
    },
    {
      id: "customization",
      title: "Темы, обои и Custom CSS",
      icon: <Palette size={15} />,
      tags: ["тема", "шрифт", "иконки", "обои", "картинка", "css", "дизайн"],
      content: (
        <div className="guide-article">
          <h3>Полная кастомизация дизайна IDE</h3>
          <p>
            Откройте настройки (<kbd>Ctrl+,</kbd>), чтобы полностью изменить внешний вид Velox IDE:
          </p>
          <ul>
            <li>
              <strong>Темы и цвета:</strong> 6 тем (<em>Velox Midnight</em>, <em>Obsidian Noir</em>, <em>Nord Frost</em>, <em>Monokai Pro</em>, <em>Catppuccin Mocha</em>, <em>Velox Daylight</em>), выбор любого акцентного цвета, плотность интерфейса и радиус скругления.
            </li>
            <li>
              <strong>Своя картинка на фон (Wallpaper &amp; Glassmorphism):</strong> в разделе <em>Themes &amp; Wallpaper</em> можно выбрать любое изображение с диска (PNG, JPG, WebP, GIF, SVG), вставить URL или выбрать встроенный градиент. Настраиваются <strong>прозрачность панелей</strong>, <strong>размытие стекла (Blur)</strong>, <strong>яркость</strong> и режим заполнения (<code>cover</code> / <code>contain</code>).
            </li>
            <li>
              <strong>Шрифты и лигатуры:</strong> встроенные шрифты <em>JetBrains Mono</em>, <em>Fira Code</em>, <em>IBM Plex Mono</em> и <em>Inter</em> (для UI) с мгновенным предпросмотром, настройкой размера, межстрочного интервала и лигатур (<code>=&gt; !==</code>).
            </li>
            <li>
              <strong>Иконки и компоновка:</strong> 4 стиля иконок файлов (включая цветные бейджи <code>TS</code>/<code>RS</code>/<code>PY</code>), размер иконок, стиль стрелок папок, расположение сайдбара слева или справа, скрытие любых панелей.
            </li>
            <li>
              <strong>Custom CSS:</strong> в разделе <em>Custom CSS</em> можно полностью переписать дизайн IDE своим CSS или включить один из готовых пресетов в 1 клик (<em>Cyberpunk Neon</em>, <em>Floating Zen Islands</em>, <em>Retro CRT</em>, <em>Frosted Glass</em>), а также импортировать/экспортировать <code>.css</code> файлы. Все настройки сохраняются в <code>~/.velox-ide/settings.json</code>.
            </li>
          </ul>
          <button className="primary-btn" onClick={onOpenSettings}>
            Открыть настройки оформления
          </button>
        </div>
      ),
    },
    {
      id: "shortcuts",
      title: "Все горячие клавиши",
      icon: <Keyboard size={15} />,
      tags: ["клавиши", "shortcuts", "горячие", "хоткеи"],
      content: (
        <div className="guide-article">
          <h3>Таблица горячих клавиш</h3>
          <div className="shortcuts-table">
            <div className="shortcut-row">
              <span>Открыть папку проекта</span>
              <kbd>Ctrl+O</kbd>
            </div>
            <div className="shortcut-row">
              <span>Быстрый поиск файла (Quick Open)</span>
              <kbd>Ctrl+P</kbd>
            </div>
            <div className="shortcut-row">
              <span>Сохранить файл</span>
              <kbd>Ctrl+S</kbd>
            </div>
            <div className="shortcut-row">
              <span>Закрыть активную вкладку</span>
              <kbd>Ctrl+W</kbd>
            </div>
            <div className="shortcut-row">
              <span>Поиск по текущему файлу</span>
              <kbd>Ctrl+F</kbd>
            </div>
            <div className="shortcut-row">
              <span>Вызвать автодополнение вручную</span>
              <kbd>Ctrl+Space</kbd>
            </div>
            <div className="shortcut-row">
              <span>Принять / скрыть AI Ghost Text</span>
              <span><kbd>Tab</kbd> / <kbd>Esc</kbd></span>
            </div>
            <div className="shortcut-row">
              <span>Перейти к определению (LSP)</span>
              <kbd>F12</kbd>
            </div>
            <div className="shortcut-row">
              <span>Проводник / Поиск / Git / Outline</span>
              <span><kbd>Ctrl+Shift+E</kbd> / <kbd>F</kbd> / <kbd>G</kbd> / <kbd>O</kbd></span>
            </div>
            <div className="shortcut-row">
              <span>ИИ-агент / MCP-серверы</span>
              <span><kbd>Ctrl+Shift+A</kbd> / <kbd>M</kbd></span>
            </div>
            <div className="shortcut-row">
              <span>Открыть / скрыть Терминал</span>
              <kbd>Ctrl+`</kbd>
            </div>
            <div className="shortcut-row">
              <span>Открыть Настройки</span>
              <kbd>Ctrl+,</kbd>
            </div>
            <div className="shortcut-row">
              <span>Открыть Гайды по IDE</span>
              <kbd>F1</kbd>
            </div>
          </div>
        </div>
      ),
    },
    {
      id: "extensions-sdk",
      title: "Создание расширений (SDK)",
      icon: <Blocks size={15} />,
      tags: [
        "расширения",
        "плагины",
        "extensions",
        "sdk",
        "vscode",
        "manifest",
        "vsix",
        "база знаний",
      ],
      content: (
        <div className="guide-article">
          <h3>Как устроены расширения в Velox IDE (ПК + Android)</h3>
          <p>
            Система расширений в <strong>Velox IDE</strong> работает в стиле VS Code как на компьютерах (Windows/Linux), так и на телефонах Android 15+. Каждое расширение хранится в папке <code>&lt;app_data_dir&gt;/extensions/&lt;id&gt;/</code> и состоит из двух файлов:
          </p>
          <ul>
            <li><code>manifest.json</code> — метаданные, ID (<code>publisher.name</code>), версия, точка входа (<code>main: "index.js"</code>) и список команд.</li>
            <li><code>index.js</code> — код расширения с асинхронной функцией <code>activate(velox)</code>.</li>
            <li><em>Опционально:</em> <code>README.md</code> с описанием и командами.</li>
          </ul>

          <h4>1. Структура manifest.json</h4>
          <pre className="md-pre" style={{ background: "var(--bg-root)", borderRadius: 8, border: "1px solid var(--border)", marginBottom: 14 }}>
{`{
  "id": "myorg.smart-tools",
  "name": "Smart Tools",
  "version": "1.0.0",
  "publisher": "myorg",
  "description": "Моё расширение для редактора и статус-бара",
  "main": "index.js",
  "categories": ["Custom"],
  "contributes": {
    "commands": [
      { "id": "myorg.hello", "title": "Smart Tools: Say Hello" }
    ]
  }
}`}
          </pre>

          <h4>2. Пример index.js и полный список API объекта velox</h4>
          <pre className="md-pre" style={{ background: "var(--bg-root)", borderRadius: 8, border: "1px solid var(--border)", marginBottom: 14 }}>
{`async function activate(velox) {
  // Регистрация команды (появится в палитре расширений и Shift+Shift)
  velox.commands.registerCommand("myorg.hello", "Smart Tools: Say Hello", async () => {
    const doc = velox.editor.getActiveFile();
    if (!doc) {
      velox.window.showInformationMessage("Откройте любой файл!");
      return;
    }
    velox.editor.insertText("// Checked by Smart Tools\\n");
    velox.window.showInformationMessage("Готово: " + doc.path);
  });

  // Кнопка / индикатор в нижней панели статуса
  velox.window.setStatusBarItem(
    "myorg-status",
    "⚡ Smart",
    "Нажмите для запуска Smart Tools",
    "myorg.hello"
  );

  // Реакция на сохранение и переключение вкладок
  velox.events.onDidSaveDocument((doc) => {
    console.log("Сохранён файл:", doc.path);
  });
  velox.events.onDidChangeActiveEditor((doc) => {
    console.log("Активный файл:", doc ? doc.path : "none");
  });

  // Собственные CSS-стили темы
  velox.themes.registerCss(\`
    .tab-item.active { border-bottom-color: #22c55e !important; }
  \`);
}`}
          </pre>

          <h4>3. Справочник SDK (velox API)</h4>
          <ul>
            <li><code>velox.commands.registerCommand(id, title, handler)</code> — регистрирует команду для запуска из панели Расширений, StatusBar и Search Everywhere.</li>
            <li><code>velox.window.showInformationMessage(text)</code> — показывает уведомление в IDE.</li>
            <li><code>velox.window.setStatusBarItem(id, text, tooltip?, commandId?)</code> — создаёт или обновляет кликабельный виджет в нижней панели.</li>
            <li><code>velox.editor.getActiveFile()</code> — возвращает <code>&#123; path, content &#125;</code> или <code>null</code>.</li>
            <li><code>velox.editor.insertText(text)</code> / <code>velox.editor.replaceContent(newText)</code> — вставка текста в курсор или замена всего файла.</li>
            <li><code>velox.workspace.getRoot()</code>, <code>readFile(path)</code>, <code>writeFile(path, content)</code>, <code>findFiles(query)</code> — асинхронный доступ к файлам проекта.</li>
            <li><code>velox.events.onDidSaveDocument(cb)</code> / <code>onDidChangeActiveEditor(cb)</code> — подписка на события редактора.</li>
            <li><code>velox.themes.registerCss(css)</code> — безопасная инъекция CSS-стилей расширения.</li>
          </ul>

          <h4>4. Быстрый старт и отладка</h4>
          <p>
            Откройте вкладку <strong>Расширения</strong> (иконка кубиков на боковой панели) → нажмите <strong>«+» (Создать своё расширение)</strong>. IDE автоматически создаст шаблон, включит его и откроет <code>index.js</code> в редакторе. После правки нажмите кнопку <strong>Перезагрузить</strong> в панели Расширений. Также поддерживается импорт пакетов <code>.vxext</code>, <code>.zip</code> и <code>.vsix</code>.
          </p>

          <h4>5. База знаний ИИ-агента</h4>
          <p>
            Во вкладке ИИ-агента есть кнопка <strong>«БЗ» (База знаний)</strong> — работает на ПК и на телефоне. Вы можете добавлять туда заметки, правила архитектуры, Markdown-документацию или импортировать файлы (глобально или в <code>.velox/knowledge.json</code> проекта). ИИ-агент автоматически подтягивает активные знания в контекст и умеет сам искать/сохранять заметки инструментами <code>kb_search</code>, <code>kb_read</code> и <code>kb_save</code>.
          </p>
        </div>
      ),
    },
  ];

  const q = query.trim().toLowerCase();
  const visibleSections = q
    ? sections.filter(
        (s) =>
          s.title.toLowerCase().includes(q) ||
          s.tags.some((t) => t.includes(q))
      )
    : sections;

  const currentSection =
    visibleSections.find((s) => s.id === activeId) ?? visibleSections[0] ?? null;

  return (
    <div className="guides-page">
      <div className="settings-topbar">
        <div className="settings-title-block">
          <h2>
            <BookOpen size={17} style={{ verticalAlign: "-3px", marginRight: 8 }} />
            Velox IDE — Полное руководство
          </h2>
          <span className="settings-path-hint">
            Подробные гайды по всем инструментам, ИИ, MCP, терминалу, Git и кастомизации
          </span>
        </div>

        <div className="settings-topbar-actions">
          <div className="settings-search-box">
            <Search size={14} />
            <input
              type="text"
              placeholder="Поиск по гайдам..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
        </div>
      </div>

      <div className="settings-body">
        <nav className="settings-nav guides-nav">
          {visibleSections.map((s) => (
            <button
              key={s.id}
              className={`settings-nav-item ${
                currentSection?.id === s.id ? "active" : ""
              }`}
              onClick={() => setActiveId(s.id)}
            >
              {s.icon}
              <span>{s.title}</span>
            </button>
          ))}
        </nav>

        <div className="settings-content">
          {currentSection ? (
            <div className="guide-card-wrap">
              {currentSection.content}
            </div>
          ) : (
            <div className="empty-sidebar">
              <p>По запросу «{query}» разделы не найдены.</p>
            </div>
          )}

          {q && visibleSections.length > 1 && (
            <div className="guide-all-matches">
              <Braces size={13} />
              <span>Найдено разделов: {visibleSections.length}. Выберите нужный в меню слева.</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
