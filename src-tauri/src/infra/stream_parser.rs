//! Converte uma linha do `--output-format stream-json` do Claude Code em eventos tipados.

use serde_json::Value;

use crate::domain::agent::AgentStatus;
use crate::domain::event::{AgentEvent, BgTask, Block, QuotaWindow, VaultState};

const MAX_RESULT_CHARS: usize = 4000;

/// Ids dos pedidos que o LARES faz ao Claude Code sobre o servidor do Cofre (a resposta volta com o mesmo id).
pub const VAULT_RECONNECT_ID: &str = "lares-vault-reconnect";
pub const VAULT_STATUS_ID: &str = "lares-vault-status";

pub fn parse_line(line: &str) -> Vec<AgentEvent> {
    let Ok(v) = serde_json::from_str::<Value>(line) else {
        return vec![];
    };
    match v["type"].as_str() {
        Some("system") => parse_system(&v),
        Some("conversation_reset") => vec![AgentEvent::Cleared],
        Some("assistant") => parse_assistant(&v),
        Some("user") => parse_user(&v),
        Some("result") => parse_result(&v),
        Some("control_request") => parse_control_request(&v),
        Some("control_response") => parse_control_response(&v),
        Some("rate_limit_event") => parse_rate_limits(&v),
        Some("stream_event") => parse_stream_event(&v),
        _ => vec![],
    }
}

fn parse_system(v: &Value) -> Vec<AgentEvent> {
    if v["subtype"] == "compact_boundary" {
        let m = &v["compact_metadata"];
        return vec![AgentEvent::Compacted {
            pre_tokens: m["pre_tokens"].as_u64().unwrap_or(0),
            post_tokens: m["post_tokens"].as_u64().unwrap_or(0),
        }];
    }
    if v["subtype"] == "init" {
        if let Some(id) = v["session_id"].as_str() {
            let mut out = vec![AgentEvent::Started { session_id: id.to_string() }];
            // Servidores MCP desta sessão: o do Cofre pode não ter conectado.
            if let Some(list) = v["mcp_servers"].as_array() {
                out.push(vault_event(list.iter().find(|s| s["name"] == crate::vault_mcp::SERVER)));
            }
            return out;
        }
    }
    // Tarefas em segundo plano (Bash com run_in_background, Monitor, subagentes em paralelo).
    // As de primeiro plano também geram `task_*`, mas não ficam rodando: só as em segundo plano interessam.
    let s = |k: &str| v[k].as_str().unwrap_or("").to_string();
    match v["subtype"].as_str() {
        Some("task_started") if v["is_backgrounded"] == true && v["task_id"].is_string() => {
            vec![AgentEvent::TaskStarted {
                task_id: s("task_id"),
                tool_use_id: v["tool_use_id"].as_str().map(str::to_string),
                description: s("description"),
                task_type: s("task_type"),
            }]
        }
        Some("background_tasks_changed") => {
            let tasks = v["tasks"]
                .as_array()
                .map(|a| {
                    a.iter()
                        .filter_map(|t| {
                            Some(BgTask {
                                task_id: t["task_id"].as_str()?.to_string(),
                                task_type: t["task_type"].as_str().unwrap_or("").to_string(),
                                description: t["description"].as_str().unwrap_or("").to_string(),
                            })
                        })
                        .collect()
                })
                .unwrap_or_default();
            vec![AgentEvent::BackgroundTasks { tasks }]
        }
        Some("task_notification") if v["task_id"].is_string() => {
            vec![AgentEvent::TaskEnded { task_id: s("task_id"), status: s("status") }]
        }
        Some("task_updated") => match v["patch"]["status"].as_str() {
            Some(st) if st != "running" && st != "pending" && v["task_id"].is_string() => {
                vec![AgentEvent::TaskEnded { task_id: s("task_id"), status: st.to_string() }]
            }
            _ => vec![],
        },
        _ => vec![],
    }
}

/// Só interessa o texto novo da conversa principal (subagentes e raciocínio ficam de fora).
fn parse_stream_event(v: &Value) -> Vec<AgentEvent> {
    if v["parent_tool_use_id"].is_string() {
        return vec![];
    }
    let e = &v["event"];
    if e["type"] == "content_block_delta" && e["delta"]["type"] == "text_delta" {
        if let Some(t) = e["delta"]["text"].as_str().filter(|t| !t.is_empty()) {
            return vec![AgentEvent::TextDelta { text: t.to_string() }];
        }
    }
    vec![]
}

