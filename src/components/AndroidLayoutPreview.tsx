import { useMemo, useState } from "react";
import { Layers, Moon, Smartphone, Sun, Tablet } from "lucide-react";
import type { UiLanguage } from "../types";
import {
  parseComposePreviewTree,
  parseXmlLayoutTree,
  type PreviewUiNode,
} from "../utils/androidEngine";

interface AndroidLayoutPreviewProps {
  filePath: string;
  source: string;
  language: UiLanguage;
}

function RenderPreviewNode({
  node,
  blueprint,
  darkTheme,
}: {
  node: PreviewUiNode;
  blueprint: boolean;
  darkTheme: boolean;
}) {
  const w = node.widget;
  const isRow = w === "Row" || (w === "LinearLayout" && node.orientation === "horizontal");

  if (w === "TopAppBar") {
    return (
      <div className={`as-prev-topbar ${blueprint ? "blueprint" : ""}`}>
        <span>{node.text || "App"}</span>
      </div>
    );
  }

  if (w === "Text" || w === "TextView" || w === "MaterialTextView") {
    return (
      <div
        className={`as-prev-text ${blueprint ? "blueprint" : ""} ${
          darkTheme ? "dark" : "light"
        }`}
      >
        {node.text || "TextView"}
      </div>
    );
  }

  if (w === "Button" || w === "MaterialButton" || w === "ElevatedButton") {
    return (
      <div className={`as-prev-button ${blueprint ? "blueprint" : ""}`}>
        {node.text || "Button"}
      </div>
    );
  }

  if (w === "OutlinedButton") {
    return (
      <div className={`as-prev-button outlined ${blueprint ? "blueprint" : ""}`}>
        {node.text || "Outlined"}
      </div>
    );
  }

  if (w === "FloatingActionButton") {
    return <div className={`as-prev-fab ${blueprint ? "blueprint" : ""}`}>+</div>;
  }

  if (
    w === "EditText" ||
    w === "TextInputEditText" ||
    w === "OutlinedTextField" ||
    w === "TextField"
  ) {
    return (
      <div className={`as-prev-input ${blueprint ? "blueprint" : ""}`}>
        {node.hint || node.text || "TextField"}
      </div>
    );
  }

  if (w === "Switch" || w === "SwitchMaterial") {
    return (
      <div className={`as-prev-switch-row ${blueprint ? "blueprint" : ""}`}>
        <span>{node.text || "Switch"}</span>
        <span className="as-prev-switch-pill" />
      </div>
    );
  }

  if (w === "Checkbox" || w === "CheckBox") {
    return (
      <div className={`as-prev-check-row ${blueprint ? "blueprint" : ""}`}>
        <span className="as-prev-check-box" />
        <span>{node.text || "CheckBox"}</span>
      </div>
    );
  }

  if (w === "ImageView") {
    return (
      <div className={`as-prev-image ${blueprint ? "blueprint" : ""}`}>ImageView</div>
    );
  }

  if (w === "Spacer") {
    return <div style={{ height: 10, width: 10 }} />;
  }

  if (w === "NavigationBarItem") {
    return (
      <div className={`as-prev-nav-chip ${blueprint ? "blueprint" : ""}`}>
        {node.text || "Tab"}
      </div>
    );
  }

  return (
    <div
      className={`as-prev-container ${isRow ? "is-row" : "is-col"} ${
        blueprint ? "blueprint" : ""
      } ${w.includes("Card") ? "is-card" : ""}`}
    >
      {blueprint && <span className="as-bp-tag">{w}</span>}
      {node.children.map((ch) => (
        <RenderPreviewNode
          key={ch.id}
          node={ch}
          blueprint={blueprint}
          darkTheme={darkTheme}
        />
      ))}
    </div>
  );
}

export function AndroidLayoutPreview({
  filePath,
  source,
  language,
}: AndroidLayoutPreviewProps) {
  const isRu = language === "ru";
  const [blueprint, setBlueprint] = useState(false);
  const [darkTheme, setDarkTheme] = useState(true);
  const [deviceSize, setDeviceSize] = useState<"phone" | "tablet">("phone");

  const parsed = useMemo(() => {
    const lower = filePath.toLowerCase();
    if (lower.endsWith(".xml")) {
      const root = parseXmlLayoutTree(source);
      return root
        ? { title: filePath.split("/").pop() || "layout.xml", kind: "XML", root }
        : null;
    }
    const comp = parseComposePreviewTree(source);
    return comp ? { title: comp.screenName, kind: "Compose", root: comp.root } : null;
  }, [filePath, source]);

  return (
    <div className="android-preview-shell">
      <div className="android-preview-toolbar">
        <span className="android-preview-title">
          <Smartphone size={13} color="#3ddc84" />
          <strong>
            {parsed ? `${parsed.kind}: ${parsed.title}` : "Android Design Preview"}
          </strong>
        </span>

        <div className="android-preview-actions">
          <button
            className={`secondary-btn mini ${deviceSize === "phone" ? "active" : ""}`}
            onClick={() => setDeviceSize("phone")}
            title="Pixel 9 Frame"
          >
            <Smartphone size={12} />
          </button>
          <button
            className={`secondary-btn mini ${deviceSize === "tablet" ? "active" : ""}`}
            onClick={() => setDeviceSize("tablet")}
            title="Tablet Frame"
          >
            <Tablet size={12} />
          </button>
          <button
            className={`secondary-btn mini ${blueprint ? "active" : ""}`}
            onClick={() => setBlueprint((v) => !v)}
            title={isRu ? "Режим чертежа (Blueprint)" : "Toggle Blueprint Wireframe"}
          >
            <Layers size={12} />
            <span>Blueprint</span>
          </button>
          <button
            className="secondary-btn mini"
            onClick={() => setDarkTheme((v) => !v)}
            title={isRu ? "Тёмная / Светлая тема Material" : "Dark / Light Material Theme"}
          >
            {darkTheme ? <Moon size={12} /> : <Sun size={12} />}
          </button>
        </div>
      </div>

      <div className={`android-preview-canvas ${blueprint ? "blueprint-bg" : ""}`}>
        {!parsed ? (
          <div className="empty-sidebar">
            <p>
              {isRu
                ? "Не удалось построить макет. Проверьте XML или @Composable функцию."
                : "No previewable XML root or @Composable function found."}
            </p>
          </div>
        ) : (
          <div
            className={`android-phone-frame ${deviceSize} ${
              darkTheme ? "theme-dark" : "theme-light"
            } ${blueprint ? "blueprint" : ""}`}
          >
            <div className="android-phone-notch">
              <span>9:41</span>
              <span className="android-phone-pill" />
              <span>5G · 100%</span>
            </div>
            <div className="android-phone-screen">
              <RenderPreviewNode
                node={parsed.root}
                blueprint={blueprint}
                darkTheme={darkTheme}
              />
            </div>
            <div className="android-phone-nav-bar">
              <span />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
