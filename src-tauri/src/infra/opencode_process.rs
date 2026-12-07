//! Um "actor" por agente OpenCode ou ChatGPT: dono do processo ACP (Agent Client Protocol,
//! JSON-RPC por stdin/stdout). Recebe os mesmos `Cmd` e emite os mesmos `AgentEvent` do actor
//! do Claude, então a tela não precisa saber qual programa está rodando.
//!
//! Diferenças que ficam escondidas aqui:
//! - modelo, esforço e modo (plano) são "opções de configuração" da sessão;
//! - as ferramentas do OpenCode (`write`, `shell`…) viram os nomes que a tela já conhece
//!   (`Write`, `Bash`…); as do MCP chegam como código (`tools.lares.vault_list()`);
//! - retomar (`session/load`) repete a conversa inteira: isso é ignorado, a tela já tem o histórico.

use std::collections::{HashMap, HashSet};
use std::process::Stdio;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use serde_json::{json, Value};
use tauri::{AppHandle, Emitter};
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::process::{Child, ChildStdin, Command};
use tokio::sync::mpsc;

use crate::domain::agent::{AgentConfig, AgentStatus, Engine, PermissionMode};
use crate::domain::event::{AgentEnvelope, AgentEvent, Block};
use crate::error::{AppError, AppResult};
use crate::infra::claude_process::{Cmd, EVENT_CHANNEL};
use crate::infra::{codex, cursor, opencode};
use crate::prompts::{self, Outgoing};

/// Tipos de ferramenta do ACP que só leem: passam sozinhos (também no modo Só leitura).
const READ_KINDS: &[&str] = &["read", "search", "think", "fetch"];

/// Ferramenta do OpenCode -> nome e entrada no formato que a tela entende (o do Claude Code).
pub fn normalize(name: &str, raw: &Value) -> (String, Value) {
    let s = |keys: &[&str]| keys.iter().find_map(|k| raw[*k].as_str()).map(|v| json!(v)).unwrap_or(Value::Null);
    let path = || s(&["filePath", "file_path", "path"]);
    match name {
        "write" => ("Write".into(), json!({ "file_path": path(), "content": s(&["content"]) })),
        "edit" | "patch" => (
            "Edit".into(),
            json!({ "file_path": path(), "old_string": s(&["oldString", "old_string"]), "new_string": s(&["newString", "new_string"]) }),
        ),
        "read" => ("Read".into(), json!({ "file_path": path() })),
        "shell" | "bash" => ("Bash".into(), json!({ "command": s(&["command"]), "description": s(&["description"]) })),
        "glob" => ("Glob".into(), json!({ "pattern": s(&["pattern"]), "path": s(&["path"]) })),
        "grep" => ("Grep".into(), json!({ "pattern": s(&["pattern"]), "path": s(&["path"]) })),
        "webfetch" | "fetch" => ("WebFetch".into(), json!({ "url": s(&["url"]) })),
        "websearch" => ("WebSearch".into(), json!({ "query": s(&["query"]) })),
        "execute" => {
            let code = raw["code"].as_str().unwrap_or("");
            let calls = mcp_calls(code);
            // Nada do Cofre vai para a tela: o código pode trazer o valor do segredo.
            let secret = calls.iter().any(|c| c.starts_with("mcp__lares__"));
            match calls.as_slice() {
                [one] => (one.clone(), if secret { json!({}) } else { json!({ "code": code }) }),
                _ => ("execute".into(), if secret { json!({ "description": "Cofre do LARES" }) } else { json!({ "command": code }) }),
            }
        }
        other => (other.to_string(), raw.clone()),
    }
}

/// Chamadas a MCP dentro do código que o OpenCode roda: `tools.lares.vault_list(` -> `mcp__lares__vault_list`.
pub fn mcp_calls(code: &str) -> Vec<String> {
    let ident = |s: &str| s.chars().take_while(|c| c.is_ascii_alphanumeric() || *c == '_').collect::<String>();
    let mut out: Vec<String> = Vec::new();
    for (i, _) in code.match_indices("tools.") {
        // `mytools.x` não conta.
        if code[..i].chars().last().is_some_and(|c| c.is_ascii_alphanumeric() || c == '_' || c == '.') {
            continue;
        }
        let rest = &code[i + 6..];
        let server = ident(rest);
        let Some(after) = rest[server.len()..].strip_prefix('.') else { continue };
        let tool = ident(after);
        if server.is_empty() || tool.is_empty() {
            continue;
        }
        let name = format!("mcp__{server}__{tool}");
        if !out.contains(&name) {
            out.push(name);
        }
    }
    out
}

/// O pedido passa sem perguntar? `Some(true)` libera, `Some(false)` nega, `None` vai para a tela.
pub fn auto_decision(mode: PermissionMode, kind: &str, name: &str, code_calls: &[String]) -> Option<bool> {
    if mode == PermissionMode::Auto {
        return Some(true);
    }
    let free_tool = |n: &str| crate::vault_mcp::TOOLS.contains(&n) || crate::computer::READ_ONLY_TOOLS.contains(&n);
    let harmless = READ_KINDS.contains(&kind)
        || (name == "execute" || name.starts_with("mcp__")) && !code_calls.is_empty() && code_calls.iter().all(|c| free_tool(c))
        || free_tool(name);
    if harmless {
        return Some(true);
    }
    if mode == PermissionMode::ReadOnly {
        return Some(false);
    }
    None
}

#[derive(Debug)]
enum Pending {
    Init,
    CodexDefaults,
    /// `true`: era um `session/load` (retomar).
    Session(bool),
    Config,
    Prompt,
}

/// Um pedido de permissão do OpenCode esperando o usuário.
struct Ask {
    rpc_id: Value,
    once: Option<String>,
    always: Option<String>,
    reject: Option<String>,
    extra: Option<Extra>,
    call_id: Option<String>,
}

