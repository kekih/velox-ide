import { invoke as tauriInvoke } from "@tauri-apps/api/core";
import { listen as tauriListen } from "@tauri-apps/api/event";

const WEB_TOKEN_STORAGE_KEY = "velox.webToken";

export function isTauriRuntime(): boolean {
  return (
    typeof window !== "undefined" &&
    ("__TAURI_INTERNALS__" in window || "__TAURI__" in window)
  );
}

export function isVeloxWebClient(): boolean {
  return !isTauriRuntime();
}

export function getWebToken(): string {
  if (typeof window === "undefined") return "";
  try {
    const params = new URLSearchParams(window.location.search);
    const urlTok = params.get("token");
    if (urlTok && urlTok.trim()) {
      const clean = urlTok.trim();
      localStorage.setItem(WEB_TOKEN_STORAGE_KEY, clean);
      params.delete("token");
      const nextSearch = params.toString();
      const nextUrl = `${window.location.pathname}${
        nextSearch ? `?${nextSearch}` : ""
      }${window.location.hash}`;
      window.history.replaceState(null, "", nextUrl);
      return clean;
    }
  } catch {
    // Ignore URL parse error
  }
  return localStorage.getItem(WEB_TOKEN_STORAGE_KEY) || "";
}

export function setWebToken(token: string): void {
  localStorage.setItem(WEB_TOKEN_STORAGE_KEY, token.trim());
}

export function clearWebToken(): void {
  localStorage.removeItem(WEB_TOKEN_STORAGE_KEY);
}

export interface WebPingSsoInfo {
  passwordEnabled?: boolean;
  oidcEnabled?: boolean;
  oidcProviderName?: string;
  tailscaleSsoEnabled?: boolean;
  tailscaleEligible?: boolean;
  proxySsoEnabled?: boolean;
}

export interface WebPingUserInfo {
  login: string;
  name: string;
  email?: string;
  method: string;
}

export interface WebPingResult {
  ok: boolean;
  mode?: "velox-web" | "velox-server";
  authorized: boolean;
  version: string;
  user?: WebPingUserInfo | null;
  networkPolicy?: string;
  clientIp?: string;
  clientNetwork?: "loopback" | "lan" | "tailscale";
  sso?: WebPingSsoInfo;
}

export async function checkWebPing(): Promise<WebPingResult> {
  const token = getWebToken();
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  const resp = await fetch("/api/velox/ping", {
    headers,
    credentials: "same-origin",
  });
  if (resp.status === 403) {
    throw new Error("Доступ запрещён: разрешена только локальная сеть (LAN) и Tailscale.");
  }
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  return (await resp.json()) as WebPingResult;
}

export async function loginWebPassword(password: string): Promise<boolean> {
  const resp = await fetch("/api/velox/auth", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "same-origin",
    body: JSON.stringify({ password }),
  });
  if (!resp.ok) return false;
  const data = (await resp.json()) as { ok: boolean; token?: string };
  if (data.ok && data.token) {
    setWebToken(data.token);
    reconnectWebEventSocket();
    return true;
  }
  return false;
}

export async function loginTailscaleSso(): Promise<{ ok: boolean; error?: string }> {
  const resp = await fetch("/api/velox/sso/tailscale", {
    method: "POST",
    credentials: "same-origin",
  });
  const data = (await resp.json().catch(() => ({ ok: false }))) as {
    ok: boolean;
    token?: string;
    error?: string;
  };
  if (resp.ok && data.ok && data.token) {
    setWebToken(data.token);
    reconnectWebEventSocket();
    return { ok: true };
  }
  return { ok: false, error: data.error || `HTTP ${resp.status}` };
}

export async function loginProxySso(): Promise<{ ok: boolean; error?: string }> {
  const resp = await fetch("/api/velox/sso/proxy", {
    method: "POST",
    credentials: "same-origin",
  });
  const data = (await resp.json().catch(() => ({ ok: false }))) as {
    ok: boolean;
    token?: string;
    error?: string;
  };
  if (resp.ok && data.ok && data.token) {
    setWebToken(data.token);
    reconnectWebEventSocket();
    return { ok: true };
  }
  return { ok: false, error: data.error || `HTTP ${resp.status}` };
}

