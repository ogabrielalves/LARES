//! Memória de cada agente: o que ele guarda entre conversas, em `<dados>/memory/<id>.json`.
//!
//! Para gastar pouco token, a lista não vai em toda mensagem: vai **uma vez por conversa**
//! (junto com a primeira mensagem) e de novo só quando muda por fora (o usuário editou ou apagou).
//! Para isso o arquivo guarda `rev` (sobe a cada mudança) e `delivered` (a `rev` que a conversa
//! atual já conhece). Quando o próprio agente guarda uma memória, ele já sabe dela: se a conversa
//! estava em dia, continua em dia, sem reenviar nada.
//!
//! Quem grava: o app (a tela) e o servidor MCP `claudios` (o agente), cada um lendo e trocando o
//! arquivo inteiro de uma vez.

use std::io;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

/// Limites para a lista continuar barata: poucas memórias, cada uma curta.
pub const MAX_ITEMS: usize = 40;
pub const MAX_CHARS: usize = 400;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum By {
    Agent,
    User,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Memory {
    /// Número curto e estável: é como o agente se refere a ela (`replaces`).
    pub id: u32,
    pub text: String,
    pub by: By,
    /// Quando foi criada ou editada (ms desde 1970).
    pub at: u64,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Store {
    #[serde(default = "yes")]
    enabled: bool,
    #[serde(default)]
    next: u32,
    #[serde(default)]
    rev: u64,
    /// `rev` que a conversa atual já recebeu (`None`: nada entregue nesta conversa).
    #[serde(default)]
    delivered: Option<u64>,
    #[serde(default)]
    items: Vec<Memory>,
}

fn yes() -> bool {
    true
}

impl Default for Store {
    fn default() -> Self {
        Self { enabled: true, next: 0, rev: 0, delivered: None, items: vec![] }
    }
}

/// Como a tela vê a memória de um agente.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MemoryView {
    pub enabled: bool,
    pub items: Vec<Memory>,
}

fn dir() -> PathBuf {
    crate::config::data_dir().join("memory")
}

fn now() -> u64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0)
}

/// O id vira nome de arquivo: só letras, números e hífen (o mesmo do histórico).
fn file_of(dir: &Path, id: &str) -> io::Result<PathBuf> {
    if id.is_empty() || id.len() > 64 || !id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-') {
        return Err(io::Error::new(io::ErrorKind::InvalidInput, "id de agente inválido"));
    }
    Ok(dir.join(format!("{id}.json")))
}

fn load_in(dir: &Path, id: &str) -> io::Result<Store> {
    let path = file_of(dir, id)?;
    Ok(std::fs::read_to_string(path).ok().and_then(|s| serde_json::from_str(&s).ok()).unwrap_or_default())
}

fn save_in(dir: &Path, id: &str, store: &Store) -> io::Result<()> {
    let path = file_of(dir, id)?;
    std::fs::create_dir_all(dir)?;
    let tmp = path.with_extension("json.tmp");
    std::fs::write(&tmp, serde_json::to_string(store).unwrap_or_default())?;
    std::fs::rename(tmp, path)
}

/// Lê, muda e grava. `f` devolve se houve mudança (só então sobe a `rev`).
fn update_in<T>(dir: &Path, id: &str, f: impl FnOnce(&mut Store) -> Result<(bool, T), String>) -> Result<T, String> {
    let mut store = load_in(dir, id).map_err(|e| e.to_string())?;
    let (changed, out) = f(&mut store)?;
    if changed {
        store.rev += 1;
        save_in(dir, id, &store).map_err(|e| e.to_string())?;
    }
    Ok(out)
}

/// Texto limpo: uma linha só, sem espaços sobrando, no limite de tamanho.
fn clean(text: &str) -> Result<String, String> {
    let t = text.split_whitespace().collect::<Vec<_>>().join(" ");
    if t.is_empty() {
        return Err("A memória está vazia.".into());
    }
    if t.chars().count() > MAX_CHARS {
        return Err(format!("Memória longa demais: no máximo {MAX_CHARS} caracteres. Resuma em uma frase."));
    }
    Ok(t)
}

