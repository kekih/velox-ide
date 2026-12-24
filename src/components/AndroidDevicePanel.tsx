import { useState } from "react";
import {
  Camera,
  CheckCircle2,
  Eye,
  FileCode2,
  Hammer,
  Play,
  RefreshCw,
  Smartphone,
  Terminal as TermIcon,
  Trash2,
  Upload,
  Wifi,
  XCircle,
} from "lucide-react";
import type { AndroidProjectInfo, UiLanguage } from "../types";
import { getStrings } from "../utils/i18n";

interface AndroidDevicePanelProps {
  workspacePath: string | null;
  androidInfo: AndroidProjectInfo | null;
  selectedDeviceSerial: string;
  running: boolean;
  language: UiLanguage;
  onSelectDevice: (serial: string) => void;
  onRefresh: () => void;
  onRunGradleTask: (
    kind:
      | "build_debug"
      | "build_release"
      | "install_run"
      | "unit_test"
      | "connected_test"
      | "lint"
      | "clean"
      | "gradle_sync"
      | "gradle_task",
    target?: string
  ) => void;
  onBootAvd: (avdName: string) => void;
  onTakeScreenshot: (serial?: string) => void;
  onOpenLogcat: (serial?: string) => void;
  onClearLogcat: (serial?: string) => void;
  onWifiConnect: (addr: string) => void;
  onReversePort: (portSpec: string) => void;
  onInstallApkPrompt: () => void;
  onOpenFile: (path: string) => void;
  onOpenNewProject: () => void;
}

