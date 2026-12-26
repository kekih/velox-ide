import { useMemo } from "react";
import { BookOpen, Copy } from "lucide-react";
import type { UiLanguage } from "../types";

interface MarkdownPreviewProps {
  filePath: string;
  content: string;
  language: UiLanguage;
  onOpenExternal?: (url: string) => void;
  onNotify?: (msg: string) => void;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function renderInlineMarkdown(rawLine: string): string {
  const escaped = escapeHtml(rawLine);
  // Protect inline code spans first
  const codeSpans: string[] = [];
  let s = escaped.replace(/`([^`\n]+)`/g, (_m, code) => {
    const idx = codeSpans.length;
    codeSpans.push(`<code class="md-inline-code">${code}</code>`);
    return `\u0000CODE${idx}\u0000`;
  });

  // Images ![alt](url)
  s = s.replace(
    /!\[([^\]]*)\]\(([^)\s]+)(?:\s+&quot;[^&]*&quot;)?\)/g,
    (_m, alt, src) => {
      if (/^(https?:|data:image\/)/i.test(src)) {
        return `<img class="md-img" src="${src}" alt="${alt}" loading="lazy" />`;
      }
      return `<span class="md-img-placeholder">[Image: ${alt || src}]</span>`;
    }
  );

  // Links [label](url)
  s = s.replace(
    /\[([^\]]+)\]\(([^)\s]+)(?:\s+&quot;[^&]*&quot;)?\)/g,
    (_m, text, href) => {
      const safeHref = /^(https?:|mailto:|#)/i.test(href) ? href : "#";
      return `<a class="md-link" href="${safeHref}" data-md-href="${href}">${text}</a>`;
    }
  );

  // Bold, italic, strikethrough
  s = s.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>");
  s = s.replace(/__([^_\n]+)__/g, "<strong>$1</strong>");
  s = s.replace(/(?<!\*)\*([^*\n]+)\*(?!\*)/g, "<em>$1</em>");
  s = s.replace(/~~([^~\n]+)~~/g, "<del>$1</del>");

  // Restore code spans
  s = s.replace(/\u0000CODE(\d+)\u0000/g, (_m, i) => codeSpans[Number(i)] ?? "");
  return s;
}

function markdownToHtml(md: string): string {
  const lines = md.replace(/\r\n/g, "\n").split("\n");
  const out: string[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Fenced code blocks
    const fence = line.match(/^\s*```([\w+-]*)\s*$/);
    if (fence) {
      const lang = fence[1] || "text";
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !/^\s*```\s*$/.test(lines[i])) {
        codeLines.push(lines[i]);
        i++;
      }
      i++; // skip closing fence
      const codeBody = escapeHtml(codeLines.join("\n"));
      out.push(
        `<div class="md-code-wrap"><div class="md-code-head"><span>${escapeHtml(
          lang
        )}</span></div><pre class="md-pre"><code>${codeBody}</code></pre></div>`
      );
      continue;
    }

    // Blank line
    if (!line.trim()) {
      i++;
      continue;
    }

    // Horizontal rule
    if (/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
      out.push("<hr class=\"md-hr\" />");
      i++;
      continue;
    }

    // Headings
    const heading = line.match(/^(#{1,6})\s+(.+?)\s*#*$/);
    if (heading) {
      const level = heading[1].length;
      out.push(`<h${level} class="md-h${level}">${renderInlineMarkdown(heading[2])}</h${level}>`);
      i++;
      continue;
    }

    // Tables
    if (
      line.includes("|") &&
      i + 1 < lines.length &&
      /^\s*\|?(?:\s*:?-+:?\s*\|)+\s*:?-+:?\s*\|?\s*$/.test(lines[i + 1])
    ) {
      const parseCells = (row: string) =>
        row
          .trim()
          .replace(/^\|/, "")
          .replace(/\|$/, "")
          .split("|")
          .map((c) => c.trim());
      const headers = parseCells(line);
      i += 2;
      const bodyRows: string[][] = [];
      while (i < lines.length && lines[i].includes("|") && lines[i].trim()) {
        bodyRows.push(parseCells(lines[i]));
        i++;
      }
      const thHtml = headers
        .map((h) => `<th>${renderInlineMarkdown(h)}</th>`)
        .join("");
      const tbHtml = bodyRows
        .map(
          (r) =>
            `<tr>${headers
              .map((_, idx) => `<td>${renderInlineMarkdown(r[idx] ?? "")}</td>`)
              .join("")}</tr>`
        )
        .join("");
      out.push(
        `<div class="md-table-wrap"><table class="md-table"><thead><tr>${thHtml}</tr></thead><tbody>${tbHtml}</tbody></table></div>`
      );
      continue;
    }

    // Blockquotes & Obsidian-style Callouts (> [!NOTE] etc.)
    if (/^\s*>/.test(line)) {
      const quoteLines: string[] = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) {
        quoteLines.push(lines[i].replace(/^\s*>\s?/, ""));
        i++;
      }
      const callout = quoteLines[0]?.match(/^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*(.*)$/i);
      if (callout) {
        const kind = callout[1].toLowerCase();
        const title = callout[2] || callout[1].toUpperCase();
        const body = quoteLines
          .slice(1)
          .map((l) => (l.trim() ? `<p>${renderInlineMarkdown(l)}</p>` : ""))
          .join("");
        out.push(
          `<div class="md-callout md-callout-${kind}"><div class="md-callout-title">${escapeHtml(
            title
          )}</div>${body}</div>`
        );
      } else {
        const inner = quoteLines
          .map((l) => (l.trim() ? renderInlineMarkdown(l) : "<br/>"))
          .join("<br/>");
        out.push(`<blockquote class="md-quote">${inner}</blockquote>`);
      }
      continue;
    }

    // Lists (-, *, +, task - [ ] / - [x], or ordered 1.)
    if (/^\s*(?:[-*+]|\d+\.)\s+/.test(line)) {
      const ordered = /^\s*\d+\.\s+/.test(line);
      const tag = ordered ? "ol" : "ul";
      const items: string[] = [];
      while (i < lines.length && /^\s*(?:[-*+]|\d+\.)\s+/.test(lines[i])) {
        const raw = lines[i].replace(/^\s*(?:[-*+]|\d+\.)\s+/, "");
        const task = raw.match(/^\[( |x|X)\]\s+(.*)$/);
        if (task) {
          const checked = task[1].toLowerCase() === "x";
          items.push(
            `<li class="md-task-item"><input type="checkbox" disabled ${
              checked ? "checked" : ""
            } /> <span>${renderInlineMarkdown(task[2])}</span></li>`
          );
        } else {
          items.push(`<li>${renderInlineMarkdown(raw)}</li>`);
        }
        i++;
      }
      out.push(`<${tag} class="md-list">${items.join("")}</${tag}>`);
      continue;
    }

    // Paragraph
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^\s*```/.test(lines[i]) &&
      !/^#{1,6}\s+/.test(lines[i]) &&
      !/^\s*>/.test(lines[i]) &&
      !/^\s*(?:[-*+]|\d+\.)\s+/.test(lines[i]) &&
      !/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(lines[i])
    ) {
      paraLines.push(lines[i]);
      i++;
    }
    out.push(`<p class="md-p">${renderInlineMarkdown(paraLines.join(" "))}</p>`);
  }

  return out.join("\n");
}

