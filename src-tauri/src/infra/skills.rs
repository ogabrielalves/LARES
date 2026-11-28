//! Habilidades (skills do Claude Code): pastas com um `SKILL.md` que ensinam o passo a passo de
//! um tipo de tarefa. O Claude Code acha e carrega sozinho; aqui o app só lista, mostra, cria e apaga.
//!
//! De onde vêm (a mesma ordem de prioridade quando dois nomes batem):
//! - **Pessoais**: `~/.claude/skills/<nome>/SKILL.md`, valem para todo projeto.
//! - **Locais**: `<projeto>/.claude/skills/<nome>/SKILL.md`, só daquele projeto.
//! - **Da conta**: `~/.claude/skills/synced/<lote>/<nome>/`, sincronizadas pelo Claude; só leitura.
//!
//! Economia de token: o modelo só vê nome e descrição de cada habilidade; o resto do `SKILL.md`
//! entra quando ele usa. Desligar uma habilidade num agente (`skillOverrides: "off"`) tira até isso.

use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

const FILE: &str = "SKILL.md";
const SYNCED: &str = "synced";
const MAX_BODY: usize = 40_000;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Source {
    User,
    Project,
    Account,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SkillView {
    pub name: String,
    pub description: String,
    pub source: Source,
    /// Pasta da habilidade (para abrir e apagar).
    pub dir: String,
    pub deletable: bool,
}

fn claude_dir() -> Option<PathBuf> {
    std::env::var_os("CLAUDE_CONFIG_DIR").map(PathBuf::from).or_else(|| {
        let home = std::env::var_os("USERPROFILE").or_else(|| std::env::var_os("HOME"))?;
        Some(PathBuf::from(home).join(".claude"))
    })
}

fn user_root() -> Option<PathBuf> {
    claude_dir().map(|d| d.join("skills"))
}

fn project_root(project: &str) -> Option<PathBuf> {
    let p = project.trim();
    (!p.is_empty()).then(|| Path::new(p).join(".claude").join("skills"))
}

/// Valor de uma linha `chave: valor` do cabeçalho YAML (aspas e blocos `>`/`|` simples).
fn yaml_value(lines: &[&str], i: usize, raw: &str) -> String {
    let v = raw.trim();
    if v.starts_with('>') || v.starts_with('|') {
        let block: Vec<&str> = lines[i + 1..].iter().take_while(|l| l.starts_with(' ') || l.starts_with('\t') || l.is_empty()).map(|l| l.trim()).collect();
        return block.join(" ").trim().to_string();
    }
    if v.len() >= 2 && v.starts_with('"') && v.ends_with('"') {
        return serde_json::from_str::<String>(v).unwrap_or_else(|_| v[1..v.len() - 1].to_string());
    }
    if v.len() >= 2 && v.starts_with('\'') && v.ends_with('\'') {
        return v[1..v.len() - 1].replace("''", "'");
    }
    v.to_string()
}

/// (nome, descrição, corpo) de um `SKILL.md`.
fn parse(text: &str) -> (Option<String>, String, String) {
    let text = text.trim_start_matches('\u{feff}');
    let Some(rest) = text.strip_prefix("---") else {
        return (None, String::new(), text.to_string());
    };
    let Some(end) = rest.find("\n---") else {
        return (None, String::new(), text.to_string());
    };
    let head: Vec<&str> = rest[..end].lines().collect();
    let body = rest[end + 4..].trim_start_matches(|c| c != '\n').trim_start().to_string();
    let (mut name, mut desc) = (None, String::new());
    for (i, l) in head.iter().enumerate() {
        if let Some(v) = l.strip_prefix("name:") {
            name = Some(yaml_value(&head, i, v)).filter(|s| !s.is_empty());
        } else if let Some(v) = l.strip_prefix("description:") {
            desc = yaml_value(&head, i, v);
        }
    }
    (name, desc, body)
}

/// Habilidades de uma pasta: cada subpasta com `SKILL.md`.
fn scan(root: &Path, source: Source, out: &mut Vec<SkillView>) {
    let Ok(entries) = std::fs::read_dir(root) else { return };
    let mut dirs: Vec<PathBuf> = entries.flatten().map(|e| e.path()).filter(|p| p.join(FILE).is_file()).collect();
    dirs.sort();
    for dir in dirs {
        let Ok(text) = std::fs::read_to_string(dir.join(FILE)) else { continue };
        let (name, description, _) = parse(&text);
        let name = name.unwrap_or_else(|| dir.file_name().unwrap_or_default().to_string_lossy().into_owned());
        if out.iter().any(|s| s.name == name) {
            continue;
        }
        out.push(SkillView { name, description, source, dir: dir.to_string_lossy().into_owned(), deletable: source != Source::Account });
    }
}

/// Lotes sincronizados da conta, do mais novo para o mais antigo.
fn synced_batches(user: &Path) -> Vec<PathBuf> {
    let Ok(entries) = std::fs::read_dir(user.join(SYNCED)) else { return vec![] };
    let mut v: Vec<(std::time::SystemTime, PathBuf)> = entries
        .flatten()
        .filter(|e| e.path().is_dir() && !e.file_name().to_string_lossy().starts_with('.'))
        .map(|e| (e.metadata().and_then(|m| m.modified()).unwrap_or(std::time::UNIX_EPOCH), e.path()))
        .collect();
    v.sort_by(|a, b| b.0.cmp(&a.0));
    v.into_iter().map(|(_, p)| p).collect()
}

pub fn list(project: &str) -> Vec<SkillView> {
    let mut out = Vec::new();
    let user = user_root();
    if let Some(u) = &user {
        scan(u, Source::User, &mut out);
    }
    if let Some(p) = project_root(project) {
        scan(&p, Source::Project, &mut out);
    }
    if let Some(u) = &user {
        for b in synced_batches(u) {
            scan(&b, Source::Account, &mut out);
        }
    }
    out
}

/// A pasta é mesmo de uma habilidade que o app conhece? (nada de ler ou apagar fora delas)
fn known_dir(dir: &str, project: &str) -> Option<(PathBuf, Source)> {
    let dir = std::fs::canonicalize(dir).ok()?;
    if !dir.join(FILE).is_file() {
        return None;
    }
    let parent = dir.parent()?;
    let same = |root: Option<PathBuf>| root.and_then(|r| std::fs::canonicalize(r).ok()).is_some_and(|r| r == parent);
    if same(user_root()) {
        return Some((dir, Source::User));
    }
    if same(project_root(project)) {
        return Some((dir, Source::Project));
    }
    let user = user_root()?;
    if synced_batches(&user).into_iter().any(|b| same(Some(b))) {
        return Some((dir, Source::Account));
    }
    None
}

/// O passo a passo (o `SKILL.md` sem o cabeçalho).
pub fn body(dir: &str, project: &str) -> Result<String, String> {
    let (dir, _) = known_dir(dir, project).ok_or("Habilidade não encontrada.")?;
    let text = std::fs::read_to_string(dir.join(FILE)).map_err(|e| e.to_string())?;
    let (_, _, body) = parse(&text);
    Ok(body.chars().take(MAX_BODY).collect())
}

/// Nome de pasta e de comando: minúsculas, sem acento, palavras separadas por hífen.
pub fn slug(name: &str) -> String {
    let mut s = String::new();
    for c in name.trim().to_lowercase().chars() {
        let c = match c {
            'á' | 'à' | 'â' | 'ã' | 'ä' => 'a',
            'é' | 'è' | 'ê' | 'ë' => 'e',
            'í' | 'ì' | 'î' | 'ï' => 'i',
            'ó' | 'ò' | 'ô' | 'õ' | 'ö' => 'o',
            'ú' | 'ù' | 'û' | 'ü' => 'u',
            'ç' => 'c',
            'ñ' => 'n',
            c => c,
        };
        if c.is_ascii_alphanumeric() {
            s.push(c);
        } else if !s.ends_with('-') && !s.is_empty() {
            s.push('-');
        }
    }
    s.trim_end_matches('-').chars().take(64).collect::<String>().trim_end_matches('-').to_string()
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewSkill {
    pub project_path: String,
    /// `user` (todos os projetos) ou `project` (só este).
    pub source: Source,
    pub name: String,
    pub description: String,
    pub body: String,
}

fn skill_text(name: &str, description: &str, body: &str) -> String {
    let desc = description.split_whitespace().collect::<Vec<_>>().join(" ");
    // Uma string JSON é uma string YAML entre aspas válida.
    let desc = serde_json::to_string(&desc).unwrap_or_else(|_| "\"\"".into());
    format!("---\nname: {name}\ndescription: {desc}\n---\n\n{}\n", body.trim())
}

/// Cria a habilidade e devolve o nome final (o que vira `/nome`).
pub fn create(s: &NewSkill) -> Result<String, String> {
    let name = slug(&s.name);
    if name.is_empty() {
        return Err("Dê um nome à habilidade.".into());
    }
    if s.description.trim().is_empty() {
        return Err("Diga quando o agente deve usar a habilidade.".into());
    }
    if s.body.trim().is_empty() {
        return Err("Escreva o passo a passo.".into());
    }
    let root = match s.source {
        Source::User => user_root(),
        Source::Project => project_root(&s.project_path),
        Source::Account => None,
    }
    .ok_or("Não dá para criar a habilidade aí.")?;
    let dir = root.join(&name);
    if dir.exists() {
        return Err(format!("Já existe uma habilidade chamada {name}."));
    }
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    std::fs::write(dir.join(FILE), skill_text(&name, &s.description, &s.body)).map_err(|e| e.to_string())?;
    Ok(name)
}

/// Apaga a pasta da habilidade (só pessoais e locais; as da conta voltariam na próxima sincronização).
pub fn delete(dir: &str, project: &str) -> Result<(), String> {
    let (dir, source) = known_dir(dir, project).ok_or("Habilidade não encontrada.")?;
    if source == Source::Account {
        return Err("As habilidades da conta não podem ser apagadas aqui.".into());
    }
    std::fs::remove_dir_all(dir).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_front_matter() {
        let (n, d, b) = parse("---\nname: git\ndescription: \"Faz \\\"commits\\\"\"\n---\n\n# Passos\n1. a\n");
        assert_eq!(n.as_deref(), Some("git"));
        assert_eq!(d, "Faz \"commits\"");
        assert_eq!(b, "# Passos\n1. a\n");
        let (_, d, _) = parse("---\nname: x\ndescription: >\n  linha um\n  linha dois\n---\ncorpo");
        assert_eq!(d, "linha um linha dois");
        let (n, d, b) = parse("sem cabeçalho");
        assert!(n.is_none() && d.is_empty() && b == "sem cabeçalho");
    }

    #[test]
    fn slugs_and_round_trip() {
        assert_eq!(slug("  Revisão de Código!  "), "revisao-de-codigo");
        assert_eq!(slug("---"), "");
        let t = skill_text("git", "Faz commits\n quando pedirem", "1. Confira");
        let (n, d, b) = parse(&t);
        assert_eq!((n.as_deref(), d.as_str(), b.trim()), (Some("git"), "Faz commits quando pedirem", "1. Confira"));
    }

    #[test]
    fn lists_project_skills_and_refuses_unknown_dirs() {
        let proj = std::env::temp_dir().join(format!("claudios-skills-{}", uuid::Uuid::new_v4()));
        let p = proj.to_string_lossy().into_owned();
        let name = create(&NewSkill { project_path: p.clone(), source: Source::Project, name: "Gerar Changelog".into(), description: "Monta o changelog.".into(), body: "1. Ache a tag".into() }).unwrap();
        assert_eq!(name, "gerar-changelog");
        assert!(create(&NewSkill { project_path: p.clone(), source: Source::Project, name: "gerar changelog".into(), description: "x".into(), body: "y".into() }).is_err());
        let found = list(&p).into_iter().find(|s| s.name == "gerar-changelog").unwrap();
        assert_eq!(found.source, Source::Project);
        assert!(body(&found.dir, &p).unwrap().contains("Ache a tag"));
        // fora das pastas de habilidades: recusa
        assert!(delete(&proj.to_string_lossy(), &p).is_err());
        delete(&found.dir, &p).unwrap();
        assert!(list(&p).iter().all(|s| s.name != "gerar-changelog"));
        std::fs::remove_dir_all(proj).unwrap();
    }
}
