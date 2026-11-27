use crate::error::AppResult;
use crate::infra::deepseek;

/// Há chave da DeepSeek salva? (a chave nunca volta para a interface)
#[tauri::command]
pub fn deepseek_key_ready() -> bool {
    deepseek::has_key()
}

/// Guarda a chave da DeepSeek (vazia apaga).
#[tauri::command]
pub fn deepseek_set_key(key: String) -> AppResult<()> {
    deepseek::set_key(&key)
}

/// Confere a chave (a digitada, ou a salva) pedindo a lista de modelos à DeepSeek.
#[tauri::command]
pub async fn deepseek_test(key: Option<String>) -> AppResult<String> {
    deepseek::test(key.as_deref()).await
}

/// Saldo da conta da DeepSeek (consultar não gasta crédito). Com `day`, registra a variação
/// do saldo como gasto (no `model` do agente que acabou de responder, se informado).
#[tauri::command]
pub async fn deepseek_balance(model: Option<String>, day: Option<String>) -> AppResult<deepseek::Balance> {
    match day {
        Some(d) => crate::infra::deepseek_usage::record(model.as_deref(), &d).await,
        None => deepseek::balance().await,
    }
}

/// Saldo + gasto do mês, do dia e por modelo (medido pelo saldo).
#[tauri::command]
pub async fn deepseek_usage(day: String) -> AppResult<crate::infra::deepseek_usage::Usage> {
    crate::infra::deepseek_usage::usage(&day).await
}
/// Abre a página de chaves da DeepSeek no navegador (o endereço é fixo; nada vem da tela).
#[tauri::command]
pub fn deepseek_open_site(page: Option<String>) -> AppResult<()> {
    let url = if page.as_deref() == Some("usage") { "https://platform.deepseek.com/usage" } else { "https://platform.deepseek.com/api_keys" };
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
    cmd.spawn().map(|_| ()).map_err(|e| crate::error::AppError::Computer(e.to_string()))
}