//! Resposta por voz com a API do Fish Audio (texto -> MP3).
//! A chave fica em `%LOCALAPPDATA%\Claudios\config.json`; nunca vai para o código nem para a linha de comando.

use std::io::Write;
use std::path::PathBuf;
use std::process::Stdio;
use std::time::Duration;

use serde_json::{json, Value};
use tokio::io::AsyncWriteExt;
use tokio::process::Command;
use tokio::time::timeout;

use crate::error::{AppError, AppResult};

const TTS_URL: &str = "https://api.fish.audio/v1/tts";
/// Modelo da API do Fish Audio, enviado no cabeçalho `model`.
/// Valores válidos (documentação oficial): `s1`, `s2-pro`, `s2.1-pro`, `s2.1-pro-free` e `drama-3`.
/// Cuidado: um nome desconhecido NÃO dá erro, cai no `s2.1-pro` (pago). Por isso confira a grafia.
/// `s2.1-pro-free` é o modelo gratuito para desenvolvimento e testes (mesma qualidade, sem garantia de latência).
/// Entende tags de emoção entre colchetes, como [excited] e [sighing].
const TTS_MODEL: &str = "s2.1-pro-free";
const REQUEST_TIMEOUT: Duration = Duration::from_secs(60);
/// Limite de segurança (o front já resume o texto antes de pedir).
const MAX_CHARS: usize = 1500;

fn config_path() -> PathBuf {
    let root = std::env::var_os("LOCALAPPDATA").map(PathBuf::from).unwrap_or_else(std::env::temp_dir);
    root.join("Claudios").join("config.json")
}

fn read_config() -> Value {
    std::fs::read_to_string(config_path())
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_else(|| json!({}))
}

fn api_key() -> Option<String> {
    read_config()["fishApiKey"].as_str().map(str::trim).filter(|k| !k.is_empty()).map(str::to_string)
}

pub fn has_key() -> bool {
    api_key().is_some()
}

fn check_key(key: &str) -> AppResult<()> {
    if key.chars().any(|c| c.is_control() || c.is_whitespace() || c == '"' || c == '\\') {
        return Err(AppError::Voice("A chave tem caracteres inválidos.".into()));
    }
    Ok(())
}

/// Guarda (ou, se vazia, apaga) a chave.
pub fn set_key(key: &str) -> AppResult<()> {
    let key = key.trim();
    check_key(key)?;
    let mut cfg = read_config();
    if key.is_empty() {
        cfg.as_object_mut().map(|o| o.remove("fishApiKey"));
    } else {
        cfg["fishApiKey"] = Value::String(key.to_string());
    }
    let path = config_path();
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir).map_err(|e| AppError::Voice(e.to_string()))?;
    }
    std::fs::write(path, cfg.to_string()).map_err(|e| AppError::Voice(e.to_string()))
}

fn valid_voice(id: &str) -> bool {
    !id.is_empty() && id.len() <= 64 && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
}