enum Extra {
    Plan,
    Question(Value),
}

struct Out {
    app: AppHandle,
    id: String,
}

impl Out {
    fn emit(&self, mut event: AgentEvent) {
        if let AgentEvent::Error { message } = &event {
            crate::logfile::error("agente", format!("[{}] {message}", self.id));
        }
        if let AgentEvent::Permission { tool_name, input, .. } = &mut event {
            crate::vault_mcp::redact(tool_name, input);
        }
        if let AgentEvent::Assistant { blocks } = &mut event {
            for b in blocks {
                if let Block::ToolUse { name, input, .. } = b {
                    crate::vault_mcp::redact(name, input);
                }
            }
        }
        let _ = self.app.emit(EVENT_CHANNEL, AgentEnvelope { agent_id: self.id.clone(), event });
    }
    fn status(&self, status: AgentStatus) {
        self.emit(AgentEvent::Status { status, tool: None });
    }
}

struct Rpc {
    stdin: ChildStdin,
    next: u64,
    pending: HashMap<u64, Pending>,
}

impl Rpc {
    async fn write(&mut self, v: &Value) -> bool {
        let mut line = v.to_string();
        line.push('\n');
        self.stdin.write_all(line.as_bytes()).await.is_ok() && self.stdin.flush().await.is_ok()
    }
    async fn call(&mut self, method: &str, params: Value, kind: Pending) -> bool {
        self.next += 1;
        self.pending.insert(self.next, kind);
        let id = self.next;
        self.write(&json!({ "jsonrpc": "2.0", "id": id, "method": method, "params": params })).await
    }
    async fn notify(&mut self, method: &str, params: Value) -> bool {
        self.write(&json!({ "jsonrpc": "2.0", "method": method, "params": params })).await
    }
    async fn reply(&mut self, id: &Value, result: Value) -> bool {
        self.write(&json!({ "jsonrpc": "2.0", "id": id, "result": result })).await
    }
}

fn spawn_child(cfg: &AgentConfig) -> AppResult<Child> {
    let mut cmd = if cfg.engine == Engine::Cursor {
        let mut cmd = cursor::command()?;
        for (k, v) in crate::infra::vault::env_vars() {
            cmd.env(k, v);
        }
        cmd
    } else if cfg.engine == Engine::Chatgpt {
        let mut cmd = codex::command()?;
        cmd.env("INITIAL_AGENT_MODE", codex_mode(cfg.permission_mode));
        cmd
    } else {
        let mut cmd = Command::new(opencode::binary());
        cmd.arg("acp");
        for (k, v) in crate::infra::vault::env_vars() {
            cmd.env(k, v);
        }
        for (k, v) in crate::infra::opencode_keys::env_vars() {
            cmd.env(k, v);
        }
        let system = opencode::system_file();
        cmd.env("OPENCODE_CONFIG_CONTENT", opencode::config_content(cfg.permission_mode, system.as_deref()));
        cmd
    };
    cmd.current_dir(&cfg.project_path)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true);
    #[cfg(windows)]
    cmd.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
    cmd.spawn().map_err(|e| AppError::SpawnFailed(e.to_string()))
}

/// Modo do Codex: `read-only` pede aprovação para editar (cai em Perguntar, ou é negado em
/// Só leitura e Planejar); `workspace-write` edita na pasta e o Automático aprova o resto.
fn codex_mode(mode: PermissionMode) -> &'static str {
    match mode {
        PermissionMode::Auto => "workspace-write",
        PermissionMode::Ask | PermissionMode::Plan | PermissionMode::ReadOnly => "read-only",
    }
}

/// Estado da sessão e da conversa em andamento.
struct Session {
    id: Option<String>,
    /// Opções de configuração atuais (id -> valor atual, valores possíveis).
    options: HashMap<String, (String, Vec<String>)>,
    /// O que o agente quer: modo, modelo (vazio = padrão do OpenCode) e esforço.
    want_mode: Option<String>,
    want_collaboration: Option<&'static str>,
    want_model: String,
    /// Modelo que o OpenCode escolheu sozinho ao abrir (para voltar ao "padrão").
    default_model: Option<String>,
    want_effort: String,
    config_inflight: bool,
    /// Retomando: o OpenCode está repetindo a conversa antiga.
    loading: bool,
    /// Texto do turno ainda não fechado num bloco.
    text: String,
    /// Texto inteiro do turno (vai no `TurnDone`).
    turn_text: String,
    /// Ferramentas já mostradas na tela (id -> nome normalizado).
    tools: HashMap<String, String>,
    cursor: bool,
    calls: HashMap<String, Value>,
    rejected: HashSet<String>,
    used: u64,
    size: Option<u64>,
    cost: Option<f64>,
    compacting: Option<u64>,
    busy: bool,
}

impl Session {
    fn read_options(&mut self, v: &Value) {
        let Some(list) = v["configOptions"].as_array() else { return };
        if self.cursor {
            self.options.clear();
        }
        for o in list {
            let (Some(id), Some(cur)) = (o["id"].as_str(), o["currentValue"].as_str()) else { continue };
            let values = o["options"]
                .as_array()
                .map(|a| a.iter().filter_map(|x| x["value"].as_str().map(String::from)).collect())
                .unwrap_or_default();
            self.options.insert(id.to_string(), (cur.to_string(), values));
        }
    }

