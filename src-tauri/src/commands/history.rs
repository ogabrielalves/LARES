use serde_json::Value;

use crate::error::{AppError, AppResult};
use crate::infra::history;

fn failed(e: std::io::Error) -> AppError {
    AppError::History(e.to_string())
}

/// Agentes e conversas guardados da última vez.
#[tauri::command]
pub fn history_load() -> Vec<Value> {
    history::load_all()
}

#[tauri::command]
pub fn history_save(id: String, data: Value) -> AppResult<()> {
    history::save(&id, &data).map_err(failed)
}

/// Só ao apagar o agente (a memória dele vai junto).
#[tauri::command]
pub fn history_delete(id: String) -> AppResult<()> {
    let _ = crate::infra::memory::delete(&id);
    history::delete(&id).map_err(failed)
}
