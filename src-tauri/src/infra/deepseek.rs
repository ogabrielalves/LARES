//! DeepSeek: os agentes rodam no próprio Claude Code, apontado para a API da DeepSeek compatível
//! com a da Anthropic (https://api.deepseek.com/anthropic). Assim terminal, arquivos, permissões,
//! compactar e controle de tela funcionam igual ao Claude.
//! A chave fica em `%LOCALAPPDATA%\Claudios\config.json` e só vai para o processo do agente por
//! variável de ambiente (nunca pela linha de comando).

use std::process::Stdio;
use std::time::Duration;

use serde_json::{json, Value};
use tokio::io::AsyncWriteExt;
use tokio::process::Command;

use crate::error::{AppError, AppResult};

/// Endereço da DeepSeek no formato da API da Anthropic (usado pelo Claude Code).
pub const ANTHROPIC_URL: &str = "https://api.deepseek.com/anthropic";
const MODELS_URL: &str = "https://api.deepseek.com/models";
const BALANCE_URL: &str = "https://api.deepseek.com/user/balance";

/// Modelos oferecidos no Claudios: (id na API, nome curto).
pub const MODELS: &[(&str, &str)] = &[("deepseek-flash", "V4 Flash"), ("deepseek-v4-pro", "V4 Pro")];
/// Modelo usado quando nenhum foi escolhido e para as tarefas rápidas internas do Claude Code.
pub const DEFAULT_MODEL: &str = "deepseek-flash";

pub fn valid_model(m: &str) -> Option<&'static str> {
    MODELS.iter().map(|(id, _)| *id).find(|id| *id == m)
}

fn config_path() -> std::path::PathBuf {
    crate::config::data_dir().join("config.json")
}

fn read_config() -> Value {
    std::fs::read_to_string(config_path()).ok().and_then(|s| serde_json::from_str(&s).ok()).unwrap_or_else(|| json!({}))
}

pub fn api_key() -> Option<String> {
    read_config()["deepseekApiKey"].as_str().map(str::trim).filter(|k| !k.is_empty()).map(str::to_string)
}

pub fn has_key() -> bool {
    api_key().is_some()
}

fn check_key(key: &str) -> AppResult<()> {
    if key.len() > 256 || key.chars().any(|c| c.is_control() || c.is_whitespace() || c == '"' || c == '\\') {
        return Err(AppError::Computer("A chave tem caracteres inválidos.".into()));
    }
    Ok(())
}

/// Guarda (ou, se vazia, apaga) a chave.
pub fn set_key(key: &str) -> AppResult<()> {
    let key = key.trim();
    check_key(key)?;
    let mut cfg = read_config();
    if key.is_empty() {
        cfg.as_object_mut().map(|o| o.remove("deepseekApiKey"));
    } else {
        cfg["deepseekApiKey"] = Value::String(key.to_string());
    }
    let path = config_path();
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir).map_err(|e| AppError::Computer(e.to_string()))?;
    }
    std::fs::write(path, cfg.to_string()).map_err(|e| AppError::Computer(e.to_string()))
}

/// GET na API da DeepSeek com a chave por stdin (config do curl), nunca na linha de comando.
async fn get_json(url: &str, key: &str) -> AppResult<Value> {
    let config = format!("url = \"{url}\"\nheader = \"Authorization: Bearer {key}\"\nsilent\nwrite-out = \"%{{http_code}}\"\n");
    let mut cmd = Command::new(crate::config::CURL);
    cmd.args(["-K", "-"]).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null()).kill_on_drop(true);
    #[cfg(windows)]
    cmd.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
    let run = async {
        let mut child = cmd.spawn().map_err(|e| AppError::Computer(format!("Não consegui chamar a DeepSeek: {e}")))?;
        if let Some(mut stdin) = child.stdin.take() {
            let _ = stdin.write_all(config.as_bytes()).await;
        }
        child.wait_with_output().await.map_err(|e| AppError::Computer(e.to_string()))
    };
    let out = tokio::time::timeout(Duration::from_secs(30), run)
        .await
        .map_err(|_| AppError::Computer("A DeepSeek demorou demais para responder.".into()))??;
    if !out.status.success() {
        return Err(AppError::Computer("Sem conexão com a DeepSeek.".into()));
    }
    let mut data = out.stdout;
    let split = data.len().saturating_sub(3);
    let status: u16 = String::from_utf8_lossy(&data[split..]).trim().parse().unwrap_or(0);
    data.truncate(split);
    match status {
        200 => Ok(serde_json::from_slice(&data).unwrap_or(Value::Null)),
        401 => Err(AppError::Computer("A DeepSeek recusou a chave (401). Confira a chave.".into())),
        402 => Err(AppError::Computer("Sem saldo na conta da DeepSeek (402).".into())),
        429 => Err(AppError::Computer("Muitos pedidos à DeepSeek agora (429). Tente de novo em instantes.".into())),
        s => Err(AppError::Computer(format!("A DeepSeek respondeu com erro ({s})."))),
    }
}

