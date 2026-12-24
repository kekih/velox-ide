import { useCallback, useEffect, useState } from "react";
import {
  Check,
  Copy,
  ExternalLink,
  Globe,
  KeyRound,
  Play,
  RefreshCw,
  Server,
  Smartphone,
  Square,
  Users,
} from "lucide-react";
import { webServerApi } from "../api/tauri";
import type { UiLanguage, WebServerStatus } from "../types";

interface VeloxWebSettingsTabProps {
  language: UiLanguage;
  onNotify: (msg: string) => void;
}

function randomPassword(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  let out = "";
  for (let i = 0; i < 12; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export function VeloxWebSettingsTab({
  language,
  onNotify,
}: VeloxWebSettingsTabProps) {
  const isRu = language === "ru";
  const [status, setStatus] = useState<WebServerStatus | null>(null);
  const [port, setPort] = useState<number>(
    () => Number(localStorage.getItem("velox.webPort")) || 8484
  );
  const [bindAll, setBindAll] = useState<boolean>(
    () => localStorage.getItem("velox.webBindAll") === "1"
  );
  const [password, setPassword] = useState<string>(
    () => localStorage.getItem("velox.webPassword") || randomPassword()
  );
  const [autoStart, setAutoStart] = useState<boolean>(
    () => localStorage.getItem("velox.webAutoStart") === "1"
  );
  const [busy, setBusy] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const s = await webServerApi.status();
      setStatus(s);
      if (s.running) {
        setPort(s.port);
        setBindAll(s.bindAll);
        if (s.password) setPassword(s.password);
      }
    } catch {
      // Ignore
    }
  }, []);

  useEffect(() => {
    void refresh();
    const t = window.setInterval(() => {
      void refresh();
    }, 3000);
    return () => window.clearInterval(t);
  }, [refresh]);

  useEffect(() => {
    localStorage.setItem("velox.webPort", String(port));
  }, [port]);

  useEffect(() => {
    localStorage.setItem("velox.webBindAll", bindAll ? "1" : "0");
  }, [bindAll]);

  useEffect(() => {
    localStorage.setItem("velox.webPassword", password);
  }, [password]);

  useEffect(() => {
    localStorage.setItem("velox.webAutoStart", autoStart ? "1" : "0");
  }, [autoStart]);

  const handleStart = async () => {
    setBusy(true);
    try {
      const s = await webServerApi.start({
        port: Math.max(1024, Math.min(65535, port || 8484)),
        bindAll,
        password: password.trim() || undefined,
      });
      setStatus(s);
      if (s.password) setPassword(s.password);
      onNotify(
        isRu
          ? `Velox Web (code-server) запущен на порту ${s.port}`
          : `Velox Web server started on port ${s.port}`
      );
    } catch (err) {
      onNotify(String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleStop = async () => {
    setBusy(true);
    try {
      const s = await webServerApi.stop();
      setStatus(s);
      onNotify(isRu ? "Velox Web сервер остановлен" : "Velox Web server stopped");
    } catch (err) {
      onNotify(String(err));
    } finally {
      setBusy(false);
    }
  };

  const openInBrowser = (url: string) => {
    const bridge = (
      window as unknown as {
        VeloxAndroidUpdater?: { openUrl?: (u: string) => void };
      }
    ).VeloxAndroidUpdater;
    if (bridge?.openUrl) bridge.openUrl(url);
    else window.open(url, "_blank", "noopener,noreferrer");
  };

  const copyText = (key: string, txt: string) => {
    void navigator.clipboard?.writeText(txt);
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey(null), 1600);
  };

  return (
    <section className="settings-section">
      <div className="settings-section-head">
        <h3>
          {isRu
            ? "Velox Web — локальный code-server в браузере (Android Exclusive)"
            : "Velox Web — Local Browser code-server (Android Exclusive)"}
        </h3>
        <span className="github-ai-badge">
          <Smartphone size={11} />
          <span>{isRu ? "Только для телефонов" : "Phone Exclusive"}</span>
        </span>
      </div>

      <div className="velox-web-status-card">
        <div className="velox-web-status-top">
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <Server
              size={20}
              color={status?.running ? "#3ddc84" : "var(--text-muted)"}
            />
            <div>
              <strong>
                {status?.running
                  ? isRu
                    ? `Сервер запущен · порт ${status.port}`
                    : `Server Running · port ${status.port}`
                  : isRu
                  ? "Velox Web сервер остановлен"
                  : "Velox Web Server Stopped"}
              </strong>
              <div className="setting-desc" style={{ maxWidth: "none" }}>
                {isRu
                  ? "Запускает полноценную IDE локально на телефоне, чтобы вы могли открывать и редактировать проекты в Chrome / любом браузере."
                  : "Serves full Velox IDE locally from your phone so you can code inside Chrome or any browser."}
              </div>
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            {status?.running && (
              <span className="github-meta-pill">
                <Users size={11} />
                <span>{status.activeClients}</span>
              </span>
            )}
            {!status?.running ? (
              <button
                className="primary-btn"
                disabled={busy}
                onClick={() => void handleStart()}
              >
                <Play size={13} fill="currentColor" />
                <span>{isRu ? "Запустить сервер" : "Start Server"}</span>
              </button>
            ) : (
              <button
                className="secondary-btn"
                disabled={busy}
                onClick={() => void handleStop()}
              >
                <Square size={12} color="var(--red)" fill="currentColor" />
                <span>{isRu ? "Остановить" : "Stop"}</span>
              </button>
            )}
          </div>
        </div>

        {status?.running && status.localUrl && (
          <div className="velox-web-urls">
            <div className="velox-web-url-row">
              <code>{status.localUrl}</code>
              <button
                className="primary-btn mini"
                onClick={() => openInBrowser(status.localUrl)}
              >
                <ExternalLink size={12} />
                <span>
                  {isRu ? "Открыть в браузере" : "Open in Browser"}
                </span>
              </button>
              <button
                className="secondary-btn mini"
                onClick={() => copyText("local", status.localUrl)}
              >
                {copiedKey === "local" ? <Check size={12} /> : <Copy size={12} />}
              </button>
            </div>

            {status.lanUrl && (
              <div className="velox-web-url-row">
                <Globe size={13} color="var(--accent)" />
                <code>{status.lanUrl}</code>
                <button
                  className="secondary-btn mini"
                  onClick={() => copyText("lan", status.lanUrl!)}
                >
                  {copiedKey === "lan" ? <Check size={12} /> : <Copy size={12} />}
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="setting-row">
        <div>
          <div className="setting-label">
            {isRu ? "Порт веб-сервера" : "Web Server Port"}
          </div>
          <div className="setting-desc">
            {isRu
              ? "Локальный HTTP + WebSocket порт (по умолчанию 8484)."
              : "Local HTTP + WebSocket port (default 8484)."}
          </div>
        </div>
        <input
          type="number"
          className="setting-number-input"
          min={1024}
          max={65535}
          value={port}
          onChange={(e) => setPort(Number(e.target.value) || 8484)}
        />
      </div>

      <div className="setting-row">
        <div>
          <div className="setting-label">
            {isRu
              ? "Разрешить доступ по Wi-Fi (0.0.0.0)"
              : "Allow Wi-Fi LAN Access (0.0.0.0)"}
          </div>
          <div className="setting-desc">
            {isRu
              ? "Если включено, можно открыть IDE с телефона в браузере на другом ПК или планшете в той же сети Wi-Fi."
              : "Bind on 0.0.0.0 so other devices on your Wi-Fi can open Velox Web using your phone's IP."}
          </div>
        </div>
        <input
          type="checkbox"
          checked={bindAll}
          onChange={(e) => setBindAll(e.target.checked)}
        />
      </div>

      <div className="setting-row">
        <div>
          <div className="setting-label">
            {isRu ? "Пароль / Токен доступа" : "Access Password / Token"}
          </div>
          <div className="setting-desc">
            {isRu
              ? "Требуется при входе в браузере без ?token= ссылки (как в code-server)."
              : "Required to unlock Velox Web in any browser (just like code-server)."}
          </div>
        </div>
        <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
          <KeyRound size={14} color="var(--accent)" />
          <input
            type="text"
            className="setting-text-input"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <button
            className="secondary-btn mini"
            onClick={() => setPassword(randomPassword())}
            title={isRu ? "Сгенерировать новый" : "Generate new"}
          >
            <RefreshCw size={12} />
          </button>
        </div>
      </div>

      <div className="setting-row">
        <div>
          <div className="setting-label">
            {isRu
              ? "Автозапуск Velox Web при старте приложения"
              : "Auto-start Velox Web on app launch"}
          </div>
          <div className="setting-desc">
            {isRu
              ? "Автоматически поднимает локальный code-server при открытии Velox IDE на телефоне."
              : "Automatically starts the local browser server whenever Velox IDE opens on your phone."}
          </div>
        </div>
        <input
          type="checkbox"
          checked={autoStart}
          onChange={(e) => setAutoStart(e.target.checked)}
        />
      </div>
    </section>
  );
}
