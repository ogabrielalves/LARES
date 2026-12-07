//! Cofre: senhas, chaves e variáveis guardadas só neste computador.
//!
//! **Onde fica:** `vault.json` na pasta de dados (`%LOCALAPPDATA%\LARES\vault.json` no Windows,
//! `~/.local/share/LARES/vault.json` no Linux).
//!
//! **Como fica gravado:** no Windows o valor de cada item é cifrado com o DPAPI na conta do
//! usuário (`protected`, em hex): só esse usuário, neste computador, consegue abrir. Copiar o
//! arquivo para outro PC ou outra conta não revela nada. Arquivos antigos, com o valor em texto,
//! são convertidos na primeira leitura. Fora do Windows o valor fica em texto, num arquivo com
//! permissão 600.
//!
//! **Quem acessa:**
//! - A tela do Cofre (comandos `vault_*`): itens secretos nunca voltam na listagem; o valor só
//!   sai por `value()`, para copiar.
//! - Os agentes: itens cujo nome é um nome de variável válido (ex.: `DATABASE_URL`) viram
//!   variáveis de ambiente dos Claudes iniciados depois (`env_vars`). Pelo servidor MCP
//!   `lares` (`crate::vault_mcp`) eles listam os nomes (`names`) e guardam o que o usuário
//!   passa no chat (`save_from_agent`); nunca leem valores por ele.
//!
//! O app e o servidor MCP de cada agente são processos diferentes: toda gravação passa por
//! `with_lock` (um `vault.lock` ao lado) e troca o arquivo de uma vez (`.tmp` + rename).

use serde::{Deserialize, Serialize};

use crate::error::{AppError, AppResult};

/// O item já aberto, só em memória.
#[derive(Debug, Clone)]
struct Item {
    id: u64,
    name: String,
    value: String,
    note: String,
    secret: bool,
}

/// Como o item fica no arquivo.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
struct Stored {
    id: u64,
    name: String,
    /// Valor em texto: arquivos antigos e sistemas sem DPAPI.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    value: Option<String>,
    /// Valor cifrado com o DPAPI (hex).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    protected: Option<String>,
    #[serde(default)]
    note: String,
    secret: bool,
}

/// O que a interface vê de um item. `value` vem vazio nos secretos.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ItemView {
    id: u64,
    name: String,
    value: Option<String>,
    note: String,
    secret: bool,
}

/// Pedido para criar (sem `id`) ou editar um item. `value` vazio ao editar mantém o valor salvo.
#[derive(Debug, Deserialize)]
pub struct ItemInput {
    id: Option<u64>,
    name: String,
    value: String,
    note: String,
    secret: bool,
}

/// O que o agente vê de um item: nunca o valor.
#[derive(Debug, Clone, PartialEq)]
pub struct NameView {
    pub name: String,
    pub note: String,
    pub secret: bool,
}

/// Resultado de `save_from_agent`.
#[derive(Debug, PartialEq)]
pub enum AgentSave {
    Created,
    Updated,
    /// Já estava salvo com o mesmo valor.
    Unchanged,
}

const MAX_VALUE: usize = 16 * 1024;
const MAX_NOTE: usize = 300;
const INTERNAL_PREFIX: &str = "lares:";

fn is_internal(name: &str) -> bool {
    name.starts_with(INTERNAL_PREFIX)
}

fn err(msg: impl Into<String>) -> AppError {
    AppError::Computer(msg.into())
}

fn dir() -> std::path::PathBuf {
    crate::config::data_dir()
}

fn path() -> std::path::PathBuf {
    dir().join("vault.json")
}

// ---------- Cifra (DPAPI no Windows) ----------

#[cfg(windows)]
mod dpapi {
    use windows::core::PCWSTR;
    use windows::Win32::Foundation::{LocalFree, HLOCAL};
    use windows::Win32::Security::Cryptography::{
        CryptProtectData, CryptUnprotectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB,
    };

    /// Mistura própria do LARES: outro programa da mesma conta não abre o valor sem ela.
    // O texto não segue a grafia do nome: mudar uma letra impede abrir o que já foi salvo.
    const ENTROPY: &[u8] = b"Lares/Cofre/v1";
    /// A mistura de quando o app se chamava Claudios: só para abrir e recifrar itens antigos.
    pub const LEGACY_ENTROPY: &[u8] = b"Claudios/Cofre/v1";

