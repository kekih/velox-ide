# Changelog

All notable changes to **Velox IDE** are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.8.8] - 2027-01-01

### 🇷🇺 Русский (ПК, macOS Top Bar и VPS Server)
- **Своё название окна и бренда ([App.tsx](src/App.tsx), [SettingsView.tsx](src/components/SettingsView.tsx), [StatusBar.tsx](src/components/StatusBar.tsx), [types.ts](src/types.ts)):**
  - В разделе `Настройки → Язык, режим и панели` добавлены поля **«Название окна IDE»** (меняет системный заголовок окна и `<title>` вкладки браузера на VPS; поддерживает `{folder}`, `{file}`, `{mode}`, `{version}`) и **«Название бренда в верхней панели»** (`VELOX` и др.).
- **Полная настройка элементов верхней/нижней панели + исправление наложения ([StatusBar.tsx](src/components/StatusBar.tsx), [SettingsView.tsx](src/components/SettingsView.tsx), [styles.css](src/styles.css)):**
  - Каждый элемент верхней/нижней панели можно включать и выключать (в Настройках или по ПКМ прямо по панели): бренд, режим IDE, имя папки, ветка Git, счётчик ошибок, **поиск Spotlight (`Ctrl+P`)**, **дата и время**, счётчики расширений (`0 слов`), курсор `Ln/Col`, `Spaces`, язык, `UTF-8`, `Discord`, `Collab`, `Браузер`, `Терминал`, `Гайды`, `RU/EN`, версия и шестерёнка настроек.
  - Исправлен баг наложения центрального поиска Spotlight на счётчик ошибок/предупреждений при большом количестве индикаторов справа.
- **Турбо-оптимизация под слабые ПК и VPS-серверы ([vite.config.ts](vite.config.ts), [Cargo.toml](src-tauri/Cargo.toml), [build.rs](src-tauri/build.rs), [velox_server.rs](src-tauri/src/bin/velox_server.rs), [web_server.rs](src-tauri/src/web_server.rs), [ActivityBar.tsx](src/components/ActivityBar.tsx), [styles.css](src/styles.css)):**
  - **VPS / Browser (`velox-ide-server`):** статические ассеты (`.js`, `.css`, `.html`, `.svg`, `.json`) предварительно сжимаются `gzip` прямо на этапе компиляции (`build.rs`) и отдаются с `Content-Encoding: gzip`, долгосрочным кешированием `Cache-Control: immutable` для `/assets/*` и объединённым TCP-пакетом.
  - **Слабые ПК и сборка фронтенда:** ленивая загрузка (`React.lazy`) тяжёлых разделов и модалок (Настройки, Гайды, Браузер, Canvas/Runtime/JAR-декомпиляция), разбиение бандла на кешируемые vendor-чанки (`codemirror`, `xterm`, `lucide-react`), нулевые React-ререндеры при анимации дока (прямые `rAF` DOM-трансформы и кешированные координаты), замедление фоновых таймеров при неактивной вкладке.
  - Новый режим **«Производительность графики (Слабые ПК / VPS)»** (`Auto` / `Lite` / `Balanced`), отключающий `backdrop-filter blur`, тени и лишние анимации.
  - **Rust Release профиль (`opt-level = 3`, `lto = "thin"`, `codegen-units = 1`, `strip = "symbols"`):** более быстрый и компактный бинарник на ПК и VPS.

### 🇺🇸 English (Desktop PC, macOS Top Bar & VPS Server)
- **Custom Window Title & Top Bar Brand Label ([App.tsx](src/App.tsx), [SettingsView.tsx](src/components/SettingsView.tsx), [StatusBar.tsx](src/components/StatusBar.tsx)):**
  - Added configurable **IDE Window Title** (with `{folder}`, `{file}`, `{mode}`, `{version}` placeholders for native desktop and browser tab title) and **Top/Status Bar Brand Label**.
- **Per-Item Top/Status Bar Customization & Overlap Fix ([StatusBar.tsx](src/components/StatusBar.tsx), [SettingsView.tsx](src/components/SettingsView.tsx), [styles.css](src/styles.css)):**
  - Toggle any bar widget individually (in Settings or via right-click directly on the bar): Spotlight search pill, Date & Clock, brand, mode, workspace, Git, problems, extension counters, cursor/spaces/encoding, Discord, Collab, Browser, Terminal, Guides, language, version, settings.
  - Fixed center Spotlight pill overlapping the left problems counter on crowded top bars.
- **Performance Overhaul for Low-End PCs & VPS Servers ([vite.config.ts](vite.config.ts), [Cargo.toml](src-tauri/Cargo.toml), [build.rs](src-tauri/build.rs), [velox_server.rs](src-tauri/src/bin/velox_server.rs), [ActivityBar.tsx](src/components/ActivityBar.tsx)):**
  - Compile-time pre-gzipped embedded assets + `Cache-Control: immutable` for hashed assets + single-packet responses in `velox-ide-server`.
  - Code-split Vite vendor chunks, `React.lazy` panels/modals, zero-re-render `rAF` dock wave physics, hidden-tab timer throttling, `Lite` graphics performance mode, and LTO-stripped Rust release builds.

## [0.8.7] - 2027-01-01

### 🇷🇺 Русский (Только ПК — тема macOS Sequoia Studio)
- **Полный пространственный Liquid Glass редизайн IDE в режиме `macos-dock` ([App.tsx](src/App.tsx), [ActivityBar.tsx](src/components/ActivityBar.tsx), [StatusBar.tsx](src/components/StatusBar.tsx), [styles.css](src/styles.css), [themes.ts](src/themes.ts)):**
  - **Парящие стеклянные окна на рабочем столе:** боковая панель (Finder-окно), редактор кода (Xcode-окно) и панель терминала/проблем (iTerm2-окно) разделены воздушным пространством над атмосферным тёмным фоном, скруглёнными рамками (`16px`), верхним световым бликом и матовым размытием `Liquid Glass`.
  - **Интерактивные светофоры (`● ● ●`) и переключатель сайдбара** в шапках окон Проводника и Редактора, а также единая панель вкладок-пилюль в стиле Safari / Xcode.
  - **Обновлённый Apple Menu Bar сверху:** фирменный знак Velox, капсула **Spotlight (`Ctrl+P`)** по центру для быстрого открытия файлов и живые часы с датой в системном углу справа.
  - **Новый macOS App-Icon Dock:** цветные иконки-сквирклы (42×42px с глянцевыми градиентами и бликами по категориям) и плавная **непрерывная гауссова волна увеличения (`onMouseMove`)**, мягко раздвигающая соседние значки при наведении курсора.
  - **Оформлены в едином стиле macOS:** экран приветствия (сетка карточек Pro Studio), Finder-списки дерева с синим выделением `#0a84ff`, HUD поиска Spotlight (`Ctrl+P`), контекстные меню, модальные окна и раздельные карты Системных настроек.

### 🇺🇸 English (Desktop PC Only — macOS Sequoia Studio Theme)
- **Complete Spatial Liquid Glass Visual Redesign for `macos-dock` Layout ([App.tsx](src/App.tsx), [ActivityBar.tsx](src/components/ActivityBar.tsx), [StatusBar.tsx](src/components/StatusBar.tsx), [styles.css](src/styles.css), [themes.ts](src/themes.ts)):**
  - **Floating Desktop Glass Windows:** Explorer sidebar, Editor stage, and Terminal drawer render as independent frosted `16px` rounded windows floating over a twilight desktop atmosphere with top specular rim highlights.
  - **Interactive macOS Traffic Lights (`● ● ●`), Sidebar Toggle & Safari/Xcode Pill Tabs** with transparent pill drag splitters between panes.
  - **Apple-style Top Menu Bar:** Velox geometric emblem, centered **Spotlight (`Ctrl+P`)** quick-open capsule, grouped Control Center pills, and a live tabular **Menubar Date & Clock**.
  - **macOS Squircle App-Icon Dock:** bespoke category gradient squircles with specular top sheen and continuous cursor-driven Gaussian magnification wave.
  - **Unified Native Polish:** macOS Pro Studio Welcome grid, Finder inset selection rows, frosted Spotlight HUD, context menus, and System Settings preference cards.

## [0.8.6] - 2026-12-31

### 🇷🇺 Русский (ПК Windows/Linux, Android 15+ и VPS Server)
- **Полностью удалено подключение Google Antigravity из IDE ([AiPanel.tsx](src/components/AiPanel.tsx), [SettingsView.tsx](src/components/SettingsView.tsx), [ai.rs](src-tauri/src/ai.rs), [lib.rs](src-tauri/src/lib.rs), [types.ts](src/types.ts), [settingsStore.ts](src/utils/settingsStore.ts)):**
  - Удалён модуль `antigravity.rs`, команды `agy_*`, провайдер `antigravity`, карточки авторизации/квот Antigravity в Настройках и чате ИИ.
  - Старые настройки с `aiProvider: "antigravity"` автоматически переводятся на `openai`.
- **Отправка фотографий, скриншотов и любых файлов прямо в чат ИИ-агента (ПК, Android и Web/VPS) ([AiPanel.tsx](src/components/AiPanel.tsx), [ai.rs](src-tauri/src/ai.rs), [styles.css](src/styles.css)):**
  - Добавлена кнопка **«Фото / Файл»** (выбор изображений из галереи/проводника или любых файлов с устройства на ПК и Android 15+), **«Из проекта»** (быстрый выбор файлов и картинок из открытого проекта), вставка скриншотов из буфера обмена (`Ctrl+V`) и Drag & Drop прямо в окно чата.
  - Автоматическое сжатие и масштабирование крупных фотографий с телефона, предпросмотр миниатюр перед отправкой и внутри пузырей чата с полноэкранным просмотром по клику.
  - Полная мультимодальная поддержка изображений (Vision) как для OpenAI-совместимых провайдеров / OpenRouter / Gemini BYOK / Ollama, так и для **Anthropic Claude** (`run_anthropic_stream` автоматически преобразует `image_url` в блок `image` base64).

### 🇺🇸 English (PC Windows/Linux, Android 15+, and VPS Server)
- **Completely Removed Antigravity Integration ([AiPanel.tsx](src/components/AiPanel.tsx), [SettingsView.tsx](src/components/SettingsView.tsx), [ai.rs](src-tauri/src/ai.rs), [lib.rs](src-tauri/src/lib.rs), [types.ts](src/types.ts), [settingsStore.ts](src/utils/settingsStore.ts)):**
  - Removed `antigravity.rs`, `agy_*` commands, the `antigravity` provider option, and Antigravity account/quota panels across Settings and AI chat.
  - Existing configs with `aiProvider: "antigravity"` automatically migrate cleanly to `openai`.
- **Direct Photos, Screenshots & Files Upload in AI Agent Chat (PC, Android & Web/VPS) ([AiPanel.tsx](src/components/AiPanel.tsx), [ai.rs](src-tauri/src/ai.rs), [styles.css](src/styles.css)):**
  - Added **Photo / File** device picker (works natively on PC and Android gallery/files picker), **Workspace** quick file/image picker, clipboard image paste, and Drag & Drop into the AI composer.
  - Automatic client-side resizing/compression for large mobile photos, thumbnail previews in composer and chat history with lightbox zoom, and multimodal Vision formatting for both OpenAI-compatible and **Anthropic Messages API** endpoints.

## [0.8.5] - 2026-12-31

### 🇷🇺 Русский (VPS / VDS / Self-Hosted Server Build для браузера)
- **Автономная серверная сборка `velox-ide-server` без X11/GTK/WebKit ([velox_server.rs](src-tauri/src/bin/velox_server.rs), [rt.rs](src-tauri/src/rt.rs), [build.rs](src-tauri/build.rs)):**
  - Единый исполняемый файл Linux (`x86_64`) со встроенным React/Vite фронтендом (`embedded_dist.rs`) и полным доступом из браузера к редактору кода, терминалу PTY, LSP, Git/GitHub, ИИ-агенту, MCP и сборкам Java/Python/Android.
  - В архив релиза и репозиторий включены [install.sh](deploy/server/install.sh), systemd-юнит [velox-ide.service](deploy/server/velox-ide.service), [Dockerfile](deploy/server/Dockerfile), [docker-compose.yml](deploy/server/docker-compose.yml) и инструкция [README.md](deploy/server/README.md).
- **Доступ строго только в локальной сети (LAN / Loopback) и Tailscale ([server_security.rs](src-tauri/src/server_security.rs)):**
  - В режиме `--bind auto` сервер привязывает сокеты **только** на `127.0.0.1`, локальные интерфейсы (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `fc00::/7`) и адреса Tailscale (`100.64.0.0/10`, `fd7a:115c:a1e0::/48`), не открывая публичный WAN IP сервера.
  - Каждый HTTP и WebSocket запрос дополнительно проверяется сетевым фильтром (`check_peer_network_access`, включая `X-Forwarded-For` на loopback), отклоняя любые внешние интернет-адреса ответом `403 Forbidden`.
