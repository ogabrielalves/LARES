//! Chaves dos provedores que o OpenCode usa (OpenAI, Anthropic, OpenRouter…), para quem quer
//! outros modelos além dos que o OpenCode já tem configurados.
//!
//! Ficam em `config.json` (junto da chave da DeepSeek), uma por provedor, e só chegam ao OpenCode
//! pela variável de ambiente padrão de cada provedor (`OPENAI_API_KEY`…), nunca pela linha de comando.

use std::process::Stdio;
use std::time::Duration;

use serde::Serialize;
use serde_json::{json, Value};
use tokio::io::AsyncWriteExt;
use tokio::process::Command;

use crate::error::{AppError, AppResult};

/// Como o provedor recebe a chave no teste.
#[derive(Clone, Copy)]
enum Auth {
    Bearer,
    /// Anthropic: `x-api-key` + versão.
    Anthropic,
    /// Google: `x-goog-api-key`.
    Google,
}

struct Provider {
    /// Id do provedor no OpenCode (o prefixo de `provedor/modelo`).
    id: &'static str,
    name: &'static str,
    /// Variável de ambiente que o OpenCode lê.
    env: &'static str,
    /// Endereço só de leitura usado para conferir a chave (não gasta crédito).
    test_url: &'static str,
    auth: Auth,
}

const PROVIDERS: &[Provider] = &[
    Provider { id: "openai", name: "OpenAI", env: "OPENAI_API_KEY", test_url: "https://api.openai.com/v1/models", auth: Auth::Bearer },
    Provider { id: "anthropic", name: "Anthropic", env: "ANTHROPIC_API_KEY", test_url: "https://api.anthropic.com/v1/models", auth: Auth::Anthropic },
    Provider { id: "google", name: "Google (Gemini)", env: "GOOGLE_GENERATIVE_AI_API_KEY", test_url: "https://generativelanguage.googleapis.com/v1beta/models", auth: Auth::Google },
    Provider { id: "deepseek", name: "DeepSeek", env: "DEEPSEEK_API_KEY", test_url: "https://api.deepseek.com/models", auth: Auth::Bearer },
    Provider { id: "openrouter", name: "OpenRouter", env: "OPENROUTER_API_KEY", test_url: "https://openrouter.ai/api/v1/key", auth: Auth::Bearer },
    Provider { id: "moonshotai", name: "Moonshot (Kimi)", env: "MOONSHOT_API_KEY", test_url: "https://api.moonshot.ai/v1/models", auth: Auth::Bearer },
    Provider { id: "zai", name: "Z.ai (GLM)", env: "ZHIPU_API_KEY", test_url: "https://api.z.ai/api/paas/v4/models", auth: Auth::Bearer },
    Provider { id: "xai", name: "xAI (Grok)", env: "XAI_API_KEY", test_url: "https://api.x.ai/v1/models", auth: Auth::Bearer },
    Provider { id: "alibaba", name: "Alibaba (Qwen)", env: "DASHSCOPE_API_KEY", test_url: "https://dashscope-intl.aliyuncs.com/compatible-mode/v1/models", auth: Auth::Bearer },
];

const CONFIG_KEY: &str = "opencodeKeys";

fn provider(id: &str) -> AppResult<&'static Provider> {
    PROVIDERS.iter().find(|p| p.id == id).ok_or_else(|| AppError::Computer("Provedor desconhecido.".into()))
}

fn config_path() -> std::path::PathBuf {
    crate::config::data_dir().join("config.json")
}

fn read_config() -> Value {
    std::fs::read_to_string(config_path()).ok().and_then(|s| serde_json::from_str(&s).ok()).unwrap_or_else(|| json!({}))
}

fn saved_key(cfg: &Value, id: &str) -> Option<String> {
    cfg[CONFIG_KEY][id].as_str().map(str::trim).filter(|k| !k.is_empty()).map(str::to_string)
}

fn check_key(key: &str) -> AppResult<()> {
    if key.len() > 512 || key.chars().any(|c| c.is_control() || c.is_whitespace() || c == '"' || c == '\\') {
        return Err(AppError::Computer("A chave tem caracteres inválidos.".into()));
    }
    Ok(())
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProviderInfo {
    pub id: &'static str,
    pub name: &'static str,
    /// Há chave salva para ele (o valor nunca volta para a tela).
    pub saved: bool,
}

/// Provedores oferecidos e quais têm chave salva.
pub fn providers() -> Vec<ProviderInfo> {
    let cfg = read_config();
    PROVIDERS.iter().map(|p| ProviderInfo { id: p.id, name: p.name, saved: saved_key(&cfg, p.id).is_some() }).collect()
}

/// Guarda (ou, se vazia, apaga) a chave de um provedor.
pub fn set_key(provider_id: &str, key: &str) -> AppResult<()> {
    let p = provider(provider_id)?;
    let key = key.trim();
    check_key(key)?;
    let mut cfg = read_config();
    if !cfg[CONFIG_KEY].is_object() {
        cfg[CONFIG_KEY] = json!({});
    }
    if key.is_empty() {
        cfg[CONFIG_KEY].as_object_mut().map(|o| o.remove(p.id));
    } else {
        cfg[CONFIG_KEY][p.id] = Value::String(key.to_string());
    }
    let path = config_path();
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir).map_err(|e| AppError::Computer(e.to_string()))?;
    }
    std::fs::write(path, cfg.to_string()).map_err(|e| AppError::Computer(e.to_string()))
}