    fn blob(data: &[u8]) -> CRYPT_INTEGER_BLOB {
        CRYPT_INTEGER_BLOB { cbData: data.len() as u32, pbData: data.as_ptr() as *mut u8 }
    }

    /// Copia o resultado do Windows e libera a memória dele.
    unsafe fn take(out: CRYPT_INTEGER_BLOB) -> Vec<u8> {
        let v = std::slice::from_raw_parts(out.pbData, out.cbData as usize).to_vec();
        let _ = LocalFree(Some(HLOCAL(out.pbData as _)));
        v
    }

    pub fn protect(data: &[u8]) -> Result<Vec<u8>, String> {
        protect_with(data, ENTROPY)
    }

    pub fn protect_with(data: &[u8], mix: &[u8]) -> Result<Vec<u8>, String> {
        let (input, entropy) = (blob(data), blob(mix));
        let mut out = CRYPT_INTEGER_BLOB::default();
        unsafe {
            CryptProtectData(&input, PCWSTR::null(), Some(&entropy), None, None, CRYPTPROTECT_UI_FORBIDDEN, &mut out)
                .map_err(|e| e.to_string())?;
            Ok(take(out))
        }
    }

    /// Abre o valor e diz se ele ainda está com a mistura antiga.
    pub fn unprotect(data: &[u8]) -> Result<(Vec<u8>, bool), String> {
        match unprotect_with(data, ENTROPY) {
            Ok(v) => Ok((v, false)),
            Err(e) => unprotect_with(data, LEGACY_ENTROPY).map(|v| (v, true)).map_err(|_| e),
        }
    }

    fn unprotect_with(data: &[u8], mix: &[u8]) -> Result<Vec<u8>, String> {
        let (input, entropy) = (blob(data), blob(mix));
        let mut out = CRYPT_INTEGER_BLOB::default();
        unsafe {
            CryptUnprotectData(&input, None, Some(&entropy), None, None, CRYPTPROTECT_UI_FORBIDDEN, &mut out)
                .map_err(|e| e.to_string())?;
            Ok(take(out))
        }
    }
}

#[cfg(any(windows, test))]
fn to_hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

#[cfg(any(windows, test))]
fn from_hex(s: &str) -> Option<Vec<u8>> {
    if s.len() % 2 != 0 {
        return None;
    }
    (0..s.len()).step_by(2).map(|i| u8::from_str_radix(s.get(i..i + 2)?, 16).ok()).collect()
}

#[cfg(windows)]
fn seal(value: &str) -> AppResult<Stored> {
    let enc = dpapi::protect(value.as_bytes()).map_err(|e| err(format!("Não consegui cifrar o valor: {e}")))?;
    Ok(Stored { protected: Some(to_hex(&enc)), ..Default::default() })
}

#[cfg(not(windows))]
fn seal(value: &str) -> AppResult<Stored> {
    Ok(Stored { value: Some(value.to_string()), ..Default::default() })
}

/// Abre o valor gravado e diz se ele precisa ser cifrado de novo. `None` se não deu para
/// decifrar (ex.: arquivo vindo de outra conta).
fn open_value(s: &Stored) -> Option<(String, bool)> {
    if let Some(hex) = &s.protected {
        #[cfg(windows)]
        {
            let (raw, legacy) = dpapi::unprotect(&from_hex(hex)?).ok()?;
            return String::from_utf8(raw).ok().map(|v| (v, legacy));
        }
        #[cfg(not(windows))]
        {
            let _ = hex;
            return None;
        }
    }
    // em texto: no Windows ainda falta cifrar
    s.value.clone().map(|v| (v, cfg!(windows)))
}

// ---------- Arquivo ----------

/// Lê o arquivo. Devolve os itens abertos e se todos abriram e algum precisa ser cifrado de
/// novo (ainda em texto ou com a mistura antiga). Itens que não abrem (outra conta/PC) ficam de
/// fora, sem apagar nada.
fn read_file() -> (Vec<Item>, bool) {
    let stored: Vec<Stored> = std::fs::read_to_string(path())
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default();
    let mut outdated = false;
    let items: Vec<Item> = stored
        .iter()
        .filter_map(|s| {
            let (value, old) = open_value(s)?;
            outdated |= old;
            Some(Item { id: s.id, name: s.name.clone(), value, note: s.note.clone(), secret: s.secret })
        })
        .collect();
    let upgrade = outdated && items.len() == stored.len();
    (items, upgrade)
}

