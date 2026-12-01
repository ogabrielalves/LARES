//! Saída das tarefas em segundo plano do Claude Code (Bash com `run_in_background`, Monitor).
//!
//! O Claude Code grava a saída de cada uma em
//! `<temp>/claude-<usuário>/<pasta do projeto>/<sessão>/tasks/<tarefa>.output`.
//! A tela só manda os ids (sessão e tarefa); o caminho é montado aqui, nunca vem de fora.

use std::io::{Read, Seek, SeekFrom};
use std::path::PathBuf;

use crate::error::{AppError, AppResult};

/// Quanto do fim do arquivo a tela recebe (o bastante para umas centenas de linhas).
const TAIL_BYTES: u64 = 24 * 1024;

fn valid_id(s: &str) -> bool {
    !s.is_empty() && s.len() <= 80 && s.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
}

fn find(session: &str, task: &str) -> Option<PathBuf> {
    let name = format!("{task}.output");
    let tmp = std::env::temp_dir();
    for root in std::fs::read_dir(&tmp).ok()?.flatten() {
        if !root.file_name().to_string_lossy().starts_with("claude") {
            continue;
        }
        let Ok(projects) = std::fs::read_dir(root.path()) else { continue };
        for p in projects.flatten() {
            let f = p.path().join(session).join("tasks").join(&name);
            if f.is_file() {
                return Some(f);
            }
        }
    }
    None
}

/// Fim da saída da tarefa, sem os valores do Cofre. Vazio se o arquivo ainda não existe.
pub fn output(session: &str, task: &str) -> AppResult<String> {
    if !valid_id(session) || !valid_id(task) {
        return Err(AppError::Computer("Tarefa inválida".into()));
    }
    let Some(path) = find(session, task) else { return Ok(String::new()) };
    let mut f = std::fs::File::open(&path).map_err(|e| AppError::Computer(e.to_string()))?;
    let len = f.metadata().map(|m| m.len()).unwrap_or(0);
    let cut = len > TAIL_BYTES;
    if cut {
        let _ = f.seek(SeekFrom::Start(len - TAIL_BYTES));
    }
    let mut buf = Vec::new();
    let _ = f.take(TAIL_BYTES).read_to_end(&mut buf);
    let text = String::from_utf8_lossy(&buf);
    // Cortado no meio: a primeira linha veio pela metade.
    let text = if cut { text.split_once('\n').map(|(_, r)| r).unwrap_or("") } else { &text };
    let mut filter = crate::infra::shell_filter::Filter::new(crate::infra::vault::secret_values(), true);
    let mut out = String::new();
    for l in text.lines() {
        filter.line(l, &mut out);
    }
    filter.finish(&mut out);
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_paths_in_ids() {
        assert!(output("../x", "b1").is_err());
        assert!(output("abc", "a/b").is_err());
        assert!(valid_id("a667c450-638b-460f-ab84-968eff669a38"));
    }
}