- **Обязательная авторизация и SSO ([bridge.ts](src/api/bridge.ts), [App.tsx](src/App.tsx), [StatusBar.tsx](src/components/StatusBar.tsx)):**
  - Поддержка **Tailscale SSO** (`tailscale whois --json` по сокету и заголовков `tailscale serve` с проверкой `allowedLogins`), **OIDC / OAuth2 SSO** с PKCE `S256` (Authentik, Keycloak, Authelia, Pocket ID, GitHub/Google), **Trusted Proxy SSO** (`Remote-User`) и пароля сервера с солёным SHA-256 и подписанными `HttpOnly` cookie-сессиями (`HMAC-SHA256`).

### 🇺🇸 English (VPS / VDS / Self-Hosted Browser Server Build)
- **Standalone Headless `velox-ide-server` Binary ([velox_server.rs](src-tauri/src/bin/velox_server.rs), [rt.rs](src-tauri/src/rt.rs), [build.rs](src-tauri/build.rs)):**
  - Zero-GUI Linux `x86_64` executable embedding the compiled frontend bundle (`embedded_dist.rs`), exposing editor, PTY terminal, LSP, Git/GitHub, AI Agent, MCP, and build tools over browser RPC & WebSocket.
  - Added VPS deployment kit under `deploy/server/` (`install.sh`, `velox-ide.service`, `Dockerfile`, `docker-compose.yml`, `README.md`) and GitHub Actions `server` release pipeline (`server-v*`).
- **Strict Local Network & Tailscale Firewall ([server_security.rs](src-tauri/src/server_security.rs)):**
  - `--bind auto` binds only `127.0.0.1`, private RFC1918/ULA LAN IPs, and Tailscale CGNAT/IPv6 IPs (`100.64.0.0/10`, `fd7a:115c:a1e0::/48`), never exposing public VPS WAN IPs, backed by per-connection peer IP allowlisting (`403 Forbidden` for public IPs).
- **Mandatory Authentication & SSO ([bridge.ts](src/api/bridge.ts), [App.tsx](src/App.tsx), [StatusBar.tsx](src/components/StatusBar.tsx)):**
  - Added **Tailscale SSO** (`tailscale whois` + `tailscale serve`), **OIDC / OAuth2 SSO** with PKCE `S256` (Authentik, Keycloak, Authelia, Pocket ID, GitHub/Google), **Trusted Proxy Forward-Auth SSO**, and salted SHA-256 password login with `HMAC-SHA256` signed `HttpOnly` cookies.

## [0.8.4] - 2026-12-31

### 🇷🇺 Русский (Только Android / Телефоны и Планшеты — ПК не затронут)
- **Полный редизайн мобильной версии и адаптация под смартфоны и планшеты ([MobileToolbar.tsx](src/components/MobileToolbar.tsx), [App.tsx](src/App.tsx), [styles.css](src/styles.css)):**
  - **Смартфоны (`< 680px`):** добавлена эргономичная нижняя панель навигации **MobileBottomDock** (`Файлы`, `Код`, `ИИ`, `Терминал`, `Ещё`), которая автоматически скрывается при появлении экранной клавиатуры (`visualViewport`), освобождая место над клавиатурой для панели клавиш **MobileCodingBar** (Undo/Redo, `Tab`, стрелки курсора `←`/`→`, скобки и `Gen`/`Fmt`).
  - **Планшеты (`>= 680px`):** реализован адаптивный планшетный интерфейс с постоянной сенсорной панелью **TabletNavRail** слева, разделением экрана с боковой панелью в альбомной ориентации (`>= 920px`) и расширенной верхней командной строкой (проект, ветка Git, быстрый поиск, Run/Stop, Проблемы, Linux, ИИ и режим IDE).
  - **Чистая верхняя панель и шторки (Bottom Sheets):** вместо 9 мелких кнопок — компактный заголовок с быстрым поиском и контекстными действиями; выбор режима IDE (`Standard / IDEA / PyCharm / Android Studio`) вынесен в карточную шторку **MobileModeSheet**, а все дополнительные инструменты (Git, Поиск, MCP, Collab, Расширения, Браузер, Linux Shell, Гайды, Настройки, Язык, Статус строки/версии) — в сетку **MobileMoreSheet**.
  - **Удобный сенсорный Drawer, Табы и Терминал ([TerminalPanel.tsx](src/components/TerminalPanel.tsx), [CodeEditor.tsx](src/components/CodeEditor.tsx)):** внутри шторки файлов на телефоне добавлен горизонтальный переключатель панелей **MobileDrawerHeader**, увеличены сенсорные области вкладок/дерева файлов (`38px`), добавлен перетаскиваемый пальцем разделитель терминала и кнопка разворачивания панели (`1-tap Expand/Restore`), убраны десктопные хоткеи на стартовом экране.
  - **Выбор макета в Настройках ([SettingsView.tsx](src/components/SettingsView.tsx)):** в разделе «Язык, режим и панели» на мобильных устройствах добавлен переключатель **Интерфейс смартфона и планшета** (`Авто / Смартфон / Планшет`).

### 🇺🇸 English (Android / Smartphones & Tablets Only — PC unchanged)
- **Complete Mobile Redesign & Responsive Smartphone/Tablet Adaptation ([MobileToolbar.tsx](src/components/MobileToolbar.tsx), [App.tsx](src/App.tsx), [styles.css](src/styles.css)):**
  - **Smartphones (`< 680px`):** introduced a thumb-zone **MobileBottomDock** (`Files`, `Code`, `AI`, `Console`, `More`) that auto-hides when the virtual keyboard opens (`visualViewport`), keeping tactile **MobileCodingBar** keycaps (`Undo`/`Redo`, `←`/`→` cursor arrows, brackets, `Gen`/`Fmt`) accessible above the keyboard.
  - **Tablets (`>= 680px`):** added a persistent touch **TabletNavRail**, inline split sidebar in landscape (`>= 920px`), and an expanded tablet command bar.
  - **Bottom Sheets & Touch Ergonomics ([TerminalPanel.tsx](src/components/TerminalPanel.tsx), [CodeEditor.tsx](src/components/CodeEditor.tsx), [SettingsView.tsx](src/components/SettingsView.tsx)):** replaced tiny icon clutter with **MobileModeSheet** and **MobileMoreSheet**, added touch drag resize + 1-tap height expand in Terminal, larger touch hit targets (`38px` tree rows, `42px` editor tabs), **MobileDrawerHeader**, and a manual `Auto / Phone / Tablet` layout selector in Settings.

## [0.8.3] - 2026-12-31

### 🇷🇺 Русский (Только ПК Windows/Linux — Мобильная версия не затронута)
- **Новый макет рабочего пространства на ПК: macOS Dock снизу + Top Status Bar ([ActivityBar.tsx](src/components/ActivityBar.tsx), [StatusBar.tsx](src/components/StatusBar.tsx), [App.tsx](src/App.tsx), [styles.css](src/styles.css)):**
  - Панель активностей (Explore, Search, Git, Outline, AI, MCP, Collab, Extensions, Эксперименты, Browser, Terminal, Open Folder, Guides, Настройки) перенесена вниз в виде центрированного **macOS Dock** с группировкой, разделителями, плавным увеличением по наведению (GPU `transform`), всплывающими подписями, точками активности и настройкой видимых иконок.
  - Нижняя строка состояния (`VELOX`, выбор режима, проект, ветка, ошибки/предупреждения, `Ln/Col`, Discord RPC, Collab, Браузер, Терминал, Гайды, язык, статус обновлений и быстрые настройки) перенесена на **верхнюю грань** окна (`status-bar-top`, меню режимов раскрывается вниз).
  - Убрана верхняя плашка уведомления об обновлении (`.update-banner`) на ПК для более чистого интерфейса — обновление доступно по кнопке в верхней строке состояния и во вкладке обновлений в Настройках.
- **Переключение дизайна в «Настройки → Свой CSS-дизайн» ([SettingsView.tsx](src/components/SettingsView.tsx), [themes.ts](src/themes.ts), [settingsStore.ts](src/utils/settingsStore.ts)):**
  - Добавлен переключатель расположения панелей ПК (`macOS Dock (Снизу + Верх)` / `Классический (Слева + Низ)`) и пресеты `macOS Sequoia Dock (Dock + Top Bar)`, `Classic Rail (Панель слева + Снизу)` и обновлённый `VS Code Dark Modern (1:1)` во вкладке **Свой CSS-дизайн**.

### 🇺🇸 English (PC Windows/Linux Only — Mobile unchanged)
- **New PC Workspace Chrome: Bottom macOS Dock + Top Status Bar ([ActivityBar.tsx](src/components/ActivityBar.tsx), [StatusBar.tsx](src/components/StatusBar.tsx), [App.tsx](src/App.tsx), [styles.css](src/styles.css)):**
  - Moved the PC Activity Bar icons to a centered bottom **macOS-style Dock** with grouped sections, subtle dividers, GPU-accelerated hover magnification, floating tooltips, active indicator dots, and upward-opening Dock customization.
  - Moved the Status Bar to the **top** of the window (`status-bar-top`, with downward-opening mode selector menu).
  - Removed the redundant top `.update-banner` strip on PC while keeping update access in the top Status Bar pill and Settings.
- **Switchable Layouts in Settings → Custom CSS Design ([SettingsView.tsx](src/components/SettingsView.tsx), [themes.ts](src/themes.ts), [settingsStore.ts](src/utils/settingsStore.ts)):**
  - Added PC layout switching (`macOS Dock (Bottom + Top)` vs `Classic (Left + Bottom)`) and presets inside **Custom CSS Design**.

## [0.8.2] - 2026-12-31

### 🇷🇺 Русский (ПК Windows/Linux и Android 15+)
- **Исправлен баг с коммитами Git ([git.rs](src-tauri/src/git.rs), [github.rs](src-tauri/src/github.rs), [GitPanel.tsx](src/components/GitPanel.tsx), [App.tsx](src/App.tsx)):**
  - Исправлена работа `git status` / `git commit` при открытии подпапок репозитория (разрешение `--show-toplevel`) и файлов с кириллицей/пробелами (`--porcelain=v1 -z -uall`).
  - Исправлена подстановка `user.name` и `user.email` (из профиля GitHub или локального фолбэка) в `git_commit` и `github_push_repo` / `github_publish_workspace`, чтобы коммиты не падали при пустом глобальном конфиге Git.
  - Перед коммитом несохранённые вкладки редактора автоматически сохраняются (`onSaveAllDirty`), добавлены переключатель авто-индексации, кнопка «Коммит + Push», живое авто-обновление статуса Git и баннер ошибок.
  - На Android `git.rs` автоматически использует `git` из Linux-контейнера, если системный `git` отсутствует.
- **Полностью доработанный Linux-контейнер для Android ([linux.rs](src-tauri/src/linux.rs), [terminal.rs](src-tauri/src/terminal.rs), [LinuxSettingsTab.tsx](src/components/LinuxSettingsTab.tsx)):**
  - Реализован полноценный интерактивный POSIX PTY (`/dev/ptmx` + `/bin/bash -i`) для Linux-терминала на Android (поддержка стрелок, Tab, `nano`/`vim`, `Ctrl+C`, цветов и ресайза) с надёжным фолбэком, сохраняющим `cd` и окружение.
  - Улучшена совместимость PRoot с Android 15 и Ubuntu 24.04 / Debian 12: ядро `-k 6.6.0-velox-arm64`, бинды `/dev/urandom`, `/dev/fd`, группы `aid_inet`/`_apt`, `DEBIAN_FRONTEND=noninteractive`, LAN `NO_PROXY`, несколько зеркал скачивания rootfs.
  - В настройках Linux добавлены: диагностика сети/DNS/утилит (`linux_diagnostics`), установка стеков разработчика в 1 клик (`Base`, `Python`, `Node.js`, `C/C++`, `Java`, `Rust`, `Full`), очистка кэша APT, менеджер фоновых серверов (`linux_list_running`) и создание/удаление файлов/папок внутри контейнера.

### 🇬🇧 English (Desktop PC & Android 15+)
- **Fixed Git Commit & Push Bugs ([git.rs](src-tauri/src/git.rs), [github.rs](src-tauri/src/github.rs), [GitPanel.tsx](src/components/GitPanel.tsx), [App.tsx](src/App.tsx)):**
  - Resolved repository top-level (`--show-toplevel`) and switched status parsing to `--porcelain=v1 -z -uall` so staged/unstaged/renamed/UTF-8 paths always stage and commit cleanly.
  - Fixed missing `user.email` / `safe.directory` in `github_push_repo` and `github_publish_workspace`, added auto-saving of dirty editor tabs before commit, auto-staging toggle, `Commit & Push` action, live Git polling, and Android container `git` fallback.
- **Completed Android Linux Container Subsystem ([linux.rs](src-tauri/src/linux.rs), [terminal.rs](src-tauri/src/terminal.rs), [LinuxSettingsTab.tsx](src/components/LinuxSettingsTab.tsx)):**
  - Added real interactive POSIX PTY (`/dev/ptmx`) inside PRoot with stateful `cd` fallback, Android 15 `aid_inet`/`_apt`/FD binds, kernel version spoofing (`-k 6.6.0-velox-arm64`), multi-mirror rootfs fallback, live network/tool diagnostics, 1-click dev stack installers, running background server tracker, and container filesystem create/delete actions.

## [0.8.1] - 2026-12-27

