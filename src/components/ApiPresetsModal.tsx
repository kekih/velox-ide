import { useMemo, useState } from "react";
import { Check, FlaskConical, FolderPlus, Globe, KeyRound, MessageSquare, Sparkles, X } from "lucide-react";
import { fsApi } from "../api/tauri";
import type { UiLanguage } from "../types";

interface ApiPresetFile {
  relPath: string;
  content: string;
}

interface ApiPresetItem {
  id: string;
  titleRu: string;
  titleEn: string;
  tag: string;
  descRu: string;
  descEn: string;
  files: ApiPresetFile[];
}

const API_PRESETS: ApiPresetItem[] = [
  {
    id: "google-oauth",
    titleRu: "Google OAuth 2.0 Авторизация (Node.js + HTML)",
    titleEn: "Google OAuth 2.0 Auth (Node.js + HTML)",
    tag: "OAuth 2.0",
    descRu: "Готовый сервер Express с Google Sign-In callback, обменом токена и профилем пользователя.",
    descEn: "Express OAuth 2.0 flow with Google redirect, token exchange & user session.",
    files: [
      {
        relPath: "auth/google-oauth-server.js",
        content: `import express from "express";

const app = express();
const PORT = Number(process.env.PORT || 3000);
const CLIENT_ID = process.env.GOOGLE_CLIENT_ID || "YOUR_GOOGLE_CLIENT_ID";
const CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET || "YOUR_GOOGLE_CLIENT_SECRET";
const REDIRECT_URI = process.env.GOOGLE_REDIRECT_URI || \`http://localhost:\${PORT}/auth/google/callback\`;

app.get("/auth/google", (_req, res) => {
  const params = new URLSearchParams({
    client_id: CLIENT_ID,
    redirect_uri: REDIRECT_URI,
    response_type: "code",
    scope: "openid email profile",
    access_type: "offline",
    prompt: "consent",
  });
  res.redirect(\`https://accounts.google.com/o/oauth2/v2/auth?\${params.toString()}\`);
});

app.get("/auth/google/callback", async (req, res) => {
  const code = String(req.query.code || "");
  if (!code) return res.status(400).send("Missing authorization code");

  const tokenResp = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: CLIENT_ID,
      client_secret: CLIENT_SECRET,
      redirect_uri: REDIRECT_URI,
      grant_type: "authorization_code",
    }),
  });
  const tokens = await tokenResp.json();
  if (!tokens.access_token) {
    return res.status(401).json({ error: "Google token exchange failed", details: tokens });
  }

  const profileResp = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
    headers: { Authorization: \`Bearer \${tokens.access_token}\` },
  });
  const profile = await profileResp.json();
  res.json({ ok: true, user: profile });
});

app.listen(PORT, () => console.log(\`Google OAuth ready at http://localhost:\${PORT}/auth/google\`));
`,
      },
      {
        relPath: "auth/.env.example",
        content: `PORT=3000
GOOGLE_CLIENT_ID=your-client-id.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=GOCSPX-your-secret
GOOGLE_REDIRECT_URI=http://localhost:3000/auth/google/callback
`,
      },
    ],
  },
  {
    id: "html-auth-page",
    titleRu: "Страница авторизации и регистрации (HTML + CSS + JS)",
    titleEn: "Modern Login & Register Page (HTML + CSS + JS)",
    tag: "UI Auth",
    descRu: "Красивая glassmorphism форма входа/регистрации с кнопкой Google OAuth, табами и валидацией.",
    descEn: "Glassmorphism Sign-In & Sign-Up page with Google OAuth button and validation.",
    files: [
      {
        relPath: "auth/login.html",
        content: `<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Авторизация — Velox App</title>
  <link rel="stylesheet" href="./auth.css" />
</head>
<body>
  <main class="auth-shell">
    <section class="auth-card">
      <div class="auth-tabs">
        <button type="button" class="tab active" data-mode="login">Вход</button>
        <button type="button" class="tab" data-mode="register">Регистрация</button>
      </div>
      <h1 id="authTitle">Добро пожаловать</h1>
      <p class="auth-sub">Войдите в аккаунт для продолжения работы</p>

      <a class="google-btn" href="/auth/google">
        <span>G</span> Войти через Google
      </a>
      <div class="divider"><span>или по Email</span></div>

      <form id="authForm">
        <label id="nameField" style="display:none">
          Имя пользователя
          <input type="text" id="username" placeholder="Alex" />
        </label>
        <label>
          Email
          <input type="email" id="email" required placeholder="you@example.com" />
        </label>
        <label>
          Пароль
          <input type="password" id="password" required minlength="6" placeholder="••••••••" />
        </label>
        <button type="submit" class="submit-btn" id="submitBtn">Войти</button>
      </form>
      <div id="statusMsg" class="status-msg"></div>
    </section>
  </main>
  <script src="./auth.js"></script>
</body>
</html>
`,
      },
      {
        relPath: "auth/auth.css",
        content: `* { box-sizing: border-box; font-family: 'Inter', system-ui, sans-serif; }
body {
  margin: 0;
  min-height: 100vh;
  display: grid;
  place-items: center;
  background: radial-gradient(circle at top left, #1e293b, #090d16 70%);
  color: #f8fafc;
}
.auth-card {
  width: min(400px, 92vw);
  padding: 28px;
  border-radius: 18px;
  background: rgba(15, 23, 42, 0.78);
  border: 1px solid rgba(148, 163, 184, 0.22);
  backdrop-filter: blur(18px);
  box-shadow: 0 24px 60px rgba(0, 0, 0, 0.45);
}
.auth-tabs { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; margin-bottom: 18px; }
.tab {
  padding: 9px;
  border-radius: 10px;
  border: 1px solid transparent;
  background: rgba(255,255,255,0.05);
  color: #94a3b8;
  cursor: pointer;
}
.tab.active { background: #3b82f6; color: #fff; font-weight: 600; }
h1 { margin: 0 0 6px; font-size: 22px; }
.auth-sub { margin: 0 0 18px; color: #94a3b8; font-size: 13px; }
.google-btn {
  display: flex; align-items: center; justify-content: center; gap: 10px;
  padding: 11px; border-radius: 10px; text-decoration: none;
  background: #fff; color: #0f172a; font-weight: 600; font-size: 14px;
}
.divider { text-align: center; margin: 16px 0; font-size: 12px; color: #64748b; }
form { display: flex; flex-direction: column; gap: 12px; }
label { display: flex; flex-direction: column; gap: 5px; font-size: 12.5px; color: #cbd5e1; }
input {
  padding: 10px 12px; border-radius: 9px; border: 1px solid rgba(148,163,184,0.28);
  background: rgba(2, 6, 23, 0.7); color: #f8fafc; outline: none;
}
input:focus { border-color: #3b82f6; }
.submit-btn {
  margin-top: 6px; padding: 11px; border-radius: 10px; border: none;
  background: linear-gradient(135deg, #3b82f6, #2563eb); color: #fff;
  font-weight: 600; cursor: pointer;
}
.status-msg { margin-top: 12px; font-size: 12.5px; min-height: 18px; color: #38bdf8; }
`,
      },
      {
        relPath: "auth/auth.js",
        content: `const tabs = document.querySelectorAll(".tab");
const nameField = document.getElementById("nameField");
const title = document.getElementById("authTitle");
const submitBtn = document.getElementById("submitBtn");
const statusMsg = document.getElementById("statusMsg");
let mode = "login";

tabs.forEach((btn) => {
  btn.addEventListener("click", () => {
    tabs.forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    mode = btn.dataset.mode;
    nameField.style.display = mode === "register" ? "flex" : "none";
    title.textContent = mode === "register" ? "Создать аккаунт" : "Добро пожаловать";
    submitBtn.textContent = mode === "register" ? "Зарегистрироваться" : "Войти";
  });
});

document.getElementById("authForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const email = document.getElementById("email").value.trim();
  const password = document.getElementById("password").value;
  statusMsg.textContent = \`Отправка (\${mode}) для \${email}...\`;
  // Подключите свой backend endpoint: /api/auth/login или /api/auth/register
  console.log({ mode, email, passwordLength: password.length });
});
`,
      },
    ],
  },
  {
    id: "jwt-rest-ts",
    titleRu: "REST API + JWT Middleware (TypeScript / Node.js)",
    titleEn: "REST API + JWT Auth Middleware (TypeScript)",
    tag: "REST + JWT",
    descRu: "HMAC-SHA256 JWT авторизация без тяжёлых зависимостей, роуты /login и /me.",
    descEn: "Zero-dependency HMAC-SHA256 JWT auth middleware and Express router.",
    files: [
      {
        relPath: "api/jwtAuth.ts",
        content: `import crypto from "node:crypto";
import type { Request, Response, NextFunction } from "express";

const SECRET = process.env.JWT_SECRET || "change-me-in-production";

export function signJwt(payload: Record<string, unknown>, ttlSec = 3600): string {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const exp = Math.floor(Date.now() / 1000) + ttlSec;
  const body = Buffer.from(JSON.stringify({ ...payload, exp })).toString("base64url");
  const sig = crypto.createHmac("sha256", SECRET).update(\`\${header}.\${body}\`).digest("base64url");
  return \`\${header}.\${body}.\${sig}\`;
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const auth = req.headers.authorization || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!token) return res.status(401).json({ error: "Unauthorized" });

  const [header, body, sig] = token.split(".");
  if (!header || !body || !sig) return res.status(401).json({ error: "Malformed token" });

  const expected = crypto.createHmac("sha256", SECRET).update(\`\${header}.\${body}\`).digest("base64url");
  if (sig !== expected) return res.status(401).json({ error: "Invalid signature" });

  const parsed = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
  if (parsed.exp && Date.now() / 1000 > parsed.exp) {
    return res.status(401).json({ error: "Token expired" });
  }
  (req as Request & { user?: unknown }).user = parsed;
  next();
}
`,
      },
    ],
  },
  {
    id: "fastapi-starter",
    titleRu: "FastAPI REST Backend + CORS (Python)",
    titleEn: "FastAPI REST Backend + CORS (Python)",
    tag: "Python API",
    descRu: "Готовый асинхронный API на Python FastAPI с healthcheck, auth stub и Pydantic.",
    descEn: "FastAPI async starter with Pydantic models, CORS & auth stub.",
    files: [
      {
        relPath: "api/app.py",
        content: `from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

app = FastAPI(title="Velox API Preset", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

class LoginRequest(BaseModel):
    email: str
    password: str

@app.get("/health")
async def health():
    return {"status": "ok"}

@app.post("/api/auth/login")
async def login(payload: LoginRequest):
    if len(payload.password) < 4:
        raise HTTPException(status_code=400, detail="Password too short")
    return {"ok": True, "email": payload.email, "token": "demo-jwt-token"}
`,
      },
      {
        relPath: "api/requirements.txt",
        content: `fastapi>=0.115.0
uvicorn>=0.32.0
pydantic>=2.0.0
`,
      },
    ],
  },
  {
    id: "telegram-bot-preset",
    titleRu: "Telegram Bot Long-Poll (Node.js)",
    titleEn: "Telegram Bot Long-Poll Starter (Node.js)",
    tag: "Bot API",
    descRu: "Чистый Telegram Bot без сторонних библиотек на встроенном fetch (Node 18+).",
    descEn: "Zero-dependency Telegram Bot API long-polling template using native fetch.",
    files: [
      {
        relPath: "bot/telegram-bot.js",
        content: `const TOKEN = process.env.TELEGRAM_BOT_TOKEN || "";
const API = \`https://api.telegram.org/bot\${TOKEN}\`;

async function call(method, body) {
  const res = await fetch(\`\${API}/\${method}\`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return res.json();
}

async function poll() {
  let offset = 0;
  console.log("Telegram bot polling started...");
  while (true) {
    const data = await call("getUpdates", { offset, timeout: 25 });
    for (const upd of data.result || []) {
      offset = upd.update_id + 1;
      const msg = upd.message;
      if (!msg?.text) continue;
      if (msg.text === "/start") {
        await call("sendMessage", {
          chat_id: msg.chat.id,
          text: "Привет! Бот создан с помощью Velox IDE API Presets.",
        });
      }
    }
  }
}

poll().catch(console.error);
`,
      },
    ],
  },
];

