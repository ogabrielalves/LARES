use crate::error::{AppError, AppResult};
use crate::infra::memory::{self, MemoryView};

fn failed(e: impl ToString) -> AppError {
    AppError::Memory(e.to_string())
}

/// Memórias de um agente e se o registro está ligado.
#[tauri::command]
pub fn memory_list(id: String) -> AppResult<MemoryView> {
    memory::view(&id).map_err(failed)
}

#[tauri::command]
pub fn memory_add(id: String, text: String) -> AppResult<u32> {
    memory::user_add(&id, &text).map_err(failed)
}

#[tauri::command]
pub fn memory_edit(id: String, mem: u32, text: String) -> AppResult<()> {
    memory::user_edit(&id, mem, &text).map_err(failed)
}

#[tauri::command]
pub fn memory_delete(id: String, mem: u32) -> AppResult<()> {
    memory::user_delete(&id, mem).map_err(failed)
}

#[tauri::command]
pub fn memory_clear(id: String) -> AppResult<()> {
    memory::user_clear(&id).map_err(failed)
}

#[tauri::command]
pub fn memory_set_enabled(id: String, enabled: bool) -> AppResult<()> {
    memory::set_enabled(&id, enabled).map_err(failed)
}
