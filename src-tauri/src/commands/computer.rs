use crate::computer::install::{self, CuaStatus};
use crate::error::{AppError, AppResult};

/// Diz se o cua-driver (controle de tela) está instalado.
#[tauri::command]
pub async fn cua_status() -> CuaStatus {
    install::status().await
}

/// Instala o cua-driver pelo instalador oficial.
#[tauri::command]
pub async fn cua_install() -> AppResult<CuaStatus> {
    install::install().await.map_err(AppError::Computer)
}
