//! Leitura: um modelo mais barato lê os arquivos grandes e passa só um resumo ao cérebro do agente
//! (Claude ou DeepSeek, que rodam no Claude Code). São duas peças:
//!
//! - a ferramenta `ler_arquivos` (no servidor MCP `lares`): o LARES lê os arquivos e manda o texto
//!   ao leitor numa chamada avulsa, **sem ferramentas**, rodando numa pasta vazia;
//! - um hook `PreToolUse` (`--read-guard`) que barra a leitura inteira de arquivos grandes e manda
//!   usar a ferramenta. Trecho de até `MAX_SLICE` linhas (`offset`/`limit`) passa direto, para editar.
//!
//! A escolha do leitor fica num arquivo por agente, que o servidor MCP e o hook leem. Se o leitor
//! falhar, o hook libera as leituras por um tempo, para o agente não travar.

use std::io::Read;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::time::{Duration, Instant, SystemTime};

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tokio::io::AsyncWriteExt;
use tokio::process::Command;

use crate::domain::agent::{valid_effort, valid_model, Engine, ReaderConfig};
use crate::infra::deepseek;
use crate::prompts;

/// Argumento que faz o executável rodar como o hook que barra leituras grandes.
pub const GUARD_FLAG: &str = "--read-guard";
pub const TOOL: &str = "mcp__lares__ler_arquivos";
pub const TOOL_NAME: &str = "ler_arquivos";

/// Acima disto (em linhas) a leitura inteira vai para o leitor. Abaixo, o leitor só atrapalha:
/// nos testes, arquivos de mil linhas ficaram mais lentos e mais caros com ele.
pub const MIN_LINES: usize = 2000;
/// Maior trecho de um arquivo grande que o cérebro lê direto. Menor que o mínimo, para não
/// dar para ler o arquivo inteiro em poucos blocos.
pub const MAX_SLICE: usize = 350;
const MAX_FILES: usize = 30;
const MAX_BYTES: u64 = 400 * 1024;
const TIMEOUT: Duration = Duration::from_secs(150);
/// Quanto tempo o hook deixa o cérebro ler direto depois de uma falha do leitor.
const FAIL_GRACE: Duration = Duration::from_secs(600);

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Setup {
    pub reader: ReaderConfig,
    pub project_path: PathBuf,
}

fn dir() -> PathBuf {
    crate::config::data_dir().join("readers")
}

fn setup_path(agent: &str) -> PathBuf {
    dir().join(format!("{}.json", crate::computer::clean_id(agent)))
}

fn fail_path(agent: &str) -> PathBuf {
    setup_path(agent).with_extension("fail")
}

/// O leitor só vale para quem roda no Claude Code, e nunca um modelo que não dá para validar.
pub fn usable(engine: Engine, reader: Option<&ReaderConfig>) -> bool {
    matches!(engine, Engine::Claude | Engine::Deepseek) && reader.is_some_and(|r| valid_reader_model(r).is_some())
}

/// Nada do que vem da tela vai para a linha de comando sem passar por aqui.
fn valid_reader_model(r: &ReaderConfig) -> Option<String> {
    match r.engine {
        Engine::Claude => valid_model(&r.model).map(str::to_string),
        Engine::Deepseek => deepseek::valid_model(&r.model).map(str::to_string),
        Engine::Opencode => crate::infra::opencode::valid_model(&r.model).filter(|m| !m.is_empty()).map(str::to_string),
        Engine::Cursor => {
            let m = r.model.trim();
            let ok = !m.is_empty() && !m.starts_with('-') && m.chars().all(|c| c.is_ascii_alphanumeric() || "-_.".contains(c));
            ok.then(|| m.to_string())
        }
        Engine::Chatgpt => None,
    }
}

/// Grava (ou apaga) a escolha do agente, ao iniciar o processo dele.
pub fn sync(agent: &str, setup: Option<&Setup>) -> std::io::Result<()> {
    let _ = std::fs::remove_file(fail_path(agent));
    let path = setup_path(agent);
    let Some(setup) = setup else {
        return match std::fs::remove_file(path) {
            Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(e),
            _ => Ok(()),
        };
    };
    std::fs::create_dir_all(dir())?;
    std::fs::write(path, serde_json::to_string(setup)?)
}

