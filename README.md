# Velox IDE

Fast, customizable desktop IDE built with **Tauri v2**, **Rust**, **React**, **CodeMirror 6**, and **xterm.js**.

# License
Velox IDE is proprietary software. You may download, run, and use the original, unmodified IDE for personal or commercial work.

You may redistribute unchanged official binary builds free of charge if you include the license and preserve copyright notices. You may not sell Velox IDE, charge for downloads or access, include it in paid bundles, modify or redistribute modified builds, or reuse its source code in other projects without prior written permission.

Using Velox IDE as a tool to earn money is allowed; selling the IDE itself or paid access to it is not.

See LICENSE for the full terms. Third-party components remain subject to their own licenses.

## Implemented Features

### v0.2.0 — Smart Code (LSP) & Full Customization
- **LSP Client & Intelligence:** Built-in JSON-RPC 2.0 stdio LSP client for TypeScript/JS, Rust, Python, Go, and C/C++ (`completion`, `publishDiagnostics`, `hover`, `F12` Go to Definition, Problems panel).
- **Outline Panel:** Instant AST symbol navigation (`Ctrl+Shift+O`) powered by CodeMirror Lezer syntax trees.
- **Full UI & Editor Customization (`Ctrl+,`):**
  - 6 themes (*Velox Midnight*, *Obsidian Noir*, *Nord Frost*, *Monokai Pro*, *Catppuccin Mocha*, *Velox Daylight*) + custom accent color, UI density, and border radius.
  - Configurable fonts, ligatures, tab size, word wrap, line numbers, autocomplete, and Auto Save.
  - 4 file/folder icon themes (*Velox Color*, *Vibrant Badges*, *Minimal Monochrome*, *No Icons*), icon sizes, and folder arrow styles.
  - Left/right sidebar placement, Activity Bar / Status Bar / Breadcrumbs visibility toggles, and raw `settings.json` editor (`~/.velox-ide/settings.json`).
  - Terminal shell profile selector, font, cursor style/blink, scrollback, and terminal color palettes.

### v0.1.0 — Core Editor, Terminal & Git
- **Code Editor (CodeMirror 6):** Multi-tab editing, syntax highlighting, search/replace, code folding, and built-in autocompletion.
- **File Explorer & Fast Search:** Lazy directory tree with CRUD, `Ctrl+P` Quick Open, and `Ctrl+Shift+F` project search.
- **Integrated Terminal:** Cross-platform PTY (`portable-pty` + `xterm.js`) with multiple tabs (`Ctrl+``).
- **Git Integration:** Branch status, stage/unstage/discard/commit, and unified Diff viewer.

See [CHANGELOG.md](./CHANGELOG.md) for full version history.