### 🇷🇺 Русский (Только ПК Windows/Linux)
- **Честный список моделей только для подключённых провайдеров ([AiPanel.tsx](src/components/AiPanel.tsx), [ai.rs](src-tauri/src/ai.rs), [antigravity.rs](src-tauri/src/antigravity.rs)):**
  - Если API-ключ не вставлен и аккаунт Antigravity не подключён (а Ollama не запущена), список моделей теперь пуст с подсказкой для настройки — убраны фиктивные модели по умолчанию.
  - Из списка моделей Antigravity убраны дубли с суффиксами уровней рассуждения вроде `Gemini Hydrogen (High)` и `(XHigh)`: в списке только базовые модели (`Gemini Hydrogen`, `Gemini Helium` и др.), а глубина размышлений выбирается отдельно в **Режиме рассуждения**.
  - Поиск `agy` CLI на Windows расширен дополнительными путями и `where.exe`, добавлены кнопка проверки статуса/обновления при фокусе окна и 180-секундный таймаут ожидания браузера.
- **Убран уровень рассуждения `Max` ([types.ts](src/types.ts), [AiPanel.tsx](src/components/AiPanel.tsx), [SettingsView.tsx](src/components/SettingsView.tsx)):**
  - Оставлены уровни `Выкл`, `Низкий (Low)`, `Средний (Med)`, `Высокий (High)`, `Ультра (XHigh)`.
- **Поиск ИИ-агента в интернете ([ai.rs](src-tauri/src/ai.rs), [AiPanel.tsx](src/components/AiPanel.tsx)):**
  - Добавлены нативные инструменты `web_search` и `web_fetch` с поддержкой встроенного прокси IDE — ИИ-агент и режим Автономии могут искать документацию, ответы и читать веб-страницы напрямую в интернете.
- **Большой выбор шрифтов и наборов иконок ([main.tsx](src/main.tsx), [icons.tsx](src/utils/icons.tsx), [SettingsView.tsx](src/components/SettingsView.tsx)):**
  - Встроено более 20 новых шрифтов для кода и интерфейса (`Cascadia Code`, `Geist Mono/Sans`, `Iosevka`, `Victor Mono`, `Martian Mono`, `Source Code Pro`, `Roboto Mono`, `Ubuntu Mono`, `Inconsolata`, `PT Mono`, `Space Mono`, `Manrope`, `Rubik` и др.) с оффлайн-бандлингом.
  - Добавлено 10 наборов иконок проводника (`Material Icons`, `VS Code Seti`, `Catppuccin Pastel`, `Neon Outline`, `Dev Pill Tags`, `Pixel / Retro`, `Vibrant Badges`, `Velox Color`, `Minimal Monochrome`, `No Icons`) с живым предпросмотром и распознаванием 50+ расширений и спец-папок.

### 🇬🇧 English (Desktop PC Only)
- **Connected-Only AI Model Picker & Clean Model Names ([AiPanel.tsx](src/components/AiPanel.tsx), [ai.rs](src-tauri/src/ai.rs), [antigravity.rs](src-tauri/src/antigravity.rs)):**
  - Models are now hidden whenever no API key is entered, Antigravity is not signed in, and Ollama is unreachable (instead of showing hardcoded fallback models).
  - Deduplicated Antigravity effort variants (`Gemini Hydrogen (High)` / `(XHigh)`) into clean base entries controlled separately by Reasoning Effort, and improved Windows `agy` discovery + browser login timeout handling.
- **Removed `Max` Reasoning Level ([types.ts](src/types.ts), [AiPanel.tsx](src/components/AiPanel.tsx), [SettingsView.tsx](src/components/SettingsView.tsx)):**
  - Kept `None`, `Low`, `Medium`, `High`, and `XHigh`.
- **AI Agent Internet Web Search ([ai.rs](src-tauri/src/ai.rs), [AiPanel.tsx](src/components/AiPanel.tsx)):**
  - Added built-in `web_search` and `web_fetch` agent tools routed through the IDE Proxy so Agent and Autonomy modes can search the web and read online documentation.
- **Expanded Bundled Fonts & Icon Themes ([main.tsx](src/main.tsx), [icons.tsx](src/utils/icons.tsx), [SettingsView.tsx](src/components/SettingsView.tsx)):**
  - Bundled 20+ coding and UI fonts offline via `@fontsource` and added 10 explorer icon themes with a live preview grid and 50+ file/folder icon rules.

## [0.8.0] - 2026-12-27

### 🇷🇺 Русский (Только ПК Windows/Linux)
- **Кнопка «Модели» с быстрым поиском вместо «Ошибки» ([AiPanel.tsx](src/components/AiPanel.tsx), [ai.rs](src-tauri/src/ai.rs)):**
  - В панели ИИ-агента убрана кнопка `+ Ошибки` и добавлена кнопка **«Модели»** со списком моделей провайдеров (Gemini Neon/Carbon/Hydrogen/Helium/Orchestrator, OpenAI, Claude, DeepSeek, Ollama) и строкой мгновенного поиска.
- **Авторизация в аккаунт Google Antigravity в Настройках и работа через Antigravity в IDE ([antigravity.rs](src-tauri/src/antigravity.rs), [SettingsView.tsx](src/components/SettingsView.tsx)):**
  - Через официальный документированный интерфейс `agy` CLI (`agy login`, `agy login --status`, `agy logout`, `agy models`, `agy -p --output-format stream-json`) добавлен вход в аккаунт Antigravity прямо из **Настройки → ИИ-агент** с поддержкой прокси IDE.
- **Контекст, лимиты аккаунта и выбор режима рассуждения ([AiPanel.tsx](src/components/AiPanel.tsx), [SettingsView.tsx](src/components/SettingsView.tsx)):**
  - Добавлена панель **Контекст и лимиты**: отображает заполнение контекстного окна активного чата (токены In/Out/Think) и квоты аккаунта Antigravity (5-часовой и недельный остаток + время сброса).
  - Добавлен переключатель **режима рассуждения** (`Выкл`, `Low`, `Medium`, `High`, `XHigh`, `Max`) прямо в чате и настройках.

### 🇬🇧 English (Desktop PC Only)
- **Searchable «Models» Picker Replacing «Problems» Button ([AiPanel.tsx](src/components/AiPanel.tsx), [ai.rs](src-tauri/src/ai.rs)):**
  - Replaced the `+ Problems` composer button with **Models**, featuring instant search across Antigravity, OpenAI, Anthropic, DeepSeek, and Ollama models plus live provider refresh.
- **Google Antigravity Account Sign-In & Agent Integration ([antigravity.rs](src-tauri/src/antigravity.rs), [SettingsView.tsx](src/components/SettingsView.tsx)):**
  - Integrated documented `agy` CLI auth (`login`, `logout`, `--status`), model discovery, and headless `stream-json` execution in Settings and AI Agent (with IDE proxy support).
- **Context Meter, Quotas & Reasoning Effort Selector ([AiPanel.tsx](src/components/AiPanel.tsx)):**
  - Added live chat context token meter and Antigravity 5-hour/weekly quota bars plus selectable reasoning effort (`None`, `Low`, `Medium`, `High`, `XHigh`, `Max`).

## [0.7.6] - 2026-12-27

### 🇷🇺 Русский (Только ПК Windows/Linux)
- **🎮 Интеграция с Discord Rich Presence ([discord_rpc.rs](src-tauri/src/discord_rpc.rs), [SettingsView.tsx](src/components/SettingsView.tsx), [StatusBar.tsx](src/components/StatusBar.tsx), [App.tsx](src/App.tsx)):**
  - Нативный Rust IPC-клиент для Discord (`\\.\pipe\discord-ipc-0..9` на Windows и Unix-сокеты на Linux) автоматически подключается при запущенном Discord и транслирует статус в профиль.
  - Отображает **Velox IDE + номер билда (`v0.7.6`)**, активный режим (`Standard`, `IDEA Java`, `PyCharm`, `Android Studio`), название **открытой папки workspace** и живой **таймер времени в IDE**.
  - Добавлена вкладка **Настройки → Discord RPC** и индикатор статуса в нижней панели для быстрого подключения и настройки отображаемых полей.

### 🇬🇧 English (Desktop PC Only)
- **🎮 Native Discord Rich Presence Integration ([discord_rpc.rs](src-tauri/src/discord_rpc.rs), [SettingsView.tsx](src/components/SettingsView.tsx), [StatusBar.tsx](src/components/StatusBar.tsx)):**
  - Native Rust Discord IPC worker (`discord-ipc-0..9` named pipe on Windows & Unix domain socket on Linux) automatically connects when Discord is open.
  - Displays **Velox IDE build version (`v0.7.6`)**, active IDE mode, **current workspace folder**, and **elapsed session timer**.
  - Added **Settings → Discord RPC** tab and a StatusBar connection indicator.

## [0.7.5] - 2026-12-27

### 🇷🇺 Русский (Только ПК Windows/Linux · Экспериментальные функции)
- **🧪 Запрещено случайное выделение текста на холсте и Runtime-карте ([styles.css](src/styles.css)):**
  - Карточки узлов и полотно (`.exp-canvas-viewport`, `.exp-canvas-node`, `.exp-runtime-node`) теперь не выделяют текст при кликах, двойном клике и перетаскивании.
- **🧪 Состояние остановки Runtime Map сохраняется после закрытия ([RuntimeMapModal.tsx](src/components/RuntimeMapModal.tsx)):**
  - Если остановить мониторинг кнопкой **«Стоп»**, при закрытии и повторном открытии окна коллектор больше не запускается автоматически сам — ждёт явного нажатия **«Старт»**.

### 🇬🇧 English (Desktop PC Only · Experimental Features)
- **🧪 Prevent Accidental Text Selection on Architecture & Runtime Canvases ([styles.css](src/styles.css)):**
  - Disabled accidental text selection (`user-select: none`) while dragging, clicking, or double-clicking graph nodes.
- **🧪 Persist Stopped State Across Modal Reopen ([RuntimeMapModal.tsx](src/components/RuntimeMapModal.tsx)):**
  - Stopping Live Runtime Map now persists across closing and reopening the modal instead of auto-restarting on open.

## [0.7.4] - 2026-12-27

### 🇷🇺 Русский (Только ПК Windows/Linux · Экспериментальные функции)
- **🧪 Исправлена остановка Live Runtime Map ([RuntimeMapModal.tsx](src/components/RuntimeMapModal.tsx), [experimental.rs](src-tauri/src/experimental.rs)):**
  - Кнопка **«Стоп»** теперь мгновенно останавливает и локальный HTTP-коллектор, и фоновый опрос процессов ПК (без перезапуска старым таймером и без гонки фоновых запросов), а при закрытии окна коллектор автоматически выключается.
  - Опрос процессов в `exp_runtime_poll` перенесён в асинхронный `spawn_blocking` с кэшированием на 3 секунды для моментального отклика интерфейса.

### 🇬🇧 English (Desktop PC Only · Experimental Features)
- **🧪 Fixed Live Runtime Map Stop Control ([RuntimeMapModal.tsx](src/components/RuntimeMapModal.tsx), [experimental.rs](src-tauri/src/experimental.rs)):**
  - Clicking **Stop** now immediately halts both the trace collector server and polling loop without stale in-flight polls overwriting stopped state, and cleanly shuts down on modal close.
  - Moved `exp_runtime_poll` OS process inspection into non-blocking `spawn_blocking` with a 3s cache for instant UI responsiveness.

## [0.7.3] - 2026-12-27

### 🇷🇺 Русский (Только ПК Windows/Linux · Экспериментальные функции)
- **🧪 Исправлен экспорт в Obsidian (`.canvas`) и стрелки на карте в IDE ([experimental.rs](src-tauri/src/experimental.rs), [ArchitectureCanvasModal.tsx](src/components/ArchitectureCanvasModal.tsx)):**
  - Крупные слои теперь аккуратно раскладываются в **многоколоночную сетку** (2–3 колонки внутри группы) с увеличенными отступами (`170px` между слоями) — карточки больше не сжимаются в узкую вертикальную полосу, а загромождающие подписи на рёбрах в `.canvas` убраны.
  - Реализована умная маршрутизация стрелок (`right→left`, `left→right`, `bottom→top`, `top→bottom`) в зависимости от реального положения узлов + авто-вписывание графа в экран (`Fit View`) при открытии — стрелки больше не уходят за край в пустоту.
- **Прокрутка и настройка кнопок левой панели (`ActivityBar`) ([ActivityBar.tsx](src/components/ActivityBar.tsx), [styles.css](src/styles.css), [App.tsx](src/App.tsx)):**
  - Добавлена плавная вертикальная прокрутка кнопок `ActivityBar` вверх/вниз при нехватке высоты окна (без сжатия и обрезания иконок).
  - По нажатию на кнопку **Настроить кнопки (`SlidersHorizontal`)** или по правому клику на панель открывается меню с галочками, где можно выбрать, какие кнопки скрыть, а какие оставить (сохраняется в `settings.json`).

