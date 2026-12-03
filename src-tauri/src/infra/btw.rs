//! Pergunta paralela (`/btw`): enquanto o agente trabalha numa tarefa, a pergunta vai para um segundo
//! processo do Claude Code que retoma uma CÓPIA da conversa (`--resume --fork-session`), sem ferramentas.
//! A tarefa principal não para e nada deste processo é gravado no disco (`--no-session-persistence`).

use std::process::Stdio;
use std::time::Duration;

use serde_json::Value;
use tokio::io::AsyncWriteExt;
use tokio::process::Command;

use crate::domain::agent::{valid_effort, AgentConfig, Engine};
use crate::error::{AppError, AppResult};
use crate::infra::claude_process::{claude_binary, model_for};
use crate::infra::deepseek;
use crate::prompts;

const TIMEOUT: Duration = Duration::from_secs(180);

/// Texto da resposta no JSON do `--output-format json` (o último objeto da saída).
pub fn parse_answer(stdout: &str) -> AppResult<String> {
    let v = stdout
        .lines()
        .rev()
        .filter(|l| !l.trim().is_empty())
        .find_map(|l| serde_json::from_str::<Value>(l).ok())
        .ok_or_else(|| AppError::Computer("O Claude não respondeu a pergunta.".into()))?;
    let text = v["result"].as_str().unwrap_or("").trim().to_string();
    if v["is_error"].as_bool().unwrap_or(false) {
        return Err(AppError::Computer(if text.is_empty() { "A pergunta paralela falhou.".into() } else { text }));
    }
    if text.is_empty() {
        return Err(AppError::Computer("O Claude respondeu vazio.".into()));
    }
    Ok(text)
}

/// Faz a pergunta numa cópia da conversa `session` e devolve a resposta.
pub async fn ask(cfg: &AgentConfig, session: &str, question: &str) -> AppResult<String> {
    if !matches!(cfg.engine, Engine::Claude | Engine::Deepseek) {
        return Err(AppError::Computer("O /btw só funciona com agentes Claude e DeepSeek.".into()));
    }
    let session = crate::infra::claude_process::resumable(Some(session.to_string()))
        .ok_or_else(|| AppError::Computer("Esta conversa ainda não existe no Claude Code. Tente de novo depois da primeira resposta.".into()))?;
    if !std::path::Path::new(&cfg.project_path).is_dir() {
        return Err(AppError::InvalidFolder(cfg.project_path.clone()));
    }

    let mut cmd = Command::new(claude_binary());
    cmd.args([
        "--model",
        model_for(cfg.engine, &cfg.model),
        "--effort",
        valid_effort(&cfg.effort).unwrap_or("high"),
        "-p",
        "--output-format",
        "json",
        "--resume",
        &session,
        "--fork-session",
        "--no-session-persistence",
        "--strict-mcp-config",
        "--tools",
        "",
    ]);
    if cfg.engine == Engine::Deepseek {
        cmd.env_remove("ANTHROPIC_API_KEY");
        for (k, v) in deepseek::env_for(&cfg.model)? {
            cmd.env(k, v);
        }
    }
    cmd.current_dir(&cfg.project_path)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true);
    #[cfg(windows)]
    cmd.creation_flags(0x0800_0000); // CREATE_NO_WINDOW

    let mut child = cmd.spawn().map_err(|e| AppError::SpawnFailed(e.to_string()))?;
    if let Some(mut stdin) = child.stdin.take() {
        // A pergunta vai pelo stdin: nada digitado pelo usuário entra na linha de comando.
        let _ = stdin.write_all(prompts::btw_prompt(question).as_bytes()).await;
    }
    let out = tokio::time::timeout(TIMEOUT, child.wait_with_output())
        .await
        .map_err(|_| AppError::Computer("A pergunta paralela demorou demais.".into()))?
        .map_err(|e| AppError::SpawnFailed(e.to_string()))?;
    let stdout = String::from_utf8_lossy(&out.stdout);
    match parse_answer(&stdout) {
        Ok(t) => Ok(t),
        Err(e) if out.status.success() => Err(e),
        Err(_) => {
            let err = String::from_utf8_lossy(&out.stderr).trim().to_string();
            Err(AppError::Computer(if err.is_empty() { "A pergunta paralela falhou.".into() } else { err }))
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_the_answer() {
        let ok = r#"{"type":"result","subtype":"success","is_error":false,"result":" Node 20.11 "}"#;
        assert_eq!(parse_answer(ok).unwrap(), "Node 20.11");
        let bad = r#"{"type":"result","is_error":true,"result":"Sem cota"}"#;
        assert!(parse_answer(bad).is_err());
        assert!(parse_answer("").is_err());
    }
}
