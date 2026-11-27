use serde::Serialize;
use serde_json::Value;
use tauri::{AppHandle, State};

use crate::config::MAX_AGENTS;
use crate::domain::agent::AgentConfig;
use crate::error::AppResult;
use crate::infra::claude_process::Cmd;
use crate::services::agent_manager::AgentManager;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Settings {
    pub max_agents: usize,
}

#[tauri::command]
pub fn get_settings() -> Settings {
    Settings { max_agents: MAX_AGENTS }
}

/// Claude Code instalado? Chave da DeepSeek salva?
#[tauri::command]
pub fn engines_status() -> crate::infra::engines::EnginesStatus {
    crate::infra::engines::status()
}

#[tauri::command]
pub fn create_agent(
    app: AppHandle,
    manager: State<'_, AgentManager>,
    id: String,
    config: AgentConfig,
) -> AppResult<()> {
    manager.create(app, id, config)
}

#[tauri::command]
pub async fn send_message(
    manager: State<'_, AgentManager>,
    ids: Vec<String>,
    text: String,
) -> AppResult<()> {
    for id in ids {
        manager.send(&id, Cmd::Send(text.clone())).await?;
    }
    Ok(())
}

#[tauri::command]
pub async fn interrupt_agent(manager: State<'_, AgentManager>, id: String) -> AppResult<()> {
    manager.send(&id, Cmd::Interrupt).await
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
    updated_input: Option<Value>,
    message: Option<String>,
) -> AppResult<()> {
    manager.send(&id, Cmd::Respond { request_id, allow, updated_input, message }).await
}

#[tauri::command]
pub async fn set_personality(
    manager: State<'_, AgentManager>,
    ids: Vec<String>,
    text: Option<String>,
) -> AppResult<()> {
    for id in ids {
        manager.send(&id, Cmd::SetPersonality(text.clone())).await?;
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

/// Liga ou desliga "Liberar controle da máquina" de um Claude.
#[tauri::command]
pub async fn set_screen_control(manager: State<'_, AgentManager>, id: String, enabled: bool) -> AppResult<()> {
    manager.send(&id, Cmd::SetScreenControl(enabled)).await
}

#[tauri::command]
pub async fn clear_agent(manager: State<'_, AgentManager>, id: String) -> AppResult<()> {
    manager.send(&id, Cmd::Clear).await
}

#[tauri::command]
pub async fn compact_agent(manager: State<'_, AgentManager>, id: String) -> AppResult<()> {
    manager.send(&id, Cmd::Compact).await
}

#[tauri::command]
pub async fn delete_agent(manager: State<'_, AgentManager>, id: String) -> AppResult<()> {
    manager.delete(&id).await
}