fn push(store: &mut Store, text: String, by: By) -> Result<u32, String> {
    if store.items.len() >= MAX_ITEMS {
        return Err(format!("A memória está cheia ({MAX_ITEMS} itens). Substitua uma que ficou velha (replaces) ou peça ao usuário para apagar algumas."));
    }
    store.next = store.next.max(store.items.iter().map(|m| m.id).max().unwrap_or(0)) + 1;
    let id = store.next;
    store.items.push(Memory { id, text, by, at: now() });
    Ok(id)
}

// ---------- Tela ----------

fn view_in(dir: &Path, id: &str) -> io::Result<MemoryView> {
    let s = load_in(dir, id)?;
    Ok(MemoryView { enabled: s.enabled, items: s.items })
}

pub fn view(id: &str) -> io::Result<MemoryView> {
    view_in(&dir(), id)
}

pub fn user_add(id: &str, text: &str) -> Result<u32, String> {
    let text = clean(text)?;
    update_in(&dir(), id, |s| push(s, text, By::User).map(|n| (true, n)))
}

pub fn user_edit(id: &str, mem: u32, text: &str) -> Result<(), String> {
    let text = clean(text)?;
    update_in(&dir(), id, |s| {
        let m = s.items.iter_mut().find(|m| m.id == mem).ok_or("Memória não encontrada.")?;
        if m.text == text {
            return Ok((false, ()));
        }
        m.text = text;
        m.at = now();
        Ok((true, ()))
    })
}

pub fn user_delete(id: &str, mem: u32) -> Result<(), String> {
    update_in(&dir(), id, |s| {
        let before = s.items.len();
        s.items.retain(|m| m.id != mem);
        Ok((s.items.len() != before, ()))
    })
}

pub fn user_clear(id: &str) -> Result<(), String> {
    update_in(&dir(), id, |s| {
        let had = !s.items.is_empty();
        s.items.clear();
        Ok((had, ()))
    })
}

pub fn set_enabled(id: &str, enabled: bool) -> Result<(), String> {
    update_in(&dir(), id, |s| {
        let changed = s.enabled != enabled;
        s.enabled = enabled;
        Ok((changed, ()))
    })
}

/// Ao apagar o agente.
pub fn delete(id: &str) -> io::Result<()> {
    let path = file_of(&dir(), id)?;
    let _ = std::fs::remove_file(path.with_extension("json.tmp"));
    match std::fs::remove_file(path) {
        Err(e) if e.kind() != io::ErrorKind::NotFound => Err(e),
        _ => Ok(()),
    }
}

// ---------- Agente (servidor MCP) ----------

#[derive(Debug, PartialEq, Eq)]
pub enum AgentSave {
    Created(u32),
    Replaced(u32),
    Disabled,
}

fn agent_save_in(dir: &Path, id: &str, text: &str, replaces: Option<u32>) -> Result<AgentSave, String> {
    let text = clean(text)?;
    update_in(dir, id, |s| {
        if !s.enabled {
            return Ok((false, AgentSave::Disabled));
        }
        // Em dia: recebeu a `rev` atual, ou não recebeu nada e não havia nada a receber.
        let in_sync = s.delivered == Some(s.rev) || (s.delivered.is_none() && s.items.is_empty());
        let out = match replaces.and_then(|n| s.items.iter_mut().find(|m| m.id == n)) {
            Some(m) => {
                m.text = text;
                m.by = By::Agent;
                m.at = now();
                AgentSave::Replaced(m.id)
            }
            None => AgentSave::Created(push(s, text, By::Agent)?),
        };
        // O agente já sabe do que acabou de guardar: a conversa continua em dia (sem reenviar a lista).
        if in_sync {
            s.delivered = Some(s.rev + 1);
        }
        Ok((true, out))
    })
}

pub fn agent_save(id: &str, text: &str, replaces: Option<u32>) -> Result<AgentSave, String> {
    agent_save_in(&dir(), id, text, replaces)
}

// ---------- Entrega ao modelo ----------

