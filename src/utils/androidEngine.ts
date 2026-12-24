import type { LspDiagnosticItem } from "../types";

export type AndroidComponentKind =
  | "composable"
  | "activity"
  | "viewmodel"
  | "layout_xml"
  | "room_entity"
  | "receiver";

export type AndroidGenAction =
  | "composable_preview"
  | "viewmodel"
  | "retrofit_api"
  | "room_dao"
  | "recycler_adapter"
  | "logcat_tag"
  | "parcelize";

export interface PreviewUiNode {
  id: string;
  widget: string;
  text?: string;
  hint?: string;
  orientation?: "vertical" | "horizontal";
  children: PreviewUiNode[];
}

export function inferAndroidPackage(source: string): string {
  const m = source.match(/^\s*package\s+([A-Za-z0-9_.]+)/m);
  return m ? m[1] : "com.example.veloxapp";
}

export function buildAndroidComponentFiles(
  kind: AndroidComponentKind,
  rawName: string,
  pkgName: string
): Array<{ relPath: string; content: string }> {
  const clean = rawName.trim().replace(/\.(kt|java|xml)$/i, "");
  if (!clean) return [];
  const pkg = pkgName.trim() || "com.example.veloxapp";
  const pkgPath = pkg.replace(/\./g, "/");
  const snake = clean
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, "_");

  switch (kind) {
    case "composable":
      return [
        {
          relPath: `app/src/main/kotlin/${pkgPath}/ui/${clean}.kt`,
          content: `package ${pkg}.ui

import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp

@Composable
fun ${clean}(modifier: Modifier = Modifier) {
    var active by remember { mutableStateOf(true) }
    Column(modifier = modifier.fillMaxSize().padding(16.dp)) {
        Text("${clean}", style = MaterialTheme.typography.headlineSmall)
        Spacer(modifier = Modifier.height(12.dp))
        Button(onClick = { active = !active }) {
            Text(if (active) "Enabled" else "Paused")
        }
    }
}

@Preview(showBackground = true)
@Composable
fun ${clean}Preview() {
    MaterialTheme {
        ${clean}()
    }
}
`,
        },
      ];

    case "activity": {
      const actName = clean.endsWith("Activity") ? clean : `${clean}Activity`;
      const layoutName = `activity_${snake.replace(/_activity$/, "")}`;
      return [
        {
          relPath: `app/src/main/res/layout/${layoutName}.xml`,
          content: `<?xml version="1.0" encoding="utf-8"?>
<LinearLayout xmlns:android="http://schemas.android.com/apk/res/android"
    android:layout_width="match_parent"
    android:layout_height="match_parent"
    android:orientation="vertical"
    android:padding="20dp">

    <TextView
        android:id="@+id/headerText"
        android:layout_width="wrap_content"
        android:layout_height="wrap_content"
        android:text="${actName}"
        android:textSize="20sp" />

    <Button
        android:id="@+id/primaryButton"
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:text="Continue" />
</LinearLayout>
`,
        },
        {
          relPath: `app/src/main/kotlin/${pkgPath}/${actName}.kt`,
          content: `package ${pkg}

import android.os.Bundle
import androidx.appcompat.app.AppCompatActivity

class ${actName} : AppCompatActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.${layoutName})
    }
}
`,
        },
      ];
    }

    case "viewmodel": {
      const vmName = clean.endsWith("ViewModel") ? clean : `${clean}ViewModel`;
      return [
        {
          relPath: `app/src/main/kotlin/${pkgPath}/ui/${vmName}.kt`,
          content: `package ${pkg}.ui

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class ${vmName.replace(/ViewModel$/, "")}UiState(
    val isLoading: Boolean = false,
    val title: String = "Ready",
    val error: String? = null
)

class ${vmName} : ViewModel() {
    private val _uiState = MutableStateFlow(${vmName.replace(/ViewModel$/, "")}UiState())
    val uiState: StateFlow<${vmName.replace(/ViewModel$/, "")}UiState> = _uiState.asStateFlow()

    fun refresh() {
        viewModelScope.launch {
            _uiState.update { it.copy(isLoading = true, error = null) }
            _uiState.update { it.copy(isLoading = false, title = "Synced") }
        }
    }
}
`,
        },
      ];
    }

    case "layout_xml":
      return [
        {
          relPath: `app/src/main/res/layout/${snake}.xml`,
          content: `<?xml version="1.0" encoding="utf-8"?>
<LinearLayout xmlns:android="http://schemas.android.com/apk/res/android"
    android:layout_width="match_parent"
    android:layout_height="match_parent"
    android:orientation="vertical"
    android:padding="16dp">

    <TextView
        android:id="@+id/titleView"
        android:layout_width="wrap_content"
        android:layout_height="wrap_content"
        android:text="${clean}"
        android:textSize="18sp" />

    <EditText
        android:id="@+id/inputField"
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:hint="Enter value..." />

    <Button
        android:id="@+id/submitBtn"
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:text="Submit" />
</LinearLayout>
`,
        },
      ];

    case "room_entity":
      return [
        {
          relPath: `app/src/main/kotlin/${pkgPath}/data/${clean}Entity.kt`,
          content: `package ${pkg}.data

import androidx.room.*
import kotlinx.coroutines.flow.Flow

@Entity(tableName = "${snake}")
data class ${clean}Entity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val name: String,
    val updatedAt: Long = System.currentTimeMillis()
)

@Dao
interface ${clean}Dao {
    @Query("SELECT * FROM ${snake} ORDER BY updatedAt DESC")
    fun observeAll(): Flow<List<${clean}Entity>>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(item: ${clean}Entity)

    @Delete
    suspend fun delete(item: ${clean}Entity)
}
`,
        },
      ];

    case "receiver": {
      const recName = clean.endsWith("Receiver") ? clean : `${clean}Receiver`;
      return [
        {
          relPath: `app/src/main/kotlin/${pkgPath}/${recName}.kt`,
          content: `package ${pkg}

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.util.Log

class ${recName} : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        Log.d("${recName}", "Received action: \${intent.action}")
    }
}
`,
        },
      ];
    }
  }
}

