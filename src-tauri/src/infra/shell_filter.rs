//! Filtro do terminal dos agentes do Claude Code (e da DeepSeek, que roda nele).
//!
//! **Como entra:** o Claude Code aceita um prefixo para os comandos do Bash
//! (`CLAUDE_CODE_SHELL_PREFIX`, funciona também com `-p`). O LARES aponta esse prefixo para um
//! script (`shell-prefix.sh`, na pasta de dados) que roda o comando e passa a saída e os erros
//! por este executável (`lares --shell-filter`), linha por linha. Nada muda nas permissões: o
//! Claude Code pergunta sobre o comando original, antes de chegar aqui.
//!
//! **O que faz com cada linha:**
//! - esconde os valores dos itens secretos do Cofre (sempre, até com `LARES_RAW=1`);
//! - tira códigos de cor e barras de progresso que se reescrevem com `\r`;
//! - resume sequências de linhas iguais e de ruído conhecido (`Compiling x v1.0` do cargo,
//!   `test x ... ok`, `npm warn deprecated`…): fica a primeira e uma nota com quantas saíram.
//!
//! Para ver a saída inteira o agente põe `LARES_RAW=1` no comando (a nota avisa). Como é tudo
//! linha por linha, comandos longos e em segundo plano continuam mostrando a saída enquanto rodam.
//!
//! Cada execução soma os bytes antes e depois em `shell-filter.jsonl` (a tela de Uso lê).

use std::io::{BufRead, Write};
use std::path::PathBuf;

use serde::Serialize;

pub const FLAG: &str = "--shell-filter";
const RAW_FLAG: &str = "--raw";
/// Segredos curtos demais dariam falso positivo (esconderiam palavras comuns).
const MIN_SECRET: usize = 6;
/// A partir de quantas linhas iguais (ou de ruído) seguidas vale resumir.
const MIN_RUN: usize = 3;
const HINT: &str = "LARES_RAW=1 no comando mostra tudo";

/// Linhas de ruído: o que identifica a família. `None`: linha comum.
fn noise_kind(line: &str) -> Option<&'static str> {
    let t = line.trim_start();
    // cargo: "   Compiling serde v1.0.0", "  Downloaded tokio v1.2.3"
    const CARGO: [&str; 9] = ["Compiling ", "Checking ", "Downloaded ", "Downloading ", "Fresh ", "Documenting ", "Locking ", "Adding ", "Blocking "];
    if let Some(v) = CARGO.iter().find(|v| t.starts_with(**v)) {
        let rest = &t[v.len()..];
        if rest.split_whitespace().nth(1).is_some_and(|w| w.starts_with('v') && w[1..].starts_with(|c: char| c.is_ascii_digit())) {
            return Some("cargo");
        }
    }
    if t.starts_with("test ") && t.ends_with(" ... ok") {
        return Some("test ok");
    }
    if t.starts_with(['✓', '✔', '√']) {
        return Some("teste ok");
    }
    if t.starts_with("npm warn deprecated") || t.starts_with("npm WARN deprecated") {
        return Some("npm deprecated");
    }
    if t.starts_with("Requirement already satisfied: ") {
        return Some("pip");
    }
    None
}

/// Tira códigos de cor/cursor (ESC [ … letra, ESC ] … BEL/ESC \).
fn strip_ansi(s: &str) -> std::borrow::Cow<'_, str> {
    if !s.contains('\u{1b}') {
        return s.into();
    }
    let mut out = String::with_capacity(s.len());
    let mut it = s.chars().peekable();
    while let Some(c) = it.next() {
        if c != '\u{1b}' {
            out.push(c);
            continue;
        }
        match it.next() {
            Some('[') => {
                for c in it.by_ref() {
                    if ('@'..='~').contains(&c) {
                        break;
                    }
                }
            }
            Some(']') => {
                while let Some(c) = it.next() {
                    if c == '\u{7}' || (c == '\u{1b}' && it.next_if_eq(&'\\').is_some()) {
                        break;
                    }
                }
            }
            _ => {}
        }
    }
    out.into()
}

/// Barra de progresso que se reescreve: fica só o último estado da linha.
fn last_frame(s: &str) -> &str {
    match s.rsplit('\r').find(|p| !p.trim().is_empty()) {
        Some(p) => p,
        None => s.rsplit('\r').next().unwrap_or(s),
    }
}