### 🇬🇧 English (Desktop PC Only · Experimental Features)
- **🧪 Fixed Obsidian `.canvas` Layout & IDE Edge Routing ([experimental.rs](src-tauri/src/experimental.rs), [ArchitectureCanvasModal.tsx](src/components/ArchitectureCanvasModal.tsx)):**
  - Compact multi-column sub-grids per layer with wider group spacing and clean unlabeled `.canvas` connectors.
  - Direction-aware side attachment (`right→left`, `left→right`, `bottom→top`, `top→bottom`) and automatic `Fit View` framing on load so all nodes and arrows stay cleanly within bounds.
- **Scrollable & Customizable Activity Bar ([ActivityBar.tsx](src/components/ActivityBar.tsx), [styles.css](src/styles.css)):**
  - Enabled vertical scrolling when Activity Bar buttons overflow, plus an interactive toggle checklist (button & right-click menu) to show/hide individual sidebar buttons persistently.

## [0.7.2] - 2026-12-27

### 🇷🇺 Русский (Только ПК Windows/Linux · Экспериментальные функции)
- **🧪 Цифровая модель проекта & Холст архитектуры для Obsidian ([experimental.rs](src-tauri/src/experimental.rs), [ArchitectureCanvasModal.tsx](src/components/ArchitectureCanvasModal.tsx)):**
  - Автоматический сканер зависимостей, символов и слоёв (`Frontend`, `Services`, `Backend`, `Controllers`, `Styles`, `Config`) с интерактивным Canvas внутри IDE (масштаб, панорамирование, инспектор связей, переход к коду).
  - Экспорт готового **`.canvas`** файла напрямую для **Obsidian** (в выбранный Vault или `.velox/architecture.canvas`) и Markdown-отчёта.
- **🧪 Пресеты API в контекстном меню проводника ([ApiPresetsModal.tsx](src/components/ApiPresetsModal.tsx), [ContextMenu.tsx](src/components/ContextMenu.tsx)):**
  - По правому клику в пустом месте проводника (или на папке) добавлен пункт **«Пресеты API (Эксперимент)»**.
  - Готовые многофайловые шаблоны: **Google OAuth 2.0 авторизация**, **Страница входа/регистрации (HTML + CSS + JS)**, **TypeScript REST + JWT Auth**, **Python FastAPI Backend** и **Telegram Bot** — с предпросмотром и созданием в один клик.
- **🧪 Автоматическое переключение режимов IDE под проект ([experimental.rs](src-tauri/src/experimental.rs), [App.tsx](src/App.tsx)):**
  - При открытии папки в workspace IDE определяет стек (`Minecraft Plugin/Mod/Proxy / Maven / Gradle` → **IDEA Java**, `Python` → **PyCharm**, `AndroidManifest / Android Gradle` → **Android Studio**, `Web / Rust` → **Обычный**) и автоматически переключает режим.
- **🧪 Альтернативные варианты реализации скрипта или проекта ([AlternativesModal.tsx](src/components/AlternativesModal.tsx)):**
  - Генерация 3 разных вариантов реализации для текущего файла или архитектуры всего проекта (Clean/Simple, Async/Performance, Modular/Enterprise) как локально, так и через подключённый ИИ — с применением в редактор или сохранением в новый файл.
- **🧪 Живая цифровая модель работающего приложения / Runtime Twin ([RuntimeMapModal.tsx](src/components/RuntimeMapModal.tsx)):**
  - Встроенный локальный HTTP-коллектор трассировки (`127.0.0.1:<port>/velox-trace`) + сканер dev-процессов ПК: отображает активные модули, потоки данных, выполняющиеся запросы в реальном времени, задержки (bottlenecks / hotspots) и симуляцию нагрузки.
- **Настройки «Эксперименты (PC)» ([SettingsView.tsx](src/components/SettingsView.tsx)):**
  - Все новые инструменты отмечены бейджем **EXPERIMENTAL · PC ONLY**, доступны исключительно на ПК-версии и могут включаться/отключаться по отдельности.

### 🇬🇧 English (Desktop PC Only · Experimental Features)
- **🧪 Project Digital Model & Obsidian Canvas Export ([experimental.rs](src-tauri/src/experimental.rs), [ArchitectureCanvasModal.tsx](src/components/ArchitectureCanvasModal.tsx)):**
  - Scans workspace files, symbols, and import dependencies into an interactive pan/zoom architecture canvas inside Velox IDE, with one-click export to **Obsidian `.canvas`** and Markdown.
- **🧪 Explorer Context-Menu API Presets ([ApiPresetsModal.tsx](src/components/ApiPresetsModal.tsx), [ContextMenu.tsx](src/components/ContextMenu.tsx)):**
  - Right-clicking empty space in Explorer adds **API Presets (Experimental)** with multi-file generators for **Google OAuth 2.0**, **Modern HTML+CSS+JS Login/Register UI**, **TypeScript JWT REST**, **Python FastAPI**, and **Telegram Bot**.
- **🧪 Auto Workspace Mode Detection ([experimental.rs](src-tauri/src/experimental.rs), [App.tsx](src/App.tsx)):**
  - Automatically switches IDE mode when opening a project (`Minecraft/Java` → **IDEA**, `Python` → **PyCharm**, `Android` → **Android Studio**, `Web/Rust` → **Standard**).
- **🧪 Multiple Script & Architecture Alternatives ([AlternativesModal.tsx](src/components/AlternativesModal.tsx)):**
  - Generates and compares 3 implementation alternatives (Clean, Performance/Async, Modular) for the active file or entire workspace via AI or built-in patterns.
- **🧪 Live Application Digital Twin / Runtime Map ([RuntimeMapModal.tsx](src/components/RuntimeMapModal.tsx)):**
  - Embedded local HTTP trace collector + PC runtime process monitor showing live active modules, animated data flow, real-time requests, and latency hotspots.

## [0.7.1] - 2026-12-26

### 🇷🇺 Русский (ПК Windows/Linux и Android 15+)
- **Minecraft Мастер в режиме IDEA: Mod, Plugin и Proxy ([IdeaModals.tsx](src/components/IdeaModals.tsx), [java.rs](src-tauri/src/java.rs)):**
  - В мастере создания проекта добавлен выбор из 3 категорий: **Plugin** (`Paper`, `Purpur`, `Spigot`, `Folia`), **Proxy** (`Velocity`, `BungeeCord`) и **Mod** (`Fabric`, `NeoForge`, `Forge`).
  - Реализована генерация полноценных Gradle-проектов модов: `Fabric` (`fabric-loom`, `fabric.mod.json`, `ModInitializer`, опциональные команды и listener-ы), `NeoForge` (`net.neoforged.moddev`, `neoforge.mods.toml`, `@Mod`) и `Forge` (`net.minecraftforge.gradle`, `mods.toml`, `@Mod`), с настройкой `Mod ID`, версии Minecraft (`1.8.8` – `1.21.4`) и автоподбором Java 8/17/21.
- **Свой тёмный поиск и замена по файлу `Ctrl+F` / `Ctrl+H` ([CodeEditor.tsx](src/components/CodeEditor.tsx), [styles.css](src/styles.css)):**
  - Заменена стандартная серая панель поиска CodeMirror на собственный стилизованный виджет Velox IDE в правом верхнем углу редактора.
  - Поддерживает поиск (`Ctrl+F`) и замену (`Ctrl+H`), переключение регистра (`Aa`), целого слова (`\b`), RegExp (`.*`), живой счётчик совпадений (`1 / N`), кнопки «Далее»/«Назад» (`Enter` / `Shift+Enter` / `F3`), Replace / Replace All и закрытие по `Esc`.
- **Исправлен Git (коммит, индекс, Pull/Push, инициализация) ([git.rs](src-tauri/src/git.rs), [GitPanel.tsx](src/components/GitPanel.tsx), [App.tsx](src/App.tsx)):**
  - Исправлена ошибка, из-за которой коммит не работал или показывал `0` изменений: добавлены `-c safe.directory=*` и `-c core.quotepath=false` для Windows и кириллических путей, корректно парсятся переименования (`R `) и начальная ветка без коммитов.
  - Если ни один файл не добавлен в индекс вручную, кнопка **Коммит** остаётся активной и автоматически добавляет все изменения (`git add -A`) при коммите, а также подставляет временную подпись автора (`user.name`/`user.email`), если они не настроены в Git.
  - Добавлены кнопки **Git Init**, **Git Pull** и **Git Push** (с автоматическим `-u origin <branch>`), отображение реальных ошибок Git в панели, постоянная видимость кнопок `Stage`/`Discard` на мобильных и безбраузерное подтверждение сброса изменений.
- **Двуязычный Telegram Changelog ([build.yml](.github/workflows/build.yml)):**
  - Уведомления о релизах в Telegram-канале теперь публикуются сразу **на русском и английском языках** с удобным форматированием.

### 🇬🇧 English (Desktop PC & Mobile Android 15+)
- **IDEA Minecraft Wizard: Mod, Plugin & Proxy Categories ([IdeaModals.tsx](src/components/IdeaModals.tsx), [java.rs](src-tauri/src/java.rs)):**
  - Expanded Minecraft project creation into 3 categories across Desktop and Android: **Plugin** (`Paper`, `Purpur`, `Spigot`, `Folia`), **Proxy** (`Velocity`, `BungeeCord`), and **Mod** (`Fabric`, `NeoForge`, `Forge`).
  - Added full Gradle project generators for `Fabric` (`fabric-loom`, `fabric.mod.json`, `ModInitializer`), `NeoForge` (`ModDevGradle`, `neoforge.mods.toml`, `@Mod`), and `Forge` (`MinecraftForge Gradle`, `mods.toml`, `@Mod`) with `Mod ID` and auto-selected Java 8/17/21 toolchains.
- **Custom Dark `Ctrl+F` / `Ctrl+H` Find & Replace Widget ([CodeEditor.tsx](src/components/CodeEditor.tsx), [styles.css](src/styles.css)):**
  - Replaced CodeMirror's default light-grey search box with a custom glassmorphic Velox Find & Replace overlay supporting Case (`Aa`), Whole Word (`\b`), Regex (`.*`), live `X / Y` match counter, `Enter` / `Shift+Enter` / `F3` navigation, Replace & Replace All, and `Esc` to close.
- **Fixed Git Commit, Stage, Push/Pull & Init ([git.rs](src-tauri/src/git.rs), [GitPanel.tsx](src/components/GitPanel.tsx), [App.tsx](src/App.tsx)):**
  - Fixed Windows ownership and non-ASCII path issues (`-c safe.directory=*`, `-c core.quotepath=false`), unborn branch detection, and one-click auto-staging when committing with an empty index, plus fallback author identity when `user.name`/`user.email` is unset.
  - Added `git_init`, `git_pull`, `git_push` (with auto `-u origin <branch>`), visible Git error banners, touch-friendly row actions, and an inline Discard confirmation replacing `window.confirm`.
- **Bilingual RU + EN Telegram Changelogs ([build.yml](.github/workflows/build.yml)):**
  - Updated GitHub Actions Telegram notifications to format and post full Russian and English release changelogs together.

## [0.7.0] - 2026-12-26

### Added (Desktop / PC & Mobile / Android 15+)
- **VS Code-Style Extensions System & Sandbox Runtime ([extensions.rs](src-tauri/src/extensions.rs), [extensionRuntime.ts](src/utils/extensionRuntime.ts), [extensionCatalog.ts](src/utils/extensionCatalog.ts), [ExtensionsPanel.tsx](src/components/ExtensionsPanel.tsx), [ActivityBar.tsx](src/components/ActivityBar.tsx), [StatusBar.tsx](src/components/StatusBar.tsx)):**
  - Added full Extension management (`ext_list`, `ext_install_bundle`, `ext_create_template`, `ext_import_package`, `ext_set_enabled`, `ext_uninstall`) stored cleanly on both PC and Android (`<app_data_dir>/extensions/<id>/`), with `.vsix` / `.zip` / `.vxext` package import, enable/disable toggles, uninstall, live source editing with auto-reload on save, and a one-click **"Create Extension"** wizard.
  - Added a sandboxed async JS runtime providing `velox.commands`, `velox.window` (notifications & clickable StatusBar widgets), `velox.editor`, `velox.workspace`, `velox.events` (`onDidSaveDocument`, `onDidChangeActiveEditor`), and `velox.themes.registerCss`, integrated into Search Everywhere (`Shift+Shift`) and StatusBar.
  - Preloaded the built-in catalog with 4 ready-to-install extensions: **Word & Line Counter**, **TODO & FIXME Highlighter**, **Developer Toolkit (UUID & JSON)**, and **Cyber Neon Accent Pack**.
- **Complete Guide to Building Extensions ([GuidesView.tsx](src/components/GuidesView.tsx)):**
  - Added a comprehensive **`Создание расширений (SDK)`** tutorial tab inside **Guides (`F1`)** covering `manifest.json` structure, full `velox.*` API reference, event hooks, CSS theming, live hot-reload workflow, `.vsix/.zip` packaging, and Knowledge Base usage.