pub fn load(agent: &str) -> Option<Setup> {
    serde_json::from_str(&std::fs::read_to_string(setup_path(agent)).ok()?).ok()
}

/// Entrada do hook no `--settings` do Claude Code.
pub fn hooks(agent: &str) -> Option<Value> {
    let exe = std::env::current_exe().ok()?;
    let command = format!("\"{}\" {GUARD_FLAG} {}", exe.display(), crate::computer::clean_id(agent));
    Some(json!({ "PreToolUse": [{ "matcher": "Read|Bash", "hooks": [{ "type": "command", "command": command }] }] }))
}

/// Arquivos que não saem do computador por este caminho (o cérebro lê pelas permissões normais).
fn is_secret(path: &Path) -> bool {
    let name = path.file_name().and_then(|n| n.to_str()).unwrap_or("").to_lowercase();
    name.starts_with(".env")
        || name.starts_with("id_rsa")
        || name.starts_with("id_ed25519")
        || name.starts_with("credentials")
        || name.starts_with("secrets.")
        || [".pem", ".key", ".p12", ".pfx", ".keystore"].iter().any(|x| name.ends_with(x))
}

/// Senha escrita no código (`zipPassword = "..."`): o valor não vai para o leitor.
fn mask_literals(line: &str) -> String {
    const KEYS: [&str; 7] = ["password", "passwd", "pwd", "secret", "token", "apikey", "api_key"];
    let lower = line.to_ascii_lowercase();
    let Some(key) = KEYS.iter().filter_map(|k| lower.find(k)).min() else { return line.to_string() };
    // Só o que vem como valor: `nome = "…"`, `nome: "…"` ou `Password=…;` dentro de uma string de conexão.
    let rest = &line[key..];
    let Some(eq) = rest.find(['=', ':']) else { return line.to_string() };
    let start = key + eq + 1;
    let value = line[start..].trim_start();
    let offset = line.len() - value.len();
    let (from, to) = match value.chars().next() {
        Some(q @ ('"' | '\'')) => match value[1..].find(q) {
            Some(end) => (offset + 1, offset + 1 + end),
            None => return line.to_string(),
        },
        _ if value.contains(';') && line[..key].contains('"') => (offset, offset + value.find(';').unwrap_or(value.len())),
        _ => return line.to_string(),
    };
    if to - from < 4 {
        return line.to_string();
    }
    format!("{}***{}", &line[..from], &line[to..])
}

/// Caminho real do arquivo, só se estiver dentro da pasta do projeto (links que saem dela não valem).
fn inside(project: &Path, file: &str) -> Option<PathBuf> {
    let root = project.canonicalize().ok()?;
    let full = root.join(file).canonicalize().ok()?;
    (full.starts_with(&root) && full.is_file()).then_some(full)
}

fn text_of(path: &Path) -> Option<String> {
    if std::fs::metadata(path).ok()?.len() > MAX_BYTES {
        return None;
    }
    let text = std::fs::read_to_string(path).ok()?;
    (!text.contains('\0')).then_some(text)
}

/// É um arquivo que o leitor daria conta e que é grande demais para o cérebro ler inteiro?
fn too_big(project: &Path, file: &str) -> Option<usize> {
    let path = inside(project, file)?;
    if is_secret(&path) || path.extension().is_some_and(|e| e == "ipynb") {
        return None;
    }
    let lines = text_of(&path)?.lines().count();
    (lines > MIN_LINES).then_some(lines)
}

/// Pelo menos um dos arquivos pedidos é grande o bastante para valer a chamada ao leitor.
fn worth_reading(project: &Path, files: &[&str]) -> bool {
    files.iter().any(|f| too_big(project, f).is_some())
}

/// `cat arquivo` (ou `less`/`more`) sem pipe nem redirecionamento: é uma leitura inteira.
fn cat_target(command: &str) -> Option<&str> {
    if command.contains(['|', '>', '<', ';', '&', '\n', '`', '$']) {
        return None;
    }
    let mut words = command.split_whitespace();
    if !matches!(words.next()?, "cat" | "less" | "more") {
        return None;
    }
    words.find(|w| !w.starts_with('-')).map(|w| w.trim_matches(['"', '\'']))
}

