//! Um "actor" por Claude: dono do processo `claude`, recebe comandos por canal e emite eventos.

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use serde_json::{json, Value};
use tauri::{AppHandle, Emitter};
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::process::{Child, ChildStdin, Command};
use tokio::sync::mpsc;

use crate::domain::agent::{valid_effort, valid_model, AgentConfig, AgentStatus, Engine, PermissionMode};
use crate::infra::{deepseek, reader};
use crate::domain::event::{AgentEnvelope, AgentEvent, Block, VaultState};
use crate::error::{AppError, AppResult};
use crate::infra::stream_parser::{self, VAULT_RECONNECT_ID, VAULT_STATUS_ID};
use crate::prompts::{self, DenyReason, Outgoing};

pub const EVENT_CHANNEL: &str = "agent://event";

/// Ferramentas que o modo "Só leitura" deixa passar.
const READ_ONLY_TOOLS: &[&str] =
    &["Read", "Glob", "Grep", "WebFetch", "WebSearch", "LSP", "ToolSearch", "ListAgents"];

#[derive(Debug)]
pub enum Cmd {
    Send(Outgoing),
    Interrupt,
    Respond {
        request_id: String,
        allow: bool,
        /// "Sempre permitir neste projeto": devolve as regras sugeridas pelo Claude Code.
        always: bool,
        updated_input: Option<Value>,
        /// Motivo da negação; o texto que vai ao modelo sai de `prompts`.
        reason: Option<DenyReason>,
    },
    /// Troca o modelo no meio da conversa.
    SetModel(String),
    /// Troca o esforço no meio da conversa.
    SetEffort(String),
    /// Compacta a conversa (`/compact`).
    Compact,
    /// Zera a conversa (`/clear`).
    Clear,
    /// Pede o detalhamento do contexto (`/context`, calculado localmente, sem custo).
    ContextReport,
    /// Define (ou remove) as instruções do agente (como um AGENTS.md); vão junto com a próxima mensagem.
    SetInstructions(Option<String>),
    /// Liga ou desliga "Liberar controle da máquina" (vale na hora; o aviso vai com a próxima mensagem).
    SetScreenControl(bool),
    /// Para uma tarefa em segundo plano (shell, monitor) pelo id que o Claude Code deu.
    StopTask(String),
    /// Habilidades desligadas neste agente (a lista inteira).
    SetSkills(Vec<String>),
    /// Tenta de novo carregar o servidor do Cofre nesta sessão (reconecta, sem reiniciar o agente).
    VaultRetry,
    Shutdown,
}

pub(crate) fn claude_binary() -> PathBuf {
    if let Some(home) = std::env::var_os("USERPROFILE").or_else(|| std::env::var_os("HOME")) {
        let p = PathBuf::from(home).join(".local").join("bin");
        for name in ["claude.exe", "claude"] {
            let c = p.join(name);
            if c.is_file() {
                return c;
            }
        }
    }
    PathBuf::from("claude")
}

/// Modelo válido para o programa do agente (Claude ou DeepSeek); nada da tela vai direto para a linha de comando.
pub fn model_for(engine: Engine, model: &str) -> &'static str {
    match engine {
        Engine::Claude => valid_model(model).unwrap_or("sonnet"),
        Engine::Deepseek => deepseek::valid_model(model).unwrap_or(deepseek::DEFAULT_MODEL),
        // O OpenCode tem actor próprio (`opencode_process`); não passa por aqui.
        Engine::Opencode | Engine::Chatgpt | Engine::Cursor => "sonnet",
    }
}

/// `skillOverrides` do Claude Code: desligada = "off" (some do contexto); religada = "on".
pub fn skill_overrides(off: &[String], turned_on: &[String]) -> Value {
    let mut m = serde_json::Map::new();
    for n in turned_on {
        m.insert(n.clone(), json!("on"));
    }
    for n in off {
        m.insert(n.clone(), json!("off"));
    }
    json!({ "skillOverrides": m })
}