- **AI Agent Knowledge Base («База знаний») ([knowledge.rs](src-tauri/src/knowledge.rs), [KnowledgeModal.tsx](src/components/KnowledgeModal.tsx), [AiPanel.tsx](src/components/AiPanel.tsx)):**
  - Added persistent Global (`<app_data_dir>/knowledge-base/entries.json`) + per-Workspace (`.velox/knowledge.json`) Knowledge Base storage and UI (`БЗ (N)` button in AI Panel) on both PC and Android, supporting Markdown notes, categories, tags, active toggles, active-file quick capture, and `.md`/`.txt`/code file import.
  - Integrated automatic keyword/tag relevance injection into AI prompts (`[USER KNOWLEDGE BASE CONTEXT]`) plus dedicated AI Agent tools (`kb_search`, `kb_save`) across Agent, Autonomy, and Chat modes.

## [0.6.9] - 2026-12-26

### Added (IDEA Mode · Desktop / PC)
- **Minecraft Plugin Project Wizard in IDEA Mode ([IdeaModals.tsx](src/components/IdeaModals.tsx), [java.rs](src-tauri/src/java.rs), [tauri.ts](src/api/tauri.ts), [App.tsx](src/App.tsx)):**
  - Added a **Minecraft Плагин / Minecraft Plugin** template to IDEA's New Java Project wizard alongside Maven, Gradle, and Pure Java.
  - Supports choosing **Server Core** (`Paper`, `Spigot`, `Purpur`, `Folia`, `Velocity`, `BungeeCord`), **Minecraft Version** (`1.8.8` – `1.21.4`, with automatic Java 8/17/21 target and Paper/Spigot/Folia/Velocity repository + API artifact mapping), and **Build System** (`Maven` `pom.xml` or `Gradle` `build.gradle`).
  - Allows customizing main class name, GroupId/package, author, description, and toggles for generating a starter Command (`/plugin`), `PlayerJoinEvent` Listener, `config.yml`, and `plugin.yml` / `bungee.yml` / Velocity `@Plugin`.

## [0.6.8] - 2026-12-26

### Added (Desktop / PC)
- **IDE Zoom Shortcuts (`Ctrl +` / `Ctrl -` / `Ctrl 0`) ([lib.rs](src-tauri/src/lib.rs), [tauri.ts](src/api/tauri.ts), [App.tsx](src/App.tsx)):**
  - Added native Tauri WebView zoom control (`webview_set_zoom`, 50%–250% range, persisted in `localStorage`) triggered on `Ctrl+Plus`/`Ctrl+=`, `Ctrl+Minus`, and `Ctrl+0` on any keyboard layout (RU/EN).
- **Custom Velox IDE Right-Click Context Menu ([ContextMenu.tsx](src/components/ContextMenu.tsx), [FileTree.tsx](src/components/FileTree.tsx), [App.tsx](src/App.tsx)):**
  - Replaced the default WebView browser context menu (`Back / Reload / Save As / Print`) with a dark native IDE context menu tailored to context and active IDE mode (`New File`, `New Folder`, IDEA `New Java Class` / PyCharm `New Python File` / Android `New Component`, `Generate`, `Decompile .jar`, `Preview`, `Rename`, `Move`, `Delete`, `Copy Path`, `Cut/Copy/Paste`, `Terminal`, `Zoom`, `Settings`).
- **Open External Files via Drag-and-Drop Without Moving Into Workspace ([App.tsx](src/App.tsx), [styles.css](src/styles.css)):**
  - Added Tauri window `onDragDropEvent` handling on PC so dragging files from Windows Explorer onto Velox IDE opens them directly as editor tabs at their original disk path without copying or moving them into the workspace.
- **Markdown (`.md` / `.markdown`) Live Preview & Split View ([MarkdownPreview.tsx](src/components/MarkdownPreview.tsx), [App.tsx](src/App.tsx), [styles.css](src/styles.css)):**
  - Added **`Code | Split | Preview`** tabs and themed Markdown renderer (headings, tables, fenced code blocks, task lists, blockquotes & Obsidian callouts, inline styles, and safe links) for `.md` and `.markdown` files.

### Improved (Desktop / PC UI)
- **Cleaned Up Mode Toolbars ([IdeaToolbar.tsx](src/components/IdeaToolbar.tsx), [PyCharmToolbar.tsx](src/components/PyCharmToolbar.tsx), [AndroidStudioToolbar.tsx](src/components/AndroidStudioToolbar.tsx)):**
  - Removed the duplicate mode-switcher pills (`Обычный | IDEA Java | PyCharm | Android Studio`) from the top toolbars, keeping only the unified mode selector pill in the bottom StatusBar.
  - Grouped right-side refactor, formatting, AI, and settings actions into a single **`Инструменты ▾` (`Tools`)** dropdown button so top toolbar buttons never clip off-screen.
- **Fixed Generate Modals Item Spacing ([styles.css](src/styles.css)):**
  - Added missing flex-column spacing and padding styles for `.idea-gen-list`, `.idea-gen-item`, `.idea-gen-card`, and tightened `.quick-open-item` so titles and descriptions in `PyCharm Generate` and `Android Generate` modals no longer stick together.

## [0.6.7] - 2026-12-25

### Fixed (Mobile / Android 15+)
- **Single Action Dropdown in Mobile Explorer ([FileTree.tsx](src/components/FileTree.tsx), [styles.css](src/styles.css), [App.tsx](src/App.tsx)):**
  - Replaced the 4 header icon buttons (`Choose Folder`, `Create File`, `Create Folder`, `Refresh List`) on phones (`isMobile`) with a single `⋮` menu button that opens a dropdown list containing all 4 actions cleanly.
- **File & Folder Creation Saving on Android ([FileTree.tsx](src/components/FileTree.tsx), [styles.css](src/styles.css)):**
  - Fixed a mobile bug where tapping Confirm after typing a filename could fail on Android WebView IME composition/viewport resize while Cancel (`✕`) worked; added a dedicated top-aligned Mobile modal dialog reading directly from input DOM ref (`Save` / `Cancel`) so creating files, folders, and renaming works reliably above the soft keyboard.
- **Files Moved via System File Manager ("Проводник") Visible & Auto-Refreshed in Workspace ([build.yml](.github/workflows/build.yml), [FileTree.tsx](src/components/FileTree.tsx), [MobileToolbar.tsx](src/components/MobileToolbar.tsx), [App.tsx](src/App.tsx)):**
  - Added Android `MANAGE_EXTERNAL_STORAGE` / legacy external storage permissions and `hasAllFilesAccess()` / `requestAllFilesAccess()` bridge (with a one-tap grant banner inside `MobileProjectsModal`) so files copied or moved from Android File Manager into workspace folders are visible to `fs::read_dir`.
  - Added automatic workspace tree refresh on `velox-app-resumed`, `focus`, `visibilitychange`, drawer open, and folder re-expansion (`TreeNode.toggle()`), ensuring newly added/moved files appear immediately.

## [0.6.6] - 2026-12-25

### Added
- **AI Agent "Autonomy" Mode ("Автономия") ([AiPanel.tsx](src/components/AiPanel.tsx), [i18n.ts](src/utils/i18n.ts), [styles.css](src/styles.css)):**
  - Added a dedicated **Autonomy** (`Автономия`) mode next to **Agent** (`Агент`) and **Ask** (`Чат`) with an automatic end-to-end self-verify, test, and error-fix loop (up to 120 turns per run, auto-execution without blocking command prompts, and up to 5 automatic `[AUTONOMY SELF-CHECK]` verification rounds whenever code is edited before running passing tests/builds).
  - Displays a live step/edits/checks status banner while running and marks verified responses with an `Autonomously Verified` (`Проверено автономно`) badge.

### Fixed
- **Mobile GitHub Repository Cards Vertically Stretched & Horizontal Overflow ([styles.css](src/styles.css)):**
  - Reset `.github-repo-info` flex basis inside `@media (max-width: 820px)` (`flex: 0 0 auto; width: 100%;`) so changing `.github-repo-card` to `flex-direction: column` no longer stretches each repository card with ~200px of empty vertical space above action buttons, and clamped long descriptions (`-webkit-line-clamp: 2`) to eliminate horizontal overflow in Settings.
- **Mobile Code Editor Text Overlapping Line Numbers (`Screenshot` fix) ([styles.css](src/styles.css)):**
  - Made `.codemirror-host .cm-gutters` and `.cm-activeLineGutter` sticky and opaque under `.ide-shell.is-mobile` (`z-index: 6`, `background: var(--bg-panel)`) and scoped horizontal scrolling strictly inside `.cm-scroller` (`overscroll-behavior-x: contain`) so long lines / wallpaper themes never bleed text underneath line numbers on Android.

## [0.6.5] - 2026-12-25

### Added
- **Full `.jar` Decompilation into Workspace (PC-Only) ([java.rs](src-tauri/src/java.rs), [JarDecompileModal.tsx](src/components/JarDecompileModal.tsx), [FileTree.tsx](src/components/FileTree.tsx), [MavenGradlePanel.tsx](src/components/MavenGradlePanel.tsx), [AiPanel.tsx](src/components/AiPanel.tsx)):**
  - Added full Java bytecode decompilation (`java_decompile_jar`, strictly gated on Desktop/PC via `java_decompile_supported`) supporting both **Vineflower 1.12.0** (JDK 17+) and **CFR 0.152** (JDK 8+) with automatic decompiler selection, on-demand proxy-aware download into `<app_data_dir>/tools/`, and live `jar-decompile-progress` updates.
  - Safely extracts all non-`.class` resources (`plugin.yml`, `.json`, configs, `META-INF`, assets) via pure-Rust `zip` with ZipSlip protection alongside all decompiled `.java` sources straight into a chosen workspace folder (`<jar_name>-sources` by default) and automatically refreshes the Explorer tree.
  - Accessible directly by clicking any `.jar` file (or its archive action icon) in Explorer, via the Decompile `.jar` button in the Maven/Gradle panel, or via the PC-only `decompile_jar` AI Agent tool.
- **Telegram Channel Full Release Changelog Notifications ([build.yml](.github/workflows/build.yml)):**
  - Added a dedicated `notify_telegram` job after Desktop (`desktop-v*`) and Android (`mobile-v*`) release builds that parses the full matching version section from `CHANGELOG.md`, converts formatting to Telegram HTML, chunks messages cleanly without truncating long changelogs, and posts directly to the configured channel using `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID` GitHub Actions secrets.

## [0.6.4] - 2026-12-25

### Fixed
- **File Creation, Renaming & Deletion on Phones and PC (`FileTree`) ([FileTree.tsx](src/components/FileTree.tsx), [styles.css](src/styles.css)):**
  - Replaced browser `window.prompt()` and `window.confirm()` dialogs (which showed the native white `"Сообщение с tauri.localhost:"` popup on PC and silently failed on Android WebView) with built-in dark inline input rows inside the Explorer tree (`Enter`/`✓` & `Escape`/`✕`) and a themed delete confirmation modal.

### Added
- **Unified Shared Collaboration Workspace for Desktop & Mobile ([collab.rs](src-tauri/src/collab.rs), [FileTree.tsx](src/components/FileTree.tsx), [CollabPanel.tsx](src/components/CollabPanel.tsx), [App.tsx](src/App.tsx)):**
  - Synchronized full project structure (`allowedFiles` + `allowedDirs`, including empty folders) to all connected Collaboration guests on PC and Android phones so the Explorer automatically displays the host's shared workspace without needing a matching local folder.
  - Added real-time shared workspace operations for guests and hosts (`collab_create_file`, `collab_create_dir`, `collab_rename_entry`, `collab_move_entry`, `collab_delete_entry`, `collab_refresh_workspace`) with `collab-fs-event` tab syncing and Quick Open (`Ctrl+P`) support over the shared workspace.

## [0.6.3] - 2026-12-25

### Fixed
- **PRoot Command Execution on Android (`proot error: unknown option '--'`) ([linux.rs](src-tauri/src/linux.rs)):**
  - Removed the invalid `--` separator before the guest shell path (`termux/proot` passes `/bin/bash -c ...` directly after PRoot flags), updated `--link2symlink --sysvipc`, and added `/dev/shm` bind mounting so `apt-get`, builds, and servers run inside Debian/Ubuntu containers without CLI errors.
- **GitHub Repository List Cards Squashed Vertically on Desktop & Mobile ([styles.css](src/styles.css)):**
  - Added `flex-shrink: 0` to `.github-repo-card` and `.lsp-server-card` so scrollable flex lists never vertically compress cards or clip repo titles and action buttons (`Clone` / `Open` / `Delete`) on either Windows/Linux or Android.

### Added
- **1-Tap Linux Container Terminal Button on Phones ([MobileToolbar.tsx](src/components/MobileToolbar.tsx), [LinuxSettingsTab.tsx](src/components/LinuxSettingsTab.tsx), [App.tsx](src/App.tsx)):**
  - Added a dedicated **`Linux`** terminal button right in the phone header (`MobileHeader`) and **"Терминал Linux" / "В интерактивный терминал"** buttons in **Settings → Linux** to open/focus an interactive Debian/Ubuntu shell tab in one tap.

## [0.6.2] - 2026-12-24