/// O que falta a conversa atual saber. `None`: ela já está em dia (nada a enviar).
#[derive(Debug)]
pub struct Pending {
    pub rev: u64,
    pub enabled: bool,
    pub items: Vec<(u32, String)>,
    /// A conversa já tinha recebido uma lista antes (então uma lista vazia precisa ser avisada).
    pub had_before: bool,
}

fn pending_in(dir: &Path, id: &str) -> Option<Pending> {
    let s = load_in(dir, id).ok()?;
    if s.delivered == Some(s.rev) {
        return None;
    }
    Some(Pending {
        rev: s.rev,
        enabled: s.enabled,
        items: s.items.into_iter().map(|m| (m.id, m.text)).collect(),
        had_before: s.delivered.is_some(),
    })
}

pub fn pending(id: &str) -> Option<Pending> {
    pending_in(&dir(), id)
}

/// A lista da `rev` foi entregue (se nada mudou enquanto isso).
fn mark_delivered_in(dir: &Path, id: &str, rev: u64) {
    if let Ok(mut s) = load_in(dir, id) {
        if s.rev == rev && s.delivered != Some(rev) {
            s.delivered = Some(rev);
            let _ = save_in(dir, id, &s);
        }
    }
}

pub fn mark_delivered(id: &str, rev: u64) {
    mark_delivered_in(&dir(), id, rev)
}

/// Conversa nova (ou zerada): ela não conhece nenhuma memória ainda.
fn reset_delivery_in(dir: &Path, id: &str) {
    if let Ok(mut s) = load_in(dir, id) {
        if s.delivered.is_some() {
            s.delivered = None;
            let _ = save_in(dir, id, &s);
        }
    }
}

pub fn reset_delivery(id: &str) {
    reset_delivery_in(&dir(), id)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tmp() -> PathBuf {
        std::env::temp_dir().join(format!("claudios-memory-{}", uuid::Uuid::new_v4()))
    }

    #[test]
    fn delivers_once_and_only_again_after_outside_changes() {
        let d = tmp();
        // nada guardado: nada a enviar
        assert!(pending_in(&d, "a").unwrap().items.is_empty());
        update_in(&d, "a", |s| push(s, "Prefere respostas curtas.".into(), By::User).map(|n| (true, n))).unwrap();
        let p = pending_in(&d, "a").unwrap();
        assert_eq!(p.items, vec![(1, "Prefere respostas curtas.".to_string())]);
        assert!(!p.had_before);
        mark_delivered_in(&d, "a", p.rev);
        assert!(pending_in(&d, "a").is_none());

        // o agente guarda: continua em dia
        assert_eq!(agent_save_in(&d, "a", "Usa pnpm.", None).unwrap(), AgentSave::Created(2));
        assert!(pending_in(&d, "a").is_none());
        assert_eq!(agent_save_in(&d, "a", "Usa pnpm 9.", Some(2)).unwrap(), AgentSave::Replaced(2));
        assert!(pending_in(&d, "a").is_none());

        // o usuário apaga tudo: a conversa precisa saber que a lista ficou vazia
        update_in(&d, "a", |s| {
            s.items.clear();
            Ok((true, ()))
        })
        .unwrap();
        let p = pending_in(&d, "a").unwrap();
        assert!(p.items.is_empty() && p.had_before);

        // conversa nova: começa sem saber de nada
        reset_delivery_in(&d, "a");
        assert!(!pending_in(&d, "a").unwrap().had_before);
        std::fs::remove_dir_all(d).unwrap();
    }

    #[test]
    fn respects_switch_and_limits() {
        let d = tmp();
        update_in(&d, "b", |s| {
            s.enabled = false;
            Ok((true, ()))
        })
        .unwrap();
        assert_eq!(agent_save_in(&d, "b", "x", None).unwrap(), AgentSave::Disabled);
        assert!(clean("   ").is_err());
        assert!(clean(&"a".repeat(MAX_CHARS + 1)).is_err());
        assert_eq!(clean(" uma\n  linha ").unwrap(), "uma linha");
        assert!(file_of(&d, "../x").is_err());
        let _ = std::fs::remove_dir_all(d);
    }
}
