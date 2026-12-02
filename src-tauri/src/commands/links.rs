use crate::error::{AppError, AppResult};

/// Abre no navegador padrão um link que o agente mandou no chat.
/// Só aceita http(s) e sem espaços/caracteres de controle, para que nada além de uma página web seja aberto.
#[tauri::command]
pub fn open_link(url: String) -> AppResult<()> {
    let url = url.trim();
    let lower = url.to_ascii_lowercase();
    let ok = (lower.starts_with("https://") || lower.starts_with("http://"))
        && url.len() <= 4096
        && !url.chars().any(|c| c.is_whitespace() || c.is_control() || c == '"');
    if !ok {
        return Err(AppError::Computer("Link inválido".into()));
    }
    #[cfg(windows)]
    let mut cmd = std::process::Command::new("rundll32");
    #[cfg(windows)]
    cmd.args(["url.dll,FileProtocolHandler", url]);
    #[cfg(not(windows))]
    let mut cmd = std::process::Command::new("xdg-open");
    #[cfg(not(windows))]
    cmd.arg(url);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
    }
    cmd.spawn().map(|_| ()).map_err(|e| AppError::Computer(e.to_string()))
}

/// Guarda um texto colado grande num .txt dentro da pasta de dados e devolve o caminho,
/// para ir como anexo em vez de entupir a mensagem.
#[tauri::command]
pub fn save_pasted_text(text: String) -> AppResult<String> {
    let dir = crate::config::data_dir().join("colados");
    std::fs::create_dir_all(&dir).map_err(|e| AppError::History(e.to_string()))?;
    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);
    let path = dir.join(format!("texto-colado-{stamp}.txt"));
    std::fs::write(&path, text).map_err(|e| AppError::History(e.to_string()))?;
    Ok(path.to_string_lossy().into_owned())
}