### Fixed
- **Mobile Settings Responsive Layout (`LSP`, `GitHub`, `Linux`, `Velox Web`) ([styles.css](src/styles.css)):**
  - Fixed `.lsp-server-fields` and `.setting-text-input` horizontal overflow inside LSP cards on narrow phone screens by resetting `min-width: 0`, forcing `minmax(0, 1fr)` / single-column stacking below `820px`, and bounding inputs with `box-sizing: border-box`.
  - Fixed `.github-repo-card` title overlap with action buttons (`Clone` / `Open` / `Delete`) by enabling `overflow-wrap: anywhere`, `overflow: hidden` on `.github-repo-info`, and clean vertical stacking of card info + action bar on mobile screens.
  - Styled `.setting-select` consistently with `.select-input` and made `.settings-topbar`, `.settings-search-box`, `.setting-stack`, and `.github-repos-toolbar` wrap cleanly without horizontal clipping on phones.

## [0.6.1] - 2026-12-24

### Fixed
- **Persistent AI Agent Execution (Zero Unmount & Background Continuation) ([App.tsx](src/App.tsx), [AiPanel.tsx](src/components/AiPanel.tsx), [ai.rs](src-tauri/src/ai.rs)):**
  - Kept `<AiPanel>`, the desktop sidebar container, and the mobile navigation drawer persistently mounted (hidden cleanly via CSS instead of conditionally unmounting), so closing chat, hiding the drawer, or switching Explorer/Git/Terminal/Settings views never stops or aborts an active AI Agent run.
  - Added a live pulsing indicator on the Activity Bar and Mobile Header when the AI Agent is working in the background.
  - Raised the agent tool loop cap from 10 to 40 turns, added automatic token-limit continuation (`finish_reason` / `max_tokens`), increased stream request timeout to 900s, added trailing-line/non-SSE JSON gateway fallback + automatic retry on transient stream drops, and added a one-click **"Продолжить задачу"** button when the 40-turn cap is reached.

### Added
- **Mobile-Exclusive Linux Container Subsystem (`Debian 12` & `Ubuntu 24.04`) ([linux.rs](src-tauri/src/linux.rs), [LinuxSettingsTab.tsx](src/components/LinuxSettingsTab.tsx), [.github/workflows/build.yml](.github/workflows/build.yml)):**
  - Built a mobile-exclusive (`cfg!(target_os = "android")`) Linux container subsystem supporting one-click installation of **Ubuntu 24.04 LTS ARM64** or **Debian 12 Bookworm ARM64** rootfs tarballs, with pure-Rust `.tar.gz`/`.tar.xz` extraction and NDK-compiled static `libproot.so` + `libproot-loader.so` (`android:extractNativeLibs="true"`).
  - Added the **Linux (Debian / Ubuntu)** settings tab exclusive to phones: distro switcher/installer with live progress, DNS resolver presets (`1.1.1.1`, `8.8.8.8`, `9.9.9.9`, custom), Android VPN compatibility modes (`system_tun`, `dns_bypass`, `split_route`, custom MTU & `PROOT_NO_SECCOMP`), container HTTP/SOCKS proxy (plus auto-sync with Velox IDE Proxy & APT proxy config), `root` password configuration (`chpasswd`), workspace/sdcard mounts, built-in container filesystem browser, and foreground/background hosting server runner.
  - Integrated Linux container shell into Android Terminal (`+ Linux` tab & `linux` / `exit` commands) and added `linux_status`, `linux_exec`, `linux_stop_server`, and `linux_list_files` tools for the AI Agent.
- **Mobile Workspace Folder Switcher & File/Folder Moving ([fs_ops.rs](src-tauri/src/fs_ops.rs), [FileTree.tsx](src/components/FileTree.tsx), [MobileToolbar.tsx](src/components/MobileToolbar.tsx), [AiPanel.tsx](src/components/AiPanel.tsx)):**
  - Upgraded the phone workspace picker with full directory navigation (`..`, `Projects`, `/sdcard`, current path), custom path entry, subfolder selection, and new folder creation, plus a direct Explorer header button to switch workspace folders at any time.
  - Added `move_entry` (with recursive cross-device fallback) and a touch-friendly **Move to Folder** modal in `FileTree` (syncing open editor tabs automatically), **"Set as Workspace Folder"** action on directories, and the `move_file` AI Agent tool.

## [0.6.0] - 2026-12-24

### Added
- **Velox Web — Mobile-Exclusive Browser IDE (`code-server` on Android) (`src-tauri/src/web_server.rs`, `src/api/bridge.ts`, `src/components/VeloxWebSettingsTab.tsx`):**
  - Added an embedded HTTP + WebSocket server running natively on Android 15+ (`web_server_start`, `web_server_stop`, `web_server_status`), serving the complete Velox IDE SPA directly from the phone over `http://127.0.0.1:8484` or Wi-Fi LAN (`0.0.0.0:8484`) with password/token authentication (`/api/velox/auth`, `Cookie`, `Bearer`).
  - Added multiplexed RPC (`POST /api/velox/rpc`) and live event streaming (`ws:///api/velox/ws`) in [bridge.ts](src/api/bridge.ts) so browser clients have full access to files, CodeMirror editor, AI Agent, GitHub repos, terminal shell, Settings, and Collaboration.
  - Made the **Velox Web** settings tab exclusive to Android phone builds (`web_server_is_supported()`), with Start/Stop controls, port & Wi-Fi toggle, password generator, auto-start toggle, active client count, and 1-tap **"Открыть в браузере"**.
- **Separate Desktop vs Mobile Build Branches & Independent Updater Channels (`.github/workflows/build.yml`, `src-tauri/src/updater.rs`):**
  - Split CI builds cleanly across `desktop` (`desktop-v*` tags -> Windows + Linux) and `mobile` (`mobile-v*` tags -> Android 15 APK).
  - Updated GitHub release polling (`updater_check_github`) to select the latest compatible release per platform channel (`desktop` vs `mobile`) so PC updates and Phone updates can be shipped completely independently.

## [0.5.5] - 2026-12-24

### Added
- **Android 1-Click GitHub Sign-In & Full Mobile Repo Sync (`.github/workflows/build.yml`, `src-tauri/src/github.rs`, `src/components/GithubSettingsTab.tsx`, `src/components/AiPanel.tsx`):**
  - Added an in-app Android full-screen GitHub sign-in WebView dialog (`VeloxAndroidUpdater.startGithubAuth` + `GithubTokenBridge`) with persistent `CookieManager` cookies and automatic DOM/MutationObserver token capture — tapping **"Войти в GitHub в 1 клик"** on Android opens GitHub in-app and logs the user in automatically without copying or pasting tokens.
  - Added pure-Rust GitHub API repository clone, pull, commit/push, and publish fallback (`download_repo_via_api`, `.velox-github-meta.json` FNV-1a file hashes) when native `git` CLI is not available on Android 15+.
  - Configured Android repo cloning to save directly into Android's writable `MobileProjectsRoot` in Settings and AI Agent (`github_clone_repo`).

## [0.5.4] - 2026-12-24

### Added
- **AI Agent IDE Mode Switching (`src/components/AiPanel.tsx`, `src/App.tsx`):**
  - Added built-in `set_ide_mode` tool (`standard` | `idea` | `pycharm` | `android`) and active mode awareness in the AI system prompt so the user can ask the AI Agent to switch between Standard VS Code Mode, IntelliJ IDEA Java Mode, PyCharm Python Mode, and Android Studio Mode at any time.
- **1-Click Automatic GitHub Sign-In & Browser OAuth Device Flow (`src-tauri/src/github.rs`, `src/components/GithubSettingsTab.tsx`):**
  - Added `github_auto_connect` (1-click sign-in via system GitHub CLI / Git Credential Manager browser OAuth, automatically pulling `@username`, avatar, display name, and repositories via GitHub API, plus silent auto-login on opening Settings unless manually signed out).
  - Added full **GitHub OAuth Device Flow** (`github_device_start` + `github_device_poll`) so users can authorize in the browser and automatically connect without manually copying tokens.

## [0.5.3] - 2026-12-24

### Added
- **GitHub Account & Repository Manager Tab in Settings (`src-tauri/src/github.rs`, `src/components/GithubSettingsTab.tsx`, `src/components/SettingsView.tsx`):**
  - Added a dedicated **GitHub** category in IDE Settings (`Ctrl+,`) supporting sign-in via Personal Access Token (with a 1-click GitHub token creation link) or importing an active **GitHub CLI (`gh auth token`)** session.
  - Persistent credential storage (`~/.velox-ide/github_auth.json` / Android app data dir) with IDE Proxy integration (`ProxyScope::Updater`) and authenticated Git CLI execution via ephemeral `http.extraheader` (no raw token written to `.git/config`).
  - Full repository management UI: browse/filter account repositories, create public/private repositories, **Clone** repositories locally (and open in workspace), **Delete** repositories, **Commit & Push / Pull** the active workspace, and **Publish Current Workspace** directly to a new GitHub repository.
- **GitHub & Git AI Agent Tools (`src/components/AiPanel.tsx`, `src/api/tauri.ts`):**
  - Connected **Velox AI Agent** directly to the signed-in GitHub account (`github_list_repos`, `github_clone_repo`, `github_create_repo`, `github_git_status`, `github_pull`, `github_commit_and_push`, `github_publish_workspace`, `github_create_issue`, `github_create_pull_request`, `github_read_remote_file`, `github_write_remote_file`) so the AI can clone, inspect, edit, commit, push, and manage GitHub repositories on the user's behalf.

## [0.5.2] - 2026-12-24

### Added
- **Full Android Studio Mode (`src-tauri/src/android.rs`, `src/components/AndroidStudioToolbar.tsx`, `src/components/AndroidDevicePanel.tsx`, `src/components/AndroidLayoutPreview.tsx`, `src/components/AndroidModals.tsx`):**
  - Added 4th IDE mode (**Android Studio**) selectable from the top mode switcher, StatusBar menu, Settings (**Custom ANDROID_HOME / SDK**), and mobile header chip (`AS`).
  - **Android SDK, Gradle, ADB & AVD Manager:** Auto-detects `ANDROID_HOME` / `ANDROID_SDK_ROOT`, `adb`, `emulator`, `./gradlew`, parses `build.gradle(.kts)` (`applicationId`, `namespace`, `compileSdk`, `minSdk`, `targetSdk`, dependencies) and `AndroidManifest.xml` components (`Activity`, `Service`, `Receiver`, permissions).
  - **Device & Emulator Controls:** Lists USB/Wi-Fi ADB devices and AVD emulators in the toolbar selector & sidebar (`Boot AVD`, `adb connect` Wi-Fi debugging, `adb reverse`, `adb install -r` APK, one-click ADB Screenshot capture into project, Run `installDebug` + auto-launch `MainActivity` via `am start`, `assembleDebug`, `assembleRelease`, `testDebugUnitTest`, `connectedDebugAndroidTest`, `lintDebug`, `clean`, and `Gradle Sync`).
  - **Live Logcat Console (`src/components/TerminalPanel.tsx`):** Real-time `adb logcat -v time` streaming with `V/D/I/W/E` level filter pills, tag/message search, Start/Stop/Clear controls, and clickable Kotlin/Java stacktrace jump links.
  - **XML Layout & Jetpack Compose Split/Design Preview (`src/components/AndroidLayoutPreview.tsx`, `src/utils/androidEngine.ts`):** Added **Code | Split | Design** toggle in the tab bar for `res/layout/*.xml` and `@Composable`/`@Preview` `.kt` files with Phone/Tablet frames, Material Light/Dark theme switch, and **Blueprint wireframe** view.
  - **Kotlin / Compose Tooling & Wizards (`src/utils/completions.ts`, `src/utils/language.ts`, `src/components/AndroidModals.tsx`):** Added Kotlin (`.kt`/`.kts`) language support, Jetpack Compose & Android XML completions, Android Lint / Compose / StrictMode static inspections, `Alt+Insert` component/project wizards (Jetpack Compose Material 3, Bottom Nav Tabs, Kotlin Views + XML, Java Views + XML), Kotlin import optimizer (`Ctrl+Alt+O`), and formatter (`Ctrl+Alt+L`).

## [0.5.1] - 2026-12-23

### Added
- **Live Collaborator Editor Carets & Selection (`src/components/CodeEditor.tsx`, `src/styles.css`):**
  - Renders colored per-user carets with floating name badges (`.cm-remote-caret`, `.cm-remote-caret-label`) and live text selection highlights directly inside CodeMirror 6 at each teammate's `line`/`col`.
- **Cross-Platform Screen Cursors, Mouse Clicks & Mobile Phone Taps (`src/components/CollabPointerOverlay.tsx`, `src/App.tsx`, `src-tauri/src/collab.rs`):**
  - Real-time normalized `(x, y)` pointer overlay showing PC mouse cursor movement and clicks on phones/PCs, plus phone touch taps (`Тап · Имя` / `Tap · Name` ripples) and finger drags visible to everyone in the collaboration session.
  - Added a toggle in [CollabPanel.tsx](src/components/CollabPanel.tsx) to show or hide live pointers/taps and a live `RECONNECT...` status badge.

### Fixed
- **Zero Text & Cursor Jitter While Typing or Backspacing in Collaboration (`src/components/CodeEditor.tsx`, `src/App.tsx`):**
  - Replaced full-document replacement in CodeMirror with minimal prefix/suffix diffing, `view.state.selection.map(changeSet, 1)` cursor preservation, and `isApplyingExternalRef` echo suppression.
  - Added debounced coalesced document syncing (`75ms`), monotonic per-file `rev` versioning, and active keystroke burst protection so rapid typing and backspacing never jump or overwrite characters.