/// Comando local do Claude Code (ex.: `/context`): a resposta vem marcada e não é da IA.
fn is_local_command(v: &Value, name: &str) -> bool {
    v["local_command_run"]["command"] == name || v["local_command"] == name
}

fn parse_assistant(v: &Value) -> Vec<AgentEvent> {
    if is_local_command(v, "context") {
        let text = v["message"]["content"]
            .as_array()
            .map(|c| c.iter().filter_map(|b| b["text"].as_str()).collect::<Vec<_>>().join("\n"))
            .unwrap_or_default();
        return vec![AgentEvent::ContextReport { text }];
    }
    let Some(content) = v["message"]["content"].as_array() else {
        return vec![];
    };
    let mut blocks = Vec::new();
    let mut last_tool = None;
    for b in content {
        match b["type"].as_str() {
            Some("text") => {
                let text = b["text"].as_str().unwrap_or("").trim();
                if !text.is_empty() {
                    blocks.push(Block::Text { text: text.to_string() });
                }
            }
            Some("tool_use") => {
                let name = b["name"].as_str().unwrap_or("").to_string();
                last_tool = Some(name.clone());
                blocks.push(Block::ToolUse {
                    id: b["id"].as_str().unwrap_or("").to_string(),
                    name,
                    input: b["input"].clone(),
                });
            }
            _ => {}
        }
    }
    let mut out = Vec::new();
    let u = &v["message"]["usage"];
    if u.is_object() {
        let used = ["input_tokens", "cache_creation_input_tokens", "cache_read_input_tokens"]
            .iter()
            .map(|k| u[*k].as_u64().unwrap_or(0))
            .sum::<u64>();
        if used > 0 {
            out.push(AgentEvent::Context { used });
        }
    }
    if !blocks.is_empty() {
        out.push(AgentEvent::Assistant { blocks });
    }
    if let Some(tool) = last_tool {
        out.push(AgentEvent::Status { status: AgentStatus::RunningTool, tool: Some(tool) });
    }
    out
}

fn parse_user(v: &Value) -> Vec<AgentEvent> {
    let Some(content) = v["message"]["content"].as_array() else {
        return vec![];
    };
    let mut out = Vec::new();
    for b in content {
        if b["type"] != "tool_result" {
            continue;
        }
        let text = match &b["content"] {
            Value::String(s) => s.clone(),
            Value::Array(items) => items
                .iter()
                .filter_map(|i| i["text"].as_str())
                .collect::<Vec<_>>()
                .join("\n"),
            _ => String::new(),
        };
        out.push(AgentEvent::ToolResult {
            tool_use_id: b["tool_use_id"].as_str().unwrap_or("").to_string(),
            content: truncate(&text, MAX_RESULT_CHARS),
            is_error: b["is_error"].as_bool().unwrap_or(false),
        });
    }
    if !out.is_empty() {
        out.push(AgentEvent::Status { status: AgentStatus::Thinking, tool: None });
    }
    out
}

fn parse_result(v: &Value) -> Vec<AgentEvent> {
    // O fim do `/context` não é um turno: nada de "terminou", voz ou notificação.
    if is_local_command(v, "context") {
        return vec![];
    }
    let subtype = v["subtype"].as_str().unwrap_or("");
    let is_error = v["is_error"].as_bool().unwrap_or(false);
    // Interrompido pelo usuário ("Pausar"): o agente continua vivo.
    if subtype == "error_during_execution" {
        return vec![AgentEvent::Status { status: AgentStatus::Paused, tool: None }];
    }
    if is_error || subtype != "success" {
        let msg = v["result"].as_str().unwrap_or("Erro durante a execução").to_string();
        return vec![
            AgentEvent::Error { message: msg },
            AgentEvent::Status { status: AgentStatus::Error, tool: None },
        ];
    }
    let u = &v["usage"];
    let n = |k: &str| u[k].as_u64().unwrap_or(0);
    let (input, output, cache_read, cache_creation) =
        (n("input_tokens"), n("output_tokens"), n("cache_read_input_tokens"), n("cache_creation_input_tokens"));
    let tokens = input + output + cache_creation;
    let context_window = v["modelUsage"]
        .as_object()
        .and_then(|m| m.values().filter_map(|x| x["contextWindow"].as_u64()).max());
    vec![
        AgentEvent::TurnUsage {
            tokens,
            context_window,
            cost_usd: v["total_cost_usd"].as_f64(),
            input,
            output,
            cache_read,
            cache_creation,
        },
        AgentEvent::TurnDone { ok: true, text: v["result"].as_str().unwrap_or("").to_string() },
        AgentEvent::Status { status: AgentStatus::Done, tool: None },
    ]
}

