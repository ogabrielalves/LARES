use serde_json::Value;
use tauri::{AppHandle, State};

use crate::domain::agent::AgentConfig;
use crate::error::AppResult;
use crate::infra::claude_process::Cmd;
use crate::prompts::{DenyReason, Outgoing};
use crate::services::agent_manager::AgentManager;

/// Cota da assinatura do Claude (texto do `/usage`), sem precisar de um agente conversando.
#[tauri::command]
pub async fn claude_usage() -> AppResult<String> {
    crate::infra::claude_usage::usage_text().await
}

#[tauri::command]
pub async fn claude_check() -> crate::infra::engines::ClaudeCheck {
    crate::infra::engines::claude_check().await
}

#[tauri::command]
pub async fn cursor_usage() -> AppResult<crate::infra::cursor::CursorUsage> {
    crate::infra::cursor::usage().await
}

#[tauri::command]
pub async fn codex_usage() -> AppResult<Vec<crate::infra::codex::CodexLimit>> {
    crate::infra::codex::usage().await
}

/// O que o filtro do terminal fez desde `since_ms` (tela de Uso).
#[tauri::command]
pub fn shell_savings(since_ms: u64) -> crate::infra::shell_filter::Savings {
    crate::infra::shell_filter::savings(since_ms)
}

/// Verifica quais provedores estão disponíveis neste computador.
#[tauri::command]
pub async fn engines_status() -> crate::infra::engines::EnginesStatus {
    crate::infra::engines::status().await
}

/// Modelos que o OpenCode deste computador oferece (`opencode models`).
#[tauri::command]
pub async fn opencode_models() -> AppResult<Vec<crate::infra::opencode::OpencodeModel>> {
    crate::infra::opencode::models().await
}

#[tauri::command]
pub async fn codex_models(project_path: Option<String>) -> AppResult<Vec<crate::infra::codex::CodexModel>> {
    let cwd = project_path.filter(|path| !path.is_empty())
        .map(std::path::PathBuf::from)
        .or_else(crate::infra::engines::home)
        .unwrap_or_else(std::env::temp_dir);
    if !cwd.is_absolute() || !cwd.is_dir() {
        return Err(crate::error::AppError::InvalidFolder(cwd.display().to_string()));
    }
    crate::infra::codex::models(&cwd).await
}

#[tauri::command]
pub async fn cursor_models(project_path: Option<String>) -> AppResult<Vec<crate::infra::cursor::CursorModel>> {
    let cwd = project_path.filter(|path| !path.is_empty())
        .map(std::path::PathBuf::from)
        .or_else(crate::infra::engines::home)
        .unwrap_or_else(std::env::temp_dir);
    if !cwd.is_absolute() || !cwd.is_dir() {
        return Err(crate::error::AppError::InvalidFolder(cwd.display().to_string()));
    }
    crate::infra::cursor::models(&cwd).await
}

/// Modelos do `cursor-agent -p` (os da Leitura; o esforço faz parte do nome).
#[tauri::command]
pub async fn cursor_reader_models() -> AppResult<Vec<crate::infra::cursor::CliModel>> {
    crate::infra::cursor::cli_models().await
}

/// Provedores do OpenCode e quais têm chave salva (as chaves nunca voltam para a tela).
#[tauri::command]
pub fn opencode_providers() -> Vec<crate::infra::opencode_keys::ProviderInfo> {
    crate::infra::opencode_keys::providers()
}

/// Guarda a chave de um provedor do OpenCode (vazia apaga).
#[tauri::command]
pub fn opencode_set_key(provider: String, key: String) -> AppResult<()> {
    crate::infra::opencode_keys::set_key(&provider, &key)
}

/// Confere a chave (a digitada, ou a salva) de um provedor do OpenCode.
#[tauri::command]
pub async fn opencode_test_key(provider: String, key: Option<String>) -> AppResult<String> {
    crate::infra::opencode_keys::test(&provider, key.as_deref()).await
}

/// Abre a página do OpenCode sobre as chaves dos provedores.
#[tauri::command]
pub fn opencode_open_docs() -> AppResult<()> {
    crate::infra::opencode_keys::open_docs()
}

#[tauri::command]
pub fn create_agent(
    app: AppHandle,
    manager: State<'_, AgentManager>,
    id: String,
    config: AgentConfig,
    session: Option<String>,
) -> AppResult<bool> {
    manager.create(app, id, config, session)
}

#[tauri::command]
pub async fn send_message(
    manager: State<'_, AgentManager>,
    ids: Vec<String>,
    message: Outgoing,
) -> AppResult<()> {
    for id in ids {
        manager.send(&id, Cmd::Send(message.clone())).await?;
    }
    Ok(())
}

/// Mensagem de um agente para outro, já conferida pela tela.
#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Deliver {
    to_id: String,
    from_name: String,
    text: String,
    #[serde(default)]
    files: Vec<String>,
}

/// A tela respondeu a um pedido de um agente (listar ou mandar mensagem). Se há `deliver`, a mensagem
/// é entregue ao destino antes de o remetente receber a resposta.
#[tauri::command]
pub async fn bridge_reply(
    manager: State<'_, AgentManager>,
    req_id: String,
    ok: bool,
    text: String,
    deliver: Option<Deliver>,
) -> AppResult<()> {
    if let Some(d) = deliver {
        let msg = Outgoing { text: crate::prompts::peer_message(&d.from_name, &d.text), files: d.files, ..Default::default() };
        if let Err(e) = manager.send(&d.to_id, Cmd::Send(msg)).await {
            crate::bridge::reply(&req_id, false, format!("Não consegui entregar a mensagem: {e}"));
            return Ok(());
        }
    }
    crate::bridge::reply(&req_id, ok, text);
    Ok(())
}