/// Leitura dentro de `with_lock` (quem chama já grava depois, e a gravação já cifra).
fn load_locked() -> Vec<Item> {
    read_file().0
}

/// Leitura fora da trava. Itens em texto ou com a mistura antiga são cifrados na hora.
fn load() -> Vec<Item> {
    let (items, upgrade) = read_file();
    if upgrade {
        let _ = with_lock(|| store(&load_locked()));
    }
    items
}

fn store(items: &[Item]) -> AppResult<()> {
    let mut out = Vec::with_capacity(items.len());
    for it in items {
        let mut s = seal(&it.value)?;
        s.id = it.id;
        s.name = it.name.clone();
        s.note = it.note.clone();
        s.secret = it.secret;
        out.push(s);
    }
    let p = path();
    std::fs::create_dir_all(dir()).map_err(|e| err(e.to_string()))?;
    let json = serde_json::to_string_pretty(&out).map_err(|e| err(e.to_string()))?;
    let tmp = p.with_extension(format!("json.{}.tmp", std::process::id()));
    write_private(&tmp, json.as_bytes())?;
    std::fs::rename(&tmp, &p).map_err(|e| err(e.to_string()))
}

/// Grava o arquivo legível só pelo usuário (no Linux, permissão 600).
fn write_private(p: &std::path::Path, bytes: &[u8]) -> AppResult<()> {
    use std::io::Write;
    let mut opts = std::fs::OpenOptions::new();
    opts.write(true).create(true).truncate(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        opts.mode(0o600);
    }
    let mut f = opts.open(p).map_err(|e| err(e.to_string()))?;
    f.write_all(bytes).map_err(|e| err(e.to_string()))
}

/// Trava entre processos (app + servidores MCP dos agentes) para ler-alterar-gravar sem perder nada.
fn with_lock<R>(f: impl FnOnce() -> R) -> R {
    let lock = dir().join("vault.lock");
    let _ = std::fs::create_dir_all(dir());
    let mut held = false;
    for _ in 0..150 {
        match std::fs::OpenOptions::new().write(true).create_new(true).open(&lock) {
            Ok(_) => {
                held = true;
                break;
            }
            Err(_) => {
                // Trava esquecida por um processo que morreu: depois de 5 s, vale tomar.
                let stale = std::fs::metadata(&lock)
                    .and_then(|m| m.modified())
                    .ok()
                    .and_then(|t| t.elapsed().ok())
                    .is_some_and(|d| d > std::time::Duration::from_secs(5));
                if stale {
                    let _ = std::fs::remove_file(&lock);
                    continue;
                }
                std::thread::sleep(std::time::Duration::from_millis(20));
            }
        }
    }
    let r = f();
    if held {
        let _ = std::fs::remove_file(&lock);
    }
    r
}

// ---------- Usado pela tela ----------

pub fn list() -> Vec<ItemView> {
    load()
        .into_iter()
        .filter(|it| !is_internal(&it.name))
        .map(|it| ItemView {
            id: it.id,
            value: if it.secret { None } else { Some(it.value) },
            name: it.name,
            note: it.note,
            secret: it.secret,
        })
        .collect()
}

fn check_name(name: &str) -> AppResult<()> {
    if name.is_empty() {
        return Err(err("Informe um nome."));
    }
    if name.chars().count() > 120 || name.chars().any(char::is_control) {
        return Err(err("O nome tem caracteres inválidos."));
    }
    Ok(())
}