pub struct Filter {
    secrets: Vec<(String, String)>,
    raw: bool,
    /// Linha que começou a sequência atual e a família dela ("=" quando são linhas iguais).
    run_line: String,
    run_kind: Option<&'static str>,
    /// Linhas da sequência depois da primeira (seguradas até saber se vale resumir).
    held: Vec<String>,
    hinted: bool,
    pub bytes_in: u64,
    pub bytes_out: u64,
    pub redacted: u64,
}

impl Filter {
    pub fn new(secrets: Vec<(String, String)>, raw: bool) -> Self {
        // Espaço sobrando no começo ou no fim (comum ao colar) não pode impedir de achar o valor.
        let mut secrets: Vec<_> = secrets
            .into_iter()
            .map(|(n, v)| (n, v.trim().to_string()))
            .filter(|(_, v)| v.chars().count() >= MIN_SECRET)
            .collect();
        // O mais longo primeiro: um segredo que contém outro some inteiro.
        secrets.sort_by_key(|s| std::cmp::Reverse(s.1.len()));
        Filter { secrets, raw, run_line: String::new(), run_kind: None, held: Vec::new(), hinted: false, bytes_in: 0, bytes_out: 0, redacted: 0 }
    }

    fn redact(&mut self, line: &str) -> String {
        let mut s = line.to_string();
        for (name, value) in &self.secrets {
            let n = s.matches(value.as_str()).count();
            if n > 0 {
                s = s.replace(value.as_str(), &format!("[segredo do Cofre: {name}]"));
                self.redacted += n as u64;
            }
        }
        s
    }

    fn emit(&mut self, out: &mut String, line: &str) {
        out.push_str(line);
        out.push('\n');
    }

    fn note(&self, n: usize) -> String {
        let what = match self.run_kind {
            None => "iguais a esta".to_string(),
            Some(k) => format!("parecidas ({k})"),
        };
        let hint = if self.hinted { String::new() } else { format!("; {HINT}") };
        format!("  … (+{n} linhas {what} omitidas{hint})")
    }

    /// Fecha a sequência em andamento: resume se for longa e se a nota sair menor que as linhas;
    /// senão solta as linhas seguradas.
    fn close_run(&mut self, out: &mut String) {
        let held = std::mem::take(&mut self.held);
        let note = self.note(held.len());
        let held_len: usize = held.iter().map(|l| l.len() + 1).sum();
        if held.len() + 1 >= MIN_RUN && note.len() + 1 < held_len {
            self.hinted = true;
            self.emit(out, &note);
        } else {
            for l in held {
                self.emit(out, &l);
            }
        }
        self.run_line.clear();
        self.run_kind = None;
    }

    /// Uma linha da saída (sem o `\n`). O que deve sair vai para `out`.
    pub fn line(&mut self, raw_line: &str, out: &mut String) {
        self.bytes_in += raw_line.len() as u64 + 1;
        let before = out.len();
        let line = self.redact(raw_line);
        if self.raw {
            self.emit(out, &line);
        } else {
            // Linhas em branco e espaços no fim ficam como vieram: num `cat` de código eles são o arquivo.
            let line = strip_ansi(last_frame(line.trim_end_matches('\r'))).to_string();
            if line.trim().is_empty() {
                self.close_run(out);
                self.emit(out, &line);
            } else {
                let kind = noise_kind(&line);
                let same = !self.run_line.is_empty() && match (self.run_kind, kind) {
                    (None, None) => line == self.run_line,
                    (Some(a), Some(b)) => a == b,
                    _ => false,
                };
                if same {
                    self.held.push(line);
                } else {
                    self.close_run(out);
                    self.emit(out, &line);
                    self.run_line = line;
                    self.run_kind = kind;
                }
            }
        }
        self.bytes_out += (out.len() - before) as u64;
    }

    /// Fim da saída: solta o que estava segurado.
    pub fn finish(&mut self, out: &mut String) {
        let before = out.len();
        self.close_run(out);
        self.bytes_out += (out.len() - before) as u64;
    }
}

// ---------- Processo do filtro ----------

fn stats_path() -> PathBuf {
    crate::config::data_dir().join("shell-filter.jsonl")
}

