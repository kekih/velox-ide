export interface CatalogExtensionItem {
  id: string;
  name: string;
  version: string;
  publisher: string;
  description: string;
  categories: string[];
  manifestJson: string;
  code: string;
  readme: string;
}

export const BUILTIN_EXTENSION_CATALOG: CatalogExtensionItem[] = [
  {
    id: "velox.word-counter",
    name: "Word & Line Counter",
    version: "1.1.0",
    publisher: "Velox Official",
    description:
      "Отображает живой счётчик строк, слов и символов активного файла в StatusBar (как VS Code Word Count).",
    categories: ["Editor", "Productivity"],
    manifestJson: JSON.stringify(
      {
        id: "velox.word-counter",
        name: "Word & Line Counter",
        version: "1.1.0",
        publisher: "Velox Official",
        description:
          "Отображает живой счётчик строк, слов и символов активного файла в StatusBar.",
        main: "index.js",
        categories: ["Editor", "Productivity"],
        contributes: {
          commands: [
            {
              id: "velox.wordCounter.inspect",
              title: "Word Counter: Detailed Stats",
            },
          ],
        },
      },
      null,
      2
    ),
    code: `async function activate(velox) {
  const update = () => {
    const doc = velox.editor.getActiveFile();
    if (!doc) {
      velox.window.setStatusBarItem(
        "word-counter",
        "📝 0 слов",
        "Word & Line Counter",
        "velox.wordCounter.inspect"
      );
      return;
    }
    const text = doc.content || "";
    const lines = text ? text.split(/\\r?\\n/).length : 0;
    const words = text.trim() ? text.trim().split(/\\s+/).length : 0;
    velox.window.setStatusBarItem(
      "word-counter",
      \`📝 \${words} слов · \${lines} стр\`,
      \`\${text.length} символов — нажмите для деталей\`,
      "velox.wordCounter.inspect"
    );
  };

  velox.commands.registerCommand(
    "velox.wordCounter.inspect",
    "Word Counter: Detailed Stats",
    () => {
      const doc = velox.editor.getActiveFile();
      if (!doc) {
        velox.window.showInformationMessage("Откройте файл для подсчёта статистики.");
        return;
      }
      const text = doc.content || "";
      const lines = text.split(/\\r?\\n/).length;
      const words = text.trim() ? text.trim().split(/\\s+/).length : 0;
      velox.window.showInformationMessage(
        \`\${doc.path.split('/').pop()}: \${lines} стр., \${words} слов, \${text.length} симв.\`
      );
    }
  );

  velox.events.onDidChangeActiveEditor(update);
  velox.events.onDidSaveDocument(update);
  update();
}`,
    readme:
      "# Word & Line Counter\n\nLive VS Code-style status bar counter for words, lines, and characters.\n",
  },
  {
    id: "velox.todo-scanner",
    name: "TODO & FIXME Highlighter",
    version: "1.0.2",
    publisher: "Velox Official",
    description:
      "Находит все TODO / FIXME / HACK пометки в активном файле и выводит их количество в StatusBar.",
    categories: ["Linters", "Productivity"],
    manifestJson: JSON.stringify(
      {
        id: "velox.todo-scanner",
        name: "TODO & FIXME Highlighter",
        version: "1.0.2",
        publisher: "Velox Official",
        description:
          "Находит все TODO / FIXME / HACK пометки в активном файле и проекте.",
        main: "index.js",
        categories: ["Linters", "Productivity"],
        contributes: {
          commands: [
            {
              id: "velox.todoScanner.scan",
              title: "TODO Scanner: Scan Active File",
            },
          ],
        },
      },
      null,
      2
    ),
    code: `async function activate(velox) {
  const countTodos = (text) => {
    const matches = (text || "").match(/\\b(TODO|FIXME|HACK|BUG)\\b/g);
    return matches ? matches.length : 0;
  };

  const refresh = () => {
    const doc = velox.editor.getActiveFile();
    const n = doc ? countTodos(doc.content) : 0;
    velox.window.setStatusBarItem(
      "todo-scanner",
      n > 0 ? \`📌 TODO: \${n}\` : "✓ TODO: 0",
      "Нажмите для списка TODO в файле",
      "velox.todoScanner.scan"
    );
  };

  velox.commands.registerCommand(
    "velox.todoScanner.scan",
    "TODO Scanner: Scan Active File",
    () => {
      const doc = velox.editor.getActiveFile();
      if (!doc) {
        velox.window.showInformationMessage("Нет открытого файла.");
        return;
      }
      const lines = doc.content.split(/\\r?\\n/);
      const hits = [];
      lines.forEach((line, idx) => {
        if (/\\b(TODO|FIXME|HACK|BUG)\\b/.test(line)) {
          hits.push(\`L\${idx + 1}: \${line.trim().slice(0, 60)}\`);
        }
      });
      if (hits.length === 0) {
        velox.window.showInformationMessage("В текущем файле TODO / FIXME не найдено.");
      } else {
        velox.window.showInformationMessage(
          \`Найдено \${hits.length}: \${hits.slice(0, 3).join(" | ")}\`
        );
      }
    }
  );

  velox.events.onDidChangeActiveEditor(refresh);
  velox.events.onDidSaveDocument(refresh);
  refresh();
}`,
    readme:
      "# TODO & FIXME Highlighter\n\nShows live TODO/FIXME/HACK markers in your Status Bar and summarizes lines.\n",
  },
  {
    id: "velox.timestamp-utils",
    name: "Developer Toolkit (UUID & JSON)",
    version: "1.0.0",
    publisher: "Velox Official",
    description:
      "Вставка UUID v4, ISO-даты и быстрое форматирование JSON в активном файле одной командой.",
    categories: ["Snippets", "Formatters"],
    manifestJson: JSON.stringify(
      {
        id: "velox.timestamp-utils",
        name: "Developer Toolkit (UUID & JSON)",
        version: "1.0.0",
        publisher: "Velox Official",
        description:
          "Вставка UUID v4, ISO-даты и быстрое форматирование JSON.",
        main: "index.js",
        categories: ["Snippets", "Formatters"],
        contributes: {
          commands: [
            {
              id: "velox.toolkit.uuid",
              title: "Toolkit: Insert UUID v4",
            },
            {
              id: "velox.toolkit.isoDate",
              title: "Toolkit: Insert ISO Timestamp",
            },
            {
              id: "velox.toolkit.formatJson",
              title: "Toolkit: Pretty Format JSON",
            },
          ],
        },
      },
      null,
      2
    ),
    code: `async function activate(velox) {
  velox.commands.registerCommand(
    "velox.toolkit.uuid",
    "Toolkit: Insert UUID v4",
    () => {
      const uuid = (crypto && crypto.randomUUID)
        ? crypto.randomUUID()
        : "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
            const r = (Math.random() * 16) | 0;
            return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
          });
      velox.editor.insertText(uuid);
      velox.window.showInformationMessage("Inserted UUID: " + uuid);
    }
  );

  velox.commands.registerCommand(
    "velox.toolkit.isoDate",
    "Toolkit: Insert ISO Timestamp",
    () => {
      const iso = new Date().toISOString();
      velox.editor.insertText(iso);
      velox.window.showInformationMessage("Inserted timestamp: " + iso);
    }
  );

  velox.commands.registerCommand(
    "velox.toolkit.formatJson",
    "Toolkit: Pretty Format JSON",
    () => {
      const doc = velox.editor.getActiveFile();
      if (!doc) return;
      try {
        const pretty = JSON.stringify(JSON.parse(doc.content), null, 2) + "\\n";
        velox.editor.replaceContent(pretty);
        velox.window.showInformationMessage("Formatted JSON cleanly!");
      } catch (e) {
        velox.window.showInformationMessage("Invalid JSON: " + String(e));
      }
    }
  );
}`,
    readme:
      "# Developer Toolkit\n\nIncludes commands to insert UUID v4, ISO timestamps, and format JSON files.\n",
  },
  {
    id: "velox.cyber-neon-glow",
    name: "Cyber Neon Accent Pack",
    version: "1.0.0",
    publisher: "Velox Themes",
    description:
      "Добавляет мягкое неоновое свечение активной вкладке, кнопкам и строке редактирования (Theme CSS Extension).",
    categories: ["Themes"],
    manifestJson: JSON.stringify(
      {
        id: "velox.cyber-neon-glow",
        name: "Cyber Neon Accent Pack",
        version: "1.0.0",
        publisher: "Velox Themes",
        description:
          "Добавляет неоновое свечение активным элементам и выделению строки.",
        main: "index.js",
        categories: ["Themes"],
        contributes: {
          hasTheme: true,
          commands: [],
        },
      },
      null,
      2
    ),
    code: `async function activate(velox) {
  velox.themes.registerCss(\`
    .tab-item.active {
      box-shadow: inset 0 -2px 0 var(--accent), 0 0 14px rgba(59, 130, 246, 0.25) !important;
    }
    .activity-btn.active {
      filter: drop-shadow(0 0 6px var(--accent));
    }
    .cm-activeLine {
      box-shadow: inset 2px 0 0 var(--accent);
    }
  \`);
}`,
    readme:
      "# Cyber Neon Accent Pack\n\nApplies subtle neon highlights to active editor tabs and active line.\n",
  },
];
