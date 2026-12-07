use std::path::Path;
use std::process::Stdio;
use std::time::Duration;

use serde::Serialize;
use serde_json::{json, Value};
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader, Lines};
use tokio::process::{ChildStdin, ChildStdout, Command};

use crate::error::{AppError, AppResult};

pub fn command() -> AppResult<Command> {
    let binary = super::engines::find_codex_acp().ok_or_else(|| {
        AppError::SpawnFailed("Instale o Codex ACP com npm install -g @agentclientprotocol/codex-acp.".into())
    })?;
    let mut cmd = Command::new(binary);
    cmd.env("MODEL_PROVIDER", "openai");
    Ok(cmd)
}

pub fn model_option(result: &Value) -> Option<&Value> {
    result["configOptions"].as_array()?.iter().find(|option| option["id"] == "model")
}

#[derive(Serialize)]
pub struct CodexModel {
    id: String,
    name: String,
    desc: String,
}

fn model_list(result: &Value) -> Option<Vec<CodexModel>> {
    let options = model_option(result)?["options"].as_array().filter(|options| !options.is_empty())?;
    Some(options.iter().filter_map(|option| {
        let id = option["value"].as_str()?;
        Some(CodexModel {
            id: id.to_string(),
            name: option["name"].as_str().unwrap_or(id).to_string(),
            desc: option["description"].as_str().unwrap_or_default().to_string(),
        })
    }).collect())
}

async fn request(
    program: &str,
    stdin: &mut ChildStdin,
    lines: &mut Lines<BufReader<ChildStdout>>,
    id: u64,
    method: &str,
    params: Value,
) -> AppResult<Value> {
    let mut message = json!({ "jsonrpc": "2.0", "id": id, "method": method });
    if !params.is_null() {
        message["params"] = params;
    }
    stdin.write_all(format!("{message}\n").as_bytes()).await
        .map_err(|e| AppError::SpawnFailed(format!("Conexão com o {program}: {e}")))?;
    stdin.flush().await.map_err(|e| AppError::SpawnFailed(e.to_string()))?;
    while let Some(line) = lines.next_line().await.map_err(|e| AppError::SpawnFailed(e.to_string()))? {
        let Ok(message) = serde_json::from_str::<Value>(&line) else { continue };
        if message["id"].as_u64() != Some(id) || message.get("method").is_some() {
            continue;
        }
        if let Some(result) = message.get("result") {
            return Ok(result.clone());
        }
        let error = message["error"]["message"].as_str().unwrap_or("resposta inválida");
        return Err(AppError::SpawnFailed(format!("{program}: {error}")));
    }
    Err(AppError::SpawnFailed(format!("O {program} encerrou antes de responder.")))
}

pub async fn query(
    program: &str,
    mut command: Command,
    initialize: Value,
    notify_initialized: bool,
    method: &str,
    params: Value,
) -> AppResult<Value> {
    command.stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null())
        .kill_on_drop(true);
    crate::config::hide_console(&mut command);
    let mut child = command.spawn().map_err(|e| AppError::SpawnFailed(e.to_string()))?;
    let (Some(mut stdin), Some(stdout)) = (child.stdin.take(), child.stdout.take()) else {
        return Err(AppError::SpawnFailed(format!("Não consegui abrir a conexão com o {program}.")));
    };
    let mut lines = BufReader::new(stdout).lines();
    let result = tokio::time::timeout(Duration::from_secs(45), async {
        request(program, &mut stdin, &mut lines, 1, "initialize", initialize).await?;
        if notify_initialized {
            stdin.write_all(b"{\"jsonrpc\":\"2.0\",\"method\":\"initialized\"}\n").await
                .map_err(|e| AppError::SpawnFailed(e.to_string()))?;
        }
        request(program, &mut stdin, &mut lines, 2, method, params).await
    }).await.map_err(|_| AppError::SpawnFailed(format!("O {program} demorou demais para responder.")));
    drop(stdin);
    if tokio::time::timeout(Duration::from_secs(2), child.wait()).await.is_err() {
        let _ = child.kill().await;
    }
    result?
}

pub async fn models(cwd: &Path) -> AppResult<Vec<CodexModel>> {
    let mut cmd = command()?;
    cmd.current_dir(cwd);
    let result = query(
        "Codex",
        cmd,
        json!({ "protocolVersion": 1, "clientCapabilities": {} }),
        false,
        "session/options",
        json!({ "cwd": cwd }),
    ).await?;
    model_list(&result)
        .ok_or_else(|| AppError::SpawnFailed("O Codex não informou modelos disponíveis. Confira a conta com `codex login status`.".into()))
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CodexLimit {
    name: Option<String>,
    minutes: Option<u64>,
    used_percent: f64,
    resets_at: Option<u64>,
}

fn parse_limits(result: &Value) -> Vec<CodexLimit> {
    let mut groups: Vec<(&str, &Value)> = result["rateLimitsByLimitId"].as_object()
        .map(|groups| groups.iter().map(|(id, value)| (id.as_str(), value)).collect())
        .unwrap_or_default();
    let fallback = &result["rateLimits"];
    let fallback_id = fallback["limitId"].as_str().unwrap_or("codex");
    if fallback.is_object() && !groups.iter().any(|(id, _)| *id == fallback_id) {
        groups.push((fallback_id, fallback));
    }
    groups.sort_by_key(|(id, _)| *id != "codex");
    groups.into_iter().flat_map(|(id, group)| {
        ["primary", "secondary"].into_iter().filter_map(move |key| {
            let window = &group[key];
            Some(CodexLimit {
                name: (id != "codex").then(|| group["limitName"].as_str().unwrap_or(id).to_string()),
                minutes: window["windowDurationMins"].as_u64(),
                used_percent: window["usedPercent"].as_f64()?,
                resets_at: window["resetsAt"].as_u64(),
            })
        })
    }).collect()
}

/// Consulta a conta já autenticada no Codex, sem abrir uma conversa.
pub async fn usage() -> AppResult<Vec<CodexLimit>> {
    let path = super::engines::find_codex()
        .ok_or_else(|| AppError::SpawnFailed("Instale o Codex CLI e rode `codex login`.".into()))?;
    let mut cmd = Command::new(path);
    cmd.arg("app-server");
    let result = query(
        "Codex",
        cmd,
        json!({ "clientInfo": { "name": "lares", "version": env!("CARGO_PKG_VERSION") } }),
        true,
        "account/rateLimits/read",
        Value::Null,
    ).await?;
    Ok(parse_limits(&result))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_account_windows_without_counting_the_fallback_twice() {
        let account = json!({
            "limitId": "codex",
            "primary": { "usedPercent": 36.0, "windowDurationMins": 300, "resetsAt": 1796098589_u64 },
            "secondary": { "usedPercent": 11.0, "windowDurationMins": 10080 }
        });
        let limits = parse_limits(&json!({
            "rateLimits": account,
            "rateLimitsByLimitId": { "codex": account }
        }));
        assert_eq!(limits.len(), 2);
        assert_eq!(limits[0].minutes, Some(300));
        assert_eq!(limits[0].used_percent, 36.0);
        assert_eq!(limits[0].resets_at, Some(1796098589));
        assert_eq!(limits[1].minutes, Some(10080));
    }
}