pub fn build_args(engine: Engine, mode: PermissionMode, model: &str, effort: &str) -> Vec<&'static str> {
    let mut args = vec![
        "--model",
        model_for(engine, model),
        "--effort",
        valid_effort(effort).unwrap_or("high"),
        "-p",
        "--input-format",
        "stream-json",
        "--output-format",
        "stream-json",
        "--verbose",
        "--include-partial-messages",
        "--permission-prompt-tool",
        "stdio",
        "--append-system-prompt",
        prompts::SYSTEM,
    ];
    match mode {
        PermissionMode::Plan => args.extend(["--permission-mode", "plan"]),
        PermissionMode::Auto => args.extend(["--permission-mode", "bypassPermissions"]),
        // Ask e ReadOnly usam o modo padrão; o ReadOnly nega alterações no actor.
        PermissionMode::Ask | PermissionMode::ReadOnly => {}
    }
    args
}

/// Existe a conversa `session` no Claude Code? (Ele apaga as antigas sozinho; sem ela o `--resume` falha.)
fn session_in(projects: &Path, session: &str) -> Option<PathBuf> {
    let file = format!("{session}.jsonl");
    std::fs::read_dir(projects).ok()?.flatten().map(|d| d.path().join(&file)).find(|p| p.is_file())
}

/// Arquivo da conversa guardada, só se o id for válido.
fn session_file(session: &str) -> Option<PathBuf> {
    uuid::Uuid::parse_str(session).ok()?;
    let config = std::env::var_os("CLAUDE_CONFIG_DIR").map(PathBuf::from).or_else(|| {
        let home = std::env::var_os("USERPROFILE").or_else(|| std::env::var_os("HOME"))?;
        Some(PathBuf::from(home).join(".claude"))
    })?;
    session_in(&config.join("projects"), session)
}

/// A sessão a retomar, só se o id for válido e a conversa ainda estiver no disco.
pub fn resumable(session: Option<String>) -> Option<String> {
    let session = session?;
    session_file(&session).is_some().then_some(session)
}

fn spawn_child(id: &str, cfg: &AgentConfig, resume: Option<&str>) -> AppResult<Child> {
    let mut cmd = Command::new(claude_binary());
    cmd.args(build_args(cfg.engine, cfg.permission_mode, &cfg.model, &cfg.effort));
    // Habilidades desligadas neste agente: nem o nome entra no contexto.
    let mut settings = if cfg.disabled_skills.is_empty() { json!({}) } else { skill_overrides(&cfg.disabled_skills, &[]) };
    // Leitura: a escolha vai para um arquivo (lido pelo servidor MCP e pelo hook), antes do MCP.
    let setup = cfg.reader.clone().filter(|r| reader::usable(cfg.engine, Some(r))).map(|r| reader::Setup {
        reader: r,
        project_path: PathBuf::from(&cfg.project_path),
    });
    match reader::sync(id, setup.as_ref()) {
        Ok(()) => {
            if let Some(hooks) = setup.as_ref().and_then(|_| reader::hooks(id)) {
                settings["hooks"] = hooks;
            }
        }
        Err(e) => crate::logfile::error("leitura", format!("[{id}] não consegui gravar a escolha: {e}")),
    }
    if settings.as_object().is_some_and(|o| !o.is_empty()) {
        cmd.arg("--settings").arg(settings.to_string());
    }
    // Conversa guardada: o Claude volta lembrando do que foi dito.
    if let Some(session) = resume {
        cmd.args(["--resume", session]);
    }
    // Cofre: itens com nome de variável (ex.: DATABASE_URL) ficam disponíveis para o Claude.
    for (k, v) in crate::infra::vault::env_vars() {
        cmd.env(k, v);
    }
    // A memória em arquivos do Claude Code (~/.claude/projects/.../memory) fica desligada: a do agente
    // é a do LARES (`memory_save`), a que aparece na aba Memória.
    cmd.env("CLAUDE_CODE_DISABLE_AUTO_MEMORY", "1");
    // Filtro do terminal: cada comando do Bash passa pelo LARES (esconde segredos do Cofre, resume ruído).
    if let Some(prefix) = crate::infra::shell_filter::prefix_script() {
        crate::logfile::write("app", format!("filtro do terminal: {prefix}"));
        cmd.env("CLAUDE_CODE_SHELL_PREFIX", prefix);
    }
    // DeepSeek: o mesmo Claude Code, apontado para a API da DeepSeek (a chave vai só por variável de ambiente).
    if cfg.engine == Engine::Deepseek {
        cmd.env_remove("ANTHROPIC_API_KEY");
        for (k, v) in deepseek::env_for(&cfg.model)? {
            cmd.env(k, v);
        }
    }
    // Servidores do próprio LARES: "lares" (Cofre: listar nomes e guardar segredos) e
    // "computer" (tela, com o cua-driver quando instalado; o nome do Claude aparece no cursor).
    // Liberados sem perguntar: o Cofre e olhar a tela. Clicar e digitar seguem o modo de permissão.
    if let Some(mcp) = crate::infra::mcp_config::write(id, &cfg.name) {
        crate::logfile::write("app", format!("[{id}] config MCP em {}", mcp.path.display()));
        cmd.arg("--mcp-config").arg(mcp.path);
        cmd.arg("--allowedTools").arg(mcp.allowed.join(","));
    }
    cmd.current_dir(&cfg.project_path)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true);
    #[cfg(windows)]
    cmd.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
    crate::logfile::write(
        "app",
        format!("[{id}] iniciando {} na pasta {} (retomando: {})", claude_binary().display(), cfg.project_path, resume.unwrap_or("não")),
    );
    cmd.spawn().map_err(|e| {
        crate::logfile::error("app", format!("[{id}] o Claude não iniciou: {e}"));
        AppError::SpawnFailed(e.to_string())
    })
}