pub fn save(input: ItemInput) -> AppResult<u64> {
    let name = input.name.trim().to_string();
    let note = input.note.trim().to_string();
    check_name(&name)?;
    if is_internal(&name) {
        return Err(err("O nome não pode começar com \"lares:\"."));
    }
    if input.value.len() > MAX_VALUE {
        return Err(err("O valor é grande demais."));
    }
    with_lock(|| {
        let mut items = load_locked();
        if items.iter().any(|x| x.name == name && Some(x.id) != input.id) {
            return Err(err("Já existe um item com esse nome."));
        }
        match input.id {
            Some(id) => {
                let it = items
                    .iter_mut()
                    .find(|x| x.id == id && !is_internal(&x.name))
                    .ok_or_else(|| err("Item não encontrado."))?;
                if !input.value.is_empty() {
                    it.value = input.value;
                }
                it.name = name;
                it.note = note;
                it.secret = input.secret;
                store(&items)?;
                Ok(id)
            }
            None => {
                if input.value.is_empty() {
                    return Err(err("Informe um valor."));
                }
                let id = next_id(&items);
                items.push(Item { id, name, value: input.value, note, secret: input.secret });
                store(&items)?;
                Ok(id)
            }
        }
    })
}

fn next_id(items: &[Item]) -> u64 {
    items.iter().map(|x| x.id).max().unwrap_or(0) + 1
}

pub fn delete(id: u64) -> AppResult<()> {
    with_lock(|| {
        let mut items = load_locked();
        items.retain(|x| x.id != id || is_internal(&x.name));
        store(&items)
    })
}

/// O valor de um item (para copiar).
pub fn value(id: u64) -> AppResult<String> {
    load()
        .into_iter()
        .find(|x| x.id == id && !is_internal(&x.name))
        .map(|x| x.value)
        .ok_or_else(|| err("Item não encontrado."))
}

pub fn internal(key: &str) -> Option<String> {
    let name = format!("{INTERNAL_PREFIX}{key}");
    load().into_iter().find(|x| x.name == name).map(|x| x.value).filter(|v| !v.is_empty())
}

pub fn set_internal(key: &str, value: Option<&str>) -> AppResult<()> {
    set_internal_many(&[(key.to_string(), value.map(str::to_string))])
}

fn set_internal_many(entries: &[(String, Option<String>)]) -> AppResult<()> {
    for (_, v) in entries {
        if v.as_ref().is_some_and(|v| v.len() > MAX_VALUE || v.contains('\0')) {
            return Err(err("O valor é grande demais ou tem caracteres inválidos."));
        }
    }
    with_lock(|| {
        let mut items = load_locked();
        for (key, value) in entries {
            let name = format!("{INTERNAL_PREFIX}{key}");
            match value.as_deref().filter(|v| !v.is_empty()) {
                None => items.retain(|x| x.name != name),
                Some(v) => match items.iter_mut().find(|x| x.name == name) {
                    Some(it) => it.value = v.to_string(),
                    None => {
                        let id = next_id(&items);
                        items.push(Item { id, name, value: v.to_string(), note: String::new(), secret: true });
                    }
                },
            }
        }
        store(&items)
    })
}

pub fn migrate_config_keys() {
    let cfg = crate::config::read_settings();
    let text = |v: &serde_json::Value| v.as_str().map(str::trim).filter(|k| !k.is_empty()).map(str::to_string);
    let mut entries: Vec<(String, Option<String>)> = Vec::new();
    let mut fields: Vec<&str> = Vec::new();
    for (field, key) in [("fishApiKey", "fish"), ("deepseekApiKey", "deepseek")] {
        if cfg.get(field).is_some() {
            fields.push(field);
            if let Some(v) = text(&cfg[field]) {
                entries.push((key.to_string(), Some(v)));
            }
        }
    }
    if let Some(map) = cfg.get("opencodeKeys") {
        fields.push("opencodeKeys");
        for (id, v) in map.as_object().into_iter().flatten() {
            if let Some(v) = text(v) {
                entries.push((format!("opencode:{id}"), Some(v)));
            }
        }
    }
    if fields.is_empty() {
        return;
    }
    let pending: Vec<_> = entries.into_iter().filter(|(k, _)| internal(k).is_none()).collect();
    if !pending.is_empty() {
        if let Err(e) = set_internal_many(&pending) {
            crate::logfile::error("app", format!("não consegui levar as chaves para o Cofre: {e}"));
            return;
        }
    }
    for field in fields {
        if let Err(e) = crate::config::write_setting(field, None) {
            crate::logfile::error("app", format!("não consegui tirar {field} do config.json: {e}"));
        }
    }
}

// ---------- Usado pelos agentes ----------