    /// Próxima opção a ajustar (uma por vez: o esforço depende do modelo).
    fn next_config(&self) -> Option<(&'static str, String)> {
        let differs = |id: &str, want: &str| self.options.get(id).is_some_and(|(cur, vals)| cur != want && vals.iter().any(|v| v == want));
        if let Some(m) = &self.want_mode {
            if differs("mode", m) {
                return Some(("mode", m.clone()));
            }
        }
        if let Some(mode) = self.want_collaboration {
            if differs("collaboration_mode", mode) {
                return Some(("collaboration_mode", mode.to_string()));
            }
        }
        if !self.want_model.is_empty() && differs("model", &self.want_model) {
            return Some(("model", self.want_model.clone()));
        }
        let effort_id = if self.cursor {
            cursor::EFFORT_OPTIONS.into_iter().find(|id| self.options.contains_key(*id)).unwrap_or("effort")
        } else if self.want_collaboration.is_some() {
            "reasoning_effort"
        } else {
            "effort"
        };
        if let Some((cur, vals)) = self.options.get(effort_id) {
            if let Some(e) = opencode::effort_value(&self.want_effort, vals) {
                if cur != e {
                    return Some((effort_id, e.to_string()));
                }
            }
        }
        None
    }

    fn ready(&self) -> bool {
        self.id.is_some() && !self.config_inflight && !self.loading
    }
}

/// Fecha o texto acumulado num bloco de mensagem.
fn flush_text(out: &Out, s: &mut Session) {
    let text = std::mem::take(&mut s.text);
    let text = text.trim();
    if !text.is_empty() && s.compacting.is_none() {
        out.emit(AgentEvent::Assistant { blocks: vec![Block::Text { text: text.to_string() }] });
    }
}

fn show_tool(out: &Out, s: &mut Session, call_id: &str, name: &str, raw: &Value) -> String {
    if let Some(n) = s.tools.get(call_id) {
        return n.clone();
    }
    let (tool, input) = normalize(name, raw);
    emit_tool(out, s, call_id, tool, input)
}

fn emit_tool(out: &Out, s: &mut Session, call_id: &str, tool: String, input: Value) -> String {
    if let Some(n) = s.tools.get(call_id) {
        return n.clone();
    }
    flush_text(out, s);
    out.emit(AgentEvent::Assistant { blocks: vec![Block::ToolUse { id: call_id.to_string(), name: tool.clone(), input }] });
    out.emit(AgentEvent::Status { status: AgentStatus::RunningTool, tool: Some(tool.clone()) });
    s.tools.insert(call_id.to_string(), tool.clone());
    tool
}

fn on_cursor_tool(out: &Out, s: &mut Session, u: &Value) {
    let Some(call_id) = u["toolCallId"].as_str() else { return };
    let call = s.calls.entry(call_id.to_string()).or_default();
    cursor::merge_call(call, u);
    let call = call.clone();
    let status = u["status"].as_str().unwrap_or("");
    let finished = matches!(status, "completed" | "failed");
    if finished || (status == "in_progress" && call["kind"] != "edit") {
        let (tool, input) = cursor::tool(&call);
        emit_tool(out, s, call_id, tool, input);
    }
    if finished {
        let (mut content, mut is_error) = cursor::output(u);
        if s.rejected.remove(call_id) {
            content = "Negado.".into();
            is_error = true;
        }
        out.emit(AgentEvent::ToolResult { tool_use_id: call_id.to_string(), content, is_error });
        out.status(AgentStatus::Thinking);
    }
}

/// `session/update`: mensagens, ferramentas e uso.
fn on_update(out: &Out, s: &mut Session, u: &Value) {
    if s.loading {
        return;
    }
    match u["sessionUpdate"].as_str().unwrap_or("") {
        "agent_message_chunk" => {
            if let Some(t) = u["content"]["text"].as_str() {
                s.text.push_str(t);
                s.turn_text.push_str(t);
                if s.compacting.is_none() {
                    out.emit(AgentEvent::TextDelta { text: t.to_string() });
                }
            }
        }
        "tool_call" | "tool_call_update" if s.cursor => on_cursor_tool(out, s, u),
        "current_mode_update" if s.cursor => {
            if let (Some(mode), Some(option)) = (u["currentModeId"].as_str(), s.options.get_mut("mode")) {
                option.0 = mode.to_string();
            }
        }
        "tool_call" | "tool_call_update" => {
            let Some(call_id) = u["toolCallId"].as_str() else { return };
            let raw = &u["rawInput"];
            let has_input = raw.as_object().is_some_and(|o| !o.is_empty());
            let status = u["status"].as_str().unwrap_or("");
            let finished = matches!(status, "completed" | "failed");
            // Só mostra quando a entrada já chegou (o primeiro aviso vem vazio).
            if has_input || finished {
                let name = u["name"].as_str().or_else(|| u["title"].as_str()).unwrap_or("tool");
                if !s.tools.contains_key(call_id) && !has_input && finished {
                    show_tool(out, s, call_id, name, &json!({}));
                } else if has_input {
                    show_tool(out, s, call_id, name, raw);
                }
            }
            if finished {
                let mut content = opencode::content_text(&u["content"]);
                if content.is_empty() {
                    content = u["rawOutput"]["output"].as_str().unwrap_or("").to_string();
                }
                out.emit(AgentEvent::ToolResult { tool_use_id: call_id.to_string(), content, is_error: status == "failed" });
                out.status(AgentStatus::Thinking);
            }
        }
        "usage_update" => {
            if let Some(used) = u["used"].as_u64() {
                s.used = used;
                out.emit(AgentEvent::Context { used });
            }
            s.size = u["size"].as_u64().or(s.size);
            s.cost = u["cost"]["amount"].as_f64().or(s.cost);
        }
        "config_option_update" => s.read_options(u),
        _ => {}
    }
}

