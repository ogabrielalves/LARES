
use crate::error::{AppError, AppResult};
use crate::logfile::{self, Entry};

#[tauri::command]
pub fn logs_read(limit: Option<usize>) -> Vec<Entry> {
    logfile::read(limit.unwrap_or(2000).min(10_000))
}

#[tauri::command]
pub fn logs_size() -> u64 {
    logfile::size()
}

#[tauri::command]
pub fn logs_clear() -> AppResult<()> {
    logfile::clear().map_err(|e| AppError::History(e.to_string()))?;
    logfile::write("app", "logs apagados pelo usuário");
    Ok(())
}

#[tauri::command]
pub fn logs_open() -> AppResult<()> {
    let dir = logfile::dir();
    std::fs::create_dir_all(&dir).map_err(|e| AppError::History(e.to_string()))?;
    super::agents::open_path(dir.to_string_lossy().into_owned(), None)
}

#[tauri::command]
pub fn log_error(source: String, message: String) {
    let source: String = source.chars().filter(|c| c.is_alphanumeric() || matches!(c, ' ' | '-' | '_' | '.')).take(40).collect();
    let source = if source.trim().is_empty() { "tela".to_string() } else { format!("tela {}", source.trim()) };
    logfile::error(&source, message.chars().take(4000).collect::<String>());
}