/// Tenta de novo carregar o Cofre na sessão do agente (reconecta o servidor `lares`).
#[tauri::command]
pub async fn vault_retry(manager: State<'_, AgentManager>, id: String) -> AppResult<()> {
    manager.send(&id, Cmd::VaultRetry).await
}

/// Pergunta paralela (/btw): responde numa cópia da conversa, sem parar a tarefa do agente.
#[tauri::command]
pub async fn btw_ask(config: AgentConfig, session: String, question: String) -> AppResult<String> {
    crate::infra::btw::ask(&config, &session, &question).await
}

#[tauri::command]
pub async fn interrupt_agent(manager: State<'_, AgentManager>, id: String) -> AppResult<()> {
    manager.send(&id, Cmd::Interrupt).await
}

/// Para uma tarefa em segundo plano do agente (shell, monitor).
#[tauri::command]
pub async fn stop_task(manager: State<'_, AgentManager>, id: String, task_id: String) -> AppResult<()> {
    manager.send(&id, Cmd::StopTask(task_id)).await
}

/// Fim da saída de uma tarefa em segundo plano (sem os valores do Cofre).
#[tauri::command]
pub async fn task_output(session_id: String, task_id: String) -> AppResult<String> {
    tauri::async_runtime::spawn_blocking(move || crate::infra::bg_tasks::output(&session_id, &task_id))
        .await
        .map_err(|e| crate::error::AppError::Computer(e.to_string()))?
}

#[tauri::command]
pub async fn interrupt_all(manager: State<'_, AgentManager>) -> AppResult<()> {
    manager.interrupt_all().await;
    Ok(())
}

#[tauri::command]
pub async fn respond_permission(
    manager: State<'_, AgentManager>,
    id: String,
    request_id: String,
    allow: bool,
    always: Option<bool>,
    updated_input: Option<Value>,
    reason: Option<DenyReason>,
) -> AppResult<()> {
    manager.send(&id, Cmd::Respond { request_id, allow, always: always.unwrap_or(false), updated_input, reason }).await
}

/// Abre um arquivo no programa padrão, ou (`reveal`) a pasta onde ele está. Só caminhos que existem.
#[tauri::command]
pub fn open_path(path: String, reveal: Option<bool>) -> AppResult<()> {
    let p = std::path::Path::new(&path);
    if !p.is_absolute() || !p.exists() {
        return Err(crate::error::AppError::InvalidFolder(path));
    }
    let target = if reveal.unwrap_or(false) && p.is_file() { p.parent().unwrap_or(p) } else { p };
    #[cfg(windows)]
    let mut cmd = {
        use std::os::windows::process::CommandExt;
        let mut c = std::process::Command::new("explorer");
        c.creation_flags(0x0800_0000);
        c
    };
    #[cfg(not(windows))]
    let mut cmd = std::process::Command::new("xdg-open");
    cmd.arg(target);
    cmd.spawn().map(|_| ()).map_err(|e| crate::error::AppError::SpawnFailed(e.to_string()))
}

#[tauri::command]
pub async fn set_instructions(
    manager: State<'_, AgentManager>,
    ids: Vec<String>,
    text: Option<String>,
) -> AppResult<()> {
    for id in ids {
        manager.send(&id, Cmd::SetInstructions(text.clone())).await?;
    }
    Ok(())
}

/// Troca modelo e esforço de um Claude que já está rodando.
#[tauri::command]
pub async fn configure_agent(
    manager: State<'_, AgentManager>,
    id: String,
    model: String,
    effort: String,
) -> AppResult<()> {
    manager.send(&id, Cmd::SetModel(model)).await?;
    manager.send(&id, Cmd::SetEffort(effort)).await
}

/// Troca o cérebro (programa e modelo) de um agente: sessão nova (a tela manda o resumo da conversa).
#[tauri::command]
pub async fn switch_engine(app: AppHandle, manager: State<'_, AgentManager>, id: String, config: AgentConfig) -> AppResult<()> {
    manager.restart(app, id, config, None).await.map(|_| ())
}

#[tauri::command]
pub async fn set_permission_mode(app: AppHandle, manager: State<'_, AgentManager>, id: String, config: AgentConfig, session: Option<String>) -> AppResult<bool> {
    manager.restart(app, id, config, session).await
}

/// Liga ou desliga "Liberar controle da máquina" de um Claude.
#[tauri::command]
pub async fn set_screen_control(manager: State<'_, AgentManager>, id: String, enabled: bool) -> AppResult<()> {
    manager.send(&id, Cmd::SetScreenControl(enabled)).await
}

/// Liga e desliga habilidades de um Claude que já está rodando (a lista das desligadas).
#[tauri::command]
pub async fn set_skills(manager: State<'_, AgentManager>, id: String, disabled: Vec<String>) -> AppResult<()> {
    manager.send(&id, Cmd::SetSkills(disabled)).await
}

#[tauri::command]
pub async fn clear_agent(manager: State<'_, AgentManager>, id: String) -> AppResult<()> {
    manager.send(&id, Cmd::Clear).await
}

#[tauri::command]
pub async fn context_report(manager: State<'_, AgentManager>, id: String) -> AppResult<()> {
    manager.send(&id, Cmd::ContextReport).await
}

#[tauri::command]
pub async fn compact_agent(manager: State<'_, AgentManager>, id: String) -> AppResult<()> {
    manager.send(&id, Cmd::Compact).await
}

#[tauri::command]
pub async fn delete_agent(manager: State<'_, AgentManager>, id: String) -> AppResult<()> {
    manager.delete(&id).await
}
