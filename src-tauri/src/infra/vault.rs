//! Cofre: senhas, chaves e variáveis guardadas só neste computador (`vault.json` na pasta de dados).
//!
//! Itens marcados como secretos nunca voltam para a interface na listagem: o valor só sai
//! por `value()`, usado para copiar. Itens cujo nome é um nome de variável válido
//! (ex.: `DATABASE_URL`) viram variáveis de ambiente dos Claudes iniciados depois.

use serde::{Deserialize, Serialize};

use crate::error::{AppError, AppResult};

#[derive(Debug, Clone, Serialize, Deserialize)]
struct Item {
    id: u64,
    name: String,
    value: String,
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

fn err(msg: impl Into<String>) -> AppError {
    AppError::Computer(msg.into())
}

fn path() -> std::path::PathBuf {
    crate::config::data_dir().join("vault.json")
}

fn load() -> Vec<Item> {
    std::fs::read_to_string(path())
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

fn store(items: &[Item]) -> AppResult<()> {
    let p = path();
    if let Some(dir) = p.parent() {
        std::fs::create_dir_all(dir).map_err(|e| err(e.to_string()))?;
    }
    let json = serde_json::to_string_pretty(items).map_err(|e| err(e.to_string()))?;
    let tmp = p.with_extension("json.tmp");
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

pub fn list() -> Vec<ItemView> {
    load()
        .into_iter()
        .map(|it| ItemView {
            id: it.id,
            value: if it.secret { None } else { Some(it.value) },
            name: it.name,
            note: it.note,
            secret: it.secret,
        })
        .collect()
}

pub fn save(input: ItemInput) -> AppResult<u64> {
    let name = input.name.trim().to_string();
    let note = input.note.trim().to_string();
    if name.is_empty() {
        return Err(err("Informe um nome."));
    }
    if name.chars().count() > 120 || name.chars().any(char::is_control) {
        return Err(err("O nome tem caracteres inválidos."));
    }
    if input.value.len() > 16 * 1024 {
        return Err(err("O valor é grande demais."));
    }
    let mut items = load();
    if items.iter().any(|x| x.name == name && Some(x.id) != input.id) {
        return Err(err("Já existe um item com esse nome."));
    }
    match input.id {
        Some(id) => {
            let it = items.iter_mut().find(|x| x.id == id).ok_or_else(|| err("Item não encontrado."))?;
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
            let id = items.iter().map(|x| x.id).max().unwrap_or(0) + 1;
            items.push(Item { id, name, value: input.value, note, secret: input.secret });
            store(&items)?;
            Ok(id)
        }
    }
}

pub fn delete(id: u64) -> AppResult<()> {
    let mut items = load();
    items.retain(|x| x.id != id);
    store(&items)
}

/// O valor de um item (para copiar).
pub fn value(id: u64) -> AppResult<String> {
    load().into_iter().find(|x| x.id == id).map(|x| x.value).ok_or_else(|| err("Item não encontrado."))
}

/// Nome de variável de ambiente aceito: letra ou `_`, depois letras, dígitos ou `_`.
fn is_env_name(name: &str) -> bool {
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

#[cfg(test)]
mod tests {
    use super::is_env_name;

    #[test]
    fn env_names() {
        assert!(is_env_name("DATABASE_URL"));
        assert!(is_env_name("_x1"));
        assert!(!is_env_name("1ABC"));
        assert!(!is_env_name("senha do banco"));
        assert!(!is_env_name(""));
    }
}