/// Fim de um `session/prompt`.
fn on_prompt_done(out: &Out, s: &mut Session, msg: &Value) {
    flush_text(out, s);
    s.busy = false;
    s.tools.clear();
    s.calls.clear();
    s.rejected.clear();
    let turn_text = std::mem::take(&mut s.turn_text);
    if let Some(e) = msg.get("error") {
        s.compacting = None;
        let m = e["message"].as_str().unwrap_or("Erro na resposta do agente").to_string();
        out.emit(AgentEvent::Error { message: m });
        out.status(AgentStatus::Error);
        crate::computer::signal_idle(&out.id);
        return;
    }
    let r = &msg["result"];
    let stop = r["stopReason"].as_str().unwrap_or("end_turn");
    crate::computer::signal_idle(&out.id);
    if let Some(pre) = s.compacting.take() {
        out.emit(AgentEvent::Compacted { pre_tokens: pre, post_tokens: s.used.min(pre) });
        out.status(AgentStatus::Done);
        return;
    }
    if stop == "cancelled" {
        out.status(AgentStatus::Paused);
        return;
    }
    if stop == "refusal" {
        out.emit(AgentEvent::Error { message: "O modelo recusou o pedido.".into() });
        out.status(AgentStatus::Error);
        return;
    }
    if s.cursor {
        out.emit(AgentEvent::TurnDone { ok: true, text: turn_text.trim().to_string() });
        out.status(AgentStatus::Done);
        return;
    }
    let u = &r["usage"];
    let n = |k: &str| u[k].as_u64().unwrap_or(0);
    let (input, output, cache_read) = (n("inputTokens"), n("outputTokens"), n("cachedReadTokens"));
    out.emit(AgentEvent::TurnUsage {
        tokens: input + output,
        context_window: s.size,
        cost_usd: s.cost,
        input,
        output,
        cache_read,
        cache_creation: n("cachedWriteTokens"),
    });
    out.emit(AgentEvent::TurnDone { ok: true, text: turn_text.trim().to_string() });
    out.status(AgentStatus::Done);
}

