//! OpenCode: achar o programa, listar os modelos que ele oferece e montar a configuração
//! que o LARES injeta em cada agente (permissões por modo e as instruções do app).

use std::path::PathBuf;
use std::process::Stdio;
use std::time::Duration;

use serde::Serialize;
use serde_json::{json, Value};

use crate::domain::agent::PermissionMode;
use crate::error::{AppError, AppResult};

/// Modelo de um agente OpenCode que significa "o que estiver configurado no OpenCode".
pub const DEFAULT_MODEL: &str = "";

pub fn binary() -> PathBuf {
    super::engines::find_opencode().unwrap_or_else(|| PathBuf::from("opencode"))
}

/// Id de modelo no formato `provedor/modelo` (opcionalmente `#variante`). Nada da tela vai
/// para o OpenCode sem passar por aqui.
pub fn valid_model(m: &str) -> Option<&str> {
    let m = m.trim();
    let (provider, model) = m.split_once('/')?;
    let ok_part = |s: &str| !s.is_empty() && s.len() <= 120 && s.chars().all(|c| c.is_ascii_alphanumeric() || "._-:/#@+".contains(c));
    (ok_part(provider) && !provider.contains('/') && ok_part(model) && !m.starts_with('-')).then_some(m)
}

/// Id de sessão do OpenCode (`ses_...`).
pub fn valid_session(s: &str) -> bool {
    s.len() <= 64 && s.starts_with("ses_") && s[4..].chars().all(|c| c.is_ascii_alphanumeric())
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OpencodeModel {
    /// `provedor/modelo`, como o OpenCode aceita.
    pub id: String,
    pub provider: String,
    pub name: String,
    /// Modelo gratuito do OpenCode Zen.
    pub free: bool,
}

fn parse_models(stdout: &str) -> Vec<OpencodeModel> {
    stdout
        .lines()
        .filter_map(|l| valid_model(l))
        .map(|id| {
            let (provider, name) = id.split_once('/').unwrap_or(("", id));
            OpencodeModel { id: id.to_string(), provider: provider.to_string(), name: name.to_string(), free: name.ends_with("-free") }
        })
        .collect()
}

/// Modelos que o OpenCode deste computador oferece (`opencode models`), na ordem dele.
/// Roda com servidor próprio (`--standalone`): o serviço de fundo do OpenCode não vê as chaves
/// que o LARES passa por variável de ambiente.
pub async fn models() -> AppResult<Vec<OpencodeModel>> {
    let mut cmd = tokio::process::Command::new(binary());
    for (k, v) in super::opencode_keys::env_vars() {
        cmd.env(k, v);
    }
    cmd.args(["models", "--standalone"])
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .kill_on_drop(true);
    crate::config::hide_console(&mut cmd);
    let out = tokio::time::timeout(Duration::from_secs(30), cmd.output())
        .await
        .map_err(|_| AppError::SpawnFailed("O OpenCode demorou demais para listar os modelos.".into()))?
        .map_err(|e| AppError::SpawnFailed(format!("Não deu para abrir o OpenCode: {e}")))?;
    Ok(parse_models(&String::from_utf8_lossy(&out.stdout)))
}

/// Esforço do LARES -> valor do OpenCode, se o modelo atual oferecer.
/// `available`: valores da opção "effort" que o OpenCode devolveu para o modelo.
pub fn effort_value<'a>(effort: &str, available: &'a [String]) -> Option<&'a str> {
    let wanted: &[&str] = match effort {
        "low" => &["low", "minimal"],
        "medium" => &["medium", "default"],
        "high" => &["high"],
        "max" => &["max", "xhigh", "high"],
        _ => &["default"],
    };
    wanted.iter().find_map(|w| available.iter().find(|a| a == w).map(String::as_str))
}

/// Configuração extra (`OPENCODE_CONFIG_CONTENT`), somada à do usuário:
/// - Automático: libera tudo; nos outros modos, tudo pergunta e o LARES decide
///   (leitura passa sozinha, Só leitura nega alterações, o resto vai para a tela).
/// - As instruções do LARES (o mesmo texto que o Claude recebe) vão como arquivo.
pub fn config_content(mode: PermissionMode, system_file: Option<&std::path::Path>) -> String {
    let effect = if mode == PermissionMode::Auto { "allow" } else { "ask" };
    let mut cfg = json!({ "permissions": [{ "action": "*", "resource": "*", "effect": effect }] });
    if let Some(f) = system_file {
        cfg["instructions"] = json!([f.to_string_lossy()]);
    }
    cfg.to_string()
}

/// Grava as instruções do LARES num arquivo para o OpenCode ler (ele só aceita arquivos).
pub fn system_file() -> Option<PathBuf> {
    let path = std::env::temp_dir().join("lares-opencode-system.md");
    std::fs::write(&path, crate::prompts::SYSTEM).ok()?;
    Some(path)
}

/// Texto de uma lista de conteúdos do ACP (`[{type:"content",content:{type:"text",text}}]`).
pub fn content_text(v: &Value) -> String {
    let Some(items) = v.as_array() else { return String::new() };
    items
        .iter()
        .filter_map(|i| i["content"]["text"].as_str().or_else(|| i["text"].as_str()))
        .collect::<Vec<_>>()
        .join("\n")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validates_model_ids() {
        assert_eq!(valid_model("deepseek/deepseek-v4-pro"), Some("deepseek/deepseek-v4-pro"));
        assert_eq!(valid_model("openrouter/qwen/qwen3-coder#high"), Some("openrouter/qwen/qwen3-coder#high"));
        assert_eq!(valid_model("sonnet"), None);
        assert_eq!(valid_model("x/y; rm -rf"), None);
        assert_eq!(valid_model("--model/x"), None);
        assert_eq!(valid_model("/x"), None);
    }

    #[test]
    fn parses_model_list() {
        let m = parse_models("deepseek/deepseek-flash\nopencode/big-pickle-free\n\nlixo\n");
        assert_eq!(m.len(), 2);
        assert_eq!(m[1].provider, "opencode");
        assert!(m[1].free && !m[0].free);
    }

    #[test]
    fn validates_sessions() {
        assert!(valid_session("ses_dd38352e9ffe8SsVKcwE9KOYQx"));
        assert!(!valid_session("ses_../x"));
        assert!(!valid_session("abc"));
    }

    #[test]
    fn maps_effort_to_what_the_model_has() {
        let avail: Vec<String> = ["none", "low", "high", "max", "default"].iter().map(|s| s.to_string()).collect();
        assert_eq!(effort_value("medium", &avail), Some("default"));
        assert_eq!(effort_value("max", &avail), Some("max"));
        assert_eq!(effort_value("low", &[]), None);
    }

    #[test]
    fn config_per_mode() {
        assert!(config_content(PermissionMode::Auto, None).contains("\"allow\""));
        assert!(config_content(PermissionMode::Ask, None).contains("\"ask\""));
        assert!(config_content(PermissionMode::ReadOnly, None).contains("\"ask\""));
    }
}
