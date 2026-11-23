use tauri::ipc::{InvokeBody, Request};
use tauri::AppHandle;

use crate::error::{AppError, AppResult};
use crate::infra::{fish, whisper};

#[tauri::command]
pub fn whisper_ready() -> bool {
    whisper::is_ready()
}

#[tauri::command]
pub async fn whisper_install(app: AppHandle) -> AppResult<()> {
    whisper::install(app).await
}

/// O corpo da chamada é o WAV em bytes puros (sem JSON, para ser rápido).
#[tauri::command]
pub async fn transcribe(request: Request<'_>) -> AppResult<String> {
    let InvokeBody::Raw(bytes) = request.body() else {
        return Err(AppError::Voice("Áudio inválido.".into()));
    };
    whisper::transcribe(bytes.clone()).await
}

#[tauri::command]
pub fn voice_key_ready() -> bool {
    fish::has_key()
}

/// Guarda a chave do Fish Audio (vazia = apaga). A chave nunca volta para a interface.
#[tauri::command]
pub fn voice_set_key(key: String) -> AppResult<()> {
    fish::set_key(&key)
}

/// Devolve o MP3 como bytes puros (ArrayBuffer no front).
#[tauri::command]
pub async fn speak(text: String, voice_id: String, key: Option<String>) -> AppResult<tauri::ipc::Response> {
    Ok(tauri::ipc::Response::new(fish::synthesize(&text, &voice_id, key.as_deref()).await?))
}

/// Abre o site do Fish Audio no navegador padrão (o endereço é fixo; nada vem da tela).
#[tauri::command]
pub fn open_fish_site() -> AppResult<()> {
    #[cfg(windows)]
    let mut cmd = std::process::Command::new("rundll32");
    #[cfg(windows)]
    cmd.args(["url.dll,FileProtocolHandler", "https://fish.audio"]);
    #[cfg(not(windows))]
    let mut cmd = std::process::Command::new("xdg-open");
    #[cfg(not(windows))]
    cmd.arg("https://fish.audio");
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
    }
    cmd.spawn().map(|_| ()).map_err(|e| AppError::Voice(e.to_string()))
}
