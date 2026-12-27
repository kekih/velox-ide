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
use tauri::{AppHandle, Emitter, State};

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

#[tauri::command]
pub fn ai_chat_cancel(state: State<'_, AiState>, request_id: String) -> Result<(), String> {
    if let Ok(map) = state.cancellations.lock() {
        if let Some(flag) = map.get(&request_id) {
            flag.store(true, Ordering::SeqCst);
        }
    }
    Ok(())
}

#[tauri::command]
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

    let result = if req.provider == "antigravity" {
        crate::antigravity::run_agy_stream(&app, &proxy_state, req, &cancel_flag).await
    } else if req.provider == "anthropic" {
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

#[tauri::command]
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

#[tauri::command]
pub async fn ai_run_command(
    cwd: Option<String>,
    command: String,
) -> Result<CommandExecResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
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

#[tauri::command]
pub async fn ai_list_models(
    proxy_state: State<'_, ProxyState>,
    provider: String,
    base_url: String,
    api_key: String,
) -> Result<Vec<crate::antigravity::AiModelEntry>, String> {
    use crate::antigravity::{agy_list_models, curated_antigravity_models, AiModelEntry};

    if provider == "antigravity" {
        return agy_list_models(proxy_state).await;
    }

    let mut defaults: Vec<AiModelEntry> = match provider.as_str() {
        "anthropic" => vec![
            AiModelEntry { id: "claude-sonnet-4-20250514".into(), label: "Claude Sonnet 4".into(), provider: "anthropic".into(), context_window: 200_000, supports_thinking: true },
            AiModelEntry { id: "claude-opus-4-20250514".into(), label: "Claude Opus 4".into(), provider: "anthropic".into(), context_window: 200_000, supports_thinking: true },
            AiModelEntry { id: "claude-3-7-sonnet-latest".into(), label: "Claude 3.7 Sonnet".into(), provider: "anthropic".into(), context_window: 200_000, supports_thinking: true },
            AiModelEntry { id: "claude-3-5-haiku-latest".into(), label: "Claude 3.5 Haiku".into(), provider: "anthropic".into(), context_window: 200_000, supports_thinking: false },
        ],
        "ollama" => vec![
            AiModelEntry { id: "qwen2.5-coder:7b".into(), label: "Qwen 2.5 Coder 7B".into(), provider: "ollama".into(), context_window: 32_768, supports_thinking: false },
            AiModelEntry { id: "deepseek-r1:8b".into(), label: "DeepSeek R1 8B".into(), provider: "ollama".into(), context_window: 64_000, supports_thinking: true },
            AiModelEntry { id: "llama3.1:8b".into(), label: "Llama 3.1 8B".into(), provider: "ollama".into(), context_window: 128_000, supports_thinking: false },
        ],
        _ => vec![
            AiModelEntry { id: "gpt-4o-mini".into(), label: "GPT-4o mini".into(), provider: "openai".into(), context_window: 128_000, supports_thinking: false },
            AiModelEntry { id: "gpt-4o".into(), label: "GPT-4o".into(), provider: "openai".into(), context_window: 128_000, supports_thinking: false },
            AiModelEntry { id: "o3-mini".into(), label: "OpenAI o3-mini".into(), provider: "openai".into(), context_window: 200_000, supports_thinking: true },
            AiModelEntry { id: "o4-mini".into(), label: "OpenAI o4-mini".into(), provider: "openai".into(), context_window: 200_000, supports_thinking: true },
            AiModelEntry { id: "deepseek-chat".into(), label: "DeepSeek V3 Chat".into(), provider: "openai".into(), context_window: 64_000, supports_thinking: false },
            AiModelEntry { id: "deepseek-reasoner".into(), label: "DeepSeek R1 Reasoner".into(), provider: "openai".into(), context_window: 64_000, supports_thinking: true },
        ],
    };

    if provider == "openai" || provider == "ollama" {
        let base = base_url.trim_end_matches('/');
        if !base.is_empty() {
            if let Ok(client) = proxy_state.build_client(ProxyScope::Ai, Duration::from_secs(10)) {
                let url = format!("{base}/models");
                let mut builder = client.get(&url);
                if !api_key.trim().is_empty() {
                    builder = builder.bearer_auth(api_key.trim());
                }
                if let Ok(resp) = builder.send().await {
                    if resp.status().is_success() {
                        if let Ok(val) = resp.json::<Value>().await {
                            if let Some(arr) = val.get("data").and_then(|d| d.as_array()) {
                                let mut fetched: Vec<AiModelEntry> = Vec::new();
                                for item in arr.iter().take(120) {
                                    if let Some(id) = item.get("id").and_then(|v| v.as_str()) {
                                        let ctx = if id.contains("gemini") {
                                            1_000_000
                                        } else if id.contains("claude") || id.starts_with("o") {
                                            200_000
                                        } else {
                                            128_000
                                        };
                                        fetched.push(AiModelEntry {
                                            id: id.to_string(),
                                            label: id.to_string(),
                                            provider: provider.clone(),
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
                                if !fetched.is_empty() {
                                    return Ok(fetched);
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    defaults.extend(curated_antigravity_models());
    Ok(defaults)
}