fn quota(w: &Value) -> Option<QuotaWindow> {
    Some(QuotaWindow { utilization: w["utilization"].as_f64()?, resets_at: w["resetsAt"].as_i64()? })
}

fn parse_rate_limits(v: &Value) -> Vec<AgentEvent> {
    let w = &v["rate_limit_info"]["unifiedWindows"];
    let (five_hour, seven_day) = (quota(&w["five_hour"]), quota(&w["seven_day"]));
    if five_hour.is_none() && seven_day.is_none() {
        return vec![];
    }
    vec![AgentEvent::RateLimits { five_hour, seven_day }]
}

fn parse_control_request(v: &Value) -> Vec<AgentEvent> {
    let req = &v["request"];
    if req["subtype"] != "can_use_tool" {
        return vec![];
    }
    vec![AgentEvent::Permission {
        request_id: v["request_id"].as_str().unwrap_or("").to_string(),
        tool_name: req["tool_name"].as_str().unwrap_or("").to_string(),
        input: req["input"].clone(),
        description: req["description"].as_str().map(str::to_string),
        suggestions: req["permission_suggestions"].as_array().filter(|a| !a.is_empty()).map(|a| Value::Array(a.clone())),
    }]
}

/// Texto do motivo, em português, para o que o Claude Code diz quando o servidor não conecta.
pub fn vault_error_text(err: &str) -> String {
    let err = err.trim();
    if err.eq_ignore_ascii_case("connection closed") {
        "O servidor do Cofre fechou ao conectar.".into()
    } else if !err.is_empty() {
        format!("O servidor do Cofre falhou: {err}")
    } else {
        "O servidor do Cofre não conectou.".into()
    }
}

fn vault_reason(s: &Value) -> String {
    let err = s["error"].as_str().unwrap_or("").trim();
    match (s["status"].as_str().unwrap_or(""), err) {
        (_, e) if !e.is_empty() => vault_error_text(e),
        ("needs-auth", _) => "O servidor do Cofre pediu autenticação.".into(),
        ("disabled", _) => "O servidor do Cofre está desativado.".into(),
        _ => "O servidor do Cofre não conectou.".into(),
    }
}

/// O que o status do servidor `lares` (ou a falta dele) quer dizer para a tela.
fn vault_event(server: Option<&Value>) -> AgentEvent {
    match server {
        None => AgentEvent::Vault { state: VaultState::Failed, detail: Some("O servidor do Cofre não foi iniciado nesta sessão.".into()) },
        Some(s) => match s["status"].as_str() {
            Some("connected") => AgentEvent::Vault { state: VaultState::Ok, detail: None },
            Some("pending") => AgentEvent::Vault { state: VaultState::Pending, detail: None },
            _ => AgentEvent::Vault { state: VaultState::Failed, detail: Some(vault_reason(s)) },
        },
    }
}

/// Respostas aos pedidos do LARES (`mcp_status` e `mcp_reconnect` do servidor do Cofre).
fn parse_control_response(v: &Value) -> Vec<AgentEvent> {
    let r = &v["response"];
    match r["request_id"].as_str() {
        Some(VAULT_RECONNECT_ID) => vec![AgentEvent::VaultReconnect {
            ok: r["subtype"] == "success",
            error: r["error"].as_str().map(str::to_string),
        }],
        Some(VAULT_STATUS_ID) if r["subtype"] == "success" => {
            let list = r["response"]["mcpServers"].as_array();
            vec![vault_event(list.and_then(|l| l.iter().find(|s| s["name"] == crate::vault_mcp::SERVER)))]
        }
        _ => vec![],
    }
}

