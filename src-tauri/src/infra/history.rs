//! Agentes e conversas guardados no disco, um arquivo por agente em `<dados>/agents/<id>.json`.
//! O conteúdo é montado pela interface; aqui só se grava, lê e apaga.

use std::io;
use std::path::{Path, PathBuf};

use serde_json::Value;

fn dir() -> PathBuf {
    crate::config::data_dir().join("agents")
}

/// O id vira nome de arquivo: só letras, números e hífen.
fn file_of(dir: &Path, id: &str) -> io::Result<PathBuf> {
    if id.is_empty() || id.len() > 64 || !id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-') {
        return Err(io::Error::new(io::ErrorKind::InvalidInput, "id de agente inválido"));
    }
    Ok(dir.join(format!("{id}.json")))
}

fn save_in(dir: &Path, id: &str, data: &Value) -> io::Result<()> {
    let path = file_of(dir, id)?;
    std::fs::create_dir_all(dir)?;
    // Grava ao lado e troca de nome: se o app cair no meio, a versão anterior continua inteira.
    let tmp = path.with_extension("json.tmp");
    std::fs::write(&tmp, data.to_string())?;
    std::fs::rename(tmp, path)
}

/// Arquivo ilegível é ignorado (e fica no disco).
fn load_in(dir: &Path) -> Vec<Value> {
    let Ok(entries) = std::fs::read_dir(dir) else {
        return vec![];
    };
    entries
        .flatten()
        .map(|e| e.path())
        .filter(|p| p.extension().is_some_and(|x| x == "json"))
        .filter_map(|p| {
            let value = std::fs::read_to_string(&p).ok().and_then(|s| serde_json::from_str(&s).ok());
            if value.is_none() {
                tracing::warn!("conversa ilegível: {}", p.display());
            }
            value
        })
        .collect()
}

fn delete_in(dir: &Path, id: &str) -> io::Result<()> {
    let path = file_of(dir, id)?;
    let _ = std::fs::remove_file(path.with_extension("json.tmp"));
    match std::fs::remove_file(path) {
        Err(e) if e.kind() != io::ErrorKind::NotFound => Err(e),
        _ => Ok(()),
    }
}

pub fn save(id: &str, data: &Value) -> io::Result<()> {
    save_in(&dir(), id, data)
}

pub fn load_all() -> Vec<Value> {
    load_in(&dir())
}

pub fn delete(id: &str) -> io::Result<()> {
    delete_in(&dir(), id)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn saves_overwrites_loads_and_deletes() {
        let dir = std::env::temp_dir().join(format!("claudios-history-{}", uuid::Uuid::new_v4()));
        assert!(load_in(&dir).is_empty());
        save_in(&dir, "a-1", &json!({ "n": 1 })).unwrap();
        save_in(&dir, "a-1", &json!({ "n": 2 })).unwrap();
        std::fs::write(dir.join("quebrado.json"), "{").unwrap();
        assert_eq!(load_in(&dir), vec![json!({ "n": 2 })]);
        delete_in(&dir, "a-1").unwrap();
        delete_in(&dir, "a-1").unwrap();
        assert!(load_in(&dir).is_empty());
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn rejects_ids_that_escape_the_folder() {
        let dir = std::env::temp_dir();
        for id in ["", "..", "../x", "a/b", "a\\b", "c:x"] {
            assert!(file_of(&dir, id).is_err(), "{id}");
        }
    }
}
