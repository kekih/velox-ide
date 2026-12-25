import { useState } from "react";
import {
  CheckCircle2,
  FileArchive,
  FlaskConical,
  Hammer,
  Package,
  Play,
  RefreshCw,
  Terminal as TermIcon,
  XCircle,
} from "lucide-react";
import type { JavaProjectInfo, UiLanguage } from "../types";
import { getStrings } from "../utils/i18n";

interface MavenGradlePanelProps {
  workspacePath: string | null;
  javaInfo: JavaProjectInfo | null;
  running: boolean;
  language: UiLanguage;
  onRefresh: () => void;
  onRunGoal: (kind: "maven_goal" | "gradle_task", target: string) => void;
  onRunClass: (fqn: string, isTest: boolean) => void;
  onOpenFile: (path: string, line?: number) => void;
  onOpenNewProject: () => void;
  onDecompileJar?: () => void;
}

const MAVEN_GOALS = ["clean", "validate", "compile", "test", "package", "verify"];
const GRADLE_TASKS = ["clean", "compileJava", "build", "test", "run", "jar"];

export function MavenGradlePanel({
  workspacePath,
  javaInfo,
  running,
  language,
  onRefresh,
  onRunGoal,
  onRunClass,
  onOpenFile,
  onOpenNewProject,
  onDecompileJar,
}: MavenGradlePanelProps) {
  const s = getStrings(language);
  const [customTask, setCustomTask] = useState("");

  if (!workspacePath) {
    return (
      <div className="sidebar-pane">
        <div className="sidebar-header">
          <span className="sidebar-title">MAVEN / GRADLE / JDK</span>
        </div>
        <div className="empty-sidebar">
          <p>Open a Java project or create a new Maven / Gradle / JDK workspace.</p>
          <button className="primary-btn" onClick={onOpenNewProject}>
            New Java Project
          </button>
        </div>
      </div>
    );
  }

  const isMaven = javaInfo?.buildSystem === "maven";
  const isGradle = javaInfo?.buildSystem === "gradle";
  const tasks = isGradle
    ? javaInfo?.gradleTasks?.length
      ? javaInfo.gradleTasks
      : GRADLE_TASKS
    : MAVEN_GOALS;

  return (
    <div className="sidebar-pane">
      <div className="sidebar-header">
        <span className="sidebar-title">
          {isMaven ? "MAVEN" : isGradle ? "GRADLE" : "JAVA PROJECT"} ·{" "}
          {javaInfo?.projectName ?? "Workspace"}
        </span>
        <div className="sidebar-actions">
          {onDecompileJar && (
            <button
              className="icon-btn"
              onClick={onDecompileJar}
              title={
                language === "ru"
                  ? "Декомпилировать .jar в workspace"
                  : "Decompile .jar to Workspace"
              }
            >
              <FileArchive size={14} />
            </button>
          )}
          <button
            className="icon-btn"
            onClick={onRefresh}
            title="Reload Java Project"
          >
            <RefreshCw size={14} />
          </button>
        </div>
      </div>

      <div className="idea-tool-scroll">
        {/* SDK & Tooling Status */}
        <div className="idea-panel-section">
          <div className="idea-section-title">{s.sdkAndTooling}</div>
          <div className="idea-env-grid">
            <div className="idea-env-row">
              {javaInfo?.javacVersion ? (
                <CheckCircle2 size={13} color="var(--green)" />
              ) : (
                <XCircle size={13} color="var(--red)" />
              )}
              <span>JDK / javac</span>
              <small>{javaInfo?.javacVersion || "Not found in PATH"}</small>
            </div>
            <div className="idea-env-row">
              {javaInfo?.mavenVersion ? (
                <CheckCircle2 size={13} color="var(--green)" />
              ) : (
                <XCircle size={13} color="var(--text-muted)" />
              )}
              <span>Maven</span>
              <small>{javaInfo?.mavenVersion || "Not detected"}</small>
            </div>
            <div className="idea-env-row">
              {javaInfo?.gradleVersion ? (
                <CheckCircle2 size={13} color="var(--green)" />
              ) : (
                <XCircle size={13} color="var(--text-muted)" />
              )}
              <span>Gradle</span>
              <small>{javaInfo?.gradleVersion || "Not detected"}</small>
            </div>
            <div className="idea-env-row">
              {javaInfo?.jdtlsAvailable ? (
                <CheckCircle2 size={13} color="var(--green)" />
              ) : (
                <XCircle size={13} color="var(--text-muted)" />
              )}
              <span>Eclipse JDT LS</span>
              <small>
                {javaInfo?.jdtlsAvailable ? "Ready (jdtls)" : "Built-in Java assist active"}
              </small>
            </div>
          </div>
        </div>

        {/* Lifecycle */}
        <div className="idea-panel-section">
          <div className="idea-section-title">
            <Hammer size={12} />
            <span>{isGradle ? s.gradleTasks : s.mavenLifecycle}</span>
          </div>
          <div className="idea-goal-grid">
            {tasks.map((goal) => (
              <button
                key={goal}
                className="idea-goal-btn"
                disabled={running}
                onClick={() =>
                  onRunGoal(isGradle ? "gradle_task" : "maven_goal", goal)
                }
              >
                <Play size={11} />
                <span>{goal}</span>
              </button>
            ))}
          </div>

          <div className="idea-custom-goal-row">
            <input
              type="text"
              className="setting-text-input"
              placeholder={
                isGradle ? "Custom Gradle task (e.g. dependencies)" : "Custom Maven goal (e.g. dependency:tree)"
              }
              value={customTask}
              onChange={(e) => setCustomTask(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && customTask.trim()) {
                  onRunGoal(
                    isGradle ? "gradle_task" : "maven_goal",
                    customTask.trim()
                  );
                }
              }}
            />
            <button
              className="secondary-btn"
              disabled={!customTask.trim() || running}
              onClick={() =>
                onRunGoal(
                  isGradle ? "gradle_task" : "maven_goal",
                  customTask.trim()
                )
              }
            >
              <TermIcon size={12} />
            </button>
          </div>
        </div>

        {/* Main Classes */}
        <div className="idea-panel-section">
          <div className="idea-section-title">
            <Play size={12} />
            <span>{s.entryPoints} ({javaInfo?.mainClasses.length ?? 0})</span>
          </div>
          {!javaInfo || javaInfo.mainClasses.length === 0 ? (
            <div className="idea-muted-note">No public static void main() classes found.</div>
          ) : (
            <div className="idea-item-list">
              {javaInfo.mainClasses.map((mc) => (
                <div key={mc.filePath} className="idea-target-row">
                  <button
                    className="idea-target-link"
                    onClick={() => onOpenFile(mc.filePath, mc.line)}
                    title={mc.className}
                  >
                    <strong>{mc.simpleName}</strong>
                    <small>{mc.packageName || "(default package)"}</small>
                  </button>
                  <button
                    className="icon-btn"
                    disabled={running}
                    onClick={() => onRunClass(mc.className, false)}
                    title={`Run ${mc.className}`}
                  >
                    <Play size={12} color="var(--green)" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Test Classes */}
        <div className="idea-panel-section">
          <div className="idea-section-title">
            <FlaskConical size={12} />
            <span>{s.tests} ({javaInfo?.testClasses.length ?? 0})</span>
          </div>
          {!javaInfo || javaInfo.testClasses.length === 0 ? (
            <div className="idea-muted-note">No @Test classes detected.</div>
          ) : (
            <div className="idea-item-list">
              {javaInfo.testClasses.map((tc) => (
                <div key={tc.filePath} className="idea-target-row">
                  <button
                    className="idea-target-link"
                    onClick={() => onOpenFile(tc.filePath, tc.line)}
                    title={tc.className}
                  >
                    <strong>{tc.simpleName}</strong>
                    <small>{tc.packageName || "(default package)"}</small>
                  </button>
                  <button
                    className="icon-btn"
                    disabled={running}
                    onClick={() => onRunClass(tc.className, true)}
                    title={`Run test ${tc.className}`}
                  >
                    <FlaskConical size={12} color="var(--accent)" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Dependencies */}
        <div className="idea-panel-section">
          <div className="idea-section-title">
            <Package size={12} />
            <span>{s.dependencies} ({javaInfo?.dependencies.length ?? 0})</span>
          </div>
          {!javaInfo || javaInfo.dependencies.length === 0 ? (
            <div className="idea-muted-note">
              No dependencies declared in pom.xml / build.gradle.
            </div>
          ) : (
            <div className="idea-item-list">
              {javaInfo.dependencies.map((d, idx) => (
                <div
                  key={`${d.groupId}:${d.artifactId}:${idx}`}
                  className="idea-dep-row"
                >
                  <div className="idea-dep-name">
                    <strong>{d.artifactId}</strong>
                    <small>{d.groupId}</small>
                  </div>
                  <span className="idea-dep-ver">
                    {d.version} · {d.scope}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