export function generateAndroidCodeSnippet(
  action: AndroidGenAction,
  hintName = "Feature"
): string {
  const safe = hintName.replace(/[^A-Za-z0-9_]/g, "") || "Feature";
  switch (action) {
    case "composable_preview":
      return `
@Composable
fun ${safe}Screen(modifier: Modifier = Modifier) {
    var count by remember { mutableIntStateOf(0) }
    Column(modifier = modifier.fillMaxWidth().padding(16.dp)) {
        Text("${safe}")
        Button(onClick = { count++ }) {
            Text("Tapped $count times")
        }
    }
}

@Preview(showBackground = true)
@Composable
private fun ${safe}ScreenPreview() {
    MaterialTheme { ${safe}Screen() }
}
`;
    case "viewmodel":
      return `
class ${safe}ViewModel : ViewModel() {
    private val _state = MutableStateFlow(false)
    val state: StateFlow<Boolean> = _state.asStateFlow()

    fun toggle() {
        _state.update { !it }
    }
}
`;
    case "retrofit_api":
      return `
interface ${safe}ApiService {
    @GET("items")
    suspend fun fetchItems(): List<String>

    @POST("items/{id}")
    suspend fun updateItem(@Path("id") id: String, @Body payload: Map<String, String>)
}
`;
    case "room_dao":
      return `
@Entity(tableName = "${safe.toLowerCase()}")
data class ${safe}Record(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val title: String
)

@Dao
interface ${safe}Dao {
    @Query("SELECT * FROM ${safe.toLowerCase()}")
    fun getAll(): Flow<List<${safe}Record>>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insert(item: ${safe}Record)
}
`;
    case "recycler_adapter":
      return `
class ${safe}Adapter(
    private val items: List<String>,
    private val onClick: (String) -> Unit
) : RecyclerView.Adapter<${safe}Adapter.ViewHolder>() {
    class ViewHolder(val view: TextView) : RecyclerView.ViewHolder(view)

    override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): ViewHolder {
        val tv = TextView(parent.context).apply { setPadding(32, 24, 32, 24) }
        return ViewHolder(tv)
    }

    override fun getItemCount() = items.size

    override fun onBindViewHolder(holder: ViewHolder, position: Int) {
        val item = items[position]
        holder.view.text = item
        holder.view.setOnClickListener { onClick(item) }
    }
}
`;
    case "logcat_tag":
      return `
companion object {
    private const val TAG = "${safe.slice(0, 22)}"
}
`;
    case "parcelize":
      return `
@Parcelize
data class ${safe}Payload(
    val id: String,
    val label: String
) : Parcelable
`;
  }
}