interface ApiPresetsModalProps {
  open: boolean;
  targetDir: string | null;
  workspacePath: string | null;
  language: UiLanguage;
  onClose: () => void;
  onCreatedFiles: (primaryFilePath: string) => void;
  onNotify: (msg: string) => void;
}

export function ApiPresetsModal({
  open,
  targetDir,
  workspacePath,
  language,
  onClose,
  onCreatedFiles,
  onNotify,
}: ApiPresetsModalProps) {
  const isRu = language === "ru";
  const [selectedId, setSelectedId] = useState<string>(API_PRESETS[0].id);
  const [previewIdx, setPreviewIdx] = useState(0);
  const [subFolder, setSubFolder] = useState("");
  const [busy, setBusy] = useState(false);

  const selected = useMemo(
    () => API_PRESETS.find((p) => p.id === selectedId) ?? API_PRESETS[0],
    [selectedId]
  );

  if (!open) return null;

  const baseDir = (targetDir || workspacePath || "").replace(/\\/g, "/").replace(/\/$/, "");
  const effectiveRoot = subFolder.trim()
    ? `${baseDir}/${subFolder.trim().replace(/^\/+|\/+$/g, "")}`
    : baseDir;

  const handleApplyPreset = async () => {
    if (!effectiveRoot) {
      onNotify(isRu ? "Сначала откройте рабочую папку" : "Open a workspace folder first");
      return;
    }
    setBusy(true);
    try {
      let firstCreated = "";
      for (const f of selected.files) {
        const fullPath = `${effectiveRoot}/${f.relPath}`;
        const dir = fullPath.slice(0, fullPath.lastIndexOf("/"));
        await fsApi.createDirectory(dir);
        await fsApi.writeFile(fullPath, f.content);
        if (!firstCreated) firstCreated = fullPath;
      }
      onNotify(
        isRu
          ? `Создано файлов (${selected.files.length}) из пресета «${selected.titleRu}»`
          : `Created ${selected.files.length} files from preset`
      );
      onCreatedFiles(firstCreated);
      onClose();
    } catch (err) {
      onNotify(String(err));
    } finally {
      setBusy(false);
    }
  };

  const activeFile = selected.files[previewIdx] ?? selected.files[0];

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="idea-modal exp-large-modal" onClick={(e) => e.stopPropagation()}>
        <div className="idea-modal-header">
          <div className="idea-modal-title">
            <FlaskConical size={16} color="#a855f7" />
            <span>{isRu ? "Пресеты API (Конструктор кода)" : "API Presets Generator"}</span>
            <span className="exp-badge">{isRu ? "ЭКСПЕРИМЕНТ · PC" : "EXPERIMENTAL · PC"}</span>
          </div>
          <button type="button" className="icon-btn" onClick={onClose}>
            <X size={15} />
          </button>
        </div>

        <div className="exp-presets-grid">
          <div className="exp-presets-list">
            {API_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                className={`exp-preset-item ${selectedId === preset.id ? "active" : ""}`}
                onClick={() => {
                  setSelectedId(preset.id);
                  setPreviewIdx(0);
                }}
              >
                <div className="exp-preset-head">
                  {preset.id.includes("google") ? (
                    <KeyRound size={14} color="#3b82f6" />
                  ) : preset.id.includes("html") ? (
                    <Globe size={14} color="#22c55e" />
                  ) : preset.id.includes("telegram") ? (
                    <MessageSquare size={14} color="#38bdf8" />
                  ) : (
                    <Sparkles size={14} color="#a855f7" />
                  )}
                  <strong>{isRu ? preset.titleRu : preset.titleEn}</strong>
                </div>
                <span className="exp-preset-desc">{isRu ? preset.descRu : preset.descEn}</span>
                <div className="exp-preset-meta">
                  <span className="exp-badge">{preset.tag}</span>
                  <span>{preset.files.length} files</span>
                </div>
              </button>
            ))}
          </div>

          <div className="exp-preset-preview">
            <div className="exp-target-bar">
              <div style={{ display: "flex", alignItems: "center", gap: 6, flex: 1 }}>
                <FolderPlus size={14} color="var(--accent)" />
                <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
                  {isRu ? "Папка:" : "Target:"}
                </span>
                <code style={{ fontSize: 11.5 }}>{effectiveRoot || "—"}</code>
              </div>
              <input
                type="text"
                className="setting-text-input"
                style={{ width: 170, fontSize: 12 }}
                value={subFolder}
                onChange={(e) => setSubFolder(e.target.value)}
                placeholder={isRu ? "Подпапка (опц.)" : "Subfolder (optional)"}
              />
            </div>

            <div className="exp-file-tabs">
              {selected.files.map((f, idx) => (
                <button
                  key={f.relPath}
                  type="button"
                  className={`exp-file-tab ${previewIdx === idx ? "active" : ""}`}
                  onClick={() => setPreviewIdx(idx)}
                >
                  {f.relPath}
                </button>
              ))}
            </div>

            <pre className="exp-code-preview">{activeFile?.content}</pre>
          </div>
        </div>

        <div className="idea-modal-footer">
          <button type="button" className="secondary-btn" onClick={onClose}>
            {isRu ? "Отмена" : "Cancel"}
          </button>
          <button
            type="button"
            className="primary-btn"
            disabled={busy || !effectiveRoot}
            onClick={() => void handleApplyPreset()}
          >
            <Check size={14} />
            <span>
              {busy
                ? isRu
                  ? "Создаём файлы..."
                  : "Generating..."
                : isRu
                ? `Создать в проекте (${selected.files.length})`
                : `Generate Preset (${selected.files.length})`}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