export function MarkdownPreview({
  filePath,
  content,
  language,
  onOpenExternal,
  onNotify,
}: MarkdownPreviewProps) {
  const isRu = language === "ru";
  const fileName = filePath.split("/").pop() || filePath;
  const html = useMemo(() => markdownToHtml(content), [content]);

  return (
    <div className="md-preview-shell">
      <div className="md-preview-toolbar">
        <span className="md-preview-title">
          <BookOpen size={13} color="var(--accent)" />
          <span>Markdown Preview · {fileName}</span>
        </span>
        <button
          type="button"
          className="secondary-btn mini"
          onClick={() => {
            void navigator.clipboard?.writeText(content).then(() => {
              onNotify?.(isRu ? "Markdown скопирован" : "Markdown copied");
            });
          }}
        >
          <Copy size={12} />
          <span>{isRu ? "Копировать .md" : "Copy .md"}</span>
        </button>
      </div>
      <div
        className="md-preview-body"
        onClick={(e) => {
          const anchor = (e.target as HTMLElement).closest("a");
          if (anchor) {
            e.preventDefault();
            const href = anchor.getAttribute("data-md-href") || "";
            if (/^https?:\/\//i.test(href) && onOpenExternal) {
              onOpenExternal(href);
            }
          }
        }}
        dangerouslySetInnerHTML={{ __html: html }}
      />
    </div>
  );
}