/// `lares --shell-filter [--raw]`: lê a saída do comando na entrada e escreve a versão filtrada.
pub fn run() {
    let raw = std::env::args().any(|a| a == RAW_FLAG);
    let mut f = Filter::new(crate::infra::vault::secret_values(), raw);
    let stdin = std::io::stdin();
    let mut input = stdin.lock();
    let stdout = std::io::stdout();
    let mut output = stdout.lock();
    let mut buf = Vec::new();
    let mut out = String::new();
    let mut ended_with_newline = true;
    loop {
        buf.clear();
        match input.read_until(b'\n', &mut buf) {
            Ok(0) | Err(_) => break,
            Ok(_) => {}
        }
        ended_with_newline = buf.last() == Some(&b'\n');
        let body = if ended_with_newline { &buf[..buf.len() - 1] } else { &buf[..] };
        match std::str::from_utf8(body) {
            Ok(s) => f.line(s, &mut out),
            // Texto em outra codificação: passa como veio (só tira os segredos, que são texto).
            Err(_) => {
                let s = String::from_utf8_lossy(body).into_owned();
                if f.secrets.iter().any(|(_, v)| s.contains(v.as_str())) {
                    f.line(&s, &mut out);
                } else {
                    f.finish(&mut out);
                    f.bytes_in += buf.len() as u64;
                    f.bytes_out += buf.len() as u64;
                    let _ = output.write_all(out.as_bytes()).and_then(|_| output.write_all(&buf));
                    out.clear();
                    let _ = output.flush();
                    continue;
                }
            }
        }
        if !out.is_empty() {
            let _ = output.write_all(out.as_bytes());
            let _ = output.flush();
            out.clear();
        }
    }
    f.finish(&mut out);
    // A última linha não tinha quebra: não inventa uma.
    if !ended_with_newline && out.ends_with('\n') {
        out.pop();
        f.bytes_in = f.bytes_in.saturating_sub(1);
    }
    let _ = output.write_all(out.as_bytes());
    let _ = output.flush();
    record(&f);
}

/// Soma desta execução no registro (uma linha JSON; o arquivo é cortado quando cresce demais).
fn record(f: &Filter) {
    if f.bytes_in == 0 && f.redacted == 0 {
        return;
    }
    let t = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0);
    let line = format!("{{\"t\":{t},\"i\":{},\"o\":{},\"r\":{}}}\n", f.bytes_in, f.bytes_out, f.redacted);
    let path = stats_path();
    if std::fs::metadata(&path).is_ok_and(|m| m.len() > 4 * 1024 * 1024) {
        // Guarda só a metade mais nova.
        if let Ok(s) = std::fs::read_to_string(&path) {
            let keep = s.lines().skip(s.lines().count() / 2).collect::<Vec<_>>().join("\n");
            let _ = std::fs::write(&path, keep + "\n");
        }
    }
    if let Ok(mut file) = std::fs::OpenOptions::new().create(true).append(true).open(&path) {
        let _ = file.write_all(line.as_bytes());
    }
}

#[derive(Debug, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Savings {
    pub commands: u64,
    pub bytes_in: u64,
    pub bytes_out: u64,
    pub redacted: u64,
}

/// Soma do registro desde `since_ms` (cada comando grava duas linhas: saída e erros).
pub fn savings(since_ms: u64) -> Savings {
    let mut s = Savings::default();
    let Ok(text) = std::fs::read_to_string(stats_path()) else { return s };
    let mut lines = 0;
    for l in text.lines() {
        let Ok(v) = serde_json::from_str::<serde_json::Value>(l) else { continue };
        if v["t"].as_u64().unwrap_or(0) < since_ms {
            continue;
        }
        lines += 1;
        s.bytes_in += v["i"].as_u64().unwrap_or(0);
        s.bytes_out += v["o"].as_u64().unwrap_or(0);
        s.redacted += v["r"].as_u64().unwrap_or(0);
    }
    s.commands = lines;
    s
}

// ---------- Script do prefixo ----------

pub fn prefix_script() -> Option<String> {
    let exe = std::env::current_exe().ok()?;
    let exe = exe.to_string_lossy().replace('\\', "/").replace('\'', "'\\''");
    let script = format!(
        r#"#!/usr/bin/env {BASH_BIN}
# Gerado pelo LARES: roda o comando do agente e passa a saída pelo filtro do terminal
# (esconde os segredos do Cofre e resume ruído repetido). LARES_RAW=1 no comando: saída inteira.
F='{exe}'
sh="${{BASH:-bash}}"
[ -f "$F" ] || exec "$sh" -c "$1"
case "$1" in *" {VAULT}"*|*" {COMPUTER}"*) exec "$sh" -c "$1" ;; esac
if [ -z "$CLAUDE_CODE_CHILD_SESSION" ]; then
  case "$1" in *"pwd -P >|"*) ;; *) exec "$sh" -c "$1" ;; esac