/// Decisão do hook: `Some(motivo)` barra a leitura.
fn verdict(project: &Path, input: &Value) -> Option<String> {
    let tool = &input["tool_input"];
    let file = match input["tool_name"].as_str()? {
        "Read" => {
            // Um trecho curto passa; paginar o arquivo em blocos grandes, não.
            if !tool["pages"].is_null() || tool["limit"].as_u64().is_some_and(|l| l <= MAX_SLICE as u64) {
                return None;
            }
            tool["file_path"].as_str()?
        }
        "Bash" => cat_target(tool["command"].as_str()?)?,
        _ => return None,
    };
    too_big(project, file).map(|lines| prompts::reader_block(file, lines))
}

fn failed_recently(agent: &str) -> bool {
    std::fs::metadata(fail_path(agent))
        .and_then(|m| m.modified())
        .ok()
        .and_then(|t| SystemTime::now().duration_since(t).ok())
        .is_some_and(|age| age < FAIL_GRACE)
}

/// `LARES --read-guard <agente>`: o Claude Code manda a chamada pelo stdin. Na dúvida, deixa passar.
pub fn run_guard() {
    let args: Vec<String> = std::env::args().collect();
    let Some(agent) = args.iter().position(|a| a == GUARD_FLAG).and_then(|i| args.get(i + 1)) else { return };
    let mut raw = String::new();
    if std::io::stdin().take(1 << 20).read_to_string(&mut raw).is_err() || failed_recently(agent) {
        return;
    }
    let (Some(setup), Ok(input)) = (load(agent), serde_json::from_str::<Value>(&raw)) else { return };
    if let Some(reason) = verdict(&setup.project_path, &input) {
        println!(
            "{}",
            json!({ "hookSpecificOutput": { "hookEventName": "PreToolUse", "permissionDecision": "deny", "permissionDecisionReason": reason } })
        );
    }
}

/// Junta os arquivos, numerados por linha (o leitor cita a linha e o cérebro abre só o trecho).
fn bundle(project: &Path, files: &[&str]) -> Result<String, String> {
    if files.is_empty() || files.len() > MAX_FILES {
        return Err(format!("Passe de 1 a {MAX_FILES} arquivos."));
    }
    let secrets = crate::infra::vault::secret_values();
    let mut out = String::new();
    let mut total = 0u64;
    for file in files {
        let path = inside(project, file).ok_or_else(|| format!("{file}: não existe ou está fora da pasta do projeto."))?;
        if is_secret(&path) {
            return Err(format!("{file}: parece guardar segredos; não vai para o leitor. Leia você mesmo, se precisar."));
        }
        let text = text_of(&path).ok_or_else(|| format!("{file}: não é um texto que o leitor consiga ler (binário ou grande demais)."))?;
        total += text.len() as u64;
        if total > MAX_BYTES {
            return Err(format!("Passou de {} KB no total. Divida em chamadas menores.", MAX_BYTES / 1024));
        }
        out.push_str(&format!("<arquivo nome=\"{file}\">\n"));
        for (i, line) in text.lines().enumerate() {
            let mut line = mask_literals(line);
            for (name, value) in &secrets {
                if value.trim().len() >= 6 {
                    line = line.replace(value.trim(), &format!("[segredo do Cofre: {name}]"));
                }
            }
            out.push_str(&format!("{}| {line}\n", i + 1));
        }
        out.push_str("</arquivo>\n");
    }
    Ok(out)
}