export function AndroidDevicePanel({
  workspacePath,
  androidInfo,
  selectedDeviceSerial,
  running,
  language,
  onSelectDevice,
  onRefresh,
  onRunGradleTask,
  onBootAvd,
  onTakeScreenshot,
  onOpenLogcat,
  onClearLogcat,
  onWifiConnect,
  onReversePort,
  onInstallApkPrompt,
  onOpenFile,
  onOpenNewProject,
}: AndroidDevicePanelProps) {
  const s = getStrings(language);
  const isRu = language === "ru";
  const [wifiAddr, setWifiAddr] = useState("192.168.1.50:5555");
  const [reversePort, setReversePort] = useState("tcp:8080");

  return (
    <div className="sidebar-pane">
      <div className="sidebar-header">
        <span className="sidebar-title">
          <Smartphone size={12} color="#3ddc84" />{" "}
          {isRu ? "ANDROID STUDIO · SDK & УСТРОЙСТВА" : "ANDROID STUDIO · SDK & DEVICES"}
        </span>
        <div className="sidebar-actions">
          <button
            className="icon-btn"
            onClick={() => onOpenLogcat()}
            title="Logcat"
          >
            <TermIcon size={14} color="#3ddc84" />
          </button>
          <button
            className="icon-btn"
            onClick={onRefresh}
            title={isRu ? "Обновить устройства и Gradle" : "Refresh Devices & Gradle"}
          >
            <RefreshCw size={14} />
          </button>
        </div>
      </div>

      <div className="idea-tool-scroll">
        {!workspacePath && (
          <div className="idea-panel-section">
            <p className="collab-hint">
              {isRu
                ? "Откройте папку Android-проекта или создайте новый шаблон Jetpack Compose / XML."
                : "Open an Android Gradle project or create a Jetpack Compose / XML starter."}
            </p>
            <button className="primary-btn full-width" onClick={onOpenNewProject}>
              {s.androidNewProject}
            </button>
          </div>
        )}

        {/* SDK & Tooling */}
        <div className="idea-panel-section">
          <div className="idea-section-title">
            {isRu ? "Android SDK и проект" : "Android SDK & Project"}
          </div>
          <div className="idea-env-grid">
            <div className="idea-env-row">
              {androidInfo?.sdkPath ? (
                <CheckCircle2 size={13} color="#3ddc84" />
              ) : (
                <XCircle size={13} color="var(--yellow)" />
              )}
              <span>Android SDK</span>
              <span className="idea-env-val" title={androidInfo?.sdkPath ?? ""}>
                {androidInfo?.sdkPath ? androidInfo.sdkPath.split("/").slice(-2).join("/") : "Not detected"}
              </span>
            </div>

            <div className="idea-env-row">
              {androidInfo?.adbPath ? (
                <CheckCircle2 size={13} color="#3ddc84" />
              ) : (
                <XCircle size={13} color="var(--red)" />
              )}
              <span>ADB</span>
              <span className="idea-env-val">
                {androidInfo?.adbPath ? "Ready" : "Missing"}
              </span>
            </div>

            <div className="idea-env-row">
              {androidInfo?.hasGradlew || androidInfo?.gradleVersion ? (
                <CheckCircle2 size={13} color="#3ddc84" />
              ) : (
                <XCircle size={13} color="var(--yellow)" />
              )}
              <span>Gradle</span>
              <span className="idea-env-val">
                {androidInfo?.hasGradlew
                  ? "./gradlew"
                  : androidInfo?.gradleVersion ?? "—"}
              </span>
            </div>

            {androidInfo?.applicationId && (
              <div className="idea-env-row">
                <FileCode2 size={13} color="#3ddc84" />
                <span>App ID</span>
                <span className="idea-env-val">{androidInfo.applicationId}</span>
              </div>
            )}

            {(androidInfo?.minSdk || androidInfo?.targetSdk) && (
              <div className="idea-env-row">
                <Smartphone size={13} color="#3ddc84" />
                <span>SDK Levels</span>
                <span className="idea-env-val">
                  min {androidInfo?.minSdk ?? "?"} / target{" "}
                  {androidInfo?.targetSdk ?? androidInfo?.compileSdk ?? "35"}
                </span>
              </div>
            )}
          </div>

          {workspacePath && (
            <div className="idea-panel-actions" style={{ marginTop: 8 }}>
              <button
                className="secondary-btn"
                disabled={running}
                onClick={() => onRunGradleTask("gradle_sync")}
              >
                <RefreshCw size={12} />
                <span>Gradle Sync</span>
              </button>
              <button
                className="secondary-btn"
                disabled={running}
                onClick={() => onRunGradleTask("build_debug")}
              >
                <Hammer size={12} />
                <span>Assemble Debug</span>
              </button>
              <button
                className="secondary-btn"
                disabled={running}
                onClick={() => onRunGradleTask("clean")}
              >
                <Trash2 size={12} />
                <span>Clean</span>
              </button>
            </div>
          )}
        </div>

        {/* Connected ADB Devices */}
        <div className="idea-panel-section">
          <div className="idea-section-title">
            {isRu
              ? `Устройства ADB (${androidInfo?.devices.length ?? 0})`
              : `ADB Devices (${androidInfo?.devices.length ?? 0})`}
          </div>
          {(androidInfo?.devices.length ?? 0) === 0 ? (
            <div className="empty-hint">
              {isRu
                ? "Подключите Android по USB (Отладка по USB), по Wi-Fi или запустите AVD ниже."
                : "Connect Android via USB/Wi-Fi or boot an AVD emulator below."}
            </div>
          ) : (
            <div className="idea-list">
              {androidInfo?.devices.map((dev) => {
                const selected = selectedDeviceSerial === dev.serial;
                return (
                  <div key={dev.serial} className="idea-list-item-col">
                    <button
                      className={`idea-list-item ${selected ? "selected" : ""}`}
                      onClick={() => onSelectDevice(dev.serial)}
                    >
                      <Smartphone size={13} color="#3ddc84" />
                      <span className="idea-item-main">{dev.model}</span>
                      <span className="idea-item-sub">
                        {dev.androidVersion ? `Android ${dev.androidVersion}` : dev.state}
                      </span>
                    </button>
                    <div className="idea-inline-mini-actions">
                      <button
                        className="mini-pill-btn"
                        onClick={() => onOpenLogcat(dev.serial)}
                        title="Open Logcat for this device"
                      >
                        <TermIcon size={11} /> Logcat
                      </button>
                      <button
                        className="mini-pill-btn"
                        onClick={() => onTakeScreenshot(dev.serial)}
                        title="Take Screenshot"
                      >
                        <Camera size={11} /> {isRu ? "Скрин" : "Screen"}
                      </button>
                      <button
                        className="mini-pill-btn"
                        onClick={() => onClearLogcat(dev.serial)}
                        title="Clear Logcat"
                      >
                        <Trash2 size={11} /> Clear
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="py-pkg-form" style={{ marginTop: 8 }}>
            <input
              type="text"
              className="setting-text-input"
              placeholder="ip:5555"
              value={wifiAddr}
              onChange={(e) => setWifiAddr(e.target.value)}
            />
            <button
              className="secondary-btn mini"
              onClick={() => onWifiConnect(wifiAddr)}
              title="adb connect <ip:port>"
            >
              <Wifi size={12} /> Connect
            </button>
          </div>

          <div className="py-pkg-form" style={{ marginTop: 6 }}>
            <input
              type="text"
              className="setting-text-input"
              placeholder="tcp:8080"
              value={reversePort}
              onChange={(e) => setReversePort(e.target.value)}
            />
            <button
              className="secondary-btn mini"
              onClick={() => onReversePort(reversePort)}
              title="adb reverse tcp:port tcp:port"
            >
              Reverse
            </button>
            <button
              className="secondary-btn mini"
              onClick={onInstallApkPrompt}
              title="adb install -r path/to/app.apk"
            >
              <Upload size={12} /> APK
            </button>
          </div>
        </div>

        {/* AVD Emulators */}
        <div className="idea-panel-section">
          <div className="idea-section-title">
            {isRu
              ? `Эмуляторы AVD (${androidInfo?.avds.length ?? 0})`
              : `AVD Emulators (${androidInfo?.avds.length ?? 0})`}
          </div>
          {(androidInfo?.avds.length ?? 0) === 0 ? (
            <div className="empty-hint">
              {isRu ? "AVD-образы не найдены." : "No AVD images found."}
            </div>
          ) : (
            <div className="idea-list">
              {androidInfo?.avds.map((avd) => (
                <button
                  key={avd}
                  className="idea-list-item"
                  onClick={() => onBootAvd(avd)}
                >
                  <Play size={12} color="#3ddc84" />
                  <span className="idea-item-main">{avd}</span>
                  <span className="idea-item-sub">Boot AVD</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Layouts & Compose Screens */}
        {((androidInfo?.layoutFiles.length ?? 0) > 0 ||
          (androidInfo?.composeFiles.length ?? 0) > 0) && (
          <div className="idea-panel-section">
            <div className="idea-section-title">
              {isRu ? "Экраны UI (XML и Compose)" : "UI Screens (XML & Compose)"}
            </div>
            <div className="idea-list">
              {androidInfo?.layoutFiles.slice(0, 12).map((fp) => (
                <button
                  key={fp}
                  className="idea-list-item"
                  onClick={() => onOpenFile(fp)}
                >
                  <Eye size={12} color="#3ddc84" />
                  <span className="idea-item-main">{fp.split("/").pop()}</span>
                  <span className="idea-item-sub">XML</span>
                </button>
              ))}
              {androidInfo?.composeFiles.slice(0, 12).map((fp) => (
                <button
                  key={fp}
                  className="idea-list-item"
                  onClick={() => onOpenFile(fp)}
                >
                  <Eye size={12} color="#a78bfa" />
                  <span className="idea-item-main">{fp.split("/").pop()}</span>
                  <span className="idea-item-sub">Compose</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Gradle Tasks */}
        {workspacePath && (
          <div className="idea-panel-section">
            <div className="idea-section-title">{s.gradleTasks}</div>
            <div className="idea-chip-wrap">
              {(androidInfo?.gradleTasks ?? []).map((task) => (
                <button
                  key={task}
                  className="idea-lifecycle-chip"
                  disabled={running}
                  onClick={() => onRunGradleTask("gradle_task", task)}
                >
                  {task}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Dependencies */}
        {(androidInfo?.dependencies.length ?? 0) > 0 && (
          <div className="idea-panel-section">
            <div className="idea-section-title">
              {s.dependencies} ({androidInfo?.dependencies.length ?? 0})
            </div>
            <div className="idea-list">
              {androidInfo?.dependencies.map((d, idx) => (
                <div key={`${d.notation}-${idx}`} className="idea-dep-row">
                  <span className="idea-dep-name">{d.notation}</span>
                  <span className="idea-dep-ver">{d.config}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
