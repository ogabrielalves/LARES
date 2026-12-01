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