/// O comando do leitor. Nenhum deles ganha ferramentas; a pergunta e os arquivos vão pelo stdin.
fn command(reader: &ReaderConfig, model: &str) -> Result<Command, String> {
    let effort = valid_effort(&reader.effort).unwrap_or("low");
    let cmd = match reader.engine {
        Engine::Claude | Engine::Deepseek => {
            let mut cmd = Command::new(crate::infra::claude_process::claude_binary());
            cmd.args(["-p", "--model", model, "--effort", effort, "--output-format", "json", "--tools", ""]);
            cmd.args(["--strict-mcp-config", "--no-session-persistence", "--setting-sources", ""]);
            cmd.args(["--system-prompt", prompts::READER_SYSTEM]);
            // Chamada única: gravar cache só encarece.
            cmd.env("DISABLE_PROMPT_CACHING", "1");
            // Esforço baixo = sem raciocínio: medido com um arquivo de 6 mil linhas, ele era quase todo o tempo e o custo.
            if effort == "low" {
                cmd.env("MAX_THINKING_TOKENS", "0");
            }
            // Herdado do cérebro: não pode levar o leitor para outro provedor.
            for var in [
                "ANTHROPIC_BASE_URL",
                "ANTHROPIC_AUTH_TOKEN",
                "ANTHROPIC_MODEL",
                "ANTHROPIC_DEFAULT_OPUS_MODEL",
                "ANTHROPIC_DEFAULT_SONNET_MODEL",
                "ANTHROPIC_DEFAULT_HAIKU_MODEL",
                "ANTHROPIC_SMALL_FAST_MODEL",
            ] {
                if reader.engine == Engine::Deepseek || std::env::var("ANTHROPIC_BASE_URL").is_ok_and(|u| u == deepseek::ANTHROPIC_URL) {
                    cmd.env_remove(var);
                }
            }
            if reader.engine == Engine::Deepseek {
                cmd.env_remove("ANTHROPIC_API_KEY");
                for (k, v) in deepseek::env_for(model).map_err(|e| e.to_string())? {
                    cmd.env(k, v);
                }
            }
            cmd
        }
        Engine::Opencode => {
            let mut cmd = Command::new(crate::infra::opencode::binary());
            // `--standalone`: servidor próprio, para a configuração que nega tudo valer.
            cmd.args(["run", "--standalone", "--format", "json", "--model", model]);
            cmd.env("OPENCODE_CONFIG_CONTENT", r#"{"permission":{"*":"deny"}}"#);
            cmd
        }
        Engine::Cursor => {
            let binary = crate::infra::engines::find_cursor().ok_or("O Cursor CLI não está instalado.")?;
            let mut cmd = Command::new(binary);
            cmd.args(["-p", "--mode", "ask", "--trust", "--output-format", "json", "--model", model]);
            cmd.env("CURSOR_CONFIG_DIR", crate::infra::cursor::config_dir().map_err(|e| e.to_string())?);
            cmd
        }
        Engine::Chatgpt => return Err("O Codex ainda não serve de leitor.".into()),
    };
    Ok(cmd)
}

/// O que o leitor gastou de verdade (vai para o log): o campo `usage` do Claude/Cursor ou os
/// `tokens` do OpenCode, como vieram, e o custo quando o programa informa.
fn usage_of(stdout: &str) -> String {
    stdout
        .lines()
        .filter_map(|l| serde_json::from_str::<Value>(l).ok())
        .filter_map(|v| match v["type"].as_str()? {
            "result" => {
                let u = &v["usage"];
                let pick = |a: &str, b: &str| u[a].as_u64().or_else(|| u[b].as_u64()).unwrap_or(0);
                Some(json!({
                    "input": pick("input_tokens", "inputTokens"),
                    "cacheRead": pick("cache_read_input_tokens", "cacheReadTokens"),
                    "cacheWrite": pick("cache_creation_input_tokens", "cacheWriteTokens"),
                    "output": pick("output_tokens", "outputTokens"),
                    "costUsd": v["total_cost_usd"],
                }))
            }
            "step_finish" => {
                let t = &v["part"]["tokens"];
                Some(json!({ "input": t["input"], "cacheRead": t["cache"]["read"], "cacheWrite": t["cache"]["write"], "output": t["output"], "costUsd": v["part"]["cost"] }))
            }
            _ => None,
        })
        .map(|v| v.to_string())
        .collect::<Vec<_>>()
        .join(" ")
}

/// Texto da resposta: um JSON `result` (Claude e Cursor) ou os eventos `text` do OpenCode.
fn parse_answer(stdout: &str) -> Result<String, String> {
    let mut text = String::new();
    for v in stdout.lines().filter_map(|l| serde_json::from_str::<Value>(l).ok()) {
        match v["type"].as_str() {
            Some("result") => {
                let r = v["result"].as_str().unwrap_or("").trim().to_string();
                if v["is_error"].as_bool().unwrap_or(false) {
                    return Err(if r.is_empty() { "o leitor devolveu um erro".into() } else { r });
                }
                text = r;
            }
            Some("text") => text.push_str(v["part"]["text"].as_str().unwrap_or("")),
            Some("error") => return Err(v["error"].to_string()),
            _ => {}
        }
    }
    let text = text.trim().to_string();
    if text.is_empty() {
        Err("o leitor respondeu vazio".into())
    } else {
        Ok(text)
    }
}

async fn ask(reader: &ReaderConfig, model: &str, prompt: String) -> Result<(String, String), String> {
    let empty = dir().join("vazia");
    std::fs::create_dir_all(&empty).map_err(|e| e.to_string())?;
    let mut cmd = command(reader, model)?;
    cmd.current_dir(&empty).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped()).kill_on_drop(true);
    crate::config::hide_console(&mut cmd);
    let run = async {
        let mut child = cmd.spawn().map_err(|e| e.to_string())?;
        if let Some(mut stdin) = child.stdin.take() {
            stdin.write_all(prompt.as_bytes()).await.map_err(|e| e.to_string())?;
        }
        child.wait_with_output().await.map_err(|e| e.to_string())
    };
    let out = tokio::time::timeout(TIMEOUT, run).await.map_err(|_| "o leitor demorou demais".to_string())??;
    let stdout = String::from_utf8_lossy(&out.stdout);
    parse_answer(&stdout).map(|answer| (answer, usage_of(&stdout))).map_err(|e| {
        let err = String::from_utf8_lossy(&out.stderr);
        let tail: String = err.trim().chars().take(300).collect();
        if tail.is_empty() { e } else { format!("{e}: {tail}") }
    })
}