fn key_or(key_override: Option<&str>) -> AppResult<String> {
    let typed = key_override.map(str::trim).filter(|k| !k.is_empty());
    if let Some(k) = typed {
        check_key(k)?;
    }
    typed
        .map(str::to_string)
        .or_else(api_key)
        .ok_or_else(|| AppError::Computer("Cole a chave da DeepSeek em Configurações › Integrações.".into()))
}

/// Confere a chave pedindo a lista de modelos à DeepSeek. Devolve os nomes encontrados.
pub async fn test(key_override: Option<&str>) -> AppResult<String> {
    let v = get_json(MODELS_URL, &key_or(key_override)?).await?;
    let names: Vec<String> = v["data"]
        .as_array()
        .map(|a| a.iter().filter_map(|m| m["name"].as_str().or_else(|| m["id"].as_str()).map(str::to_string)).collect())
        .unwrap_or_default();
    Ok(if names.is_empty() { "Chave aceita.".into() } else { format!("Modelos disponíveis: {}.", names.join(", ")) })
}

#[derive(Debug, Clone, serde::Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Balance {
    /// O saldo dá para continuar fazendo chamadas.
    pub available: bool,
    /// Saldo total, ex.: "4.87".
    pub total: String,
    /// Moeda, ex.: "USD" ou "CNY".
    pub currency: String,
    /// Quanto o saldo caiu desde a leitura anterior (só quando a leitura foi registrada como gasto).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub spent: Option<f64>,
}

/// Lê a resposta de /user/balance (prefere dólar quando há mais de uma moeda).
pub fn parse_balance(v: &Value) -> Option<Balance> {
    let infos = v["balance_infos"].as_array()?;
    let pick = infos.iter().find(|i| i["currency"] == "USD").or_else(|| infos.first())?;
    Some(Balance {
        available: v["is_available"].as_bool().unwrap_or(false),
        total: pick["total_balance"].as_str().unwrap_or("0").to_string(),
        currency: pick["currency"].as_str().unwrap_or("").to_string(),
        spent: None,
    })
}

/// Saldo da conta da DeepSeek (consultar não gasta crédito).
pub async fn balance() -> AppResult<Balance> {
    let v = get_json(BALANCE_URL, &key_or(None)?).await?;
    parse_balance(&v).ok_or_else(|| AppError::Computer("A DeepSeek não informou o saldo.".into()))
}
/// Variáveis que fazem o Claude Code usar a DeepSeek no lugar da Anthropic.
pub fn env_for(model: &str) -> AppResult<Vec<(&'static str, String)>> {
    let key = api_key().ok_or_else(|| AppError::SpawnFailed("Falta a chave da DeepSeek em Configurações › Integrações.".into()))?;
    let model = valid_model(model).unwrap_or(DEFAULT_MODEL).to_string();
    Ok(vec![
        ("ANTHROPIC_BASE_URL", ANTHROPIC_URL.to_string()),
        ("ANTHROPIC_AUTH_TOKEN", key),
        ("ANTHROPIC_MODEL", model.clone()),
        // subagentes e tarefas internas também na DeepSeek
        ("ANTHROPIC_DEFAULT_OPUS_MODEL", model.clone()),
        ("ANTHROPIC_DEFAULT_SONNET_MODEL", model),
        ("ANTHROPIC_DEFAULT_HAIKU_MODEL", DEFAULT_MODEL.to_string()),
        ("ANTHROPIC_SMALL_FAST_MODEL", DEFAULT_MODEL.to_string()),
        ("CLAUDE_CODE_SUBAGENT_MODEL", DEFAULT_MODEL.to_string()),
        ("CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC", "1".to_string()),
        // valor da documentação da DeepSeek para o contexto de 1 milhão de tokens
        ("CLAUDE_CODE_AUTO_COMPACT_WINDOW", "786432".to_string()),
    ])
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_balance() {
        let v = serde_json::json!({"is_available": true, "balance_infos": [
            {"currency": "CNY", "total_balance": "10.00"},
            {"currency": "USD", "total_balance": "4.87", "granted_balance": "0.00", "topped_up_balance": "4.87"}
        ]});
        let b = parse_balance(&v).unwrap();
        assert_eq!(b, Balance { available: true, total: "4.87".into(), currency: "USD".into(), spent: None });
        assert!(parse_balance(&serde_json::json!({})).is_none());
    }

    #[test]
    fn models_are_validated() {
        assert_eq!(valid_model("deepseek-flash"), Some("deepseek-flash"));
        assert_eq!(valid_model("deepseek-v4-pro"), Some("deepseek-v4-pro"));
        assert_eq!(valid_model("sonnet"), None);
        assert_eq!(valid_model("x; rm"), None);
    }
}
