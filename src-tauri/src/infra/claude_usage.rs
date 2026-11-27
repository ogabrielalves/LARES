//! Cota da assinatura do Claude sem precisar de um agente conversando: roda o `/usage` do Claude Code.
//!
//! É um comando local (não chama o modelo, não gasta cota nem tokens) e leva uns 2 s.
//! Devolve o texto como o Claude Code escreve; quem lê e interpreta é a interface.

use std::time::Duration;

use crate::error::{AppError, AppResult};

pub async fn usage_text() -> AppResult<String> {
    let path = super::engines::find_claude().ok_or_else(|| AppError::SpawnFailed("Claude Code não encontrado".into()))?;
    let mut cmd = tokio::process::Command::new(&path);
    // Sem sessão salva no histórico e sem subir os MCPs do usuário (o comando não precisa deles).
    cmd.args(["-p", "/usage", "--output-format", "json", "--no-session-persistence", "--strict-mcp-config"])
        .current_dir(std::env::temp_dir())
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::null())
        .kill_on_drop(true);
    crate::config::hide_console(&mut cmd);
    let out = tokio::time::timeout(Duration::from_secs(40), cmd.output())
        .await
        .map_err(|_| AppError::SpawnFailed("o Claude Code demorou demais para responder".into()))?
        .map_err(|e| AppError::SpawnFailed(e.to_string()))?;
    parse(&out.stdout)
}

fn parse(stdout: &[u8]) -> AppResult<String> {
    let v: serde_json::Value =
        serde_json::from_slice(stdout).map_err(|_| AppError::SpawnFailed("resposta inesperada do Claude Code".into()))?;
    if v["is_error"].as_bool() == Some(true) {
        let msg = v["result"].as_str().unwrap_or("erro ao consultar o uso");
        return Err(AppError::SpawnFailed(msg.to_string()));
    }
    v["result"]
        .as_str()
        .map(str::to_string)
        .ok_or_else(|| AppError::SpawnFailed("o Claude Code não informou o uso".into()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_result_text() {
        let ok = parse(br#"{"type":"result","is_error":false,"local_command":"usage","result":"Current session: 25% used"}"#);
        assert_eq!(ok.unwrap(), "Current session: 25% used");
        assert!(parse(br#"{"is_error":true,"result":"Not logged in"}"#).is_err());
        assert!(parse(b"lixo").is_err());
    }
}