/// Gera o áudio MP3 de `text` com a voz `voice_id`.
/// Se `key_override` vier preenchida, usa essa chave (para testar antes de salvar).
pub async fn synthesize(text: &str, voice_id: &str, key_override: Option<&str>) -> AppResult<Vec<u8>> {
    let typed = key_override.map(str::trim).filter(|k| !k.is_empty());
    if let Some(k) = typed {
        check_key(k)?;
    }
    let key = typed
        .map(str::to_string)
        .or_else(api_key)
        .ok_or_else(|| AppError::Voice("Cole a chave do Fish Audio em Configurações para usar a voz.".into()))?;
    if !valid_voice(voice_id) {
        return Err(AppError::Voice("Voz inválida.".into()));
    }
    let text: String = text.trim().chars().take(MAX_CHARS).collect();
    if text.is_empty() {
        return Ok(vec![]);
    }

    // O corpo vai num arquivo temporário e a chave por stdin (config do curl): nada sensível na linha de comando.
    let body = json!({ "text": text, "reference_id": voice_id, "format": "mp3", "latency": "normal" });
    let body_file = std::env::temp_dir().join(format!("claudios-tts-{}.json", uuid::Uuid::new_v4()));
    std::fs::File::create(&body_file)
        .and_then(|mut f| f.write_all(body.to_string().as_bytes()))
        .map_err(|e| AppError::Voice(e.to_string()))?;

    let body_path = body_file.to_string_lossy().replace('\\', "/");
    let config = format!(
        "url = \"{TTS_URL}\"\nrequest = \"POST\"\nheader = \"Authorization: Bearer {key}\"\nheader = \"Content-Type: application/json\"\nheader = \"model: {TTS_MODEL}\"\ndata-binary = \"@{body_path}\"\nsilent\nwrite-out = \"%{{http_code}}\"\n"
    );

    let mut cmd = Command::new("curl.exe");
    cmd.args(["-K", "-"]).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null()).kill_on_drop(true);
    #[cfg(windows)]
    cmd.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
    let result = async {
        let mut child = cmd.spawn().map_err(|e| AppError::Voice(format!("Não consegui chamar o Fish Audio: {e}")))?;
        if let Some(mut stdin) = child.stdin.take() {
            let _ = stdin.write_all(config.as_bytes()).await;
        }
        child.wait_with_output().await.map_err(|e| AppError::Voice(e.to_string()))
    };
    let out = timeout(REQUEST_TIMEOUT, result).await;
    let _ = std::fs::remove_file(&body_file);
    let out = out.map_err(|_| AppError::Voice("O Fish Audio demorou demais para responder.".into()))??;

    if !out.status.success() {
        return Err(AppError::Voice(match out.status.code() {
            Some(6) | Some(7) | Some(28) => "Sem conexão com o Fish Audio.".to_string(),
            _ => "Não consegui falar com o Fish Audio.".to_string(),
        }));
    }
    // O curl acrescenta o código HTTP (3 dígitos) no fim da resposta.
    let mut data = out.stdout;
    let split = data.len().saturating_sub(3);
    let status: u16 = String::from_utf8_lossy(&data[split..]).trim().parse().unwrap_or(0);
    data.truncate(split);
    if status == 200 {
        return Ok(data);
    }
    Err(AppError::Voice(http_error(status, &data)))
}

/// Traduz o erro HTTP do Fish Audio para algo que o usuário entenda.
fn http_error(status: u16, body: &[u8]) -> String {
    let detail = serde_json::from_slice::<Value>(body)
        .ok()
        .and_then(|v| v["message"].as_str().map(str::to_string))
        .filter(|m| !m.is_empty() && m.len() <= 120);
    let base = match status {
        401 => "O Fish Audio recusou a chave (401). Confira a chave em Configurações.".to_string(),
        402 => "Sem crédito no Fish Audio (402).".to_string(),
        403 => "O Fish Audio negou o acesso (403).".to_string(),
        404 | 400 | 422 => format!("O Fish Audio não aceitou o pedido ({status}): voz inexistente ou pedido inválido."),
        429 => "Muitos pedidos ao Fish Audio ao mesmo tempo (429). Tente de novo em instantes.".to_string(),
        500..=599 => format!("O Fish Audio está fora do ar ({status}). O problema é do serviço, não da sua chave."),
        _ => format!("O Fish Audio respondeu com erro ({status})."),
    };
    match detail {
        Some(d) if matches!(status, 400 | 404 | 422 | 403) => format!("{base} Detalhe: {d}"),
        _ => base,
    }
}

#[cfg(test)]
mod tests {
    use super::{http_error, valid_voice};

    #[test]
    fn voice_id_validation() {
        assert!(valid_voice("82d13948027e4be69892dd3d0104e681"));
        assert!(!valid_voice(""));
        assert!(!valid_voice("x\" y"));
    }

    #[test]
    fn http_errors_are_specific() {
        assert!(http_error(503, b"{}").contains("fora do ar"));
        assert!(http_error(401, b"").contains("chave"));
        assert!(http_error(402, b"").contains("crédito"));
    }
}