export async function logoutWebSession(): Promise<void> {
  await fetch("/api/velox/logout", {
    method: "POST",
    credentials: "same-origin",
  }).catch(() => {});
  clearWebToken();
  if (wsConn) {
    try {
      wsConn.close();
    } catch {
      // Ignore
    }
    wsConn = null;
  }
  window.dispatchEvent(new CustomEvent("velox-web-auth-required"));
}

export async function invokeCmd<T>(
  cmd: string,
  args?: Record<string, unknown>
): Promise<T> {
  if (isTauriRuntime()) {
    return await tauriInvoke<T>(cmd, args);
  }
  const token = getWebToken();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const resp = await fetch("/api/velox/rpc", {
    method: "POST",
    headers,
    credentials: "same-origin",
    body: JSON.stringify({ cmd, args: args ?? {} }),
  });
  if (resp.status === 401 || resp.status === 403) {
    window.dispatchEvent(new CustomEvent("velox-web-auth-required"));
    throw new Error(
      resp.status === 403
        ? "Access denied: Local Network & Tailscale only"
        : "Velox authentication required"
    );
  }
  const parsed = (await resp.json()) as {
    ok: boolean;
    data?: T;
    error?: string;
  };
  if (!parsed.ok) {
    throw new Error(parsed.error || `Command '${cmd}' failed`);
  }
  return parsed.data as T;
}

type EventCallback = (event: { payload: unknown }) => void;

const webListeners = new Map<string, Set<EventCallback>>();
let wsConn: WebSocket | null = null;
let wsReconnectTimer: number | null = null;

export function reconnectWebEventSocket(): void {
  if (isTauriRuntime()) return;
  if (wsConn) {
    try {
      wsConn.close();
    } catch {
      // Ignore
    }
    wsConn = null;
  }
  ensureWebEventSocket();
}

function ensureWebEventSocket(): void {
  if (isTauriRuntime() || typeof window === "undefined") return;
  if (
    wsConn &&
    (wsConn.readyState === WebSocket.OPEN ||
      wsConn.readyState === WebSocket.CONNECTING)
  ) {
    return;
  }
  const token = getWebToken();
  const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
  const url = `${proto}//${window.location.host}/api/velox/ws${
    token ? `?token=${encodeURIComponent(token)}` : ""
  }`;
  try {
    wsConn = new WebSocket(url);
    wsConn.onmessage = (msgEv) => {
      try {
        const frame = JSON.parse(String(msgEv.data)) as {
          event: string;
          payload: unknown;
        };
        const set = webListeners.get(frame.event);
        if (set) {
          for (const cb of set) {
            cb({ payload: frame.payload });
          }
        }
      } catch {
        // Ignore malformed event
      }
    };
    wsConn.onclose = () => {
      wsConn = null;
      if (webListeners.size > 0 && !wsReconnectTimer) {
        wsReconnectTimer = window.setTimeout(() => {
          wsReconnectTimer = null;
          ensureWebEventSocket();
        }, 1800);
      }
    };
  } catch {
    // Retry on next event subscription
  }
}

export async function listenEvent<T>(
  eventName: string,
  handler: (event: { payload: T }) => void
): Promise<() => void> {
  if (isTauriRuntime()) {
    return await tauriListen<T>(eventName, handler);
  }
  let set = webListeners.get(eventName);
  if (!set) {
    set = new Set();
    webListeners.set(eventName, set);
  }
  const wrapped = handler as unknown as EventCallback;
  set.add(wrapped);
  ensureWebEventSocket();

  return () => {
    const cur = webListeners.get(eventName);
    if (cur) {
      cur.delete(wrapped);
      if (cur.size === 0) webListeners.delete(eventName);
    }
  };
}
