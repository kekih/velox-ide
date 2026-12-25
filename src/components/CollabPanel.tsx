import { useEffect, useMemo, useRef, useState } from "react";
import {
  AtSign,
  Check,
  Copy,
  FileCode2,
  FolderLock,
  Globe,
  Hash,
  Lock,
  MessageSquare,
  Send,
  Shield,
  Users,
  Wifi,
  WifiOff,
} from "lucide-react";
import { collabApi } from "../api/tauri";
import type {
  CollabMemberAclOverride,
  CollabSnapshot,
  QuickFileItem,
  UiLanguage,
} from "../types";

interface CollabPanelProps {
  workspacePath: string | null;
  workspaceFiles: QuickFileItem[];
  collab: CollabSnapshot;
  unreadChatCount: number;
  showPointers: boolean;
  language: UiLanguage;
  onToggleShowPointers: () => void;
  onClearUnread: () => void;
  onOpenTaggedFile: (relPath: string) => void;
  onOpenExplorer?: () => void;
  onNotify: (msg: string) => void;
}

export function CollabPanel({
  workspacePath,
  workspaceFiles,
  collab,
  unreadChatCount,
  showPointers,
  language,
  onToggleShowPointers,
  onClearUnread,
  onOpenTaggedFile,
  onOpenExplorer,
  onNotify,
}: CollabPanelProps) {
  const isRu = language === "ru";
  const [subTab, setSubTab] = useState<"session" | "chat" | "access">(
    collab.active ? "chat" : "session"
  );
  const [modeChoice, setModeChoice] = useState<"host" | "join">("host");

  // Host form
  const [displayName, setDisplayName] = useState(
    () => localStorage.getItem("velox.collabName") || "Developer"
  );
  const [hostPort, setHostPort] = useState(9475);
  const [roomToken, setRoomToken] = useState("");
  const [draftAccessMode, setDraftAccessMode] = useState<"all" | "selected">("all");
  const [draftAllowedPaths, setDraftAllowedPaths] = useState<string[]>([]);

  // Join form
  const [joinUrl, setJoinUrl] = useState("ws://192.168.1.2:9475");
  const [joinToken, setJoinToken] = useState("");
  const [busy, setBusy] = useState(false);

  // ACL editing when Host is live
  const [fileSearch, setFileSearch] = useState("");
  const [memberDrafts, setMemberDrafts] = useState<
    Record<string, CollabMemberAclOverride>
  >({});

  // Chat state with @person and #file tagging
  const [chatText, setChatText] = useState("");
  const [pickerMode, setPickerMode] = useState<"person" | "file" | null>(null);
  const [pickerQuery, setPickerQuery] = useState("");
  const [copiedInvite, setCopiedInvite] = useState(false);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    localStorage.setItem("velox.collabName", displayName);
  }, [displayName]);

  useEffect(() => {
    if (collab.active) {
      setDraftAccessMode(collab.accessMode === "selected" ? "selected" : "all");
      setDraftAllowedPaths(collab.allowedPaths ?? []);
      const nextDrafts: Record<string, CollabMemberAclOverride> = {};
      for (const p of collab.participants) {
        if (p.id === "host") continue;
        nextDrafts[p.id] = {
          memberId: p.id,
          role: p.role === "viewer" ? "viewer" : "editor",
          customAccessMode:
            p.customAccessMode === "all" || p.customAccessMode === "selected"
              ? p.customAccessMode
              : null,
          customPaths: p.customPaths ?? [],
        };
      }
      setMemberDrafts(nextDrafts);
    }
  }, [collab.active, collab.accessMode, collab.allowedPaths, collab.participants]);

  useEffect(() => {
    if (subTab === "chat") {
      onClearUnread();
      chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [subTab, collab.chat.length, onClearUnread]);

  const knownFiles = useMemo(() => {
    if (collab.active) {
      return collab.allowedFiles;
    }
    return workspaceFiles.map((f) => f.relativePath);
  }, [collab.active, collab.allowedFiles, workspaceFiles]);

  const filteredFilesForAcl = useMemo(() => {
    const q = fileSearch.trim().toLowerCase();
    const list = workspaceFiles.map((f) => f.relativePath);
    if (!q) return list.slice(0, 120);
    return list.filter((p) => p.toLowerCase().includes(q)).slice(0, 120);
  }, [workspaceFiles, fileSearch]);

  const filteredTagItems = useMemo(() => {
    const q = pickerQuery.toLowerCase();
    if (pickerMode === "person") {
      return collab.participants
        .filter((p) => p.name.toLowerCase().includes(q))
        .slice(0, 8);
    }
    if (pickerMode === "file") {
      return knownFiles.filter((f) => f.toLowerCase().includes(q)).slice(0, 10);
    }
    return [];
  }, [pickerMode, pickerQuery, collab.participants, knownFiles]);

  const handleChatInputChange = (val: string) => {
    setChatText(val);
    const matchPerson = /(?:^|\s)@([^\s#]*)$/.exec(val);
    if (matchPerson) {
      setPickerMode("person");
      setPickerQuery(matchPerson[1]);
      return;
    }
    const matchFile = /(?:^|\s)#([^\s@]*)$/.exec(val);
    if (matchFile) {
      setPickerMode("file");
      setPickerQuery(matchFile[1]);
      return;
    }
    setPickerMode(null);
  };

  const insertTag = (kind: "person" | "file", value: string) => {
    const cleanVal =
      kind === "person" ? `@${value.replace(/\s+/g, "_")} ` : `#${value} `;
    const regex = kind === "person" ? /(^|\s)@([^\s#]*)$/ : /(^|\s)#([^\s@]*)$/;
    if (regex.test(chatText)) {
      setChatText(chatText.replace(regex, `$1${cleanVal}`));
    } else {
      const sep = chatText && !chatText.endsWith(" ") ? " " : "";
      setChatText(`${chatText}${sep}${cleanVal}`);
    }
    setPickerMode(null);
    inputRef.current?.focus();
  };

  const handleSendChat = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = chatText.trim();
    if (!trimmed) return;
    const mentions = Array.from(trimmed.matchAll(/@([A-Za-zА-Яа-яёЁ0-9_.-]+)/g)).map(
      (m) => m[1]
    );
    const fileTags = Array.from(trimmed.matchAll(/#([^\s@#,;!?]+)/g)).map(
      (m) => m[1]
    );
    try {
      await collabApi.sendChat(trimmed, mentions, fileTags);
      setChatText("");
      setPickerMode(null);
    } catch (err) {
      onNotify(String(err));
    }
  };

  const startHost = async () => {
    if (!workspacePath) {
      onNotify(isRu ? "Сначала откройте папку проекта." : "Open a project folder first.");
      return;
    }
    setBusy(true);
    try {
      await collabApi.hostStart({
        workspacePath,
        displayName: displayName.trim() || "Host",
        port: hostPort || 9475,
        token: roomToken.trim(),
        accessMode: draftAccessMode,
        allowedPaths: draftAllowedPaths,
      });
      setSubTab("session");
      onNotify(isRu ? "Сессия коллаборации запущена!" : "Collaboration session started!");
    } catch (err) {
      onNotify(String(err));
    } finally {
      setBusy(false);
    }
  };

  const joinRoom = async () => {
    if (!joinUrl.trim()) return;
    setBusy(true);
    try {
      await collabApi.join({
        url: joinUrl.trim(),
        displayName: displayName.trim() || "Guest",
        token: joinToken.trim(),
      });
      setSubTab("chat");
      onNotify(isRu ? "Подключено к сессии команды!" : "Connected to team session!");
    } catch (err) {
      onNotify(String(err));
    } finally {
      setBusy(false);
    }
  };

  const applyHostAcl = async () => {
    try {
      await collabApi.hostUpdateAcl({
        accessMode: draftAccessMode,
        allowedPaths: draftAllowedPaths,
        memberOverrides: Object.values(memberDrafts),
      });
      onNotify(
        isRu
          ? "Права доступа к файлам обновлены для участников."
          : "Updated file access permissions for participants."
      );
    } catch (err) {
      onNotify(String(err));
    }
  };

  const renderMessageContent = (text: string) => {
    const tokens = text.split(/(\s+)/);
    return tokens.map((tok, i) => {
      if (/^@[A-Za-zА-Яа-яёЁ0-9_.-]+$/.test(tok)) {
        return (
          <span key={i} className="collab-mention-pill">
            {tok}
          </span>
        );
      }
      if (/^#[^\s@#,;!?]+$/.test(tok)) {
        const rel = tok.slice(1);
        return (
          <button
            key={i}
            type="button"
            className="collab-file-chip"
            onClick={() => onOpenTaggedFile(rel)}
            title={
              isRu
                ? `Нажмите, чтобы открыть файл ${rel}`
                : `Click to open ${rel}`
            }
          >
            <FileCode2 size={11} />
            <span>{rel}</span>
          </button>
        );
      }
      return <span key={i}>{tok}</span>;
    });
  };

  return (
    <div className="sidebar-pane collab-panel">
      <div className="sidebar-header">
        <span className="sidebar-title">
          <Users size={12} /> {isRu ? "КОЛЛАБОРАЦИЯ" : "COLLABORATION"}
        </span>
        {collab.active && (
          <span
            className={`collab-live-badge ${
              collab.reconnecting ? "reconnecting" : ""
            }`}
          >
            <Wifi size={11} />
            <span>
              {collab.reconnecting
                ? isRu
                  ? "RECONNECT..."
                  : "RECONNECT..."
                : collab.mode === "host"
                ? "HOST"
                : "GUEST"}
            </span>
          </span>
        )}
      </div>

      <div className="collab-subtabs">
        <button
          className={`collab-subtab ${subTab === "session" ? "active" : ""}`}
          onClick={() => setSubTab("session")}
        >
          <Globe size={12} />
          <span>{isRu ? "Сессия" : "Session"}</span>
        </button>
        <button
          className={`collab-subtab ${subTab === "chat" ? "active" : ""}`}
          onClick={() => setSubTab("chat")}
        >
          <MessageSquare size={12} />
          <span>{isRu ? "Чат" : "Chat"}</span>
          {unreadChatCount > 0 && (
            <span className="collab-unread-pill">{unreadChatCount}</span>
          )}
        </button>
        <button
          className={`collab-subtab ${subTab === "access" ? "active" : ""}`}
          onClick={() => setSubTab("access")}
        >
          <FolderLock size={12} />
          <span>{isRu ? "Файлы и доступ" : "Access"}</span>
        </button>
      </div>

      {subTab === "session" && (
        <div className="collab-scroll">
          {collab.active ? (
            <>
              <div className="collab-card">
                <div className="collab-card-head">
                  <strong>{collab.projectName}</strong>
                  <span className="collab-role-tag">
                    {collab.mode === "host"
                      ? isRu
                        ? "Владелец"
                        : "Host"
                      : isRu
                      ? "Участник"
                      : "Guest"}
                  </span>
                </div>
                <div className="collab-url-row">
                  <code>{collab.joinUrl}</code>
                  <button
                    className="secondary-btn mini"
                    onClick={() => {
                      const invite = collab.token
                        ? `${collab.joinUrl} (token: ${collab.token})`
                        : collab.joinUrl;
                      void navigator.clipboard.writeText(invite);
                      setCopiedInvite(true);
                      setTimeout(() => setCopiedInvite(false), 1800);
                    }}
                  >
                    {copiedInvite ? <Check size={12} /> : <Copy size={12} />}
                  </button>
                </div>
                <p className="collab-hint">
                  {isRu
                    ? "Отправьте этот ws:// адрес другу в одной сети (LAN / Radmin / ZeroTier / Tailscale) или через туннель."
                    : "Share this ws:// address over LAN, ZeroTier/Tailscale, or tunnel."}
                </p>
                <label className="collab-toggle-row">
                  <input
                    type="checkbox"
                    checked={showPointers}
                    onChange={onToggleShowPointers}
                  />
                  <span>
                    {isRu
                      ? "Показывать курсоры, нажатия и тапы"
                      : "Show live cursors, clicks & phone taps"}
                  </span>
                </label>
                {onOpenExplorer && (
                  <button
                    className="primary-btn full-width"
                    onClick={onOpenExplorer}
                  >
                    <FileCode2 size={13} />
                    <span>
                      {isRu
                        ? "Открыть общий Workspace (Проводник)"
                        : "Open Shared Workspace Explorer"}
                    </span>
                  </button>
                )}
                <button
                  className="secondary-btn full-width"
                  onClick={() => void collabApi.stop()}
                >
                  <WifiOff size={13} />
                  <span>
                    {collab.mode === "host"
                      ? isRu
                        ? "Остановить сервер"
                        : "Stop Hosting"
                      : isRu
                      ? "Отключиться"
                      : "Disconnect"}
                  </span>
                </button>
              </div>

              <div className="collab-section-title">
                {isRu
                  ? `Участники (${collab.participants.length})`
                  : `Participants (${collab.participants.length})`}
              </div>
              <div className="collab-member-list">
                {collab.participants.map((p) => (
                  <div key={p.id} className="collab-member-row">
                    <span
                      className="collab-avatar"
                      style={{ background: p.color }}
                    >
                      {p.name.charAt(0).toUpperCase()}
                    </span>
                    <div className="collab-member-info">
                      <strong>
                        {p.name}
                        {p.id === collab.selfId
                          ? isRu
                            ? " (Вы)"
                            : " (You)"
                          : ""}
                      </strong>
                      <span>
                        {p.activeFile
                          ? p.activeFile
                          : p.role.toUpperCase()}
                      </span>
                    </div>
                    <span className="collab-role-chip">{p.role}</span>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <>
              <div className="collab-field">
                <label>{isRu ? "Ваше имя" : "Display Name"}</label>
                <input
                  type="text"
                  className="setting-text-input"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                />
              </div>

              <div className="ai-mode-switch" style={{ width: "100%", display: "flex" }}>
                <button
                  className={`ai-mode-btn ${modeChoice === "host" ? "active" : ""}`}
                  style={{ flex: 1 }}
                  onClick={() => setModeChoice("host")}
                >
                  {isRu ? "Создать (Host)" : "Host Room"}
                </button>
                <button
                  className={`ai-mode-btn ${modeChoice === "join" ? "active" : ""}`}
                  style={{ flex: 1 }}
                  onClick={() => setModeChoice("join")}
                >
                  {isRu ? "Войти (Join)" : "Join Friend"}
                </button>
              </div>

              {modeChoice === "host" ? (
                <div className="collab-form">
                  <div className="collab-field">
                    <label>{isRu ? "Порт WebSocket" : "Port"}</label>
                    <input
                      type="number"
                      className="setting-text-input"
                      value={hostPort}
                      onChange={(e) => setHostPort(Number(e.target.value) || 9475)}
                    />
                  </div>
                  <div className="collab-field">
                    <label>
                      {isRu ? "Пароль / токен (опц.)" : "Password / Token (opt.)"}
                    </label>
                    <input
                      type="text"
                      className="setting-text-input"
                      placeholder="1234"
                      value={roomToken}
                      onChange={(e) => setRoomToken(e.target.value)}
                    />
                  </div>
                  <div className="collab-field">
                    <label>{isRu ? "Начальный доступ" : "Initial Access"}</label>
                    <select
                      className="select-input"
                      value={draftAccessMode}
                      onChange={(e) =>
                        setDraftAccessMode(
                          e.target.value === "selected" ? "selected" : "all"
                        )
                      }
                    >
                      <option value="all">
                        {isRu ? "Весь проект" : "Entire Project"}
                      </option>
                      <option value="selected">
                        {isRu ? "Только выбранные файлы" : "Selected Files Only"}
                      </option>
                    </select>
                  </div>
                  <button
                    className="primary-btn full-width"
                    disabled={busy || !workspacePath}
                    onClick={() => void startHost()}
                  >
                    <Users size={14} />
                    <span>
                      {isRu ? "Открыть проект для друзей" : "Start Collaboration Host"}
                    </span>
                  </button>
                </div>
              ) : (
                <div className="collab-form">
                  <div className="collab-field">
                    <label>{isRu ? "Адрес комнаты (ws://...)" : "Room URL"}</label>
                    <input
                      type="text"
                      className="setting-text-input"
                      placeholder="ws://192.168.1.42:9475"
                      value={joinUrl}
                      onChange={(e) => setJoinUrl(e.target.value)}
                    />
                  </div>
                  <div className="collab-field">
                    <label>{isRu ? "Пароль / токен (если есть)" : "Token"}</label>
                    <input
                      type="text"
                      className="setting-text-input"
                      value={joinToken}
                      onChange={(e) => setJoinToken(e.target.value)}
                    />
                  </div>
                  <button
                    className="primary-btn full-width"
                    disabled={busy || !joinUrl.trim()}
                    onClick={() => void joinRoom()}
                  >
                    <Wifi size={14} />
                    <span>{isRu ? "Подключиться" : "Join Session"}</span>
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {subTab === "chat" && (
        <div className="collab-chat-wrap">
          <div className="collab-chat-messages">
            {!collab.active ? (
              <div className="collab-empty">
                <MessageSquare size={22} color="var(--text-muted)" />
                <span>
                  {isRu
                    ? "Запустите сессию или подключитесь к другу, чтобы общаться и тегать файлы (#файл) и людей (@имя)."
                    : "Start or join a Collab session to chat and tag @people or #files."}
                </span>
              </div>
            ) : collab.chat.length === 0 ? (
              <div className="collab-empty">
                <span>
                  {isRu
                    ? "Напишите сообщение. Используйте @ для тега участника или # для ссылки на файл."
                    : "Say hello! Type @ to mention a teammate or # to link a file."}
                </span>
              </div>
            ) : (
              collab.chat.map((msg) => {
                const isMe = msg.senderId === collab.selfId;
                return (
                  <div
                    key={msg.id}
                    className={`collab-chat-bubble ${isMe ? "me" : ""}`}
                  >
                    <div className="collab-chat-meta">
                      <span style={{ color: msg.senderColor, fontWeight: 700 }}>
                        {msg.senderName}
                      </span>
                      <span>
                        {new Date(msg.timestamp).toLocaleTimeString([], {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </span>
                    </div>
                    <div className="collab-chat-text">
                      {renderMessageContent(msg.text)}
                    </div>
                  </div>
                );
              })
            )}
            <div ref={chatEndRef} />
          </div>

          {collab.active && (
            <form className="collab-chat-composer" onSubmit={handleSendChat}>
              {pickerMode && filteredTagItems.length > 0 && (
                <div className="collab-mention-popup">
                  <div className="collab-popup-head">
                    {pickerMode === "person"
                      ? isRu
                        ? "Тегнуть участника (@)"
                        : "Tag Teammate (@)"
                      : isRu
                      ? "Прикрепить файл (#)"
                      : "Tag Project File (#)"}
                  </div>
                  {pickerMode === "person"
                    ? (filteredTagItems as CollabSnapshot["participants"]).map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          className="collab-popup-item"
                          onClick={() => insertTag("person", p.name)}
                        >
                          <AtSign size={12} color={p.color} />
                          <span>{p.name}</span>
                        </button>
                      ))
                    : (filteredTagItems as string[]).map((rel) => (
                        <button
                          key={rel}
                          type="button"
                          className="collab-popup-item"
                          onClick={() => insertTag("file", rel)}
                        >
                          <FileCode2 size={12} color="var(--accent)" />
                          <span>{rel}</span>
                        </button>
                      ))}
                </div>
              )}

              <div className="collab-quick-tag-bar">
                <button
                  type="button"
                  className="secondary-btn mini"
                  onClick={() => {
                    setPickerMode((m) => (m === "person" ? null : "person"));
                    setPickerQuery("");
                  }}
                >
                  <AtSign size={11} />
                  <span>{isRu ? "Человек" : "Person"}</span>
                </button>
                <button
                  type="button"
                  className="secondary-btn mini"
                  onClick={() => {
                    setPickerMode((m) => (m === "file" ? null : "file"));
                    setPickerQuery("");
                  }}
                >
                  <Hash size={11} />
                  <span>{isRu ? "Файл" : "File"}</span>
                </button>
              </div>

              <div className="collab-input-row">
                <input
                  ref={inputRef}
                  type="text"
                  className="setting-text-input"
                  placeholder={
                    isRu
                      ? "Сообщение... (@человек, #файл)"
                      : "Message... (@person, #file)"
                  }
                  value={chatText}
                  onChange={(e) => handleChatInputChange(e.target.value)}
                />
                <button
                  type="submit"
                  className="ai-send-btn"
                  disabled={!chatText.trim()}
                >
                  <Send size={13} />
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {subTab === "access" && (
        <div className="collab-scroll">
          {collab.mode === "guest" ? (
            <>
              <div className="collab-section-title">
                {isRu
                  ? `Доступные файлы проекта (${collab.allowedFiles.length})`
                  : `Accessible Project Files (${collab.allowedFiles.length})`}
              </div>
              <p className="collab-hint">
                {collab.accessMode === "all"
                  ? isRu
                    ? "Владелец открыл вам доступ ко всему проекту."
                    : "Host granted full project access."
                  : isRu
                  ? "Владелец выдал доступ только к этим файлам:"
                  : "Host granted access to these files:"}
              </p>
              <div className="collab-acl-list">
                {collab.allowedFiles.map((rel) => (
                  <button
                    key={rel}
                    className="collab-file-btn"
                    onClick={() => onOpenTaggedFile(rel)}
                  >
                    <FileCode2 size={13} />
                    <span>{rel}</span>
                  </button>
                ))}
              </div>
            </>
          ) : (
            <>
              <div className="collab-section-title">
                <Shield size={12} />
                <span>
                  {isRu ? "Доступ для комнаты" : "Room Access Policy"}
                </span>
              </div>

              <div className="collab-field">
                <select
                  className="select-input"
                  value={draftAccessMode}
                  onChange={(e) =>
                    setDraftAccessMode(
                      e.target.value === "selected" ? "selected" : "all"
                    )
                  }
                >
                  <option value="all">
                    {isRu ? "Весь проект (All Files)" : "All Project Files"}
                  </option>
                  <option value="selected">
                    {isRu
                      ? "Только выбранные файлы / папки"
                      : "Only Selected Files / Folders"}
                  </option>
                </select>
              </div>

              {draftAccessMode === "selected" && (
                <>
                  <input
                    type="text"
                    className="setting-text-input"
                    placeholder={isRu ? "Фильтр файлов..." : "Filter files..."}
                    value={fileSearch}
                    onChange={(e) => setFileSearch(e.target.value)}
                  />
                  <div className="collab-acl-checklist">
                    {filteredFilesForAcl.map((rel) => {
                      const checked = draftAllowedPaths.includes(rel);
                      return (
                        <label key={rel} className="collab-acl-item">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              setDraftAllowedPaths((prev) =>
                                e.target.checked
                                  ? [...prev, rel]
                                  : prev.filter((x) => x !== rel)
                              );
                            }}
                          />
                          <span>{rel}</span>
                        </label>
                      );
                    })}
                  </div>
                </>
              )}

              {collab.active && collab.participants.length > 1 && (
                <>
                  <div className="collab-section-title" style={{ marginTop: 10 }}>
                    <Lock size={12} />
                    <span>
                      {isRu ? "Индивидуальные права" : "Per-Member Permissions"}
                    </span>
                  </div>
                  {collab.participants
                    .filter((p) => p.id !== "host")
                    .map((p) => {
                      const ov = memberDrafts[p.id] ?? {
                        memberId: p.id,
                        role: "editor",
                        customAccessMode: null,
                        customPaths: [],
                      };
                      return (
                        <div key={p.id} className="collab-card">
                          <div className="collab-card-head">
                            <strong>{p.name}</strong>
                            <select
                              className="select-input"
                              value={ov.role}
                              onChange={(e) =>
                                setMemberDrafts((prev) => ({
                                  ...prev,
                                  [p.id]: {
                                    ...ov,
                                    role:
                                      e.target.value === "viewer"
                                        ? "viewer"
                                        : "editor",
                                  },
                                }))
                              }
                            >
                              <option value="editor">Editor</option>
                              <option value="viewer">Viewer (Read-only)</option>
                            </select>
                          </div>
                          <select
                            className="select-input"
                            value={ov.customAccessMode ?? "inherit"}
                            onChange={(e) => {
                              const val = e.target.value;
                              setMemberDrafts((prev) => ({
                                ...prev,
                                [p.id]: {
                                  ...ov,
                                  customAccessMode:
                                    val === "all" || val === "selected" ? val : null,
                                },
                              }));
                            }}
                          >
                            <option value="inherit">
                              {isRu ? "Как у комнаты" : "Inherit Room Policy"}
                            </option>
                            <option value="all">
                              {isRu ? "Весь проект" : "Full Project"}
                            </option>
                            <option value="selected">
                              {isRu ? "Личный список файлов" : "Custom Files"}
                            </option>
                          </select>
                          {ov.customAccessMode === "selected" && (
                            <div className="collab-acl-checklist" style={{ maxHeight: 110 }}>
                              {filteredFilesForAcl.map((rel) => (
                                <label key={`${p.id}-${rel}`} className="collab-acl-item">
                                  <input
                                    type="checkbox"
                                    checked={ov.customPaths.includes(rel)}
                                    onChange={(e) => {
                                      const nextPaths = e.target.checked
                                        ? [...ov.customPaths, rel]
                                        : ov.customPaths.filter((x) => x !== rel);
                                      setMemberDrafts((prev) => ({
                                        ...prev,
                                        [p.id]: { ...ov, customPaths: nextPaths },
                                      }));
                                    }}
                                  />
                                  <span>{rel}</span>
                                </label>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                </>
              )}

              {collab.active && (
                <button
                  className="primary-btn full-width"
                  onClick={() => void applyHostAcl()}
                >
                  <Check size={13} />
                  <span>
                    {isRu ? "Применить права доступа" : "Apply Access Permissions"}
                  </span>
                </button>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
