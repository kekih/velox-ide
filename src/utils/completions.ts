import type { Completion } from "@codemirror/autocomplete";

const JS_TS_COMPLETIONS: Completion[] = [
  { label: "const", type: "keyword" },
  { label: "let", type: "keyword" },
  { label: "function", type: "keyword" },
  { label: "async", type: "keyword" },
  { label: "await", type: "keyword" },
  { label: "return", type: "keyword" },
  { label: "export", type: "keyword" },
  { label: "import", type: "keyword" },
  { label: "interface", type: "keyword" },
  { label: "type", type: "keyword" },
  { label: "enum", type: "keyword" },
  { label: "class", type: "keyword" },
  { label: "extends", type: "keyword" },
  { label: "implements", type: "keyword" },
  { label: "if", type: "keyword" },
  { label: "else", type: "keyword" },
  { label: "switch", type: "keyword" },
  { label: "case", type: "keyword" },
  { label: "for", type: "keyword" },
  { label: "while", type: "keyword" },
  { label: "try", type: "keyword" },
  { label: "catch", type: "keyword" },
  { label: "finally", type: "keyword" },
  { label: "throw", type: "keyword" },
  { label: "Promise", type: "class" },
  { label: "Record", type: "type" },
  { label: "Partial", type: "type" },
  { label: "Array", type: "class" },
  { label: "Map", type: "class" },
  { label: "Set", type: "class" },
  { label: "console.log", type: "function", apply: "console.log()" },
  { label: "console.error", type: "function", apply: "console.error()" },
  { label: "JSON.stringify", type: "function", apply: "JSON.stringify()" },
  { label: "JSON.parse", type: "function", apply: "JSON.parse()" },
  { label: "useState", type: "function", detail: "React hook" },
  { label: "useEffect", type: "function", detail: "React hook" },
  { label: "useCallback", type: "function", detail: "React hook" },
  { label: "useMemo", type: "function", detail: "React hook" },
  { label: "useRef", type: "function", detail: "React hook" },
  { label: "fetch", type: "function" },
  { label: "setTimeout", type: "function" },
  { label: "document.querySelector", type: "function" },
];

const RUST_COMPLETIONS: Completion[] = [
  { label: "fn", type: "keyword" },
  { label: "pub", type: "keyword" },
  { label: "let", type: "keyword" },
  { label: "mut", type: "keyword" },
  { label: "const", type: "keyword" },
  { label: "struct", type: "keyword" },
  { label: "enum", type: "keyword" },
  { label: "impl", type: "keyword" },
  { label: "trait", type: "keyword" },
  { label: "match", type: "keyword" },
  { label: "if", type: "keyword" },
  { label: "else", type: "keyword" },
  { label: "for", type: "keyword" },
  { label: "while", type: "keyword" },
  { label: "loop", type: "keyword" },
  { label: "return", type: "keyword" },
  { label: "use", type: "keyword" },
  { label: "mod", type: "keyword" },
  { label: "async", type: "keyword" },
  { label: "await", type: "keyword" },
  { label: "Result", type: "type" },
  { label: "Option", type: "type" },
  { label: "String", type: "type" },
  { label: "Vec", type: "type" },
  { label: "HashMap", type: "type" },
  { label: "Arc", type: "type" },
  { label: "Mutex", type: "type" },
  { label: "Some", type: "function" },
  { label: "None", type: "constant" },
  { label: "Ok", type: "function" },
  { label: "Err", type: "function" },
  { label: "println!", type: "function", apply: 'println!("{:?}", )' },
  { label: "format!", type: "function", apply: 'format!("")' },
  { label: "unwrap_or_else", type: "method" },
  { label: "map_err", type: "method" },
];