/// Estimativa (~3 caracteres por token, o que se mediu em código): só para mostrar o tamanho do que deixou de ir ao cérebro.
fn tokens(text: &str) -> usize {
    text.len().div_ceil(3)
}

/// A ferramenta `ler_arquivos`. A primeira linha da resposta é o que o cartão do chat mostra.
pub fn read(agent: &str, args: &Value) -> Result<String, String> {
    let setup = load(agent).ok_or("A Leitura está desligada neste agente.")?;
    let model = valid_reader_model(&setup.reader).ok_or("O modelo de leitura escolhido não é válido.")?;
    let question = args["pergunta"].as_str().map(str::trim).filter(|q| !q.is_empty()).ok_or("Diga a pergunta.")?;
    let files: Vec<&str> = args["arquivos"].as_array().into_iter().flatten().filter_map(Value::as_str).collect();
    let content = bundle(&setup.project_path, &files)?;
    // O cérebro pode chamar a ferramenta por conta própria: o mínimo vale aqui também.
    if !worth_reading(&setup.project_path, &files) {
        return Err(prompts::reader_small());
    }
    let prompt = prompts::reader_prompt(question, &content);
    let started = Instant::now();
    let answer = tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()
        .map_err(|e| e.to_string())?
        .block_on(ask(&setup.reader, &model, prompt));
    let secs = started.elapsed().as_secs_f32();
    match answer {
        Ok((answer, usage)) => {
            let _ = std::fs::remove_file(fail_path(agent));
            crate::logfile::write(
                "leitura",
                format!("[{agent}] {model}: {} arquivo(s), ~{}→{} tokens, {secs:.1} s · consumo do leitor: {usage}", files.len(), tokens(&content), tokens(&answer)),
            );
            Ok(format!("[Leitura · {model} · {secs:.0} s · {} → {} tokens]\n{answer}", tokens(&content), tokens(&answer)))
        }
        Err(e) => {
            crate::logfile::error("leitura", format!("[{agent}] {model} falhou em {secs:.1} s: {e}"));
            let _ = std::fs::create_dir_all(dir()).and_then(|_| std::fs::write(fail_path(agent), ""));
            Err(prompts::reader_failed(&e))
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn project() -> PathBuf {
        let p = std::env::temp_dir().join(format!("lares-leitor-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&p).unwrap();
        std::fs::write(p.join("grande.rs"), "x\n".repeat(MIN_LINES + 1)).unwrap();
        std::fs::write(p.join("pequeno.rs"), "x\n".repeat(10)).unwrap();
        std::fs::write(p.join(".env"), "x\n".repeat(MIN_LINES + 1)).unwrap();
        p
    }

    fn call(tool: &str, input: Value) -> Value {
        json!({ "tool_name": tool, "tool_input": input })
    }

    #[test]
    fn guard_blocks_only_whole_reads_of_big_files() {
        let p = project();
        let big = p.join("grande.rs").display().to_string();
        assert!(verdict(&p, &call("Read", json!({ "file_path": big }))).unwrap().contains(TOOL));
        assert!(verdict(&p, &call("Read", json!({ "file_path": big, "offset": 1, "limit": 50 }))).is_none());
        assert!(verdict(&p, &call("Read", json!({ "file_path": big, "offset": 1, "limit": MAX_SLICE + 1 }))).is_some());
        assert!(verdict(&p, &call("Read", json!({ "file_path": p.join("pequeno.rs") }))).is_none());
        assert!(verdict(&p, &call("Read", json!({ "file_path": p.join(".env") }))).is_none());
        assert!(verdict(&p, &call("Bash", json!({ "command": "cat grande.rs" }))).is_some());
        assert!(verdict(&p, &call("Bash", json!({ "command": "cat grande.rs | grep x" }))).is_none());
        assert!(verdict(&p, &call("Bash", json!({ "command": "head -5 grande.rs" }))).is_none());
        std::fs::remove_dir_all(p).unwrap();
    }

    #[test]
    fn tool_refuses_when_every_file_is_small() {
        let p = project();
        assert!(!worth_reading(&p, &["pequeno.rs"]));
        assert!(worth_reading(&p, &["pequeno.rs", "grande.rs"]));
        std::fs::remove_dir_all(p).unwrap();
    }

    #[test]
    fn bundle_stays_inside_the_project_and_skips_secrets() {
        let p = project();
        let ok = bundle(&p, &["pequeno.rs"]).unwrap();
        assert!(ok.starts_with("<arquivo nome=\"pequeno.rs\">\n1| x\n"));
        assert!(bundle(&p, &[".env"]).is_err());
        assert!(bundle(&p, &["../../etc/hostname"]).is_err());
        assert!(bundle(&p, &["/etc/hostname"]).is_err());
        assert!(bundle(&p, &[]).is_err());
        std::fs::remove_dir_all(p).unwrap();
    }

    #[test]
    fn masks_hardcoded_passwords() {
        assert_eq!(mask_literals(r#"string zipPassword = "abc12345";"#), r#"string zipPassword = "***";"#);
        assert_eq!(mask_literals(r#"var cs = "Server=x;Password=hunter22;";"#), r#"var cs = "Server=x;Password=***;";"#);
        assert_eq!(mask_literals("var token = GetToken(user);"), "var token = GetToken(user);");
        assert_eq!(mask_literals("fn soma(a: i32) {}"), "fn soma(a: i32) {}");
    }

    #[test]
    fn reads_every_answer_format() {
        assert_eq!(parse_answer(r#"{"type":"result","is_error":false,"result":" a "}"#).unwrap(), "a");
        let oc = "{\"type\":\"step_start\"}\n{\"type\":\"text\",\"part\":{\"text\":\"b\"}}\n";
        assert_eq!(parse_answer(oc).unwrap(), "b");
        assert!(parse_answer(r#"{"type":"result","is_error":true,"result":"sem cota"}"#).is_err());
        assert!(parse_answer("").is_err());
    }

    #[test]
    fn only_claude_code_agents_get_a_reader_and_models_are_checked() {
        let r = |engine, model: &str| ReaderConfig { engine, model: model.into(), effort: "low".into() };
        assert!(usable(Engine::Claude, Some(&r(Engine::Cursor, "grok-4.7-low"))));
        assert!(!usable(Engine::Cursor, Some(&r(Engine::Claude, "haiku"))));
        assert!(!usable(Engine::Claude, Some(&r(Engine::Cursor, "--force"))));
        assert!(!usable(Engine::Claude, Some(&r(Engine::Claude, "x; rm"))));
        assert!(!usable(Engine::Claude, None));
    }
}
