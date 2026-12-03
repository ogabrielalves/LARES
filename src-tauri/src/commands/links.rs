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

/// Guarda uma imagem colada (bytes no corpo da chamada) em `colados/` e devolve o caminho.
/// A extensão vem do cabeçalho `x-ext` (só png, jpg, gif ou webp; o resto vira png).
#[tauri::command]
pub fn save_pasted_image(request: tauri::ipc::Request<'_>) -> AppResult<String> {
    let tauri::ipc::InvokeBody::Raw(data) = request.body() else {
        return Err(AppError::History("Imagem vazia.".into()));
    };
    if data.is_empty() || data.len() > 40 * 1024 * 1024 {
        return Err(AppError::History("Imagem vazia ou grande demais.".into()));
    }
    let ext = request.headers().get("x-ext").and_then(|v| v.to_str().ok()).unwrap_or("png");
    let ext = if ["png", "jpg", "gif", "webp"].contains(&ext) { ext } else { "png" };
    let dir = crate::config::data_dir().join("colados");
    std::fs::create_dir_all(&dir).map_err(|e| AppError::History(e.to_string()))?;
    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);
    let path = dir.join(format!("imagem-colada-{stamp}.{ext}"));
    std::fs::write(&path, data).map_err(|e| AppError::History(e.to_string()))?;
    Ok(path.to_string_lossy().into_owned())
}

/// Imagem que está na área de transferência, guardada em `colados/` (devolve o caminho; `None` se não há imagem).
/// No Linux o WebKitGTK não entrega imagem ao evento de colar de uma caixa de texto, então lemos pelo GTK.
/// Nos outros sistemas o navegador já cuida disso.
#[tauri::command]
pub async fn clipboard_image(app: tauri::AppHandle) -> AppResult<Option<String>> {
    #[cfg(target_os = "linux")]
    {
        let (tx, rx) = std::sync::mpsc::channel();
        app.run_on_main_thread(move || {
            let clip = gtk::Clipboard::get(&gtk::gdk::SELECTION_CLIPBOARD);
            let png = clip.wait_for_image().and_then(|pix| pix.save_to_bufferv("png", &[]).ok());
            let _ = tx.send(png);
        })
        .map_err(|e| AppError::History(e.to_string()))?;
        let png = tokio::task::spawn_blocking(move || rx.recv_timeout(std::time::Duration::from_secs(3)).ok().flatten())
            .await
            .map_err(|e| AppError::History(e.to_string()))?;
        let Some(data) = png else { return Ok(None) };
        let dir = crate::config::data_dir().join("colados");
        std::fs::create_dir_all(&dir).map_err(|e| AppError::History(e.to_string()))?;
        let stamp = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis()).unwrap_or(0);
        let path = dir.join(format!("imagem-colada-{stamp}.png"));
        std::fs::write(&path, data).map_err(|e| AppError::History(e.to_string()))?;
        Ok(Some(path.to_string_lossy().into_owned()))
    }
    #[cfg(not(target_os = "linux"))]
    {
        let _ = app;
        Ok(None)
    }
}