const PYTHON_COMPLETIONS: Completion[] = [
  { label: "def", type: "keyword" },
  { label: "class", type: "keyword" },
  { label: "import", type: "keyword" },
  { label: "from", type: "keyword" },
  { label: "return", type: "keyword" },
  { label: "async", type: "keyword" },
  { label: "await", type: "keyword" },
  { label: "if", type: "keyword" },
  { label: "elif", type: "keyword" },
  { label: "else", type: "keyword" },
  { label: "for", type: "keyword" },
  { label: "while", type: "keyword" },
  { label: "try", type: "keyword" },
  { label: "except", type: "keyword" },
  { label: "finally", type: "keyword" },
  { label: "with", type: "keyword" },
  { label: "lambda", type: "keyword" },
  { label: "yield", type: "keyword" },
  { label: "True", type: "constant" },
  { label: "False", type: "constant" },
  { label: "None", type: "constant" },
  { label: "print", type: "function", apply: "print()" },
  { label: "len", type: "function", apply: "len()" },
  { label: "range", type: "function", apply: "range()" },
  { label: "enumerate", type: "function" },
  { label: "isinstance", type: "function" },
  { label: "dict", type: "type" },
  { label: "list", type: "type" },
  { label: "__init__", type: "method" },
];

const CPP_COMPLETIONS: Completion[] = [
  { label: "#include", type: "keyword" },
  { label: "int", type: "type" },
  { label: "void", type: "type" },
  { label: "bool", type: "type" },
  { label: "auto", type: "keyword" },
  { label: "const", type: "keyword" },
  { label: "constexpr", type: "keyword" },
  { label: "struct", type: "keyword" },
  { label: "class", type: "keyword" },
  { label: "namespace", type: "keyword" },
  { label: "template", type: "keyword" },
  { label: "return", type: "keyword" },
  { label: "std::string", type: "type" },
  { label: "std::vector", type: "type" },
  { label: "std::cout", type: "variable" },
  { label: "nullptr", type: "constant" },
];

const GO_COMPLETIONS: Completion[] = [
  { label: "package", type: "keyword" },
  { label: "import", type: "keyword" },
  { label: "func", type: "keyword" },
  { label: "type", type: "keyword" },
  { label: "struct", type: "keyword" },
  { label: "interface", type: "keyword" },
  { label: "return", type: "keyword" },
  { label: "if", type: "keyword" },
  { label: "else", type: "keyword" },
  { label: "for", type: "keyword" },
  { label: "range", type: "keyword" },
  { label: "defer", type: "keyword" },
  { label: "go", type: "keyword" },
  { label: "make", type: "function" },
  { label: "fmt.Println", type: "function", apply: "fmt.Println()" },
];