fi
mode=
case "$1" in *LARES_RAW=1*) mode=--raw ;; esac
"$sh" -c "$1" 2> >("$F" {FLAG} $mode >&2) | "$F" {FLAG} $mode
code=${{PIPESTATUS[0]}}
wait $! 2>/dev/null
exit $code
"#,
        VAULT = crate::vault_mcp::FLAG,
        COMPUTER = crate::computer::MCP_FLAG,
        BASH_BIN = shebang_bash()?,
    );
    let path = crate::config::data_dir().join("shell-prefix.sh");
    if std::fs::read_to_string(&path).ok().as_deref() != Some(script.as_str()) {
        std::fs::create_dir_all(path.parent()?).ok()?;
        std::fs::write(&path, &script).ok()?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o755)).ok()?;
        }
    }
    let value = prefix_value(&path);
    if value.contains(char::is_whitespace) {
        crate::logfile::error("app", format!("filtro do terminal desligado: o caminho {value} tem espaço"));
        return None;
    }
    Some(value)
}

#[cfg(not(windows))]
fn shebang_bash() -> Option<String> {
    Some("bash".into())
}

#[cfg(windows)]
fn shebang_bash() -> Option<String> {
    let Some(bash) = git_bash() else {
        crate::logfile::error("app", "filtro do terminal desligado: Git Bash não encontrado");
        return None;
    };
    let value = prefix_value(&bash);
    if value.contains(char::is_whitespace) {
        crate::logfile::error("app", format!("filtro do terminal desligado: o caminho do Git Bash {value} tem espaço"));
        return None;
    }
    crate::logfile::write("app", format!("Git Bash do filtro: {value}"));
    Some(value)
}

#[cfg(windows)]
fn git_bash() -> Option<PathBuf> {
    let mut candidates: Vec<PathBuf> = Vec::new();
    if let Some(p) = std::env::var_os("CLAUDE_CODE_GIT_BASH_PATH") {
        candidates.push(PathBuf::from(p));
    }
    if let Some(path) = std::env::var_os("PATH") {
        for dir in std::env::split_paths(&path) {
            if dir.join("git.exe").is_file() {
                if let Some(root) = dir.parent() {
                    candidates.push(root.join("bin").join("bash.exe"));
                }
            }
        }
    }
    for var in ["ProgramFiles", "ProgramW6432", "ProgramFiles(x86)"] {
        if let Some(p) = std::env::var_os(var) {
            candidates.push(PathBuf::from(p).join("Git").join("bin").join("bash.exe"));
        }
    }
    if let Some(p) = std::env::var_os("LOCALAPPDATA") {
        candidates.push(PathBuf::from(p).join("Programs").join("Git").join("bin").join("bash.exe"));
    }
    candidates.into_iter().find(|p| p.is_file())
}

fn prefix_value(path: &std::path::Path) -> String {
    #[cfg(windows)]
    let path = &short_path(path).unwrap_or_else(|| path.to_path_buf());
    path.to_string_lossy().replace('\\', "/")
}