fn log_mcp_status(id: &str, list: &[Value]) {
    let s: Vec<String> = list
        .iter()
        .map(|s| {
            let err = s["error"].as_str().map(|e| format!(" ({e})")).unwrap_or_default();
            format!("{}={}{err}", s["name"].as_str().unwrap_or("?"), s["status"].as_str().unwrap_or("?"))
        })
        .collect();
    let failed = list.iter().any(|s| {
        matches!(s["name"].as_str(), Some(n) if n == crate::vault_mcp::SERVER || n == "computer")
            && !matches!(s["status"].as_str(), Some("connected" | "pending"))
    });
    let line = format!("[{id}] servidores MCP: {}", s.join(", "));
    if failed { crate::logfile::error("app", line) } else { crate::logfile::write("app", line) }
}

fn vault_failure_detail(id: &str, session: &str, detail: Option<String>) -> Option<String> {
    let errors = crate::logfile::claude_mcp_errors(crate::vault_mcp::SERVER, session);
    for e in &errors {
        crate::logfile::error("app", format!("[{id}] Claude Code sobre o lares: {e}"));
    }
    if errors.is_empty() {
        crate::logfile::error("app", format!("[{id}] Cofre falhou ({}); o Claude Code não deixou log do lares", detail.as_deref().unwrap_or("sem motivo")));
    }
    let Some(last) = errors.last() else { return detail };
    let first_line = last.lines().next().unwrap_or("").trim();
    let short: String = first_line.chars().take(200).collect();
    Some(match detail {
        Some(d) if !d.contains(&short) => format!("{d} Motivo: {short}"),
        Some(d) => d,
        None => format!("Motivo: {short}"),
    })
}

struct Out {
    app: AppHandle,
    id: String,
}

impl Out {
    fn emit(&self, event: AgentEvent) {
        if let AgentEvent::Error { message } = &event {
            crate::logfile::error("agente", format!("[{}] {message}", self.id));
        }
        let _ = self.app.emit(EVENT_CHANNEL, AgentEnvelope { agent_id: self.id.clone(), event });
    }
    fn status(&self, status: AgentStatus) {
        self.emit(AgentEvent::Status { status, tool: None });
    }
}

async fn write_json(stdin: &mut ChildStdin, v: &Value) -> bool {
    let mut line = v.to_string();
    line.push('\n');
    stdin.write_all(line.as_bytes()).await.is_ok() && stdin.flush().await.is_ok()
}

/// Tira da entrada das ferramentas do Cofre o valor do segredo, antes de mandar o evento para a tela.
fn hide_secrets(ev: &mut AgentEvent) {
    match ev {
        AgentEvent::Permission { tool_name, input, .. } => crate::vault_mcp::redact(tool_name, input),
        AgentEvent::Assistant { blocks } => {
            for b in blocks {
                if let Block::ToolUse { name, input, .. } = b {
                    crate::vault_mcp::redact(name, input);
                }
            }
        }
        _ => {}
    }
}