fn truncate(s: &str, max: usize) -> String {
    if s.chars().count() <= max {
        return s.to_string();
    }
    let cut: String = s.chars().take(max).collect();
    format!("{cut}…")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_background_tasks() {
        let ev = parse_line(r#"{"type":"system","subtype":"task_started","task_id":"b1","tool_use_id":"t1","description":"API","is_backgrounded":true,"task_type":"local_bash"}"#);
        assert!(matches!(&ev[0], AgentEvent::TaskStarted { task_id, tool_use_id: Some(t), .. } if task_id == "b1" && t == "t1"));
        // Primeiro plano: não vira tarefa.
        let ev = parse_line(r#"{"type":"system","subtype":"task_started","task_id":"b2","is_backgrounded":false,"task_type":"local_bash"}"#);
        assert!(ev.is_empty());
        let ev = parse_line(r#"{"type":"system","subtype":"background_tasks_changed","tasks":[{"task_id":"b1","task_type":"local_bash","description":"API"}]}"#);
        assert!(matches!(&ev[0], AgentEvent::BackgroundTasks { tasks } if tasks.len() == 1 && tasks[0].task_id == "b1"));
        let ev = parse_line(r#"{"type":"system","subtype":"task_notification","task_id":"b1","status":"completed"}"#);
        assert!(matches!(&ev[0], AgentEvent::TaskEnded { status, .. } if status == "completed"));
        let ev = parse_line(r#"{"type":"system","subtype":"task_updated","task_id":"b1","patch":{"status":"killed"}}"#);
        assert!(matches!(&ev[0], AgentEvent::TaskEnded { status, .. } if status == "killed"));
    }

    #[test]
    fn parses_init() {
        let ev = parse_line(r#"{"type":"system","subtype":"init","session_id":"abc"}"#);
        assert!(matches!(&ev[0], AgentEvent::Started { session_id } if session_id == "abc"));
    }

    #[test]
    fn vault_status_from_init_and_responses() {
        let ev = parse_line(r#"{"type":"system","subtype":"init","session_id":"abc","mcp_servers":[{"name":"lares","status":"connected"}]}"#);
        assert!(matches!(&ev[1], AgentEvent::Vault { state: VaultState::Ok, detail: None }));
        let ev = parse_line(r#"{"type":"system","subtype":"init","session_id":"abc","mcp_servers":[{"name":"lares","status":"failed"}]}"#);
        assert!(matches!(&ev[1], AgentEvent::Vault { state: VaultState::Failed, detail: Some(_) }));
        // sem a entrada do Cofre, ou sem a lista (versões antigas)
        let ev = parse_line(r#"{"type":"system","subtype":"init","session_id":"abc","mcp_servers":[]}"#);
        assert!(matches!(&ev[1], AgentEvent::Vault { state: VaultState::Failed, .. }));
        assert_eq!(parse_line(r#"{"type":"system","subtype":"init","session_id":"abc"}"#).len(), 1);
        let ev = parse_line(r#"{"type":"control_response","response":{"subtype":"error","request_id":"lares-vault-reconnect","error":"Connection closed"}}"#);
        assert!(matches!(&ev[0], AgentEvent::VaultReconnect { ok: false, error: Some(_) }));
        let ev = parse_line(r#"{"type":"control_response","response":{"subtype":"success","request_id":"lares-vault-status","response":{"mcpServers":[{"name":"lares","status":"connected"}]}}}"#);
        assert!(matches!(&ev[0], AgentEvent::Vault { state: VaultState::Ok, .. }));
        // resposta a outro pedido: ignorada
        assert!(parse_line(r#"{"type":"control_response","response":{"subtype":"success","request_id":"x"}}"#).is_empty());
    }

    #[test]
    fn parses_assistant_text_and_tool() {
        let ev = parse_line(
            r#"{"type":"assistant","message":{"content":[{"type":"text","text":"oi"},{"type":"tool_use","id":"t1","name":"Write","input":{"file_path":"a.txt"}}]}}"#,
        );
        assert_eq!(ev.len(), 2);
        assert!(matches!(&ev[1], AgentEvent::Status { status: AgentStatus::RunningTool, tool: Some(t) } if t == "Write"));
    }

    #[test]
    fn parses_tool_result_string_and_array() {
        let ev = parse_line(
            r#"{"type":"user","message":{"content":[{"type":"tool_result","tool_use_id":"t1","content":"ok"}]}}"#,
        );
        assert!(matches!(&ev[0], AgentEvent::ToolResult { content, .. } if content == "ok"));
        let ev = parse_line(
            r#"{"type":"user","message":{"content":[{"type":"tool_result","tool_use_id":"t1","content":[{"type":"text","text":"x"}]}]}}"#,
        );
        assert!(matches!(&ev[0], AgentEvent::ToolResult { content, .. } if content == "x"));
    }

    #[test]
    fn parses_result_variants() {
        let ev = parse_line(r#"{"type":"result","subtype":"success","is_error":false,"result":"feito"}"#);
        assert!(matches!(ev.last(), Some(AgentEvent::Status { status: AgentStatus::Done, .. })));
        let ev = parse_line(r#"{"type":"result","subtype":"error_during_execution","is_error":true}"#);
        assert!(matches!(&ev[0], AgentEvent::Status { status: AgentStatus::Paused, .. }));
    }

    #[test]
    fn parses_permission_request() {
        let ev = parse_line(
            r#"{"type":"control_request","request_id":"r1","request":{"subtype":"can_use_tool","tool_name":"Write","input":{"file_path":"a"},"description":"a"}}"#,
        );
        assert!(matches!(&ev[0], AgentEvent::Permission { tool_name, .. } if tool_name == "Write"));
    }

    #[test]
    fn ignores_garbage() {
        assert!(parse_line("não é json").is_empty());
        assert!(parse_line(r#"{"type":"rate_limit_event"}"#).is_empty());
    }

    #[test]
    fn parses_text_delta() {
        let ev = parse_line(r#"{"type":"stream_event","parent_tool_use_id":null,"event":{"type":"content_block_delta","delta":{"type":"text_delta","text":"Olá"}}}"#);
        assert!(matches!(&ev[0], AgentEvent::TextDelta { text } if text == "Olá"));
        let sub = parse_line(r#"{"type":"stream_event","parent_tool_use_id":"t1","event":{"type":"content_block_delta","delta":{"type":"text_delta","text":"x"}}}"#);
        assert!(sub.is_empty());
        let th = parse_line(r#"{"type":"stream_event","parent_tool_use_id":null,"event":{"type":"content_block_delta","delta":{"type":"thinking_delta","thinking":"hm"}}}"#);
        assert!(th.is_empty());
    }

    #[test]
    fn parses_clear() {
        let ev = parse_line(r#"{"type":"conversation_reset","trigger":"clear","new_conversation_id":"x"}"#);
        assert!(matches!(&ev[0], AgentEvent::Cleared));
    }

    #[test]
    fn parses_compaction() {
        let ev = parse_line(r#"{"type":"system","subtype":"compact_boundary","compact_metadata":{"trigger":"manual","pre_tokens":25398,"post_tokens":6330}}"#);
        assert!(matches!(&ev[0], AgentEvent::Compacted { pre_tokens: 25398, post_tokens: 6330 }));
    }

    #[test]
    fn context_report_is_not_a_chat_turn() {
        let ev = parse_line(r##"{"type":"assistant","local_command_run":{"command":"context","args":""},"message":{"content":[{"type":"text","text":"Context Usage"}]}}"##);
        assert!(matches!(&ev[..], [AgentEvent::ContextReport { text }] if text == "Context Usage"));
        let ev = parse_line(r##"{"type":"result","subtype":"success","local_command":"context","result":"Context Usage","usage":{}}"##);
        assert!(ev.is_empty());
    }

    #[test]
    fn parses_usage_and_quota() {
        let ev = parse_line(r#"{"type":"assistant","message":{"content":[],"usage":{"input_tokens":2,"cache_creation_input_tokens":10,"cache_read_input_tokens":30}}}"#);
        assert!(matches!(&ev[0], AgentEvent::Context { used: 42 }));
        let ev = parse_line(r#"{"type":"result","subtype":"success","usage":{"input_tokens":2,"output_tokens":4,"cache_creation_input_tokens":10,"cache_read_input_tokens":99},"total_cost_usd":0.04,"modelUsage":{"m":{"contextWindow":1000000}}}"#);
        assert!(matches!(&ev[0], AgentEvent::TurnUsage { tokens: 16, context_window: Some(1000000), .. }));
        let ev = parse_line(r#"{"type":"rate_limit_event","rate_limit_info":{"unifiedWindows":{"five_hour":{"utilization":0.1,"resetsAt":5},"seven_day":{"utilization":0.15,"resetsAt":9}}}}"#);
        assert!(matches!(&ev[0], AgentEvent::RateLimits { five_hour: Some(_), seven_day: Some(_) }));
    }
}