/// Variáveis de ambiente com as chaves salvas, para o processo do OpenCode.
pub fn env_vars() -> Vec<(&'static str, String)> {
    let cfg = read_config();
    PROVIDERS.iter().filter_map(|p| saved_key(&cfg, p.id).map(|k| (p.env, k))).collect()
}

/// Config do curl (vai por stdin): a chave nunca aparece na linha de comando.
fn curl_config(p: &Provider, key: &str) -> String {
    let headers = match p.auth {
        Auth::Bearer => format!("header = \"Authorization: Bearer {key}\"\n"),
        Auth::Anthropic => format!("header = \"x-api-key: {key}\"\nheader = \"anthropic-version: 2023-06-01\"\n"),
        Auth::Google => format!("header = \"x-goog-api-key: {key}\"\n"),
    };
    format!("url = \"{}\"\n{headers}silent\noutput = \"{}\"\nwrite-out = \"%{{http_code}}\"\n", p.test_url, if cfg!(windows) { "NUL" } else { "/dev/null" })
}

fn status_message(name: &str, status: u16) -> AppResult<String> {
    match status {
        200..=299 => Ok(format!("Conexão com {name} funcionando.")),
        401 | 403 => Err(AppError::Computer(format!("{name} recusou a chave ({status}). Confira a chave."))),
        402 => Err(AppError::Computer(format!("Sem saldo na conta de {name} (402)."))),
        429 => Err(AppError::Computer(format!("Muitos pedidos a {name} agora (429). Tente de novo em instantes."))),
        0 => Err(AppError::Computer(format!("Sem conexão com {name}."))),
        s => Err(AppError::Computer(format!("{name} respondeu com o código {s}; não deu para confirmar a chave."))),
    }
}

/// Confere a chave (a digitada, ou a salva) com um pedido só de leitura ao provedor.
pub async fn test(provider_id: &str, key_override: Option<&str>) -> AppResult<String> {
    let p = provider(provider_id)?;
    let typed = key_override.map(str::trim).filter(|k| !k.is_empty());
    if let Some(k) = typed {
        check_key(k)?;
    }
    let key = typed
        .map(str::to_string)
        .or_else(|| saved_key(&read_config(), p.id))
        .ok_or_else(|| AppError::Computer(format!("Cole a chave de {} antes de testar.", p.name)))?;
    let config = curl_config(p, &key);
    let mut cmd = Command::new(crate::config::CURL);
    cmd.args(["-K", "-"]).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null()).kill_on_drop(true);
    #[cfg(windows)]
    cmd.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
    let run = async {
        let mut child = cmd.spawn().map_err(|e| AppError::Computer(format!("Não consegui chamar {}: {e}", p.name)))?;
        if let Some(mut stdin) = child.stdin.take() {
            let _ = stdin.write_all(config.as_bytes()).await;
        }
        child.wait_with_output().await.map_err(|e| AppError::Computer(e.to_string()))
    };
    let out = tokio::time::timeout(Duration::from_secs(30), run)
        .await
        .map_err(|_| AppError::Computer(format!("{} demorou demais para responder.", p.name)))??;
    let status: u16 = String::from_utf8_lossy(&out.stdout).trim().parse().unwrap_or(0);
    status_message(p.name, status)
}

/// Abre a página do OpenCode que explica onde pegar a chave de cada provedor.
pub fn open_docs() -> AppResult<()> {
    let url = "https://opencode.ai/docs/providers";
    #[cfg(windows)]
    let mut cmd = std::process::Command::new("rundll32");
    #[cfg(windows)]
    cmd.args(["url.dll,FileProtocolHandler", url]);
    #[cfg(not(windows))]
    let mut cmd = std::process::Command::new("xdg-open");
    #[cfg(not(windows))]
    cmd.arg(url);
    cmd.stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null());
    cmd.spawn().map(|_| ()).map_err(|e| AppError::Computer(e.to_string()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_unknown_providers_and_bad_keys() {
        assert!(provider("openai").is_ok());
        assert!(provider("../x").is_err());
        assert!(check_key("sk-abc_123").is_ok());
        assert!(check_key("sk abc").is_err());
        assert!(check_key("sk\"\nurl = \"http://x").is_err());
    }

    #[test]
    fn curl_config_sends_the_right_header() {
        let p = provider("anthropic").unwrap();
        let c = curl_config(p, "k1");
        assert!(c.contains("x-api-key: k1") && c.contains("anthropic-version"));
        let c = curl_config(provider("openrouter").unwrap(), "k2");
        assert!(c.contains("Authorization: Bearer k2"));
    }

    #[test]
    fn maps_http_status() {
        assert!(status_message("X", 200).is_ok());
        assert!(status_message("X", 401).unwrap_err().to_string().contains("recusou"));
        assert!(status_message("X", 404).is_err());
    }

    #[test]
    fn every_provider_has_an_env_var() {
        for p in PROVIDERS {
            assert!(p.env.ends_with("_API_KEY"), "{}", p.id);
        }
    }
}