const JAVA_COMPLETIONS: Completion[] = [
  // IntelliJ Live Templates
  {
    label: "psvm",
    type: "keyword",
    detail: "IDEA Live Template: main()",
    boost: 99,
    apply: "public static void main(String[] args) {\n    \n}",
  },
  {
    label: "main",
    type: "keyword",
    detail: "IDEA Live Template: main()",
    boost: 95,
    apply: "public static void main(String[] args) {\n    \n}",
  },
  {
    label: "sout",
    type: "function",
    detail: "IDEA: System.out.println()",
    boost: 98,
    apply: "System.out.println();",
  },
  {
    label: "soutf",
    type: "function",
    detail: "IDEA: System.out.printf()",
    boost: 92,
    apply: 'System.out.printf("%s%n", );',
  },
  {
    label: "serr",
    type: "function",
    detail: "IDEA: System.err.println()",
    boost: 90,
    apply: "System.err.println();",
  },
  {
    label: "fori",
    type: "keyword",
    detail: "IDEA: indexed for loop",
    boost: 90,
    apply: "for (int i = 0; i < ; i++) {\n    \n}",
  },
  {
    label: "iter",
    type: "keyword",
    detail: "IDEA: enhanced for-each loop",
    boost: 90,
    apply: "for (var item : ) {\n    \n}",
  },
  {
    label: "ifn",
    type: "keyword",
    detail: "IDEA: if (x == null)",
    boost: 88,
    apply: "if ( == null) {\n    \n}",
  },
  {
    label: "inn",
    type: "keyword",
    detail: "IDEA: if (x != null)",
    boost: 88,
    apply: "if ( != null) {\n    \n}",
  },
  {
    label: "psf",
    type: "keyword",
    detail: "public static final",
    apply: "public static final ",
  },
  {
    label: "psfi",
    type: "keyword",
    detail: "public static final int",
    apply: "public static final int ",
  },
  {
    label: "psfs",
    type: "keyword",
    detail: "public static final String",
    apply: "public static final String ",
  },
  {
    label: "tryc",
    type: "keyword",
    detail: "try / catch block",
    apply: "try {\n    \n} catch (Exception e) {\n    throw new RuntimeException(e);\n}",
  },
  {
    label: "test",
    type: "function",
    detail: "JUnit 5 @Test method",
    apply: "@Test\nvoid shouldWork() {\n    \n}",
  },
  // Java keywords & types
  { label: "package", type: "keyword" },
  { label: "import", type: "keyword" },
  { label: "public", type: "keyword" },
  { label: "private", type: "keyword" },
  { label: "protected", type: "keyword" },
  { label: "static", type: "keyword" },
  { label: "final", type: "keyword" },
  { label: "abstract", type: "keyword" },
  { label: "class", type: "keyword" },
  { label: "interface", type: "keyword" },
  { label: "record", type: "keyword" },
  { label: "enum", type: "keyword" },
  { label: "extends", type: "keyword" },
  { label: "implements", type: "keyword" },
  { label: "return", type: "keyword" },
  { label: "var", type: "keyword" },
  { label: "void", type: "type" },
  { label: "boolean", type: "type" },
  { label: "int", type: "type" },
  { label: "long", type: "type" },
  { label: "double", type: "type" },
  { label: "String", type: "class", detail: "java.lang" },
  { label: "Object", type: "class", detail: "java.lang" },
  { label: "Integer", type: "class", detail: "java.lang" },
  { label: "List", type: "interface", detail: "java.util" },
  { label: "ArrayList", type: "class", detail: "java.util" },
  { label: "Map", type: "interface", detail: "java.util" },
  { label: "HashMap", type: "class", detail: "java.util" },
  { label: "Set", type: "interface", detail: "java.util" },
  { label: "HashSet", type: "class", detail: "java.util" },
  { label: "Optional", type: "class", detail: "java.util" },
  { label: "Stream", type: "interface", detail: "java.util.stream" },
  { label: "Collectors", type: "class", detail: "java.util.stream" },
  { label: "CompletableFuture", type: "class", detail: "java.util.concurrent" },
  { label: "Objects", type: "class", detail: "java.util" },
  { label: "Arrays", type: "class", detail: "java.util" },
  { label: "Collections", type: "class", detail: "java.util" },
  { label: "Path", type: "interface", detail: "java.nio.file" },
  { label: "Files", type: "class", detail: "java.nio.file" },
  { label: "Scanner", type: "class", detail: "java.util" },
  { label: "BigDecimal", type: "class", detail: "java.math" },
  { label: "LocalDateTime", type: "class", detail: "java.time" },
  { label: "@Override", type: "keyword" },
  { label: "@Test", type: "keyword" },
  { label: "@Deprecated", type: "keyword" },
  { label: "@SuppressWarnings", type: "keyword" },
];