/// Nome de variável de ambiente aceito: letra ou `_`, depois letras, dígitos ou `_`.
pub fn is_env_name(name: &str) -> bool {
    let mut chars = name.chars();
    matches!(chars.next(), Some(c) if c.is_ascii_alphabetic() || c == '_')
        && chars.all(|c| c.is_ascii_alphanumeric() || c == '_')
}

/// Itens que viram variáveis de ambiente dos Claudes.
pub fn env_vars() -> Vec<(String, String)> {
    load()
        .into_iter()
        .filter(|x| is_env_name(&x.name) && !x.value.contains('\0'))
        .map(|x| (x.name, x.value))
        .collect()
}

/// Nome e valor dos itens secretos: o filtro do terminal os esconde da saída dos comandos.
pub fn secret_values() -> Vec<(String, String)> {
    read_file().0.into_iter().filter(|x| x.secret && !x.value.is_empty()).map(|x| (x.name, x.value)).collect()
}

/// Nomes e notas, sem valores (o que o agente pode ver).
pub fn names() -> Vec<NameView> {
    load().into_iter().filter(|x| !is_internal(&x.name)).map(|x| NameView { name: x.name, note: x.note, secret: x.secret }).collect()
}

/// Guarda um valor que o usuário passou no chat. O nome precisa ser de variável (vira
/// variável de ambiente). Se o nome já existe com outro valor, só substitui com `replace`.
pub fn save_from_agent(name: &str, value: &str, note: &str, secret: bool, replace: bool) -> AppResult<AgentSave> {
    let name = name.trim();
    check_name(name)?;
    if !is_env_name(name) {
        return Err(err("Use um nome de variável: letras, números e _, começando por letra (ex.: GITHUB_TOKEN)."));
    }
    if value.is_empty() {
        return Err(err("O valor está vazio."));
    }
    if value.len() > MAX_VALUE || value.contains('\0') {
        return Err(err("O valor é grande demais ou tem caracteres inválidos."));
    }
    let note: String = note.trim().chars().take(MAX_NOTE).collect();
    with_lock(|| {
        let mut items = load_locked();
        if let Some(it) = items.iter_mut().find(|x| x.name == name) {
            if it.value == value {
                return Ok(AgentSave::Unchanged);
            }
            if !replace {
                return Err(err(format!(
                    "Já existe {name} no Cofre com outro valor. Pergunte ao usuário se é para substituir \
(chame de novo com replace=true) ou salvar com outro nome."
                )));
            }
            it.value = value.to_string();
            if !note.is_empty() {
                it.note = note;
            }
            it.secret = secret;
            store(&items)?;
            return Ok(AgentSave::Updated);
        }
        let id = next_id(&items);
        items.push(Item { id, name: name.to_string(), value: value.to_string(), note, secret });
        store(&items)?;
        Ok(AgentSave::Created)
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn env_names() {
        assert!(is_env_name("DATABASE_URL"));
        assert!(is_env_name("_x1"));
        assert!(!is_env_name("1ABC"));
        assert!(!is_env_name("senha do banco"));
        assert!(!is_env_name(""));
    }

    #[test]
    fn hex_round_trip() {
        let b = [0u8, 1, 127, 128, 255];
        assert_eq!(from_hex(&to_hex(&b)).unwrap(), b);
        assert!(from_hex("abc").is_none());
        assert!(from_hex("zz").is_none());
    }

    #[test]
    fn sealed_value_opens_again_and_is_not_plain() {
        let s = seal("minha-senha-123").unwrap();
        assert_eq!(open_value(&s), Some(("minha-senha-123".into(), false)));
        if cfg!(windows) {
            assert!(s.value.is_none());
            let json = serde_json::to_string(&s).unwrap();
            assert!(!json.contains("minha-senha-123"));
        }
    }

    #[test]
    fn old_plain_items_still_open() {
        let s = Stored { value: Some("antigo".into()), ..Default::default() };
        assert_eq!(open_value(&s), Some(("antigo".into(), cfg!(windows))));
    }

    #[cfg(windows)]
    #[test]
    fn item_sealed_as_claudios_opens_and_asks_to_reseal() {
        let enc = dpapi::protect_with(b"segredo-antigo", dpapi::LEGACY_ENTROPY).unwrap();
        let s = Stored { protected: Some(to_hex(&enc)), ..Default::default() };
        assert_eq!(open_value(&s), Some(("segredo-antigo".into(), true)));
    }
}