/// Pedido ao Claude Code para reconectar o servidor do Cofre.
fn vault_reconnect_request() -> Value {
    json!({
        "type": "control_request",
        "request_id": VAULT_RECONNECT_ID,
        "request": { "subtype": "mcp_reconnect", "serverName": crate::vault_mcp::SERVER }
    })
}

/// Pedido da situação dos servidores MCP (a resposta diz se o Cofre conectou).
fn vault_status_request() -> Value {
    json!({ "type": "control_request", "request_id": VAULT_STATUS_ID, "request": { "subtype": "mcp_status" } })
}

const VAULT_RETRY_NOTE: &str = "Tentando carregar o Cofre de novo…";
/// Quanto esperar antes de conferir um Cofre ainda "carregando", e quantas conferências no máximo.
const VAULT_RECHECK: Duration = Duration::from_secs(3);
const VAULT_RECHECKS: u8 = 6;

fn permission_response(request_id: &str, body: Value) -> Value {
    json!({
        "type": "control_response",
        "response": { "subtype": "success", "request_id": request_id, "response": body }
    })
}

pub async fn run(app: AppHandle, id: String, cfg: AgentConfig, resume: Option<String>, mut rx: mpsc::Receiver<Cmd>) {
    let out = Out { app, id };
    let mut child = match spawn_child(&out.id, &cfg, resume.as_deref()) {
        Ok(c) => c,
        Err(e) => {
            out.emit(AgentEvent::Error { message: e.to_string() });
            out.status(AgentStatus::Error);
            out.emit(AgentEvent::Exited { code: None });
            return;
        }
    };
    let (Some(mut stdin), Some(stdout), Some(stderr)) =
        (child.stdin.take(), child.stdout.take(), child.stderr.take())
    else {
        out.emit(AgentEvent::Error { message: "Sem acesso aos pipes do processo".into() });
        return;
    };

    // stderr: guarda as últimas linhas para explicar uma saída inesperada.
    let last_err = Arc::new(Mutex::new(String::new()));
    {
        let last_err = last_err.clone();
        let id = out.id.clone();
        tauri::async_runtime::spawn(async move {
            let mut lines = BufReader::new(stderr).lines();
            let mut logged = 0u32;
            while let Ok(Some(l)) = lines.next_line().await {
                tracing::debug!("stderr: {l}");
                if logged < 200 && !l.trim().is_empty() {
                    logged += 1;
                    crate::logfile::write("claude stderr", format!("[{id}] {l}"));
                }
                let mut g = last_err.lock().unwrap();
                if g.len() > 2000 {
                    g.clear();
                }
                g.push_str(&l);
                g.push('\n');
            }
        });
    }

    let mut lines = BufReader::new(stdout).lines();
    // Pedido pendente -> (entrada original, regras sugeridas para "sempre permitir").
    let mut pending: HashMap<String, (Value, Option<Value>)> = HashMap::new();
    let mut shutdown_requested = false;
    let mut instructions: Option<String> = None;
    let mut instr_dirty = false;
    let mut instr_delivered = false;
    // Controle da máquina: vale na hora pelo arquivo; o Claude fica sabendo na próxima mensagem.
    // Conversa nova: ela ainda não recebeu a memória (retomada: já recebeu o que a sessão guardou).
    if resume.is_none() {
        crate::infra::memory::reset_delivery(&out.id);
    }
    // Cofre: se não conectar na partida, tenta de novo sozinho uma vez; depois só pelo botão da tela.
    let mut vault_retried = false;
    let mut session_id = resume.clone().unwrap_or_default();
    let mut vault_rechecks: u8 = 0;
    let mut vault_recheck_at: Option<tokio::time::Instant> = None;
    let mut skills_off = cfg.disabled_skills.clone();
    let mut screen_on = cfg.screen_control;
    let mut screen_pending = true;
    crate::computer::set_screen_allowed(&out.id, screen_on);
    out.status(AgentStatus::Idle);

    loop {
        let recheck_at = vault_recheck_at;
        tokio::select! {
            _ = async {
                match recheck_at {
                    Some(t) => tokio::time::sleep_until(t).await,
                    None => std::future::pending::<()>().await,
                }
            } => {
                vault_recheck_at = None;
                write_json(&mut stdin, &vault_status_request()).await;
            }
            cmd = rx.recv() => match cmd {
                None | Some(Cmd::Shutdown) => { shutdown_requested = true; break; }
                Some(Cmd::Send(message)) => {
                    let instr = if instr_dirty {
                        prompts::instructions_note(instructions.as_deref(), instr_delivered)
                    } else {
                        None
                    };
                    // Memória: só vai quando a conversa ainda não conhece a versão atual (uma vez por conversa).
                    let mem = crate::infra::memory::pending(&out.id);
                    let mem_note = mem.as_ref().and_then(|p| prompts::memory_note(&p.items, p.enabled, p.had_before));
                    let content = prompts::compose(&message, screen_pending.then_some(screen_on), instr, mem_note);
                    let msg = json!({"type":"user","message":{"role":"user","content":content}});
                    if write_json(&mut stdin, &msg).await {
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
                }
                Some(Cmd::SetModel(m)) => {
                    let ok = match cfg.engine {
                        Engine::Claude => valid_model(&m),
                        Engine::Deepseek => deepseek::valid_model(&m),
                        Engine::Opencode | Engine::Chatgpt | Engine::Cursor => None,
                    };
                    if let Some(m) = ok {
                        let req = json!({
                            "type": "control_request",
                            "request_id": uuid::Uuid::new_v4().to_string(),
                            "request": { "subtype": "set_model", "model": m }
                        });
                        write_json(&mut stdin, &req).await;
                    }
                }
                Some(Cmd::SetEffort(e)) => {
                    if let Some(e) = valid_effort(&e) {
                        let req = json!({
                            "type": "control_request",
                            "request_id": uuid::Uuid::new_v4().to_string(),
                            "request": { "subtype": "apply_flag_settings", "settings": { "effortLevel": e } }
                        });
                        write_json(&mut stdin, &req).await;
                    }
                }
                Some(Cmd::Compact) => {
                    let msg = json!({"type":"user","message":{"role":"user","content":"/compact"}});
                    if write_json(&mut stdin, &msg).await {
                        // O resumo pode não trazer a lista: ela vai de novo na próxima mensagem.
                        crate::infra::memory::reset_delivery(&out.id);
                        out.status(AgentStatus::Thinking);
                    }
                }
                Some(Cmd::ContextReport) => {
                    let msg = json!({"type":"user","message":{"role":"user","content":"/context"}});
                    write_json(&mut stdin, &msg).await;
                }
                Some(Cmd::Clear) => {
                    let msg = json!({"type":"user","message":{"role":"user","content":"/clear"}});
                    if write_json(&mut stdin, &msg).await {
                        // A conversa nova não lembra das instruções: vão junto com a próxima mensagem.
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
                        crate::computer::signal_idle(&out.id); // some com a marcação azul na hora
                    }
                }
                Some(Cmd::SetSkills(off)) => {
                    let turned_on: Vec<String> = skills_off.iter().filter(|n| !off.contains(n)).cloned().collect();
                    let req = json!({
                        "type": "control_request",
                        "request_id": uuid::Uuid::new_v4().to_string(),
                        "request": { "subtype": "apply_flag_settings", "settings": skill_overrides(&off, &turned_on) }
                    });
                    write_json(&mut stdin, &req).await;
                    skills_off = off;
                }
                Some(Cmd::SetInstructions(p)) => {
                    instructions = p.filter(|t| !t.trim().is_empty());
                    instr_dirty = true;
                }
                Some(Cmd::VaultRetry) => {
                    vault_retried = true;
                    vault_rechecks = 0;
                    out.emit(AgentEvent::Vault { state: VaultState::Pending, detail: Some(VAULT_RETRY_NOTE.into()) });
                    write_json(&mut stdin, &vault_reconnect_request()).await;
                }
                Some(Cmd::StopTask(task_id)) => {
                    let req = json!({
                        "type": "control_request",
                        "request_id": uuid::Uuid::new_v4().to_string(),
                        "request": { "subtype": "stop_task", "task_id": task_id }
                    });
                    write_json(&mut stdin, &req).await;
                }
                Some(Cmd::Interrupt) => {
                    let req = json!({
                        "type": "control_request",
                        "request_id": uuid::Uuid::new_v4().to_string(),
                        "request": { "subtype": "interrupt" }
                    });
                    write_json(&mut stdin, &req).await;
                }
                Some(Cmd::Respond { request_id, allow, always, updated_input, reason }) => {
                    let (original, suggestions) = pending.remove(&request_id).unwrap_or((Value::Null, None));
                    let body = if allow {
                        let mut b = json!({ "behavior": "allow", "updatedInput": updated_input.unwrap_or(original) });
                        if let (true, Some(rules)) = (always, suggestions) {
                            b["updatedPermissions"] = rules;
                        }
                        b
                    } else {
                        json!({ "behavior": "deny", "message": prompts::deny_message(reason) })
                    };
                    write_json(&mut stdin, &permission_response(&request_id, body)).await;
                    out.status(AgentStatus::Thinking);
                }
            },
            line = lines.next_line() => match line {
                Ok(Some(l)) => {
                    if l.contains("\"mcp_servers\"") || l.contains("\"mcpServers\"") {
                        if let Ok(v) = serde_json::from_str::<Value>(&l) {
                            if let Some(sid) = v["session_id"].as_str() {
                                session_id = sid.to_string();
                            }
                            let list = v["mcp_servers"].as_array().or_else(|| v["response"]["response"]["mcpServers"].as_array());
                            if let Some(list) = list {
                                log_mcp_status(&out.id, list);
                            }
                        }
                    }
                    for mut ev in stream_parser::parse_line(&l) {
                        // Cofre: a reconexão deu certo -> confere o status; deu errado -> avisa o motivo.
                        if let AgentEvent::VaultReconnect { ok, error } = &ev {
                            if *ok {
                                write_json(&mut stdin, &vault_status_request()).await;
                            } else {
                                let detail = stream_parser::vault_error_text(error.as_deref().unwrap_or(""));
                                let detail = vault_failure_detail(&out.id, &session_id, Some(detail));
                                out.emit(AgentEvent::Vault { state: VaultState::Failed, detail });
                            }
                            continue;
                        }
                        if let AgentEvent::Vault { state, detail } = &ev {
                            match (*state, detail.is_some()) {
                                // Falhou na partida: uma tentativa automática antes de incomodar.
                                (VaultState::Failed, _) if !vault_retried => {
                                    vault_failure_detail(&out.id, &session_id, detail.clone());
                                    vault_retried = true;
                                    write_json(&mut stdin, &vault_reconnect_request()).await;
                                    ev = AgentEvent::Vault { state: VaultState::Pending, detail: Some(VAULT_RETRY_NOTE.into()) };
                                }
                                // Ainda carregando: confere de novo daqui a pouco (uns segundos de espera no máximo).
                                (VaultState::Pending, false) if vault_rechecks < VAULT_RECHECKS => {
                                    vault_rechecks += 1;
                                    vault_recheck_at = Some(tokio::time::Instant::now() + VAULT_RECHECK);
                                }
                                // Ainda "carregando" depois das conferências: vira falha, com botão.
                                (VaultState::Pending, false) => {
                                    let detail = vault_failure_detail(&out.id, &session_id, Some("O Cofre demorou demais para carregar.".into()));
                                    ev = AgentEvent::Vault { state: VaultState::Failed, detail };
                                }
                                (VaultState::Failed, _) => {
                                    ev = AgentEvent::Vault { state: VaultState::Failed, detail: vault_failure_detail(&out.id, &session_id, detail.clone()) };
                                }
                                _ => {}
                            }
                        }
                        if let AgentEvent::Permission { request_id, tool_name, input, suggestions, .. } = &ev {
                            // Modo "Só leitura": nega qualquer ferramenta que altere algo.
                            // O Cofre passa: guardar o que o usuário mandou não mexe no projeto.
                            if cfg.permission_mode == PermissionMode::ReadOnly {
                                let body = if READ_ONLY_TOOLS.contains(&tool_name.as_str())
                                    || crate::computer::READ_ONLY_TOOLS.contains(&tool_name.as_str())
                                    || crate::vault_mcp::TOOLS.contains(&tool_name.as_str())
                                    || tool_name.as_str() == reader::TOOL
                                {
                                    json!({ "behavior": "allow", "updatedInput": input })
                                } else {
                                    json!({ "behavior": "deny", "message": prompts::READ_ONLY_DENIED })
                                };
                                write_json(&mut stdin, &permission_response(request_id, body)).await;
                                continue;
                            }
                            pending.insert(request_id.clone(), (input.clone(), suggestions.clone()));
                        }
                        let waiting = matches!(ev, AgentEvent::Permission { .. });
                        // Fim da tarefa (concluída, pausada ou com erro): some o cursor e a marcação azul.
                        if matches!(
                            ev,
                            AgentEvent::Status { status: AgentStatus::Done | AgentStatus::Paused | AgentStatus::Error, .. }
                        ) {
                            crate::computer::signal_idle(&out.id);
                        }
                        // Depois de guardar a entrada original (acima): a tela não vê valores do Cofre.
                        hide_secrets(&mut ev);
                        out.emit(ev);
                        if waiting {
                            out.status(AgentStatus::WaitingUser);
                        }
                    }
                }
                Ok(None) | Err(_) => break,
            }
        }
    }

    // Encerramento: fecha o stdin, espera um pouco e, se preciso, mata o processo.
    drop(stdin);
    let code = match tokio::time::timeout(Duration::from_millis(1500), child.wait()).await {
        Ok(Ok(status)) => status.code(),
        _ => {
            let _ = child.kill().await;
            None
        }
    };
    crate::logfile::write("app", format!("[{}] Claude encerrou (código {code:?}, pedido pelo app: {shutdown_requested})", out.id));
    if !shutdown_requested {
        let err = last_err.lock().unwrap().trim().to_string();
        let msg = if err.is_empty() { "O Claude parou de responder.".to_string() } else { err };
        out.emit(AgentEvent::Error { message: msg });
        out.status(AgentStatus::Error);
    }
    out.emit(AgentEvent::Exited { code });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn args_per_mode() {
        assert!(build_args(Engine::Claude, PermissionMode::Plan, "sonnet", "high").contains(&"plan"));
        assert!(build_args(Engine::Claude, PermissionMode::Auto, "sonnet", "high").contains(&"bypassPermissions"));
        assert!(!build_args(Engine::Claude, PermissionMode::Ask, "sonnet", "high").contains(&"--permission-mode"));
        assert!(!build_args(Engine::Claude, PermissionMode::ReadOnly, "sonnet", "high").contains(&"--permission-mode"));
    }

    #[test]
    fn model_and_effort_are_validated() {
        let a = build_args(Engine::Claude, PermissionMode::Ask, "opus", "max");
        assert!(a.windows(2).any(|w| w == ["--model", "opus"]));
        assert!(a.windows(2).any(|w| w == ["--effort", "max"]));
        let b = build_args(Engine::Claude, PermissionMode::Ask, "x; rm -rf", "???");
        assert!(b.windows(2).any(|w| w == ["--model", "sonnet"]));
        assert!(b.windows(2).any(|w| w == ["--effort", "high"]));
    }

    #[test]
    fn finds_saved_session_in_any_project_folder() {
        let root = std::env::temp_dir().join(format!("lares-sessions-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(root.join("C--projeto")).unwrap();
        std::fs::write(root.join("C--projeto").join("abc.jsonl"), "").unwrap();
        assert!(session_in(&root, "abc").is_some());
        assert!(session_in(&root, "outra").is_none());
        std::fs::remove_dir_all(root).unwrap();
        assert_eq!(resumable(Some("--model".into())), None);
    }

    #[test]
    fn system_prompt_goes_on_the_command_line() {
        let a = build_args(Engine::Claude, PermissionMode::Ask, "sonnet", "high");
        assert!(a.windows(2).any(|w| w == ["--append-system-prompt", prompts::SYSTEM]));
    }
}
