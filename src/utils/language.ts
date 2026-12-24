import type { Extension } from "@codemirror/state";
import { javascript } from "@codemirror/lang-javascript";
import { python } from "@codemirror/lang-python";
import { rust } from "@codemirror/lang-rust";
import { json } from "@codemirror/lang-json";
import { html } from "@codemirror/lang-html";
import { css } from "@codemirror/lang-css";
import { markdown } from "@codemirror/lang-markdown";
import { yaml } from "@codemirror/lang-yaml";
import { cpp } from "@codemirror/lang-cpp";
import { java } from "@codemirror/lang-java";

export interface LanguageMeta {
  label: string;
  badgeColor: string;
  extension: () => Extension | null;
}

export function detectLanguage(filePath: string): LanguageMeta {
  const lower = filePath.toLowerCase();
  const fileName = lower.split("/").pop() ?? lower;
  const dot = fileName.lastIndexOf(".");
  const ext = dot >= 0 ? fileName.slice(dot + 1) : "";

  switch (ext) {
    case "ts":
      return {
        label: "TypeScript",
        badgeColor: "#3178c6",
        extension: () => javascript({ typescript: true }),
      };
    case "tsx":
      return {
        label: "TypeScript React",
        badgeColor: "#3178c6",
        extension: () => javascript({ typescript: true, jsx: true }),
      };
    case "js":
    case "mjs":
    case "cjs":
      return {
        label: "JavaScript",
        badgeColor: "#f7df1e",
        extension: () => javascript(),
      };
    case "jsx":
      return {
        label: "JavaScript React",
        badgeColor: "#61dafb",
        extension: () => javascript({ jsx: true }),
      };
    case "rs":
      return {
        label: "Rust",
        badgeColor: "#dea584",
        extension: () => rust(),
      };
    case "py":
    case "pyw":
      return {
        label: "Python",
        badgeColor: "#3776ab",
        extension: () => python(),
      };
    case "json":
    case "jsonc":
      return {
        label: "JSON",
        badgeColor: "#cbcb41",
        extension: () => json(),
      };
    case "java":
      return {
        label: "Java",
        badgeColor: "#ea580c",
        extension: () => java(),
      };
    case "kt":
      return {
        label: "Kotlin",
        badgeColor: "#7f52ff",
        extension: () => java(),
      };
    case "gradle":
    case "kts":
      return {
        label: "Gradle / KTS",
        badgeColor: "#0d9488",
        extension: () => java(),
      };
    case "xml":
      return {
        label: "XML",
        badgeColor: "#d97706",
        extension: () => html(),
      };
    case "properties":
      return {
        label: "Properties",
        badgeColor: "#64748b",
        extension: () => yaml(),
      };
    case "html":
    case "htm":
    case "svg":
      return {
        label: "HTML",
        badgeColor: "#e34c26",
        extension: () => html(),
      };
    case "css":
    case "scss":
      return {
        label: "CSS",
        badgeColor: "#563d7c",
        extension: () => css(),
      };
    case "md":
    case "mdx":
      return {
        label: "Markdown",
        badgeColor: "#519aba",
        extension: () => markdown(),
      };
    case "yml":
    case "yaml":
      return {
        label: "YAML",
        badgeColor: "#cb171e",
        extension: () => yaml(),
      };
    case "c":
    case "h":
    case "cpp":
    case "hpp":
    case "cc":
      return {
        label: "C / C++",
        badgeColor: "#f34b7d",
        extension: () => cpp(),
      };
    case "toml":
      return {
        label: "TOML",
        badgeColor: "#9c4221",
        extension: () => yaml(),
      };
    default:
      return {
        label: "Plain Text",
        badgeColor: "#8b949e",
        extension: () => null,
      };
  }
}