#[cfg(windows)]
fn short_path(path: &std::path::Path) -> Option<PathBuf> {
    use std::os::windows::ffi::{OsStrExt, OsStringExt};
    use windows::core::PCWSTR;
    use windows::Win32::Storage::FileSystem::GetShortPathNameW;
    if !path.to_string_lossy().contains(' ') {
        return None;
    }
    let wide: Vec<u16> = path.as_os_str().encode_wide().chain(std::iter::once(0)).collect();
    let mut buf = vec![0u16; 1024];
    let n = unsafe { GetShortPathNameW(PCWSTR(wide.as_ptr()), Some(&mut buf)) } as usize;
    (n > 0 && n < buf.len()).then(|| PathBuf::from(std::ffi::OsString::from_wide(&buf[..n])))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn run_lines(f: &mut Filter, text: &str) -> String {
        let mut out = String::new();
        for l in text.split('\n') {
            f.line(l, &mut out);
        }
        f.finish(&mut out);
        out
    }

    #[test]
    fn hides_secrets_even_raw() {
        let secrets = vec![("API_KEY".into(), "sk-abc123456".into()), ("PIN".into(), "1234".into())];
        let mut f = Filter::new(secrets.clone(), true);
        let out = run_lines(&mut f, "token=sk-abc123456 pin=1234");
        assert_eq!(out, "token=[segredo do Cofre: API_KEY] pin=1234\n");
        assert_eq!(f.redacted, 1);
        // Valor salvo com espaço sobrando (colado): acha do mesmo jeito.
        let mut f = Filter::new(vec![("TESTE".into(), " abc123xyz
".into())], false);
        assert_eq!(run_lines(&mut f, "abc123xyz"), "[segredo do Cofre: TESTE]
");
    }

    #[test]
    fn collapses_cargo_noise_and_repeats() {
        let mut f = Filter::new(vec![], false);
        let crates: String = (0..6).map(|i| format!("   Compiling crate-{i} v1.0.{i} (C:\\Users\\x\\.cargo\\registry)\n")).collect();
        let x = "warning: unused variable `x` in src/main.rs:10";
        let text = format!("{crates}    Finished dev\n{x}\n{x}\n{x}\n{x}\ny");
        let out = run_lines(&mut f, &text);
        assert_eq!(
            out,
            format!("   Compiling crate-0 v1.0.0 (C:\\Users\\x\\.cargo\\registry)\n  … (+5 linhas parecidas (cargo) omitidas; LARES_RAW=1 no comando mostra tudo)\n    Finished dev\n{x}\n  … (+3 linhas iguais a esta omitidas)\ny\n")
        );
        assert!(f.bytes_out < f.bytes_in);
        // Sequência curta: a nota sairia maior que as linhas, então elas ficam.
        let mut f = Filter::new(vec![], false);
        assert_eq!(run_lines(&mut f, "x\nx\nx\nx"), "x\nx\nx\nx\n");
    }

    #[test]
    fn keeps_short_runs_and_plain_text() {
        let mut f = Filter::new(vec![], false);
        let text = "a\na\nb\ntest x ... ok\ntest y ... ok\nfim";
        assert_eq!(run_lines(&mut f, text), "a\na\nb\ntest x ... ok\ntest y ... ok\nfim\n");
    }

    #[test]
    fn strips_colors_and_progress_keeps_blank_lines() {
        let mut f = Filter::new(vec![], false);
        let text = "\u{1b}[32mok\u{1b}[0m\n10%\r50%\r100%\n\n\n\nfim";
        assert_eq!(run_lines(&mut f, text), "ok\n100%\n\n\n\nfim\n");
    }

    /// Mede o filtro nas saídas reais de terminal (arquivo JSONL com `{cmd, out}` por linha):
    /// `LARES_REPLAY=caminho cargo test --lib replay -- --ignored --nocapture`.
    const CR: char = '\r';

    #[test]
    #[ignore]
    fn replay() {
        let path = std::env::var("LARES_REPLAY").expect("LARES_REPLAY");
        let text = std::fs::read_to_string(path).unwrap();
        let (mut n, mut changed, mut bin, mut bout) = (0u64, 0u64, 0u64, 0u64);
        let mut best: Vec<(u64, String)> = Vec::new();
        for l in text.lines() {
            let v: serde_json::Value = serde_json::from_str(l).unwrap();
            let out = v["out"].as_str().unwrap_or("");
            let mut f = Filter::new(vec![], false);
            let res = run_lines(&mut f, out);
            n += 1;
            bin += out.replace(CR, "").len() as u64;
            bout += res.trim_end_matches('\n').len().min(out.len()) as u64;
            if res.trim_end() != out.replace(CR, "").trim_end() {
                changed += 1;
                best.push((out.len().saturating_sub(res.len()) as u64, v["cmd"].as_str().unwrap_or("").chars().take(90).collect()));
            }
        }
        best.sort_by(|a, b| b.0.cmp(&a.0));
        println!("{n} saídas · {changed} mudaram · antes ~{} tokens · depois ~{} tokens · poupou {:.1}%", bin / 4, bout / 4, 100.0 * (bin - bout) as f64 / bin as f64);
        if let Ok(n) = std::env::var("LARES_REPLAY_SHOW") {
            // Mostra uma saída que mudou, antes e depois (para conferir que nada útil saiu).
            let n: usize = n.parse().unwrap_or(0);
            let v: serde_json::Value = text.lines().filter_map(|l| serde_json::from_str::<serde_json::Value>(l).ok()).filter(|v| { let o = v["out"].as_str().unwrap_or(""); let mut f = Filter::new(vec![], false); run_lines(&mut f, o).trim_end() != o.replace(CR, "").trim_end() }).nth(n).unwrap();
            let o = v["out"].as_str().unwrap_or("");
            let mut f = Filter::new(vec![], false);
            println!("--- antes ---
{o}
--- depois ---
{}", run_lines(&mut f, o));
        }
        for (saved, cmd) in best.iter().take(12) {
            println!("  -{:>6} tok  {}", saved / 4, cmd.replace('\n', " "));
        }
    }
}
