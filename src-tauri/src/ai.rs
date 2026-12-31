use futures_util::StreamExt;
use reqwest::Client;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::path::Path;
use std::process::Command;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use crate::rt::{AppHandle, Emitter, State};

use crate::proxy::{ProxyScope, ProxyState};

#[cfg(windows)]
use std::os::windows::process::CommandExt;

pub struct AiState {
    cancellations: Mutex<HashMap<String, Arc<AtomicBool>>>,
}

impl AiState {
    pub fn new() -> Self {
        Self {
            cancellations: Mutex::new(HashMap::new()),
        }
    }
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AiStreamEvent {
    pub request_id: String,
    pub kind: String,
    pub text: Option<String>,
    pub tool_calls: Option<Value>,
    pub error: Option<String>,
    pub finish_reason: Option<String>,
    pub usage: Option<Value>,
}

pub fn emit_stream_event(
    app: &AppHandle,
    request_id: &str,
    kind: &str,
    text: Option<String>,
    tool_calls: Option<Value>,
    error: Option<String>,
    finish_reason: Option<String>,
    usage: Option<Value>,
) {
    let _ = app.emit(
        "ai-stream",
        AiStreamEvent {
            request_id: request_id.to_string(),
            kind: kind.to_string(),
            text,
            tool_calls,
            error,
            finish_reason,
            usage,
        },
    );
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiChatRequest {
    pub request_id: String,
    pub provider: String,
    pub base_url: String,
    pub api_key: String,
    pub model: String,
    pub messages: Vec<Value>,
    pub tools: Vec<Value>,
    #[serde(default)]
    pub reasoning_effort: Option<String>,
    #[serde(default)]
    pub workspace_path: Option<String>,
    #[serde(default)]
    pub conversation_id: Option<String>,
    #[serde(default)]
    pub agent_mode: Option<String>,
}

#[derive(Default)]
struct PartialToolCall {
    id: String,
    name: String,
    arguments: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CommandExecResult {
    pub exit_code: i32,
    pub stdout: String,
    pub stderr: String,
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub fn ai_chat_cancel(state: State<'_, AiState>, request_id: String) -> Result<(), String> {
    if let Ok(map) = state.cancellations.lock() {
        if let Some(flag) = map.get(&request_id) {
            flag.store(true, Ordering::SeqCst);
        }
    }
    Ok(())
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AiModelEntry {
    pub id: String,
    pub label: String,
    pub provider: String,
    pub context_window: u64,
    pub supports_thinking: bool,
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub async fn ai_chat_stream(
    app: AppHandle,
    state: State<'_, AiState>,
    proxy_state: State<'_, ProxyState>,
    req: AiChatRequest,
) -> Result<(), String> {
    let client = proxy_state.build_client(ProxyScope::Ai, Duration::from_secs(900))?;
    let cancel_flag = Arc::new(AtomicBool::new(false));
    {
        let mut map = state
            .cancellations
            .lock()
            .map_err(|_| "AI state lock poisoned".to_string())?;
        map.insert(req.request_id.clone(), Arc::clone(&cancel_flag));
    }

    let request_id = req.request_id.clone();

    let result = if req.provider == "anthropic" {
        run_anthropic_stream(&app, &client, req, &cancel_flag).await
    } else {
        run_openai_compat_stream(&app, &client, req, &cancel_flag).await
    };

    if let Ok(mut map) = state.cancellations.lock() {
        map.remove(&request_id);
    }

    if let Err(err) = result {
        emit_stream_event(
            &app,
            &request_id,
            "error",
            None,
            None,
            Some(err.clone()),
            None,
            None,
        );
        return Err(err);
    }

    Ok(())
}

async fn run_openai_compat_stream(
    app: &AppHandle,
    client: &Client,
    req: AiChatRequest,
    cancel_flag: &AtomicBool,
) -> Result<(), String> {
    let base = req.base_url.trim_end_matches('/');
    let url = format!("{base}/chat/completions");

    let mut body = json!({
        "model": req.model,
        "messages": req.messages,
        "stream": true,
    });
    if let Some(ref eff) = req.reasoning_effort {
        let lower = eff.trim().to_lowercase();
        let mapped = match lower.as_str() {
            "low" | "medium" | "high" => Some(lower.as_str()),
            "xhigh" | "max" => Some("high"),
            _ => None,
        };
        if let Some(m) = mapped {
            let model_l = req.model.to_lowercase();
            if model_l.starts_with("o1")
                || model_l.starts_with("o3")
                || model_l.starts_with("o4")
                || model_l.contains("gpt-5")
                || model_l.contains("reason")
            {
                body["reasoning_effort"] = json!(m);
            }
        }
    }
    if !req.tools.is_empty() {
        body["tools"] = Value::Array(req.tools);
        body["tool_choice"] = json!("auto");
    }

    let mut builder = client.post(&url).json(&body);
    if !req.api_key.trim().is_empty() {
        builder = builder.bearer_auth(req.api_key.trim());
    }

    let response = builder
        .send()
        .await
        .map_err(|e| format!("Request failed: {e}"))?;

    if !response.status().is_success() {
        let status = response.status();
        let err_text = response.text().await.unwrap_or_default();
        return Err(format!("HTTP {status}: {err_text}"));
    }

    let mut stream = response.bytes_stream();
    let mut line_buf = String::new();
    let mut raw_body = String::new();
    let mut saw_sse = false;
    let mut emitted_any = false;
    let mut finish_reason: Option<String> = None;
    let mut final_usage: Option<Value> = None;
    let mut tool_calls_acc: HashMap<usize, PartialToolCall> = HashMap::new();

    let mut process_openai_line = |line: &str| -> Result<(), String> {
        let trimmed = line.trim();
        if trimmed.is_empty() || !trimmed.starts_with("data:") {
            return Ok(());
        }
        saw_sse = true;
        let data = trimmed.trim_start_matches("data:").trim();
        if data == "[DONE]" {
            return Ok(());
        }

        let Ok(parsed) = serde_json::from_str::<Value>(data) else {
            return Ok(());
        };
        if let Some(u) = parsed.get("usage") {
            if u.is_object() {
                final_usage = Some(u.clone());
            }
        }
        if let Some(err_obj) = parsed.get("error") {
            let msg = err_obj
                .get("message")
                .and_then(|m| m.as_str())
                .map(|s| s.to_string())
                .unwrap_or_else(|| err_obj.to_string());
            return Err(format!("API error: {msg}"));
        }
        let Some(choice) = parsed.get("choices").and_then(|c| c.get(0)) else {
            return Ok(());
        };
        if let Some(fr) = choice.get("finish_reason").and_then(|f| f.as_str()) {
            if !fr.is_empty() {
                finish_reason = Some(fr.to_string());
            }
        }
        let Some(delta) = choice.get("delta") else {
            return Ok(());
        };

        if let Some(reasoning) = delta
            .get("reasoning_content")
            .or_else(|| delta.get("reasoning"))
            .and_then(|r| r.as_str())
        {
            if !reasoning.is_empty() {
                emitted_any = true;
                emit_stream_event(
                    app,
                    &req.request_id,
                    "reasoning",
                    Some(reasoning.to_string()),
                    None,
                    None,
                    None,
                    None,
                );
            }
        }

        if let Some(content) = delta.get("content").and_then(|c| c.as_str()) {
            if !content.is_empty() {
                emitted_any = true;
                emit_stream_event(
                    app,
                    &req.request_id,
                    "text",
                    Some(content.to_string()),
                    None,
                    None,
                    None,
                    None,
                );
            }
        }

        if let Some(tc_list) = delta.get("tool_calls").and_then(|t| t.as_array()) {
            for tc in tc_list {
                emitted_any = true;
                let idx = tc.get("index").and_then(|i| i.as_u64()).unwrap_or(0) as usize;
                let entry = tool_calls_acc.entry(idx).or_default();
                if let Some(id) = tc.get("id").and_then(|v| v.as_str()) {
                    entry.id = id.to_string();
                }
                if let Some(func) = tc.get("function") {
                    if let Some(name) = func.get("name").and_then(|v| v.as_str()) {
                        entry.name.push_str(name);
                    }
                    if let Some(args) = func.get("arguments").and_then(|v| v.as_str()) {
                        entry.arguments.push_str(args);
                    }
                }
            }
        }
        Ok(())
    };

    while let Some(chunk_res) = stream.next().await {
        if cancel_flag.load(Ordering::SeqCst) {
            break;
        }
        let chunk = chunk_res.map_err(|e| format!("Stream read error: {e}"))?;
        let text = String::from_utf8_lossy(&chunk);
        if raw_body.len() < 128_000 {
            raw_body.push_str(&text);
        }
        line_buf.push_str(&text);

        while let Some(pos) = line_buf.find('\n') {
            let line = line_buf[..pos].to_string();
            line_buf.drain(..=pos);
            process_openai_line(&line)?;
        }
    }

    if !cancel_flag.load(Ordering::SeqCst) && !line_buf.trim().is_empty() {
        let rem = line_buf.clone();
        process_openai_line(&rem)?;
    }

    // Fallback: some OpenAI-compatible gateways ignore stream:true and return plain JSON
    if !cancel_flag.load(Ordering::SeqCst) && !saw_sse && !raw_body.trim().is_empty() {
        if let Ok(parsed) = serde_json::from_str::<Value>(raw_body.trim()) {
            if let Some(err_obj) = parsed.get("error") {
                let msg = err_obj
                    .get("message")
                    .and_then(|m| m.as_str())
                    .map(|s| s.to_string())
                    .unwrap_or_else(|| err_obj.to_string());
                return Err(format!("API error: {msg}"));
            }
            if let Some(choice) = parsed.get("choices").and_then(|c| c.get(0)) {
                if let Some(fr) = choice.get("finish_reason").and_then(|f| f.as_str()) {
                    finish_reason = Some(fr.to_string());
                }
                if let Some(msg) = choice.get("message") {
                    if let Some(r) = msg
                        .get("reasoning_content")
                        .or_else(|| msg.get("reasoning"))
                        .and_then(|v| v.as_str())
                    {
                        if !r.is_empty() {
                            emitted_any = true;
                            emit_stream_event(app, &req.request_id, "reasoning", Some(r.to_string()), None, None, None, None);
                        }
                    }
                    if let Some(c) = msg.get("content").and_then(|v| v.as_str()) {
                        if !c.is_empty() {
                            emitted_any = true;
                            emit_stream_event(app, &req.request_id, "text", Some(c.to_string()), None, None, None, None);
                        }
                    }
                    if let Some(tcs) = msg.get("tool_calls").and_then(|v| v.as_array()) {
                        for (idx, tc) in tcs.iter().enumerate() {
                            emitted_any = true;
                            let entry = tool_calls_acc.entry(idx).or_default();
                            if let Some(id) = tc.get("id").and_then(|v| v.as_str()) {
                                entry.id = id.to_string();
                            }
                            if let Some(func) = tc.get("function") {
                                if let Some(n) = func.get("name").and_then(|v| v.as_str()) {
                                    entry.name.push_str(n);
                                }
                                if let Some(a) = func.get("arguments").and_then(|v| v.as_str()) {
                                    entry.arguments.push_str(a);
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    if !cancel_flag.load(Ordering::SeqCst) && !emitted_any && tool_calls_acc.is_empty() {
        return Err("AI stream ended cleanly with empty response (provider dropped connection or filtered output)".to_string());
    }

    let mut ordered_indices: Vec<usize> = tool_calls_acc.keys().copied().collect();
    ordered_indices.sort_unstable();
    let final_tool_calls: Vec<Value> = ordered_indices
        .into_iter()
        .filter_map(|idx| tool_calls_acc.remove(&idx))
        .map(|tc| {
            json!({
                "id": if tc.id.is_empty() { format!("call_{}", tc.name) } else { tc.id },
                "type": "function",
                "function": {
                    "name": tc.name,
                    "arguments": if tc.arguments.is_empty() { "{}".to_string() } else { tc.arguments }
                }
            })
        })
        .collect();

    emit_stream_event(
        app,
        &req.request_id,
        "done",
        None,
        if final_tool_calls.is_empty() {
            None
        } else {
            Some(Value::Array(final_tool_calls))
        },
        None,
        finish_reason,
        final_usage,
    );

    Ok(())
}

async fn run_anthropic_stream(
    app: &AppHandle,
    client: &Client,
    req: AiChatRequest,
    cancel_flag: &AtomicBool,
) -> Result<(), String> {
    let base = req.base_url.trim_end_matches('/');
    let url = format!("{base}/messages");

    let mut system_prompt = String::new();
    let mut anthropic_messages: Vec<Value> = Vec::new();

    for msg in req.messages {
        let role = msg.get("role").and_then(|r| r.as_str()).unwrap_or("user");
        if role == "system" {
            if let Some(txt) = msg.get("content").and_then(|c| c.as_str()) {
                if !system_prompt.is_empty() {
                    system_prompt.push_str("\n\n");
                }
                system_prompt.push_str(txt);
            }
            continue;
        }
        if role == "tool" {
            let tool_use_id = msg
                .get("tool_call_id")
                .and_then(|v| v.as_str())
                .unwrap_or("tool");
            let content = msg.get("content").and_then(|c| c.as_str()).unwrap_or("");
            anthropic_messages.push(json!({
                "role": "user",
                "content": [{
                    "type": "tool_result",
                    "tool_use_id": tool_use_id,
                    "content": content
                }]
            }));
            continue;
        }
        if role == "assistant" {
            if let Some(tcs) = msg.get("tool_calls").and_then(|v| v.as_array()) {
                let mut blocks: Vec<Value> = Vec::new();
                if let Some(txt) = msg.get("content").and_then(|c| c.as_str()) {
                    if !txt.is_empty() {
                        blocks.push(json!({ "type": "text", "text": txt }));
                    }
                }
                for tc in tcs {
                    let id = tc.get("id").and_then(|v| v.as_str()).unwrap_or("call");
                    let name = tc
                        .get("function")
                        .and_then(|f| f.get("name"))
                        .and_then(|v| v.as_str())
                        .unwrap_or("");
                    let args_str = tc
                        .get("function")
                        .and_then(|f| f.get("arguments"))
                        .and_then(|v| v.as_str())
                        .unwrap_or("{}");
                    let input: Value =
                        serde_json::from_str(args_str).unwrap_or_else(|_| json!({}));
                    blocks.push(json!({
                        "type": "tool_use",
                        "id": id,
                        "name": name,
                        "input": input
                    }));
                }
                anthropic_messages.push(json!({ "role": "assistant", "content": blocks }));
                continue;
            }
        }
        if role == "user" {
            if let Some(parts) = msg.get("content").and_then(|c| c.as_array()) {
                let mut blocks: Vec<Value> = Vec::new();
                for part in parts {
                    let ptype = part.get("type").and_then(|t| t.as_str()).unwrap_or("");
                    if ptype == "text" {
                        if let Some(txt) = part.get("text").and_then(|t| t.as_str()) {
                            blocks.push(json!({ "type": "text", "text": txt }));
                        }
                    } else if ptype == "image_url" {
                        if let Some(url_str) = part
                            .get("image_url")
                            .and_then(|u| u.get("url"))
                            .and_then(|u| u.as_str())
                        {
                            if let Some(rest) = url_str.strip_prefix("data:") {
                                if let Some((meta, b64)) = rest.split_once(";base64,") {
                                    blocks.push(json!({
                                        "type": "image",
                                        "source": {
                                            "type": "base64",
                                            "media_type": meta,
                                            "data": b64
                                        }
                                    }));
                                }
                            }
                        }
                    }
                }
                if !blocks.is_empty() {
                    anthropic_messages.push(json!({ "role": "user", "content": blocks }));
                    continue;
                }
            }
        }
        anthropic_messages.push(msg);
    }

    let anthropic_tools: Vec<Value> = req
        .tools
        .iter()
        .filter_map(|t| {
            let func = t.get("function")?;
            Some(json!({
                "name": func.get("name")?,
                "description": func.get("description").cloned().unwrap_or_else(|| json!("")),
                "input_schema": func.get("parameters").cloned().unwrap_or_else(|| json!({ "type": "object" }))
            }))
        })
        .collect();

    let mut body = json!({
        "model": req.model,
        "max_tokens": 8192,
        "messages": anthropic_messages,
        "stream": true,
    });
    if !system_prompt.is_empty() {
        body["system"] = json!(system_prompt);
    }
    if !anthropic_tools.is_empty() {
        body["tools"] = Value::Array(anthropic_tools);
    }

    let response = client
        .post(&url)
        .header("x-api-key", req.api_key.trim())
        .header("anthropic-version", "2023-06-01")
        .json(&body)
        .send()
        .await
        .map_err(|e| format!("Anthropic request failed: {e}"))?;

    if !response.status().is_success() {
        let status = response.status();
        let err_text = response.text().await.unwrap_or_default();
        return Err(format!("HTTP {status}: {err_text}"));
    }

    let mut stream = response.bytes_stream();
    let mut line_buf = String::new();
    let mut finish_reason: Option<String> = None;
    let mut emitted_any = false;
    let mut tool_calls_acc: HashMap<usize, PartialToolCall> = HashMap::new();

    let mut process_anthropic_line = |line: &str| -> Result<(), String> {
        let trimmed = line.trim();
        if !trimmed.starts_with("data:") {
            return Ok(());
        }
        let data = trimmed.trim_start_matches("data:").trim();
        let Ok(parsed) = serde_json::from_str::<Value>(data) else {
            return Ok(());
        };
        let ev_type = parsed.get("type").and_then(|t| t.as_str()).unwrap_or("");
        if ev_type == "error" {
            let msg = parsed
                .get("error")
                .and_then(|e| e.get("message"))
                .and_then(|m| m.as_str())
                .unwrap_or("Anthropic stream error");
            return Err(msg.to_string());
        } else if ev_type == "message_delta" {
            if let Some(sr) = parsed
                .get("delta")
                .and_then(|d| d.get("stop_reason"))
                .and_then(|s| s.as_str())
            {
                finish_reason = Some(sr.to_string());
            }
        } else if ev_type == "content_block_start" {
            let idx = parsed.get("index").and_then(|i| i.as_u64()).unwrap_or(0) as usize;
            if let Some(block) = parsed.get("content_block") {
                if block.get("type").and_then(|t| t.as_str()) == Some("tool_use") {
                    emitted_any = true;
                    let entry = tool_calls_acc.entry(idx).or_default();
                    entry.id = block
                        .get("id")
                        .and_then(|v| v.as_str())
                        .unwrap_or("")
                        .to_string();
                    entry.name = block
                        .get("name")
                        .and_then(|v| v.as_str())
                        .unwrap_or("")
                        .to_string();
                }
            }
        } else if ev_type == "content_block_delta" {
            let idx = parsed.get("index").and_then(|i| i.as_u64()).unwrap_or(0) as usize;
            if let Some(delta) = parsed.get("delta") {
                let dtype = delta.get("type").and_then(|t| t.as_str()).unwrap_or("");
                if dtype == "thinking_delta" {
                    if let Some(txt) = delta.get("thinking").and_then(|t| t.as_str()) {
                        if !txt.is_empty() {
                            emitted_any = true;
                            emit_stream_event(app, &req.request_id, "reasoning", Some(txt.to_string()), None, None, None, None);
                        }
                    }
                } else if dtype == "text_delta" {
                    if let Some(txt) = delta.get("text").and_then(|t| t.as_str()) {
                        if !txt.is_empty() {
                            emitted_any = true;
                            emit_stream_event(app, &req.request_id, "text", Some(txt.to_string()), None, None, None, None);
                        }
                    }
                } else if dtype == "input_json_delta" {
                    if let Some(partial) = delta.get("partial_json").and_then(|t| t.as_str()) {
                        let entry = tool_calls_acc.entry(idx).or_default();
                        entry.arguments.push_str(partial);
                    }
                }
            }
        }
        Ok(())
    };

    while let Some(chunk_res) = stream.next().await {
        if cancel_flag.load(Ordering::SeqCst) {
            break;
        }
        let chunk = chunk_res.map_err(|e| format!("Stream read error: {e}"))?;
        line_buf.push_str(&String::from_utf8_lossy(&chunk));

        while let Some(pos) = line_buf.find('\n') {
            let line = line_buf[..pos].to_string();
            line_buf.drain(..=pos);
            process_anthropic_line(&line)?;
        }
    }

    if !cancel_flag.load(Ordering::SeqCst) && !line_buf.trim().is_empty() {
        let rem = line_buf.clone();
        process_anthropic_line(&rem)?;
    }

    if !cancel_flag.load(Ordering::SeqCst) && !emitted_any && tool_calls_acc.is_empty() {
        return Err("Anthropic stream ended with empty response".to_string());
    }

    let mut ordered_indices: Vec<usize> = tool_calls_acc.keys().copied().collect();
    ordered_indices.sort_unstable();
    let final_tool_calls: Vec<Value> = ordered_indices
        .into_iter()
        .filter_map(|idx| tool_calls_acc.remove(&idx))
        .map(|tc| {
            json!({
                "id": tc.id,
                "type": "function",
                "function": {
                    "name": tc.name,
                    "arguments": if tc.arguments.is_empty() { "{}".to_string() } else { tc.arguments }
                }
            })
        })
        .collect();

    emit_stream_event(
        app,
        &req.request_id,
        "done",
        None,
        if final_tool_calls.is_empty() {
            None
        } else {
            Some(Value::Array(final_tool_calls))
        },
        None,
        finish_reason,
        None,
    );

    Ok(())
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FimRequest {
    pub provider: String,
    pub base_url: String,
    pub api_key: String,
    pub model: String,
    pub language: String,
    pub prefix: String,
    pub suffix: String,
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub async fn ai_complete_fim(
    proxy_state: State<'_, ProxyState>,
    req: FimRequest,
) -> Result<String, String> {
    let client = proxy_state.build_client(ProxyScope::Ai, Duration::from_secs(30))?;
    let base = req.base_url.trim_end_matches('/');

    let prompt = format!(
        "Complete the code at <CURSOR> in {}. Return ONLY the exact code to insert at <CURSOR>, without markdown fences or explanations.\n\n<PREFIX>\n{}\n<CURSOR>\n<SUFFIX>\n{}",
        req.language, req.prefix, req.suffix
    );

    if req.provider == "anthropic" {
        let url = format!("{base}/messages");
        let body = json!({
            "model": req.model,
            "max_tokens": 120,
            "temperature": 0.1,
            "messages": [{ "role": "user", "content": prompt }]
        });
        let resp = client
            .post(&url)
            .timeout(Duration::from_secs(6))
            .header("x-api-key", req.api_key.trim())
            .header("anthropic-version", "2023-06-01")
            .json(&body)
            .send()
            .await
            .map_err(|e| format!("FIM request failed: {e}"))?;
        let val: Value = resp.json().await.map_err(|e| format!("Invalid JSON: {e}"))?;
        let text = val
            .get("content")
            .and_then(|c| c.get(0))
            .and_then(|b| b.get("text"))
            .and_then(|t| t.as_str())
            .unwrap_or("")
            .to_string();
        return Ok(clean_fim_output(&text));
    }

    let url = format!("{base}/chat/completions");
    let body = json!({
        "model": req.model,
        "max_tokens": 120,
        "temperature": 0.1,
        "messages": [
            { "role": "system", "content": "You are an ultra-fast inline code autocomplete engine. Output only raw completion code to insert at the cursor, no markdown code blocks." },
            { "role": "user", "content": prompt }
        ]
    });

    let mut builder = client
        .post(&url)
        .timeout(Duration::from_secs(6))
        .json(&body);
    if !req.api_key.trim().is_empty() {
        builder = builder.bearer_auth(req.api_key.trim());
    }
    let resp = builder
        .send()
        .await
        .map_err(|e| format!("FIM request failed: {e}"))?;
    let val: Value = resp.json().await.map_err(|e| format!("Invalid JSON: {e}"))?;
    let text = val
        .get("choices")
        .and_then(|c| c.get(0))
        .and_then(|c| c.get("message"))
        .and_then(|m| m.get("content"))
        .and_then(|t| t.as_str())
        .unwrap_or("")
        .to_string();
    Ok(clean_fim_output(&text))
}

fn clean_fim_output(raw: &str) -> String {
    let mut s = raw.trim_matches('\r').to_string();
    if s.starts_with("```") {
        if let Some(first_nl) = s.find('\n') {
            s = s[first_nl + 1..].to_string();
        }
        if let Some(end_fence) = s.rfind("```") {
            s = s[..end_fence].to_string();
        }
    }
    s.trim_end().to_string()
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub async fn ai_run_command(
    cwd: Option<String>,
    command: String,
) -> Result<CommandExecResult, String> {
    crate::rt::async_runtime::spawn_blocking(move || {
        let mut cmd = if cfg!(windows) {
            let mut c = Command::new("powershell.exe");
            c.args(["-NoProfile", "-Command", &command]);
            #[cfg(windows)]
            {
                const CREATE_NO_WINDOW: u32 = 0x08000000;
                c.creation_flags(CREATE_NO_WINDOW);
            }
            c
        } else {
            let mut c = Command::new("sh");
            c.args(["-c", &command]);
            c
        };

        if let Some(dir) = cwd {
            if !dir.trim().is_empty() && Path::new(&dir).exists() {
                cmd.current_dir(dir);
            }
        }

        let output = cmd
            .output()
            .map_err(|e| format!("Failed to run command: {e}"))?;

        Ok(CommandExecResult {
            exit_code: output.status.code().unwrap_or(-1),
            stdout: String::from_utf8_lossy(&output.stdout).into_owned(),
            stderr: String::from_utf8_lossy(&output.stderr).into_owned(),
        })
    })
    .await
    .map_err(|e| format!("Command task failed: {e}"))?
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WebSearchResult {
    pub title: String,
    pub url: String,
    pub snippet: String,
}

fn url_encode_component(input: &str) -> String {
    let mut out = String::with_capacity(input.len() * 2);
    for b in input.as_bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                out.push(*b as char);
            }
            b' ' => out.push('+'),
            _ => out.push_str(&format!("%{:02X}", b)),
        }
    }
    out
}

fn url_decode_percent(input: &str) -> String {
    let bytes = input.as_bytes();
    let mut out: Vec<u8> = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let Ok(hex) = std::str::from_utf8(&bytes[i + 1..i + 3]) {
                if let Ok(val) = u8::from_str_radix(hex, 16) {
                    out.push(val);
                    i += 3;
                    continue;
                }
            }
        } else if bytes[i] == b'+' {
            out.push(b' ');
            i += 1;
            continue;
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

fn decode_html_entities(s: &str) -> String {
    s.replace("&amp;", "&")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace("&#x27;", "'")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&nbsp;", " ")
        .replace("&ndash;", "-")
        .replace("&mdash;", "—")
}

fn strip_html_tags(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let mut in_tag = false;
    for ch in s.chars() {
        match ch {
            '<' => in_tag = true,
            '>' => {
                in_tag = false;
                out.push(' ');
            }
            _ if !in_tag => out.push(ch),
            _ => {}
        }
    }
    let decoded = decode_html_entities(&out);
    decoded.split_whitespace().collect::<Vec<_>>().join(" ")
}

fn strip_tag_block(html: &str, tag_name: &str) -> String {
    let lower = html.to_lowercase();
    let open_pat = format!("<{tag_name}");
    let close_pat = format!("</{tag_name}>");
    let mut out = String::with_capacity(html.len());
    let mut pos = 0;
    while let Some(rel_start) = lower[pos..].find(&open_pat) {
        let start = pos + rel_start;
        out.push_str(&html[pos..start]);
        if let Some(rel_end) = lower[start..].find(&close_pat) {
            pos = start + rel_end + close_pat.len();
        } else {
            pos = html.len();
            break;
        }
    }
    if pos < html.len() {
        out.push_str(&html[pos..]);
    }
    out
}

fn extract_attr(tag_html: &str, attr_name: &str) -> Option<String> {
    let lower = tag_html.to_lowercase();
    for quote in ['"', '\''] {
        let needle = format!("{attr_name}={quote}");
        if let Some(idx) = lower.find(&needle) {
            let val_start = idx + needle.len();
            if let Some(end_rel) = tag_html[val_start..].find(quote) {
                return Some(tag_html[val_start..val_start + end_rel].to_string());
            }
        }
    }
    None
}

fn clean_ddg_url(raw_href: &str) -> String {
    let mut decoded = decode_html_entities(raw_href.trim());
    if decoded.starts_with("//") {
        decoded = format!("https:{decoded}");
    }
    if let Some(idx) = decoded.find("uddg=") {
        let after = &decoded[idx + 5..];
        let encoded_target = after.split('&').next().unwrap_or(after);
        let target = url_decode_percent(encoded_target);
        if target.starts_with("http://") || target.starts_with("https://") {
            return target;
        }
    }
    decoded
}

fn parse_ddg_html_results(html: &str, limit: usize) -> Vec<WebSearchResult> {
    let mut results = Vec::new();
    let mut cursor = 0;
    let marker = "class=\"result__a\"";

    while results.len() < limit {
        let Some(rel_pos) = html[cursor..].find(marker) else {
            break;
        };
        let marker_abs = cursor + rel_pos;
        let tag_start = html[..marker_abs].rfind('<').unwrap_or(marker_abs);
        let Some(rel_tag_end) = html[marker_abs..].find('>') else {
            break;
        };
        let tag_end = marker_abs + rel_tag_end;
        let tag_slice = &html[tag_start..=tag_end];
        let raw_href = extract_attr(tag_slice, "href").unwrap_or_default();
        let clean_url = clean_ddg_url(&raw_href);

        let body_start = tag_end + 1;
        let close_a = html[body_start..]
            .find("</a>")
            .map(|p| body_start + p)
            .unwrap_or(body_start);
        let title = strip_html_tags(&html[body_start..close_a]);

        let next_chunk_end = html[close_a..]
            .find(marker)
            .map(|p| close_a + p)
            .unwrap_or_else(|| (close_a + 1800).min(html.len()));
        let block = &html[close_a..next_chunk_end];
        let mut snippet = String::new();
        if let Some(snip_idx) = block.find("result__snippet") {
            if let Some(gt) = block[snip_idx..].find('>') {
                let s_start = snip_idx + gt + 1;
                let s_end = block[s_start..]
                    .find("</a>")
                    .or_else(|| block[s_start..].find("</div>"))
                    .or_else(|| block[s_start..].find("</span>"))
                    .map(|p| s_start + p)
                    .unwrap_or_else(|| (s_start + 500).min(block.len()));
                snippet = strip_html_tags(&block[s_start..s_end]);
            }
        }

        if !title.is_empty() && (clean_url.starts_with("http://") || clean_url.starts_with("https://")) {
            results.push(WebSearchResult {
                title,
                url: clean_url,
                snippet,
            });
        }
        cursor = close_a.saturating_add(4);
        if cursor >= html.len() {
            break;
        }
    }
    results
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub async fn ai_web_search(
    proxy_state: State<'_, ProxyState>,
    query: String,
    max_results: Option<usize>,
) -> Result<Vec<WebSearchResult>, String> {
    let q = query.trim();
    if q.is_empty() {
        return Err("Search query cannot be empty".to_string());
    }
    let limit = max_results.unwrap_or(6).clamp(1, 15);
    let client = proxy_state.build_client(ProxyScope::Ai, Duration::from_secs(16))?;
    let encoded_q = url_encode_component(q);

    let ddg_url = format!("https://html.duckduckgo.com/html/?q={encoded_q}");
    if let Ok(resp) = client
        .get(&ddg_url)
        .header(
            "User-Agent",
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        )
        .header("Accept-Language", "ru-RU,ru;q=0.9,en-US;q=0.8,en;q=0.7")
        .send()
        .await
    {
        if resp.status().is_success() {
            if let Ok(html) = resp.text().await {
                let parsed = parse_ddg_html_results(&html, limit);
                if !parsed.is_empty() {
                    return Ok(parsed);
                }
            }
        }
    }

    // Fallback: DuckDuckGo Instant Answer + Wikipedia OpenSearch
    let mut fallback: Vec<WebSearchResult> = Vec::new();
    let api_url = format!("https://api.duckduckgo.com/?q={encoded_q}&format=json&no_html=1&skip_disambig=1");
    if let Ok(resp) = client.get(&api_url).send().await {
        if let Ok(val) = resp.json::<Value>().await {
            let abs = val.get("AbstractText").and_then(|v| v.as_str()).unwrap_or("").trim();
            let abs_url = val.get("AbstractURL").and_then(|v| v.as_str()).unwrap_or("").trim();
            let heading = val.get("Heading").and_then(|v| v.as_str()).unwrap_or(q).trim();
            if !abs.is_empty() && !abs_url.is_empty() {
                fallback.push(WebSearchResult {
                    title: heading.to_string(),
                    url: abs_url.to_string(),
                    snippet: abs.to_string(),
                });
            }
            if let Some(rel) = val.get("RelatedTopics").and_then(|v| v.as_array()) {
                for item in rel {
                    if fallback.len() >= limit {
                        break;
                    }
                    if let (Some(txt), Some(url)) = (
                        item.get("Text").and_then(|v| v.as_str()),
                        item.get("FirstURL").and_then(|v| v.as_str()),
                    ) {
                        fallback.push(WebSearchResult {
                            title: txt.chars().take(80).collect(),
                            url: url.to_string(),
                            snippet: txt.to_string(),
                        });
                    }
                }
            }
        }
    }

    if fallback.is_empty() {
        let wiki_url = format!("https://en.wikipedia.org/w/api.php?action=opensearch&search={encoded_q}&limit={limit}&format=json");
        if let Ok(resp) = client
            .get(&wiki_url)
            .header("User-Agent", "VeloxIDE/0.8.1")
            .send()
            .await
        {
            if let Ok(arr) = resp.json::<Value>().await {
                if let (Some(titles), Some(descs), Some(urls)) = (
                    arr.get(1).and_then(|v| v.as_array()),
                    arr.get(2).and_then(|v| v.as_array()),
                    arr.get(3).and_then(|v| v.as_array()),
                ) {
                    for i in 0..titles.len().min(limit) {
                        let t = titles.get(i).and_then(|v| v.as_str()).unwrap_or("");
                        let d = descs.get(i).and_then(|v| v.as_str()).unwrap_or("");
                        let u = urls.get(i).and_then(|v| v.as_str()).unwrap_or("");
                        if !t.is_empty() && !u.is_empty() {
                            fallback.push(WebSearchResult {
                                title: t.to_string(),
                                url: u.to_string(),
                                snippet: d.to_string(),
                            });
                        }
                    }
                }
            }
        }
    }

    Ok(fallback)
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub async fn ai_fetch_webpage(
    proxy_state: State<'_, ProxyState>,
    url: String,
    max_chars: Option<usize>,
) -> Result<String, String> {
    let trimmed = url.trim();
    if !trimmed.starts_with("http://") && !trimmed.starts_with("https://") {
        return Err("Only http:// and https:// URLs are supported".to_string());
    }
    let limit = max_chars.unwrap_or(14000).clamp(500, 40000);
    let client = proxy_state.build_client(ProxyScope::Ai, Duration::from_secs(18))?;
    let resp = client
        .get(trimmed)
        .header(
            "User-Agent",
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        )
        .send()
        .await
        .map_err(|e| format!("Failed to fetch URL: {e}"))?;

    let status = resp.status();
    if !status.is_success() {
        return Err(format!("HTTP {status} fetching {trimmed}"));
    }
    let raw = resp
        .text()
        .await
        .map_err(|e| format!("Failed to read response body: {e}"))?;

    let mut clean = strip_tag_block(&raw, "script");
    clean = strip_tag_block(&clean, "style");
    clean = strip_tag_block(&clean, "noscript");
    clean = strip_tag_block(&clean, "svg");
    let text = strip_html_tags(&clean);
    Ok(text.chars().take(limit).collect())
}

#[cfg_attr(feature = "desktop", tauri::command)]
pub async fn ai_list_models(
    proxy_state: State<'_, ProxyState>,
    provider: String,
    base_url: String,
    api_key: String,
) -> Result<Vec<AiModelEntry>, String> {
    let mut out: Vec<AiModelEntry> = Vec::new();
    let trimmed_key = api_key.trim();

    if provider == "anthropic" {
        if trimmed_key.is_empty() {
            return Ok(Vec::new());
        }
        let base = base_url.trim_end_matches('/');
        if !base.is_empty() {
            if let Ok(client) = proxy_state.build_client(ProxyScope::Ai, Duration::from_secs(10)) {
                let url = format!("{base}/models");
                if let Ok(resp) = client
                    .get(&url)
                    .header("x-api-key", trimmed_key)
                    .header("anthropic-version", "2023-06-01")
                    .send()
                    .await
                {
                    if resp.status().is_success() {
                        if let Ok(val) = resp.json::<Value>().await {
                            if let Some(arr) = val.get("data").and_then(|d| d.as_array()) {
                                for item in arr.iter().take(60) {
                                    if let Some(id) = item.get("id").and_then(|v| v.as_str()) {
                                        let label = item
                                            .get("display_name")
                                            .and_then(|v| v.as_str())
                                            .unwrap_or(id);
                                        out.push(AiModelEntry {
                                            id: id.to_string(),
                                            label: label.to_string(),
                                            provider: "anthropic".into(),
                                            context_window: 200_000,
                                            supports_thinking: true,
                                        });
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
        if out.is_empty() {
            out = vec![
                AiModelEntry { id: "claude-sonnet-4-20250514".into(), label: "Claude Sonnet 4".into(), provider: "anthropic".into(), context_window: 200_000, supports_thinking: true },
                AiModelEntry { id: "claude-opus-4-20250514".into(), label: "Claude Opus 4".into(), provider: "anthropic".into(), context_window: 200_000, supports_thinking: true },
                AiModelEntry { id: "claude-3-7-sonnet-latest".into(), label: "Claude 3.7 Sonnet".into(), provider: "anthropic".into(), context_window: 200_000, supports_thinking: true },
                AiModelEntry { id: "claude-3-5-haiku-latest".into(), label: "Claude 3.5 Haiku".into(), provider: "anthropic".into(), context_window: 200_000, supports_thinking: false },
            ];
        }
        return Ok(out);
    }

    if provider == "ollama" {
        let base = base_url.trim_end_matches('/');
        if !base.is_empty() {
            if let Ok(client) = proxy_state.build_client(ProxyScope::Ai, Duration::from_secs(6)) {
                let url = format!("{base}/models");
                if let Ok(resp) = client.get(&url).send().await {
                    if resp.status().is_success() {
                        if let Ok(val) = resp.json::<Value>().await {
                            if let Some(arr) = val.get("data").and_then(|d| d.as_array()) {
                                for item in arr.iter().take(60) {
                                    if let Some(id) = item.get("id").and_then(|v| v.as_str()) {
                                        out.push(AiModelEntry {
                                            id: id.to_string(),
                                            label: id.to_string(),
                                            provider: "ollama".into(),
                                            context_window: 65_536,
                                            supports_thinking: id.contains("r1") || id.contains("reason"),
                                        });
                                    }
                                }
                            }
                        }
                    }
                }
                if out.is_empty() {
                    let tags_base = base.strip_suffix("/v1").unwrap_or(base);
                    if let Ok(resp) = client.get(&format!("{tags_base}/api/tags")).send().await {
                        if resp.status().is_success() {
                            if let Ok(val) = resp.json::<Value>().await {
                                if let Some(arr) = val.get("models").and_then(|m| m.as_array()) {
                                    for item in arr.iter().take(60) {
                                        if let Some(name) = item.get("name").and_then(|v| v.as_str()) {
                                            out.push(AiModelEntry {
                                                id: name.to_string(),
                                                label: name.to_string(),
                                                provider: "ollama".into(),
                                                context_window: 65_536,
                                                supports_thinking: name.contains("r1") || name.contains("think"),
                                            });
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
        return Ok(out);
    }

    // OpenAI-compatible: only expose models if API key is provided
    if trimmed_key.is_empty() {
        return Ok(Vec::new());
    }

    let base = base_url.trim_end_matches('/');
    if !base.is_empty() {
        if let Ok(client) = proxy_state.build_client(ProxyScope::Ai, Duration::from_secs(10)) {
            let url = format!("{base}/models");
            if let Ok(resp) = client.get(&url).bearer_auth(trimmed_key).send().await {
                if resp.status().is_success() {
                    if let Ok(val) = resp.json::<Value>().await {
                        if let Some(arr) = val.get("data").and_then(|d| d.as_array()) {
                            for item in arr.iter().take(150) {
                                if let Some(id) = item.get("id").and_then(|v| v.as_str()) {
                                    let ctx = if id.contains("gemini") {
                                        1_000_000
                                    } else if id.contains("claude") || id.starts_with("o") {
                                        200_000
                                    } else {
                                        128_000
                                    };
                                    out.push(AiModelEntry {
                                        id: id.to_string(),
                                        label: id.to_string(),
                                        provider: "openai".into(),
                                        context_window: ctx,
                                        supports_thinking: id.contains("reason")
                                            || id.contains("think")
                                            || id.starts_with("o1")
                                            || id.starts_with("o3")
                                            || id.starts_with("o4")
                                            || id.contains("gemini"),
                                    });
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    if out.is_empty() {
        let lower_base = base.to_lowercase();
        if lower_base.contains("deepseek") {
            out = vec![
                AiModelEntry { id: "deepseek-chat".into(), label: "DeepSeek V3 Chat".into(), provider: "openai".into(), context_window: 64_000, supports_thinking: false },
                AiModelEntry { id: "deepseek-reasoner".into(), label: "DeepSeek R1 Reasoner".into(), provider: "openai".into(), context_window: 64_000, supports_thinking: true },
            ];
        } else if lower_base.contains("groq") {
            out = vec![
                AiModelEntry { id: "llama-3.3-70b-versatile".into(), label: "Llama 3.3 70B Versatile".into(), provider: "openai".into(), context_window: 128_000, supports_thinking: false },
                AiModelEntry { id: "qwen-qwq-32b".into(), label: "Qwen QwQ 32B".into(), provider: "openai".into(), context_window: 128_000, supports_thinking: true },
            ];
        } else {
            out = vec![
                AiModelEntry { id: "gpt-4o-mini".into(), label: "GPT-4o mini".into(), provider: "openai".into(), context_window: 128_000, supports_thinking: false },
                AiModelEntry { id: "gpt-4o".into(), label: "GPT-4o".into(), provider: "openai".into(), context_window: 128_000, supports_thinking: false },
                AiModelEntry { id: "o3-mini".into(), label: "OpenAI o3-mini".into(), provider: "openai".into(), context_window: 200_000, supports_thinking: true },
                AiModelEntry { id: "o4-mini".into(), label: "OpenAI o4-mini".into(), provider: "openai".into(), context_window: 200_000, supports_thinking: true },
            ];
        }
    }

    Ok(out)
}