export function organizeKotlinImports(source: string): string {
  const lines = source.split(/\r?\n/);
  const imports: string[] = [];
  const rest: string[] = [];
  let pkgLine: string | null = null;

  for (const line of lines) {
    const t = line.trim();
    if (!pkgLine && t.startsWith("package ")) {
      pkgLine = t;
    } else if (t.startsWith("import ")) {
      if (!imports.includes(t)) imports.push(t);
    } else {
      rest.push(line);
    }
  }
  imports.sort((a, b) => a.localeCompare(b));
  const out: string[] = [];
  if (pkgLine) {
    out.push(pkgLine, "");
  }
  if (imports.length > 0) {
    out.push(...imports, "");
  }
  while (rest.length > 0 && rest[0].trim() === "") rest.shift();
  out.push(...rest);
  return out.join("\n");
}

export function formatKotlinSource(source: string): string {
  const lines = source.split(/\r?\n/);
  const formatted: string[] = [];
  let indent = 0;

  for (const raw of lines) {
    const t = raw.trim();
    if (!t) {
      if (formatted[formatted.length - 1] !== "") formatted.push("");
      continue;
    }
    const leadingClose = t.startsWith("}") || t.startsWith(")");
    const curIndent = Math.max(0, indent - (leadingClose ? 1 : 0));
    formatted.push(`${"    ".repeat(curIndent)}${t}`);

    const opens = (t.match(/[{]/g) || []).length;
    const closes = (t.match(/[}]/g) || []).length;
    indent = Math.max(0, indent + opens - closes);
  }
  return formatted.join("\n").trimEnd() + "\n";
}

export function computeAndroidStaticInspections(
  filePath: string,
  source: string
): LspDiagnosticItem[] {
  const diags: LspDiagnosticItem[] = [];
  const lines = source.split(/\r?\n/);
  const lower = filePath.toLowerCase();

  if (lower.endsWith("androidmanifest.xml")) {
    lines.forEach((line, idx) => {
      if (
        (line.includes("<activity") ||
          line.includes("<service") ||
          line.includes("<receiver")) &&
        !line.includes("android:exported")
      ) {
        const snippet = lines.slice(idx, idx + 8).join("\n");
        if (snippet.includes("<intent-filter") && !snippet.includes("android:exported")) {
          diags.push({
            path: filePath,
            line: idx + 1,
            col: 1,
            endLine: idx + 1,
            endCol: Math.max(2, line.length),
            severity: "error",
            source: "Android Lint",
            message:
              "Android 12+ (API 31+) requires explicit android:exported=\"true|false\" on components declaring <intent-filter>.",
          });
        }
      }
      if (line.includes("http://") && !line.includes("schemas.android.com")) {
        diags.push({
          path: filePath,
          line: idx + 1,
          col: line.indexOf("http://") + 1,
          endLine: idx + 1,
          endCol: line.indexOf("http://") + 8,
          severity: "warning",
          source: "Android Lint",
          message: "Cleartext HTTP traffic is disabled by default on Android 9+.",
        });
      }
    });
    return diags;
  }

  if (lower.endsWith(".kt") || lower.endsWith(".kts")) {
    lines.forEach((line, idx) => {
      if (line.includes("GlobalScope.launch")) {
        const col = line.indexOf("GlobalScope.launch") + 1;
        diags.push({
          path: filePath,
          line: idx + 1,
          col,
          endLine: idx + 1,
          endCol: col + 18,
          severity: "warning",
          source: "Kotlin Coroutines",
          message:
            "Avoid GlobalScope; prefer structured concurrency with viewModelScope or lifecycleScope.",
        });
      }
      if (line.includes("Thread.sleep(")) {
        const col = line.indexOf("Thread.sleep") + 1;
        diags.push({
          path: filePath,
          line: idx + 1,
          col,
          endLine: idx + 1,
          endCol: col + 12,
          severity: "warning",
          source: "Android StrictMode",
          message:
            "Thread.sleep blocks the thread and can cause ANR on Main thread; use suspend delay().",
        });
      }
      if (line.includes("mutableStateOf(") && !line.includes("remember")) {
        const prev = lines.slice(Math.max(0, idx - 6), idx + 1).join("\n");
        if (prev.includes("@Composable") || prev.includes("fun ")) {
          const col = line.indexOf("mutableStateOf") + 1;
          diags.push({
            path: filePath,
            line: idx + 1,
            col,
            endLine: idx + 1,
            endCol: col + 14,
            severity: "warning",
            source: "Compose Lint",
            message:
              "Wrap mutableStateOf(...) in remember { ... } so state survives recomposition.",
          });
        }
      }
    });
  }

  return diags;
}