pub async fn run(app: AppHandle, id: String, cfg: AgentConfig, resume: Option<String>, mut rx: mpsc::Receiver<Cmd>) {
    let out = Out { app, id };
    let codex = cfg.engine == Engine::Chatgpt;
    let cursor = cfg.engine == Engine::Cursor;
    let program = if cursor { "Cursor" } else if codex { "ChatGPT (Codex)" } else { "OpenCode" };
    let mut child = match spawn_child(&cfg) {
        Ok(c) => c,
        Err(e) => {
            out.emit(AgentEvent::Error { message: format!("{program}: {e}") });
            out.status(AgentStatus::Error);
            out.emit(AgentEvent::Exited { code: None });
            return;
        }
    };
    let (Some(stdin), Some(stdout), Some(stderr)) = (child.stdin.take(), child.stdout.take(), child.stderr.take()) else {
        out.emit(AgentEvent::Error { message: "Sem acesso aos pipes do processo".into() });
        return;
    };

    let last_err = Arc::new(Mutex::new(String::new()));
    {
        let last_err = last_err.clone();
        tauri::async_runtime::spawn(async move {
            let mut lines = BufReader::new(stderr).lines();
            while let Ok(Some(l)) = lines.next_line().await {
                tracing::debug!("opencode stderr: {l}");
                let mut g = last_err.lock().unwrap();
                if g.len() > 2000 {
                    g.clear();
                }
                g.push_str(&l);
                g.push('\n');
            }
        });
    }

    let mut rpc = Rpc { stdin, next: 0, pending: HashMap::new() };
    let mut s = Session {
        id: None,
        options: HashMap::new(),
        want_mode: if cursor {
            Some(cursor::mode(cfg.permission_mode).to_string())
        } else if codex {
            Some(codex_mode(cfg.permission_mode).to_string())
        } else {
            (cfg.permission_mode == PermissionMode::Plan).then(|| "plan".to_string())
        },
        want_collaboration: codex.then_some(if cfg.permission_mode == PermissionMode::Plan { "plan" } else { "default" }),
        want_model: if cursor { cursor::model_id(&cfg.model).to_string() } else if codex { cfg.model.trim().to_string() } else { opencode::valid_model(&cfg.model).unwrap_or(opencode::DEFAULT_MODEL).to_string() },
        want_effort: cfg.effort.clone(),
        default_model: None,
        config_inflight: false,
        loading: false,
        text: String::new(),
        turn_text: String::new(),
        tools: HashMap::new(),
        cursor,
        calls: HashMap::new(),
        rejected: HashSet::new(),
        used: 0,
        size: None,
        cost: None,
        compacting: None,
        busy: false,
    };
    let mcp = crate::infra::mcp_config::acp_servers(&out.id, &cfg.name);
    let cwd = cfg.project_path.clone();
    let mut asks: HashMap<String, Ask> = HashMap::new();
    let mut ask_seq: u64 = 0;
    let mut queue: Vec<Outgoing> = Vec::new();
    let mut resume = resume;
    let mut system_pending = cursor && resume.is_none();
    let mut shutdown_requested = false;
    let mut startup_error = false;

    let mut instructions: Option<String> = None;
    let mut instr_dirty = false;
    let mut instr_delivered = false;
    if resume.is_none() {
        crate::infra::memory::reset_delivery(&out.id);
    }
    let mut screen_on = cfg.screen_control;
    let mut screen_pending = true;
    crate::computer::set_screen_allowed(&out.id, screen_on);

    let capabilities = if cursor {
        cursor::client_capabilities()
    } else {
        json!({ "fs": { "readTextFile": false, "writeTextFile": false }, "terminal": false })
    };
    rpc.call(
        "initialize",
        json!({ "protocolVersion": 1, "clientCapabilities": capabilities }),
        Pending::Init,
    )
    .await;

    let mut lines = BufReader::new(stdout).lines();
    loop {
        // Modelo que a conta do Codex não oferece (mais): volta para o padrão em vez de travar.
        if (codex || cursor) && s.ready() && !s.want_model.is_empty()
            && s.options.get("model").is_some_and(|(cur, vals)| cur != &s.want_model && !vals.contains(&s.want_model))
        {
            let fallback = s.default_model.clone().unwrap_or_default();
            out.emit(AgentEvent::Error {
                message: format!("O modelo {} não está disponível na sua conta do {}. Usando o padrão {fallback}.", s.want_model, if cursor { "Cursor" } else { "Codex" }),
            });
            s.want_model = fallback;
        }
        // Mensagens que chegaram antes da sessão ficar pronta (só depois de aplicar modo, modelo e esforço).
        if s.ready() && !s.busy && !queue.is_empty() && s.next_config().is_none() {
            let message = queue.remove(0);
            let instr = if instr_dirty { prompts::instructions_note(instructions.as_deref(), instr_delivered) } else { None };
            let mem = crate::infra::memory::pending(&out.id);
            let mem_note = mem.as_ref().and_then(|p| prompts::memory_note(&p.items, p.enabled, p.had_before));
            let mut content = prompts::compose(&message, screen_pending.then_some(screen_on), instr, mem_note);
            if codex && screen_pending {
                content = format!("{}\n\n{content}", prompts::CODEX_NOTE);
            }
            if system_pending {
                content = format!("{}\n\n{content}", prompts::system_block());
            }
            let sid = s.id.clone().unwrap_or_default();
            if rpc.call("session/prompt", json!({ "sessionId": sid, "prompt": [{ "type": "text", "text": content }] }), Pending::Prompt).await {
                s.busy = true;
                system_pending = false;
                screen_pending = false;
                if let Some(p) = &mem {
                    crate::infra::memory::mark_delivered(&out.id, p.rev);
                }
                if instr_dirty {
                    instr_delivered = instructions.is_some();
                    instr_dirty = false;
                }
                out.status(AgentStatus::Thinking);
            }
            continue;
        }

        tokio::select! {
            cmd = rx.recv() => match cmd {
                None | Some(Cmd::Shutdown) => { shutdown_requested = true; break; }
                Some(Cmd::Send(message)) => {
                    queue.push(message);
                    if !s.ready() || s.busy {
                        out.status(AgentStatus::Thinking);
                    }
                }
                Some(Cmd::SetModel(m)) => {
                    if m.trim().is_empty() {
                        s.want_model = s.default_model.clone().unwrap_or_default();
                    } else if cursor {
                        s.want_model = cursor::model_id(&m).to_string();
                    } else if codex {
                        s.want_model = m.trim().to_string();
                    } else if let Some(m) = opencode::valid_model(&m) {
                        s.want_model = m.to_string();
                    }
                }
                Some(Cmd::SetEffort(e)) => s.want_effort = e,
                Some(Cmd::Compact) => {
                    if cursor {
                        out.emit(AgentEvent::Error { message: "O Cursor não permite compactar a conversa pelo LARES.".into() });
                    } else if s.ready() && !s.busy {
                        let sid = s.id.clone().unwrap_or_default();
                        if rpc.call("session/prompt", json!({ "sessionId": sid, "prompt": [{ "type": "text", "text": "/compact" }] }), Pending::Prompt).await {
                            s.busy = true;
                            s.compacting = Some(s.used);
                            crate::infra::memory::reset_delivery(&out.id);
                            out.status(AgentStatus::Thinking);
                        }
                    }
                }
                Some(Cmd::ContextReport) => {
                    let text = match s.size {
                        Some(size) if size > 0 => format!(
                            "## Contexto\n\n**{}** de **{}** tokens ({:.0}%).\n\nO {program} não detalha o contexto por parte.",
                            s.used, size, s.used as f64 * 100.0 / size as f64
                        ),
                        _ if cursor => "## Contexto\n\nO Cursor não informa o uso do contexto.".to_string(),
                        _ => format!("## Contexto\n\nO {program} ainda não informou o uso do contexto nesta conversa."),
                    };
                    out.emit(AgentEvent::ContextReport { text });
                }
                Some(Cmd::Clear) => {
                    if !s.busy {
                        s.id = None;
                        s.used = 0;
                        rpc.call("session/new", json!({ "cwd": cwd, "mcpServers": mcp }), Pending::Session(false)).await;
                        out.emit(AgentEvent::Cleared);
                        if cursor {
                            s.want_mode = Some(cursor::mode(cfg.permission_mode).to_string());
                            system_pending = true;
                        }
                        instr_dirty = instructions.is_some();
                        instr_delivered = false;
                        screen_pending = true;
                        crate::infra::memory::reset_delivery(&out.id);
                    }
                }
                Some(Cmd::SetScreenControl(on)) => {
                    crate::computer::set_screen_allowed(&out.id, on);
                    if on != screen_on {
                        screen_on = on;
                        screen_pending = true;
                    }
                    if !on {
                        crate::computer::signal_idle(&out.id);
                    }
                }
                // O OpenCode não tem as habilidades do Claude Code, tarefas em segundo plano nem o servidor do Cofre do Claude Code.
                Some(Cmd::SetSkills(_)) | Some(Cmd::StopTask(_)) | Some(Cmd::VaultRetry) => {}
                Some(Cmd::SetInstructions(p)) => {
                    instructions = p.filter(|t| !t.trim().is_empty());
                    instr_dirty = true;
                }
                Some(Cmd::Interrupt) => {
                    queue.clear();
                    // Pedidos pendentes precisam de resposta antes do cancelamento.
                    for (_, a) in asks.drain() {
                        rpc.reply(&a.rpc_id, json!({ "outcome": { "outcome": "cancelled" } })).await;
                    }
                    if let Some(sid) = s.id.clone() {
                        rpc.notify("session/cancel", json!({ "sessionId": sid })).await;
                    }
                    if !s.busy {
                        out.status(AgentStatus::Paused);
                    }
                }
                Some(Cmd::Respond { request_id, allow, always, updated_input, reason }) => {
                    if let Some(a) = asks.remove(&request_id) {
                        match &a.extra {
                            Some(Extra::Plan) => {
                                let outcome = if allow {
                                    s.want_mode = Some("agent".to_string());
                                    queue.insert(0, Outgoing { text: prompts::PLAN_APPROVED.into(), ..Default::default() });
                                    json!({ "outcome": "accepted" })
                                } else {
                                    json!({ "outcome": "rejected", "reason": prompts::deny_message(reason) })
                                };
                                rpc.reply(&a.rpc_id, json!({ "outcome": outcome })).await;
                                out.status(AgentStatus::Thinking);
                                continue;
                            }
                            Some(Extra::Question(params)) => {
                                let answers = updated_input.as_ref().filter(|_| allow).map(|v| &v["answers"]);
                                rpc.reply(&a.rpc_id, cursor::question_outcome(params, answers)).await;
                                out.status(AgentStatus::Thinking);
                                continue;
                            }
                            None => {}
                        }
                        if let (true, true, Some(call_id)) = (cursor, !allow, &a.call_id) {
                            s.rejected.insert(call_id.clone());
                        }
                        let option = if !allow { a.reject } else if always { a.always.or(a.once) } else { a.once };
                        let outcome = match option {
                            Some(o) => json!({ "outcome": { "outcome": "selected", "optionId": o } }),
                            None => json!({ "outcome": { "outcome": "cancelled" } }),
                        };
                        rpc.reply(&a.rpc_id, outcome).await;
                        out.status(AgentStatus::Thinking);
                    }
                }
            },
            line = lines.next_line() => {
                let l = match line {
                    Ok(Some(l)) => l,
                    Ok(None) | Err(_) => break,
                };
                let Ok(msg) = serde_json::from_str::<Value>(&l) else { continue };
                let method = msg["method"].as_str();
                match (method, msg.get("id")) {
                    (Some("session/request_permission"), Some(rpc_id)) if cursor => {
                        let p = &msg["params"];
                        let tc = &p["toolCall"];
                        let call_id = tc["toolCallId"].as_str().unwrap_or_default().to_string();
                        let mut call = s.calls.get(&call_id).cloned().unwrap_or_default();
                        cursor::merge_call(&mut call, tc);
                        if let Some(known) = s.calls.get(&call_id) {
                            call["title"] = known["title"].clone();
                        }
                        let pick = |k: &str| p["options"].as_array().and_then(|o| o.iter().find(|x| x["kind"] == k)).and_then(|x| x["optionId"].as_str()).map(String::from);
                        let ask = Ask { rpc_id: rpc_id.clone(), once: pick("allow_once"), always: None, reject: pick("reject_once"), extra: None, call_id: Some(call_id.clone()) };
                        let (tool, input) = cursor::tool(&call);
                        let mode = if cfg.permission_mode == PermissionMode::Ask { PermissionMode::ReadOnly } else { cfg.permission_mode };
                        match auto_decision(mode, call["kind"].as_str().unwrap_or("other"), &tool, &[]) {
                            Some(ok) => {
                                if !ok {
                                    s.rejected.insert(call_id);
                                }
                                let o = if ok { ask.once } else { ask.reject };
                                let outcome = match o {
                                    Some(o) => json!({ "outcome": { "outcome": "selected", "optionId": o } }),
                                    None => json!({ "outcome": { "outcome": "cancelled" } }),
                                };
                                rpc.reply(rpc_id, outcome).await;
                            }
                            None => {
                                emit_tool(&out, &mut s, &call_id, tool.clone(), input.clone());
                                ask_seq += 1;
                                let request_id = format!("oc-{ask_seq}");
                                asks.insert(request_id.clone(), ask);
                                out.emit(AgentEvent::Permission { request_id, tool_name: tool, input, description: None, suggestions: None });
                                out.status(AgentStatus::WaitingUser);
                            }
                        }
                    }
                    (Some(method @ ("cursor/create_plan" | "cursor/ask_question")), Some(rpc_id)) if cursor => {
                        let p = &msg["params"];
                        let plan = method == "cursor/create_plan";
                        if plan && s.want_mode.as_deref() != Some("plan") {
                            rpc.reply(rpc_id, json!({ "outcome": { "outcome": "accepted" } })).await;
                        } else {
                            let (tool, input, extra) = if plan {
                                ("ExitPlanMode", json!({ "plan": p["plan"] }), Extra::Plan)
                            } else {
                                ("AskUserQuestion", cursor::question_input(p), Extra::Question(p.clone()))
                            };
                            flush_text(&out, &mut s);
                            ask_seq += 1;
                            let request_id = format!("oc-{ask_seq}");
                            asks.insert(request_id.clone(), Ask { rpc_id: rpc_id.clone(), once: None, always: None, reject: None, extra: Some(extra), call_id: None });
                            out.emit(AgentEvent::Permission { request_id, tool_name: tool.into(), input, description: None, suggestions: None });
                            out.status(AgentStatus::WaitingUser);
                        }
                    }
                    // Pedido do OpenCode para nós.
                    (Some("session/request_permission"), Some(rpc_id)) => {
                        let p = &msg["params"];
                        let tc = &p["toolCall"];
                        let name = tc["name"].as_str().or_else(|| tc["title"].as_str()).unwrap_or("tool");
                        let kind = tc["kind"].as_str().unwrap_or("other");
                        let raw = &tc["rawInput"];
                        let calls = if name == "execute" { mcp_calls(raw["code"].as_str().unwrap_or("")) } else { vec![] };
                        let pick = |k: &str| p["options"].as_array().and_then(|o| o.iter().find(|x| x["kind"] == k)).and_then(|x| x["optionId"].as_str()).map(String::from);
                        let ask = Ask { rpc_id: rpc_id.clone(), once: pick("allow_once"), always: pick("allow_always"), reject: pick("reject_once"), extra: None, call_id: None };
                        let (tool, input) = normalize(name, raw);
                        // No Codex, Planejar também não edita: nega como o Só leitura.
                        let mode = if codex && cfg.permission_mode == PermissionMode::Plan { PermissionMode::ReadOnly } else { cfg.permission_mode };
                        match auto_decision(mode, kind, &tool, &calls) {
                            Some(ok) => {
                                let o = if ok { ask.once.clone() } else { ask.reject.clone() };
                                let outcome = match o {
                                    Some(o) => json!({ "outcome": { "outcome": "selected", "optionId": o } }),
                                    None => json!({ "outcome": { "outcome": "cancelled" } }),
                                };
                                rpc.reply(rpc_id, outcome).await;
                            }
                            None => {
                                if let Some(call_id) = tc["toolCallId"].as_str() {
                                    show_tool(&out, &mut s, call_id, name, raw);
                                }
                                ask_seq += 1;
                                let request_id = format!("oc-{ask_seq}");
                                let can_remember = ask.always.is_some();
                                asks.insert(request_id.clone(), ask);
                                out.emit(AgentEvent::Permission {
                                    request_id,
                                    tool_name: tool,
                                    input,
                                    description: None,
                                    suggestions: can_remember.then(|| json!(["always"])),
                                });
                                out.status(AgentStatus::WaitingUser);
                            }
                        }
                    }
                    (Some("session/update"), None) => {
                        on_update(&out, &mut s, &msg["params"]["update"]);
                        let escaped = cursor && s.busy && !s.loading
                            && s.want_mode.as_deref() != Some("agent")
                            && s.options.get("mode").is_some_and(|(current, _)| current == "agent");
                        if escaped {
                            if let Some(sid) = s.id.clone() {
                                rpc.notify("session/cancel", json!({ "sessionId": sid })).await;
                            }
                        }
                    }
                    // Outros pedidos (arquivos, terminal): não oferecemos.
                    (Some(_), Some(rpc_id)) => {
                        let rpc_id = rpc_id.clone();
                        rpc.write(&json!({ "jsonrpc": "2.0", "id": rpc_id, "error": { "code": -32601, "message": "Não suportado pelo LARES" } })).await;
                    }
                    (Some(_), None) => {}
                    // Resposta a um pedido nosso.
                    (None, Some(id)) => {
                        let Some(kind) = id.as_u64().and_then(|n| rpc.pending.remove(&n)) else { continue };
                        match kind {
                            Pending::Init | Pending::CodexDefaults => {
                                if matches!(kind, Pending::Init) {
                                    if let Some(e) = msg.get("error") {
                                        out.emit(AgentEvent::Error { message: format!("O {program} não iniciou: {}", e["message"].as_str().unwrap_or("erro")) });
                                        startup_error = true;
                                        break;
                                    }
                                    if codex {
                                        rpc.call("session/options", json!({ "cwd": cwd }), Pending::CodexDefaults).await;
                                        continue;
                                    }
                                } else {
                                    s.default_model = codex::model_option(&msg["result"])
                                        .and_then(|option| option["currentValue"].as_str()).map(str::to_string);
                                    if s.want_model.is_empty() {
                                        s.want_model = s.default_model.clone().unwrap_or_default();
                                    }
                                }
                                match resume.take() {
                                    Some(sid) => {
                                        s.loading = true;
                                        s.id = Some(sid.clone());
                                        rpc.call("session/load", json!({ "sessionId": sid, "cwd": cwd, "mcpServers": mcp }), Pending::Session(true)).await;
                                    }
                                    None => {
                                        rpc.call("session/new", json!({ "cwd": cwd, "mcpServers": mcp }), Pending::Session(false)).await;
                                    }
                                }
                            }
                            Pending::Session(was_load) => {
                                s.loading = false;
                                if msg.get("error").is_some() {
                                    if was_load {
                                        // A conversa antiga sumiu: começa outra.
                                        s.id = None;
                                        out.emit(AgentEvent::Error { message: format!("Não deu para retomar a conversa anterior no {program}. Começando uma nova.") });
                                        crate::infra::memory::reset_delivery(&out.id);
                                        system_pending = cursor;
                                        rpc.call("session/new", json!({ "cwd": cwd, "mcpServers": mcp }), Pending::Session(false)).await;
                                    } else {
                                        let m = msg["error"]["message"].as_str().unwrap_or("erro").to_string();
                                        let hint = if cursor {
                                            " Confira o login com `cursor-agent status`."
                                        } else if codex {
                                            " Confira a conta com `codex login status`."
                                        } else {
                                            ""
                                        };
                                        out.emit(AgentEvent::Error { message: format!("O {program} não abriu a conversa: {m}.{hint}") });
                                        startup_error = true;
                                        break;
                                    }
                                    continue;
                                }
                                let r = &msg["result"];
                                if let Some(sid) = r["sessionId"].as_str() {
                                    s.id = Some(sid.to_string());
                                }
                                s.read_options(r);
                                if codex {
                                    let supports = |id, wanted| s.options.get(id).is_some_and(|(current, values)| {
                                        current == wanted || values.iter().any(|value| value == wanted)
                                    });
                                    if !supports("mode", codex_mode(cfg.permission_mode))
                                        || !supports("collaboration_mode", s.want_collaboration.unwrap_or("default"))
                                    {
                                        out.emit(AgentEvent::Error { message: "O adaptador Codex ACP não informou o modo solicitado. Atualize o adaptador e reabra o agente.".into() });
                                        startup_error = true;
                                        break;
                                    }
                                }
                                if s.default_model.is_none() {
                                    s.default_model = s.options.get("model").map(|(cur, _)| cur.clone());
                                }
                                if cursor {
                                    let wanted = s.want_mode.as_deref().unwrap_or("ask");
                                    let supported = s.options.get("mode").is_some_and(|(current, values)| {
                                        current == wanted || values.iter().any(|value| value == wanted)
                                    });
                                    if !supported {
                                        out.emit(AgentEvent::Error { message: "O Cursor não informou o modo solicitado. Atualize o cursor-agent e reabra o agente.".into() });
                                        startup_error = true;
                                        break;
                                    }
                                    if s.want_model.is_empty() {
                                        s.want_model = s.default_model.clone().unwrap_or_default();
                                    }
                                }
                                if let Some(sid) = s.id.clone() {
                                    out.emit(AgentEvent::Started { session_id: sid });
                                }
                                if !s.busy {
                                    out.status(AgentStatus::Idle);
                                }
                            }
                            Pending::Config => {
                                s.config_inflight = false;
                                if let Some(r) = msg.get("result") {
                                    s.read_options(r);
                                }
                                if let Some(e) = msg.get("error") {
                                    if codex || cursor {
                                        let message = e["message"].as_str().unwrap_or("erro");
                                        out.emit(AgentEvent::Error { message: format!("Falha ao configurar o {program}: {message}") });
                                        startup_error = true;
                                        break;
                                    }
                                    tracing::warn!("opencode config: {e}");
                                    // Não insiste no mesmo valor: guarda o atual como desejado.
                                    if let Some((cur, _)) = s.options.get("model") {
                                        if !s.want_model.is_empty() && s.want_model != *cur {
                                            s.want_model = cur.clone();
                                        }
                                    }
                                }
                            }
                            Pending::Prompt => on_prompt_done(&out, &mut s, &msg),
                        }
                    }
                    (None, None) => {}
                }
            }
        }

        // Ajusta modo, modelo e esforço (um por vez, fora de um turno).
        if s.id.is_some() && !s.loading && !s.config_inflight && !s.busy {
            if let Some((opt, value)) = s.next_config() {
                let sid = s.id.clone().unwrap_or_default();
                s.config_inflight = rpc
                    .call("session/set_config_option", json!({ "sessionId": sid, "configId": opt, "value": value }), Pending::Config)
                    .await;
                // Evita repetir o mesmo pedido enquanto a resposta não chega.
                if let Some(o) = s.options.get_mut(opt) {
                    o.0 = value;
                }
            }
        }
    }

    drop(rpc);
    let code = match tokio::time::timeout(Duration::from_millis(1500), child.wait()).await {
        Ok(Ok(status)) => status.code(),
        _ => {
            let _ = child.kill().await;
            None
        }
    };
    if !shutdown_requested {
        if !startup_error {
            let err = last_err.lock().unwrap().trim().to_string();
            let msg = if err.is_empty() || codex { format!("O {program} parou de responder.") } else { err };
            out.emit(AgentEvent::Error { message: msg });
        }
        out.status(AgentStatus::Error);
    }
    out.emit(AgentEvent::Exited { code });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalizes_tools_for_the_screen() {
        let (n, i) = normalize("write", &json!({ "path": "/a/oi.txt", "content": "oi" }));
        assert_eq!(n, "Write");
        assert_eq!(i["file_path"], "/a/oi.txt");
        let (n, i) = normalize("shell", &json!({ "command": "ls", "cwd": "/a" }));
        assert_eq!(n, "Bash");
        assert_eq!(i["command"], "ls");
        let (n, i) = normalize("edit", &json!({ "filePath": "/a", "oldString": "x", "newString": "y" }));
        assert_eq!((n.as_str(), i["old_string"].as_str()), ("Edit", Some("x")));
    }

    #[test]
    fn vault_code_never_reaches_the_screen() {
        let code = "await tools.lares.vault_save({name:'X', value:'segredo'})";
        let (n, i) = normalize("execute", &json!({ "code": code }));
        assert_eq!(n, "mcp__lares__vault_save");
        assert!(!i.to_string().contains("segredo"));
        let code2 = "await tools.lares.vault_save({value:'segredo'}); await tools.computer.click({x:1})";
        let (n2, i2) = normalize("execute", &json!({ "code": code2 }));
        assert_eq!(n2, "execute");
        assert!(!i2.to_string().contains("segredo"));
    }

    #[test]
    fn finds_mcp_calls_in_code() {
        assert_eq!(mcp_calls("const r = await tools.lares.vault_list();\nreturn r;"), vec!["mcp__lares__vault_list"]);
        assert!(mcp_calls("mytools.lares.x()").is_empty());
        assert_eq!(mcp_calls("tools.a.b(); tools.a.b(); tools.c.d()").len(), 2);
    }

    #[test]
    fn decides_permissions_per_mode() {
        let none: Vec<String> = vec![];
        assert_eq!(auto_decision(PermissionMode::Auto, "edit", "Write", &none), Some(true));
        assert_eq!(auto_decision(PermissionMode::Ask, "read", "Read", &none), Some(true));
        assert_eq!(auto_decision(PermissionMode::Ask, "edit", "Write", &none), None);
        assert_eq!(auto_decision(PermissionMode::ReadOnly, "execute", "Bash", &none), Some(false));
        assert_eq!(auto_decision(PermissionMode::ReadOnly, "search", "Grep", &none), Some(true));
        let vault = vec!["mcp__lares__vault_list".to_string()];
        assert_eq!(auto_decision(PermissionMode::Ask, "other", "mcp__lares__vault_list", &vault), Some(true));
        let click = vec!["mcp__computer__click".to_string()];
        assert_eq!(auto_decision(PermissionMode::ReadOnly, "other", "mcp__computer__click", &click), Some(false));
        assert_eq!(auto_decision(PermissionMode::Ask, "other", "mcp__computer__click", &click), None);
    }
}
