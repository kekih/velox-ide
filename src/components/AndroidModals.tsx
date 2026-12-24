import { useEffect, useState } from "react";
import { FileCode2, FolderPlus, Smartphone, Wand2, X } from "lucide-react";
import { pickWorkspaceFolder } from "../api/tauri";
import type {
  AndroidComponentKind,
  AndroidGenAction,
} from "../utils/androidEngine";

interface NewAndroidProjectModalProps {
  open: boolean;
  defaultParentDir: string;
  onClose: () => void;
  onCreate: (args: {
    parentDir: string;
    projectName: string;
    packageName: string;
    template: "compose" | "views_kt" | "views_java" | "bottom_nav";
    minSdk: number;
  }) => void;
}

export function NewAndroidProjectModal({
  open,
  defaultParentDir,
  onClose,
  onCreate,
}: NewAndroidProjectModalProps) {
  const [parentDir, setParentDir] = useState(defaultParentDir);
  const [projectName, setProjectName] = useState("VeloxAndroidApp");
  const [packageName, setPackageName] = useState("com.example.veloxandroidapp");
  const [template, setTemplate] = useState<
    "compose" | "views_kt" | "views_java" | "bottom_nav"
  >("compose");
  const [minSdk, setMinSdk] = useState(26);

  useEffect(() => {
    if (open && defaultParentDir && !parentDir) {
      setParentDir(defaultParentDir);
    }
  }, [open, defaultParentDir, parentDir]);

  if (!open) return null;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="idea-modal" onClick={(e) => e.stopPropagation()}>
        <div className="idea-modal-header">
          <div className="idea-modal-title">
            <Smartphone size={16} color="#3ddc84" />
            <span>New Android Project (Android Studio Wizard)</span>
          </div>
          <button className="icon-btn" onClick={onClose}>
            <X size={15} />
          </button>
        </div>

        <div className="idea-modal-body">
          <label className="idea-field">
            <span>Template</span>
            <div className="idea-kind-row">
              {(
                [
                  ["compose", "Empty Activity (Jetpack Compose Material 3)"],
                  ["bottom_nav", "Bottom Navigation (Compose Tabs)"],
                  ["views_kt", "Empty Views Activity (Kotlin + XML)"],
                  ["views_java", "Empty Views Activity (Java + XML)"],
                ] as const
              ).map(([id, lbl]) => (
                <button
                  key={id}
                  className={`idea-choice-pill ${template === id ? "selected" : ""}`}
                  onClick={() => setTemplate(id)}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </label>

          <label className="idea-field">
            <span>Project Name</span>
            <input
              type="text"
              className="setting-text-input"
              value={projectName}
              onChange={(e) => {
                const next = e.target.value;
                setProjectName(next);
                const clean = next.toLowerCase().replace(/[^a-z0-9]/g, "") || "app";
                setPackageName(`com.example.${clean}`);
              }}
            />
          </label>

          <label className="idea-field">
            <span>Package Name / Application ID</span>
            <input
              type="text"
              className="setting-text-input"
              value={packageName}
              onChange={(e) => setPackageName(e.target.value)}
            />
          </label>

          <label className="idea-field">
            <span>Minimum SDK (API Level)</span>
            <select
              className="select-input"
              value={minSdk}
              onChange={(e) => setMinSdk(Number(e.target.value))}
            >
              <option value={24}>API 24 (Android 7.0 Nougat)</option>
              <option value={26}>API 26 (Android 8.0 Oreo)</option>
              <option value={29}>API 29 (Android 10)</option>
              <option value={31}>API 31 (Android 12)</option>
              <option value={34}>API 34 (Android 14)</option>
              <option value={35}>API 35 (Android 15)</option>
            </select>
          </label>

          <label className="idea-field">
            <span>Location (Parent Directory)</span>
            <div className="idea-dir-row">
              <input
                type="text"
                className="setting-text-input"
                placeholder="Choose parent directory..."
                value={parentDir}
                onChange={(e) => setParentDir(e.target.value)}
              />
              <button
                className="secondary-btn"
                onClick={() => {
                  void pickWorkspaceFolder().then((picked) => {
                    if (picked) setParentDir(picked);
                  });
                }}
              >
                Browse...
              </button>
            </div>
          </label>
        </div>

        <div className="idea-modal-footer">
          <button className="secondary-btn" onClick={onClose}>
            Cancel
          </button>
          <button
            className="primary-btn"
            disabled={!parentDir.trim() || !projectName.trim()}
            onClick={() =>
              onCreate({
                parentDir,
                projectName,
                packageName,
                template,
                minSdk,
              })
            }
          >
            <FolderPlus size={14} /> Create Android Project
          </button>
        </div>
      </div>
    </div>
  );
}

interface NewAndroidComponentModalProps {
  open: boolean;
  onClose: () => void;
  onCreate: (name: string, kind: AndroidComponentKind) => void;
}

export function NewAndroidComponentModal({
  open,
  onClose,
  onCreate,
}: NewAndroidComponentModalProps) {
  const [name, setName] = useState("ProfileScreen");
  const [kind, setKind] = useState<AndroidComponentKind>("composable");

  if (!open) return null;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="idea-modal" onClick={(e) => e.stopPropagation()}>
        <div className="idea-modal-header">
          <div className="idea-modal-title">
            <FileCode2 size={16} color="#3ddc84" />
            <span>New Android Component (Alt+Insert)</span>
          </div>
          <button className="icon-btn" onClick={onClose}>
            <X size={15} />
          </button>
        </div>

        <div className="idea-modal-body">
          <label className="idea-field">
            <span>Component Kind</span>
            <div className="idea-kind-row">
              {(
                [
                  ["composable", "@Composable Screen + @Preview"],
                  ["activity", "Activity + Layout XML"],
                  ["viewmodel", "ViewModel + StateFlow"],
                  ["layout_xml", "Layout Resource (.xml)"],
                  ["room_entity", "Room @Entity + @Dao"],
                  ["receiver", "BroadcastReceiver"],
                ] as const
              ).map(([id, lbl]) => (
                <button
                  key={id}
                  className={`idea-choice-pill ${kind === id ? "selected" : ""}`}
                  onClick={() => setKind(id)}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </label>

          <label className="idea-field">
            <span>Name</span>
            <input
              type="text"
              className="setting-text-input"
              value={name}
              autoFocus
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && name.trim()) {
                  onCreate(name.trim(), kind);
                }
              }}
            />
          </label>
        </div>

        <div className="idea-modal-footer">
          <button className="secondary-btn" onClick={onClose}>
            Cancel
          </button>
          <button
            className="primary-btn"
            disabled={!name.trim()}
            onClick={() => onCreate(name.trim(), kind)}
          >
            Create
          </button>
        </div>
      </div>
    </div>
  );
}

interface AndroidGenerateModalProps {
  open: boolean;
  fileName: string;
  onClose: () => void;
  onGenerate: (action: AndroidGenAction) => void;
}

export function AndroidGenerateModal({
  open,
  fileName,
  onClose,
  onGenerate,
}: AndroidGenerateModalProps) {
  if (!open) return null;

  const actions: Array<{ id: AndroidGenAction; label: string; desc: string }> = [
    {
      id: "composable_preview",
      label: "@Composable Screen + @Preview",
      desc: "Generate Material 3 Composable with remember state & preview",
    },
    {
      id: "viewmodel",
      label: "ViewModel (MutableStateFlow)",
      desc: "Add Jetpack ViewModel class with StateFlow & update helpers",
    },
    {
      id: "retrofit_api",
      label: "Retrofit API Service",
      desc: "Add suspend @GET / @POST interface template",
    },
    {
      id: "room_dao",
      label: "Room @Entity + @Dao",
      desc: "Add Room database table + Flow DAO queries",
    },
    {
      id: "recycler_adapter",
      label: "RecyclerView.Adapter",
      desc: "Generate ViewHolder & Diff boilerplate",
    },
    {
      id: "parcelize",
      label: "@Parcelize Data Class",
      desc: "Add Android Parcelable payload class",
    },
    {
      id: "logcat_tag",
      label: "Companion Logcat TAG",
      desc: "Insert companion object { private const val TAG = ... }",
    },
  ];

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="idea-modal" onClick={(e) => e.stopPropagation()}>
        <div className="idea-modal-header">
          <div className="idea-modal-title">
            <Wand2 size={16} color="#3ddc84" />
            <span>Generate Android Code — {fileName}</span>
          </div>
          <button className="icon-btn" onClick={onClose}>
            <X size={15} />
          </button>
        </div>
        <div className="idea-modal-body">
          <div className="idea-gen-grid">
            {actions.map((a) => (
              <button
                key={a.id}
                className="idea-gen-card"
                onClick={() => {
                  onGenerate(a.id);
                  onClose();
                }}
              >
                <strong>{a.label}</strong>
                <span>{a.desc}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