const KOTLIN_ANDROID_COMPLETIONS: Completion[] = [
  { label: "fun", type: "keyword" },
  { label: "val", type: "keyword" },
  { label: "var", type: "keyword" },
  { label: "class", type: "keyword" },
  { label: "data class", type: "keyword", apply: "data class Item(\n    val id: String\n)" },
  { label: "object", type: "keyword" },
  { label: "companion object", type: "keyword", apply: "companion object {\n    private const val TAG = \"App\"\n}" },
  { label: "sealed interface", type: "keyword" },
  { label: "suspend fun", type: "keyword" },
  { label: "when", type: "keyword" },
  { label: "override fun", type: "keyword" },
  { label: "@Composable", type: "function", detail: "Jetpack Compose", apply: "@Composable\nfun Screen(modifier: Modifier = Modifier) {\n    \n}" },
  { label: "@Preview", type: "function", detail: "Compose Preview", apply: "@Preview(showBackground = true)\n@Composable\nfun ScreenPreview() {\n    \n}" },
  { label: "remember", type: "function", detail: "Compose state", apply: "remember { mutableStateOf(\"\") }" },
  { label: "LaunchedEffect", type: "function", detail: "Compose coroutine", apply: "LaunchedEffect(Unit) {\n    \n}" },
  { label: "Scaffold", type: "function", detail: "Material3 Scaffold" },
  { label: "Column", type: "function", detail: "Compose Column" },
  { label: "Row", type: "function", detail: "Compose Row" },
  { label: "Box", type: "function", detail: "Compose Box" },
  { label: "Card", type: "function", detail: "Material3 Card" },
  { label: "Text", type: "function", detail: "Material3 Text", apply: 'Text("")' },
  { label: "Button", type: "function", detail: "Material3 Button", apply: 'Button(onClick = { }) {\n    Text("Click")\n}' },
  { label: "OutlinedTextField", type: "function", detail: "Material3 TextField" },
  { label: "Modifier", type: "class", detail: "androidx.compose.ui.Modifier" },
  { label: "MutableStateFlow", type: "class", detail: "kotlinx.coroutines.flow" },
  { label: "StateFlow", type: "interface", detail: "kotlinx.coroutines.flow" },
  { label: "viewModelScope", type: "property", detail: "androidx.lifecycle" },
  { label: "Log.d", type: "function", apply: 'Log.d(TAG, "")' },
  { label: "Intent", type: "class", detail: "android.content.Intent" },
  { label: "findViewById", type: "method" },
  { label: "Toast.makeText", type: "function", apply: 'Toast.makeText(this, "", Toast.LENGTH_SHORT).show()' },
];

const XML_ANDROID_COMPLETIONS: Completion[] = [
  { label: "android:layout_width", type: "property", apply: 'android:layout_width="match_parent"' },
  { label: "android:layout_height", type: "property", apply: 'android:layout_height="wrap_content"' },
  { label: "android:orientation", type: "property", apply: 'android:orientation="vertical"' },
  { label: "android:padding", type: "property", apply: 'android:padding="16dp"' },
  { label: "android:text", type: "property", apply: 'android:text=""' },
  { label: "android:id", type: "property", apply: 'android:id="@+id/"' },
  { label: "android:exported", type: "property", apply: 'android:exported="true"' },
  { label: "LinearLayout", type: "class" },
  { label: "ConstraintLayout", type: "class" },
  { label: "TextView", type: "class" },
  { label: "Button", type: "class" },
  { label: "EditText", type: "class" },
  { label: "RecyclerView", type: "class" },
  { label: "uses-permission", type: "keyword", apply: '<uses-permission android:name="android.permission.INTERNET" />' },
];

export function getBuiltinCompletionsForFile(filePath: string): Completion[] {
  const lower = filePath.toLowerCase();
  const ext = lower.includes(".") ? lower.split(".").pop() ?? "" : "";
  switch (ext) {
    case "java":
      return JAVA_COMPLETIONS;
    case "kt":
    case "kts":
      return KOTLIN_ANDROID_COMPLETIONS;
    case "xml":
      return XML_ANDROID_COMPLETIONS;
    case "ts":
    case "tsx":
    case "js":
    case "jsx":
    case "mjs":
    case "cjs":
      return JS_TS_COMPLETIONS;
    case "rs":
      return RUST_COMPLETIONS;
    case "py":
    case "pyw":
      return PYTHON_COMPLETIONS;
    case "c":
    case "h":
    case "cpp":
    case "hpp":
    case "cc":
      return CPP_COMPLETIONS;
    case "go":
      return GO_COMPLETIONS;
    default:
      return [];
  }
}