- **Upgraded WebSocket Transport (`src-tauri/src/collab.rs`):**
  - Enabled `TCP_NODELAY` (`set_nodelay(true)`) for Host and Guest sockets, tuned `WebSocketConfig` buffers, added 10-second `Ping`/`Pong` heartbeats, and added automatic Guest reconnection with backoff (`reconnecting: true`).

## [0.5.0] - 2026-12-23

### Added
- **Live `.html` / `.htm` Preview (`src/components/HtmlPreview.tsx`, `src/App.tsx`, `src/styles.css`):**
  - Added instant **Code | Split | Preview** mode switcher in the editor tab bar for `.html` / `.htm` / `.svg` files.
  - Auto-inlines relative local `.css` stylesheets and `.js` scripts from the workspace, provides Desktop (`100%`), Tablet (`768px`), and Mobile (`375px`) responsive viewports, captures live `console.log` / runtime errors in a preview console drawer, and opens snapshots in the Built-in Browser.
- **Built-in IDE Browser (`src/components/BuiltInBrowser.tsx`, `src-tauri/src/collab.rs`, `src/components/ActivityBar.tsx`, `src/components/StatusBar.tsx`):**
  - Added full **Built-in Browser** tab (`kind: "browser"`) with URL bar, Back/Forward/Reload history, quick localhost/docs bookmarks, responsive viewports, **Live Frame** (`<iframe>`), **IDE Fetch** (`browser_fetch_preview` via Rust + IDE Proxy bypassing `X-Frame-Options`), and external launch button.
- **Real-Time Team Collaboration with File ACL & Tagged Chat (`src-tauri/src/collab.rs`, `src/components/CollabPanel.tsx`, `src/styles.css`):**
  - Built-in WebSocket **Host & Join** server (`collab_host_start`, `collab_join`, `collab_send_doc_update`, `collab_host_update_acl`, `collab_send_chat`, `collab_request_file`) for working together with friends or teammates in any IDE mode.
  - **Granular File Access Control (ACL):** Host can share the **Entire Project** or **Only Selected Files / Folders**, set per-member **Editor / Viewer (Read-only)** roles, and assign custom per-person file access lists synced in real time.
  - **Interactive Team Chat:** Supports `@person` mentions (with toast notifications) and `#file` tagging with autocomplete popup and quick buttons — clicking any tagged `#file` chip in chat opens that file immediately in the editor (locally for Host or remotely synced for Guests).

## [0.4.11] - 2026-12-23