let nodeSeq = 0;
const nextId = () => `n-${++nodeSeq}`;

export function parseXmlLayoutTree(xml: string): PreviewUiNode | null {
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(xml, "text/xml");
    const parseErr = doc.querySelector("parsererror");
    if (parseErr || !doc.documentElement) return null;

    const mapElem = (el: Element): PreviewUiNode => {
      const tag = el.tagName.split(".").pop() || el.tagName;
      const text =
        el.getAttribute("android:text") ||
        el.getAttribute("app:title") ||
        undefined;
      const hint = el.getAttribute("android:hint") || undefined;
      const orientationRaw = el.getAttribute("android:orientation");
      const children: PreviewUiNode[] = [];
      for (const child of Array.from(el.children)) {
        children.push(mapElem(child));
      }
      return {
        id: nextId(),
        widget: tag,
        text,
        hint,
        orientation: orientationRaw === "horizontal" ? "horizontal" : "vertical",
        children,
      };
    };

    return mapElem(doc.documentElement);
  } catch {
    return null;
  }
}

export function parseComposePreviewTree(
  kotlinSource: string
): { screenName: string; root: PreviewUiNode } | null {
  const compMatches = [
    ...kotlinSource.matchAll(/@Composable\s+(?:private\s+)?fun\s+([A-Za-z0-9_]+)\s*\(/g),
  ];
  if (compMatches.length === 0) return null;

  // Pick non-preview screen if present, else first Composable
  const nonPreview = compMatches.find((m) => !m[1].endsWith("Preview"));
  const chosen = nonPreview || compMatches[0];
  const screenName = chosen[1];
  const startIdx = chosen.index ?? 0;
  const braceOpen = kotlinSource.indexOf("{", startIdx);
  if (braceOpen < 0) return null;

  let depth = 0;
  let braceEnd = kotlinSource.length;
  for (let i = braceOpen; i < kotlinSource.length; i++) {
    const ch = kotlinSource[i];
    if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) {
        braceEnd = i;
        break;
      }
    }
  }
  const body = kotlinSource.slice(braceOpen + 1, braceEnd);

  const root: PreviewUiNode = {
    id: nextId(),
    widget: body.includes("Row(") && !body.includes("Column(") ? "Row" : "Column",
    orientation:
      body.includes("Row(") && !body.includes("Column(") ? "horizontal" : "vertical",
    children: [],
  };

  if (body.includes("Scaffold(")) {
    const topMatch = body.match(/TopAppBar\s*\([\s\S]*?Text\s*\(\s*"([^"]*)"/);
    if (topMatch) {
      root.children.push({
        id: nextId(),
        widget: "TopAppBar",
        text: topMatch[1],
        children: [],
      });
    }
  }

  // Extract Buttons, TextViews, TextFields, Cards, Switches, NavigationBarItems in source order
  const widgetRegex =
    /(Button|OutlinedButton|ElevatedButton|FloatingActionButton|Text|OutlinedTextField|TextField|Switch|Checkbox|Card|NavigationBarItem|Spacer)\s*\(([^)]*)\)/g;
  for (const m of body.matchAll(widgetRegex)) {
    const w = m[1];
    const args = m[2] || "";
    const afterParenIdx = (m.index ?? 0) + m[0].length;
    const strMatch = args.match(/"([^"]*)"/);
    let label = strMatch ? strMatch[1] : undefined;

    if ((w === "Button" || w === "OutlinedButton" || w === "ElevatedButton") && !label) {
      const lookahead = body.slice(afterParenIdx, afterParenIdx + 120);
      const innerTxt = lookahead.match(/Text\s*\(\s*"([^"]*)"/);
      label = innerTxt ? innerTxt[1] : "Button";
    }

    if (w === "Text") {
      // Avoid duplicating Button inner Text already captured
      const lookbehind = body.slice(Math.max(0, (m.index ?? 0) - 90), m.index ?? 0);
      if (/(?:Button|TopAppBar|NavigationBarItem)[^{]*\{\s*$/.test(lookbehind)) {
        continue;
      }
    }

    root.children.push({
      id: nextId(),
      widget: w,
      text: label,
      children: [],
    });
    if (root.children.length >= 24) break;
  }

  if (root.children.length === 0) {
    root.children.push({
      id: nextId(),
      widget: "Text",
      text: `${screenName}()`,
      children: [],
    });
  }

  return { screenName, root };
}