### Fixed
- **Persistent Android APK Release Signing (`.github/workflows/build.yml`):**
  - Switched Android CI signing from per-run ephemeral keystores (which caused Android's *"App not installed as package conflicts with an existing package"* error on updates) to a persistent 2048-bit RSA release certificate stored in GitHub Actions Secrets (`ANDROID_SIGNING_KEY_PK8_B64`, `ANDROID_SIGNING_CERT_PEM_B64`) with `apksigner verify --print-certs`.
  - Cleared `updateProgress` state cleanly once `updaterApi.downloadAndInstall` hands off to Android's installer ([App.tsx](src/App.tsx)).

## [0.4.10] - 2026-12-23

### Added
- **Animated Rotating AI Status & Collapsible Reasoning (`src-tauri/src/ai.rs`, `src/components/AiPanel.tsx`, `src/styles.css`):**
  - Replaced static `"..."` while the AI is responding with animated rotating status phrases (`Думает…`, `Печатает…`, `Мурлычет…`, `Гавкает…`, `Приседает…`, `Чешет за ухом…`, `Шуршит нейронами…`, `Варит кофе…`, etc.) switching smoothly every **5 seconds** with `veloxStatusSwap` animation and bouncing typing dots.
  - Added full streaming capture & UI accordion (**Ход мыслей / Thought Process**) for model reasoning tokens (`delta.reasoning_content`, `delta.reasoning`, Anthropic `thinking_delta`, and inline `<think>...</think>` blocks) plus collapsible tool call cards so users can expand or collapse how the AI thinks at any time.

## [0.4.9] - 2026-12-23

### Added
- **IDE-Only Proxy Settings Tab (`src-tauri/src/proxy.rs`, `src/components/SettingsView.tsx`, `src/components/StatusBar.tsx`):**
  - Added dedicated **Proxy (IDE Only)** tab in Settings so AI Agent, Ghost Text autocomplete, HTTP MCP servers, and GitHub Auto-Updater work reliably inside Velox IDE in any mode (`Standard`, `IDEA Java`, `PyCharm`) without modifying system OS proxy settings.
  - Supports **SOCKS5H** (remote DNS over proxy — recommended for RF/blocked endpoints), **SOCKS5**, **HTTP**, and **HTTPS** with optional username/password authentication and `socks` support in `reqwest`.
  - Includes quick presets (`v2rayN / Nekoray :10808`, `Clash / Mihomo :7890`, `SOCKS5H :1080`, `HTTP :3128`), smart full-URI parser (`socks5h://user:pass@host:port`), localhost/Ollama bypass (`bypassLocal`), subsystem scope toggles, Status Bar `Proxy` indicator, and live **Test Connection** tool (`OpenAI API`, `Anthropic Claude`, `Google Gemini`, `GitHub API`) with millisecond latency reporting.

## [0.4.8] - 2026-12-23

### Added
- **Persistent Switchable AI Chat Sessions (`src/components/AiPanel.tsx`, `src/styles.css`):**
  - AI Agent & Ask conversations now auto-save to `localStorage` (`velox.aiChatSessions.v1`) and survive IDE restarts.
  - Added `+` New Chat button and interactive **Saved Chats** dropdown drawer with auto-generated titles, mode (`AGENT` / `ASK`), message counter, timestamps, instant chat switching, and individual delete buttons.
- **Smooth Animations Everywhere (`src/styles.css`):**
  - Added GPU-accelerated `cubic-bezier(0.16, 1, 0.3, 1)` entrance animations and transitions for modals, Status Bar mode menu, sidebar panels, AI chat messages/history drawer, update banners, tabs, buttons, and cards (respecting `prefers-reduced-motion`).

### Fixed
- **Android 15 In-App APK Auto-Updater (`src-tauri/src/updater.rs`, `.github/workflows/build.yml`, `src/App.tsx`, `src/components/SettingsView.tsx`):**
  - Fixed Android update failure (`updater-android-ready` event + `app.path().app_cache_dir()` + native Kotlin `VeloxAndroidUpdater` JS bridge using `FileProvider` & `REQUEST_INSTALL_PACKAGES` permission flow + `onResume` auto-resume + external browser fallback).
- **PyCharm Python Env Panel & Toolbar Layout (`src/styles.css`, `src-tauri/src/python.rs`, `src/themes.ts`):**
  - Fixed glued buttons (`.idea-goals-grid`, `.idea-custom-task`), glued script/package labels (`main.pymain`, `aiofiles23.2.1` -> clean stacked `.idea-entry-row` / `.idea-dep-row` with gaps), and overflowing/overlapping PyCharm top toolbar controls (`.idea-toolbar`, `.idea-run-widget`, `.idea-text-btn`, `.idea-search-btn`).
  - Fixed `pip` version detection when >80 packages are installed in Python environments.

## [0.4.7] - 2026-12-22

### Added
- **PyCharm Python Mode (`src-tauri/src/python.rs`, `src/utils/pythonEngine.ts`, `src/components/PyCharmToolbar.tsx`, `src/components/PythonEnvPanel.tsx`, `src/components/PyCharmModals.tsx`):**
  - Full JetBrains PyCharm workflow mode (`Standard IDE` / `IDEA Java` / `PyCharm Python`):
    - **Rust Python Engine:** Auto-detects project `.venv` / `venv` or system Python 3, `pip`, `pytest`, `ruff`, `black`, and `pyright`; scans `pyproject.toml`, `requirements.txt`, FastAPI, Flask, Django `manage.py`, `__main__` entrypoints, and `test_*.py` suites.
    - **New Python Project Wizard:** Pure Python, Package (`pyproject.toml` + `src/` + `pytest`), FastAPI (`uvicorn`), and Flask templates with optional automatic `.venv` creation.
    - **Python Interpreter & Packages Tool Window (`sidebarView = "python"`):** One-click `.venv` creation, `pip install` search & quick packages, `pip install -r requirements.txt`, `pip freeze`, `pip uninstall`, Ruff/syntax lint, and 1-click Run buttons for every script & pytest target.
    - **PyCharm Editor Intelligence:** `Alt+Insert` code generator (`@dataclass`, `__init__`, `__repr__ & __eq__`, `@property`, `pytest` test, `if __name__ == "__main__"`, Google Docstring, `try/except`), `Ctrl+Alt+O` Organize Imports (stdlib / 3rd-party / local), `Ctrl+Alt+L` PEP 8 Formatter, `Shift+F6` Rename Symbol, `Shift+Shift` Search Everywhere, and real-time static PEP 8 inspections (`E722`, `B006`, `E711`/`E712`).
- **Status Bar Mode Popover Menu (`src/components/StatusBar.tsx`):**
  - Clicking the IDE mode button in the Status Bar (`Обычный` / `IDEA Java` / `PyCharm`) now opens an interactive mode selector popup with descriptions and checkmark indicator for direct switching between all three modes.

## [0.4.6] - 2026-12-22

### Added
- **VS Code Dark Modern (1:1) Custom CSS Preset & Theme (`src/themes.ts`, `src/types.ts`, `src/components/SettingsView.tsx`):**
  - Added a pixel-accurate `VS Code Dark Modern (1:1)` preset to Settings -> Custom CSS Design Engine (`CUSTOM_CSS_PRESETS`) and matching `VS Code Dark Modern` syntax palette (`THEME_PRESETS`, `#569cd6`, `#ce9178`, `#4ec9b0`, `#dcdcaa`, `#9cdcfe`, `#6a9955`).
  - Reproduces authentic VS Code Dark Modern chrome (`#181818` Activity Bar/Sidebar/Tab-strip/Terminal/Status Bar, `#1f1f1f` Editor & Active Tab, `#2b2b2b` `1px` dividers, `48px` flat Activity Bar with `#0078d4` 2px active left indicator, `35px` flat tabs with `#0078d4` top highlight, `22px` Explorer rows with `#04395e` selection, `22px` Status Bar with `#0078d4` corner block, clean Start page without neon glow/rounded hero cards, flat `10px` scrollbars, and `2px` native controls/inputs).
  - Selecting the preset automatically disables wallpaper glass blur and applies the Dark Modern palette, accent (`#0078d4`), and compact density.

## [0.4.5] - 2026-12-22

### Fixed
- **Windows Auto-Updater (`src-tauri/src/updater.rs`):**
  - Replaced inline `cmd /C` nested-quote command string (which caused `Windows не удается найти "\\"` on update launch) with an explicit `%TEMP%\velox-ide-updates\apply-update.cmd` batch launcher script (`ping` delay + clean `start ""` execution).
- **Android 15+ System Bars, Keyboard & Landscape Layout (`.github/workflows/build.yml`, `src/styles.css`):**
  - Added native `WindowInsetsCompat` (`systemBars | displayCutout | ime`) padding in Android `MainActivity.kt` with `#0c0f17` dark system bar colors so Android 15's status bar, camera cutout, bottom gesture bar, and soft keyboard never overlap IDE UI in Portrait or Landscape.
  - Made `.editor-stage` / `.welcome-screen` properly scrollable (`overflow: auto`, `flex-start` on mobile) so Landscape mode never clips the title behind the header or overlaps cards onto the bottom status bar.
  - Fixed `.status-mode-pill` line wrapping (`white-space: nowrap; flex-shrink: 0`) and compacted `.status-bar` on mobile screens (`RU`, `Ln/Col`, `v0.4.5`, `⚙`).

## [0.4.4] - 2026-12-22

### Added
- **Android 15+ (API 35) Mobile Edition (`.apk`):**
  - Added full Tauri v2 Android (`aarch64-linux-android`, `compileSdk = 35`, `targetSdk = 35`, NDK r27 with 16 KB page-size support) build pipeline in `.github/workflows/build.yml`, producing signed `Velox.IDE_0.4.4_android15-arm64.apk`.
  - **Mobile Touch UI (`src/components/MobileToolbar.tsx`, `src/styles.css`):**
    - Added Android 15 edge-to-edge safe-area padding (`viewport-fit=cover`, `env(safe-area-inset-*)`) and `adjustResize` keyboard handling.
    - Added `MobileHeader` (drawer toggle, quick-open title pill, one-tap Save, Run, Terminal, AI, Mode switch `STD/IDEA`, and Projects button) and slide-over sidebar drawer.
    - Added `MobileCodingBar` above the soft keyboard with quick programmer keys (`Tab`, `{ }`, `( )`, `[ ]`, `;`, `.`, `:`, `"`, `'`, `=`, `=>`, `->`, `< >`, `/`, `Undo`, `Redo`, plus Java `Gen` & `Fmt`).
    - Added `MobileProjectsModal` backed by writable internal app storage (`app_data_dir/projects` with starter `VeloxStarter/src/com/example/Main.java`).
  - **Android-compatible Rust backend (`src-tauri/src/`):**
    - `settings.rs` uses `app.path().app_data_dir()` on Android.
    - `terminal.rs` provides an interactive built-in Android shell (`pwd`, `cd`, `ls`, `cat`, `mkdir`, `touch`, `rm`, `echo`, `clear`, `uname` + `/system/bin/sh` fallback) while keeping full `portable-pty` on Windows & Linux.
    - `updater.rs` detects `.apk` assets on Android and offers direct APK download in the update banner and Settings.

## [0.4.3] - 2026-12-20

### Added
- **Full Russian Language Support (`RU` / `EN` i18n, `src/utils/i18n.ts`):**
  - Added complete Russian localization across Activity Bar, Status Bar, Welcome Screens (both Standard and IDEA Java modes), Explorer, Search, Source Control (Git), Outline, AI Agent, MCP Servers, Maven/Gradle Tool Window, Bottom Console Tabs (`Проблемы`, `Запуск`, `Сборка`, `Терминал`), Quick Open, Diff Viewer, and Settings categories.
  - Russian (`ru`) is enabled by default with a one-click **`RU / EN`** switcher directly in the Status Bar and in **Settings → Язык, режим и панели**.

## [0.4.2] - 2026-12-20

### Added
- **GitHub Auto-Updater (`src-tauri/src/updater.rs`, `Settings -> GitHub Updates`, Status Bar & Update Banner):**
  - Automatically checks `https://api.github.com/repos/kekih/velox-ide/releases/latest` on IDE startup (configurable via `autoCheckUpdates` toggle) and manually via the **GitHub Updates** settings tab or the Status Bar version pill.
  - Shows a live update banner with release notes and download progress bar when a newer release tag is published on GitHub.
  - Downloads and launches the matching platform package: `*-setup.exe` / `*.msi` on Windows, or `.AppImage` (in-place replacement + relaunch) / `.deb` on Linux, exiting cleanly so the installer updates files without lock conflicts.

## [0.4.1] - 2026-12-20

### Added
- **Dual IDE Modes (`Standard` & `IDEA Java`):**
  - Added instant one-click mode switching in the Status Bar, IDEA Toolbar, Welcome Dashboard, and **Settings → Interface Mode**, toggling between classic VS Code-style **Standard** mode and full **IntelliJ IDEA Java** mode.
- **IntelliJ IDEA Java Toolbar, Run Configurations & Build Engine (`src-tauri/src/java.rs`, `src/components/IdeaToolbar.tsx`):**
  - Auto-detects installed `java`, `javac`, `JAVA_HOME` (with custom `JAVA_HOME` override in Settings), Maven (`pom.xml`), Gradle (`build.gradle` / `.kts`), and Eclipse JDT Language Server (`jdtls`).
  - Auto-discovers runnable `main()` classes and `@Test` JUnit classes into a live **Run Configurations** dropdown (`Shift+F10` to Run, `Ctrl+F9` to Build, Stop button, and JUnit Test runner).
  - Live **Run** and **Build** consoles in the bottom panel with clickable `File.java:line` error and stack-trace jump links.
- **Maven / Gradle / JDK Tool Window & Wizards (`src/components/MavenGradlePanel.tsx`, `src/components/IdeaModals.tsx`):**
  - Dedicated **Maven / Gradle** sidebar tool window showing SDK health, lifecycle goals (`clean`, `compile`, `test`, `package`, `build`, `run`), custom task input, entry points, and parsed `pom.xml` / `build.gradle` dependencies.
  - **New Java Project Wizard** scaffolding Pure JDK, Maven (`pom.xml` + JUnit 5), or Gradle (`build.gradle` + App) workspaces, plus **New Java Class** creator (`Class`, `Interface`, `Record`, `Enum`, `@Annotation`, `JUnit 5 Test`) with automatic package directories.
- **Java Intelligence, Refactoring & Live Templates (`src/utils/javaEngine.ts`, `@codemirror/lang-java`):**
  - Added CodeMirror 6 Java grammar (`@codemirror/lang-java`), Eclipse `jdtls` LSP integration, Java AST symbols (classes, interfaces, records, enums, constructors, methods, fields), and IntelliJ Live Templates (`psvm`, `main`, `sout`, `soutf`, `serr`, `fori`, `iter`, `ifn`, `inn`, `psf`, `tryc`, `test`).
  - **Generate (`Alt+Insert`)** modal for Constructors, Getters, Setters, `equals() & hashCode()`, `toString()`, `main()`, and `@Test`; **Auto-Import & Optimize Imports (`Ctrl+Alt+O`)**, **Reformat Code (`Ctrl+Alt+L`)**, **Rename Symbol (`Shift+F6`)**, **Search Everywhere (`Shift+Shift`)**, and built-in static inspections (missing imports and `==` String comparison warnings).

## [0.4.0] - 2026-12-20

### Added
- **Custom Background Wallpapers & Glassmorphism:**
  - Rust `read_image_data_url` command (`src-tauri/src/fs_ops.rs`) allowing any local image (`PNG`, `JPG`, `WebP`, `GIF`, `BMP`, `SVG`), external URL, or built-in gradient preset (*Aurora Glow*, *Cyber Grid*, *Nebula Sunset*) to be set as the IDE background wallpaper.
  - Real-time sliders for **Background Fit** (`cover`/`contain`/`auto`), **Panel Opacity**, **Glass Backdrop Blur**, **Wallpaper Blur**, and **Wallpaper Brightness**, with transparent CodeMirror editor/gutter blending.
- **Custom CSS Design Engine (`Settings → Custom CSS Design`):**
  - Live `<style>` injection (`applyCustomCssToDocument`) to completely redesign any part of Velox IDE via CSS variables and selectors.
  - 4 one-click full-IDE design presets (*Cyberpunk Neon*, *Floating Zen Islands*, *Retro CRT Terminal*, *Frosted Glass*), `.css` file import, and an inline CSS variables/selectors cheat sheet.
- **Complete IDE Guides Tab (`F1` / Activity Bar / Status Bar / Welcome):**
  - Dedicated searchable **GuidesView** tab covering all IDE functionality in Russian: Explorer & Quick Open, CodeMirror Editor, Autocomplete/LSP/Outline, AI Agent & Ghost Text, MCP Servers, PTY Terminal, Git & Diff, Themes/Wallpapers/Custom CSS, and a full Keyboard Shortcuts reference, with direct action buttons.

## [0.3.0] - 2026-12-20

### Added
- **AI Agent & Streaming Chat (`Ctrl+Shift+A`):**
  - CORS-free Rust streaming HTTP client (`ai_chat_stream`, `ai_chat_cancel`, `ai_complete_fim`, `ai_run_command`) supporting **OpenAI-compatible** (OpenAI, OpenRouter, DeepSeek, Groq, LM Studio), **Anthropic** (Claude Messages API), and **local Ollama**.
  - Autonomous **Agent Mode** with tool-calling loop (`read_file`, `write_file`, `edit_file`, `list_directory`, `search_files`, and user-confirmed `run_command`) plus **Ask Mode**.
  - Context attachment buttons (`+ File`, `+ Problems`, and MCP resources) and automatic reloading of open editor tabs modified by the agent.
- **AI Inline Autocomplete (Ghost Text):**
  - Real-time translucent inline code suggestions at the cursor powered by `ai_complete_fim` (press `Tab` to accept, `Esc` to dismiss).
  - Configurable provider, dedicated completion model, and debounce delay in Settings.
- **Full MCP Client (`Ctrl+Shift+M`):**
  - Rust Model Context Protocol client (`mcp_connect`, `mcp_disconnect`, `mcp_list_servers`, `mcp_call_tool`, `mcp_read_resource`) supporting both **`stdio`** local server processes and **`http`** remote MCP servers.
  - Dedicated **MCP Servers** sidebar to add, connect, disconnect, inspect tools/resources, and attach MCP resources to AI Chat.
  - All tools from connected MCP servers are automatically exposed to the AI Agent (`mcp__<server>__<tool>`).

### Fixed
- **Reliable Autocomplete Across All Languages:** Replaced `autocompletion({ override })` (which previously suppressed CodeMirror's native `@codemirror/lang-*` completion sources) with `EditorState.languageData`, merged with LSP completions, built-in keyword/snippet dictionaries (`JS/TS/React`, `Rust`, `Python`, `Go`, `C/C++`), and document word completion.
- **Bundled Fonts & Live Typography Customization:** Bundled `@fontsource/jetbrains-mono`, `@fontsource/fira-code`, `@fontsource/ibm-plex-mono`, and `@fontsource/inter` locally so font presets always render distinctly offline; fixed CSS variable overrides on `.cm-editor`, `.cm-scroller`, `.cm-content`, `.cm-gutters`, ligature `font-feature-settings`, `tab-size`, and added UI Font Family & Font Preview in Settings.

## [0.2.0] - 2026-12-20

### Added
- **LSP & Smart Code Intelligence (Step 3):**
  - Built-in Rust JSON-RPC 2.0 stdio LSP client (`lsp_start`, `lsp_stop`, `lsp_status`, `lsp_notify`, `lsp_request`) supporting TypeScript/JavaScript, Rust (`rust-analyzer`), Python (`pyright-langserver`), Go (`gopls`), and C/C++ (`clangd`) with configurable commands.
  - LSP Autocomplete (`textDocument/completion`) merged with CodeMirror local word completion.
  - Live LSP Diagnostics (`textDocument/publishDiagnostics`) rendered inline via `@codemirror/lint` plus a clickable **Problems** tab in the bottom panel and Status Bar counters.
  - LSP Hover tooltips (`textDocument/hover`) and Go to Definition (`F12`).
  - **Outline / Symbols Panel** (`Ctrl+Shift+O`) powered by CodeMirror Lezer incremental syntax trees (`syntaxTree`) for instant symbol navigation.
- **Full Settings & Customization System (`Ctrl+,`):**
  - Persistent settings stored in `~/.velox-ide/settings.json` (plus raw `settings.json` editor tab with live Apply & Save and Reset Defaults).
  - **Themes & Accent Colors:** 6 built-in themes (*Velox Midnight*, *Obsidian Noir*, *Nord Frost*, *Monokai Pro*, *Catppuccin Mocha*, *Velox Daylight*) + custom hex Accent Color picker + UI Density (`compact`, `comfortable`, `spacious`) + Corner Radius slider.
  - **Typography & Editor Options:** Customizable Editor Font Family, Font Size, Line Height, Tab Size (`2`/`4`/`8`), Word Wrap, Font Ligatures, Line Numbers, Active Line Highlight, Autocomplete toggle, and Auto Save (`afterDelay`).
  - **Icon Packs & Explorer:** 4 icon themes (*Velox Color*, *Vibrant Badges*, *Minimal Monochrome*, *No Icons*), Icon Size (`small`/`medium`/`large`), and Folder Arrow styles (`chevron`, `plusminus`, `none`).
  - **Interface Layout:** Switchable Sidebar Position (`left` / `right`), UI Font Size, and toggles for Activity Bar, Status Bar, Breadcrumbs bar, and Tab Close buttons.
  - **Terminal Customization:** Configurable Shell Profile (`auto`, `powershell.exe`, `pwsh.exe`, `cmd.exe`, `wsl.exe`, `/bin/bash`, `/bin/zsh`, or custom executable), Terminal Theme (*Sync*, *Midnight*, *Matrix Green*, *Solarized Dark*), Font Family, Font Size, Cursor Style (`block`/`bar`/`underline`), Cursor Blink, and Scrollback lines.

## [0.1.0] - 2026-12-20

### Added
- **Desktop IDE Shell (Step 1):**
  - Cross-platform Tauri v2 + Rust backend and React + TypeScript frontend.
  - Multi-tab code editor powered by CodeMirror 6 with One Dark theme, line numbers, code folding, bracket matching, search/replace (`Ctrl+F`), and built-in word/syntax autocompletion.
  - Language syntax highlighting for TypeScript, JavaScript, JSX/TSX, Rust, Python, JSON, HTML, CSS, Markdown, YAML, TOML, and C/C++.
  - Lazy-loaded File Explorer with create file/folder, rename, delete, refresh, and Git status badges.
  - Quick Open file modal (`Ctrl+P`) and global project-wide text search (`Ctrl+Shift+F`) powered by Rust `ignore` walker.
  - Resizable sidebar and status bar showing workspace, branch, cursor position, and active language.
- **Integrated Terminal & Git Integration (Step 2):**
  - Real PTY multi-tab terminal powered by `portable-pty` (Rust) and `xterm.js` (`Ctrl+`` to toggle).
  - Source Control panel (`Ctrl+Shift+G`) showing current branch, staged changes, working tree changes, and untracked files.
  - Stage, unstage, stage all, discard, and commit workflows (`Ctrl+Enter` to commit).
  - Built-in Git Diff viewer tab with `+`/`-`/hunk syntax highlighting for both staged and working tree changes.
- **CI/CD:**
  - GitHub Actions workflow building desktop installers and bundles for Windows and Ubuntu Linux.
