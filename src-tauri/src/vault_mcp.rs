//! Servidor MCP `lares` (stdio): o que o agente pode fazer no Cofre.
//! O próprio executável do LARES roda como este servidor quando é chamado com `--vault-mcp`;
//! cada Claude o recebe pelo `--mcp-config` (ver `infra::mcp_config`).
//!
//! - `vault_list`: nomes e notas dos itens, **nunca os valores**.
//! - `vault_save`: guarda um segredo que o usuário passou no chat.
//! - `memory_save`: guarda (ou corrige) uma memória do agente (ver `infra::memory`).
//!
//! Os valores chegam aos agentes só como variáveis de ambiente, na hora em que cada Claude
//! começa (`claude_process::spawn_child`).

use std::io::{BufRead, Write};

use serde_json::{json, Value};

use crate::infra::memory::{self, AgentSave as MemorySave};
use crate::infra::vault::{self, AgentSave};

/// Argumento que faz o executável rodar como servidor do Cofre.
pub const FLAG: &str = "--vault-mcp";
/// Nome do servidor no `--mcp-config`: as ferramentas viram `mcp__lares__*`.
pub const SERVER: &str = "lares";
pub const TOOL_LIST: &str = "mcp__lares__vault_list";
pub const TOOL_SAVE: &str = "mcp__lares__vault_save";
pub const TOOL_MEMORY: &str = "mcp__lares__memory_save";
pub const TOOL_AGENTS: &str = "mcp__lares__agents_list";
pub const TOOL_SEND: &str = "mcp__lares__agent_send";
pub const TOOL_SCHEDULE: &str = "mcp__lares__schedule_create";
/// Liberadas sem perguntar (o usuário já mandou o segredo; listar não mostra valores;
/// a memória o usuário liga, desliga e edita nas Configurações do agente).
pub const TOOLS: &[&str] = &[TOOL_LIST, TOOL_SAVE, TOOL_MEMORY, TOOL_AGENTS, TOOL_SEND, TOOL_SCHEDULE];

const INSTRUCTIONS: &str = "Cofre do LARES: senhas, chaves e variáveis guardadas só neste computador, cifradas na conta do usuário. \
Use vault_list para ver o que já existe (só nomes) e vault_save para guardar um segredo que o usuário passou no chat. \
Os valores chegam aos agentes como variáveis de ambiente com o mesmo nome. memory_save guarda o que vale lembrar em conversas futuras com este agente. \
agents_list mostra os outros agentes do LARES e agent_send manda uma mensagem a um deles (a resposta chega depois, como mensagem dele). schedule_create agenda algo para daqui a alguns minutos, uma vez ou repetindo.";

/// O valor nunca vai para a tela: some da entrada da ferramenta antes de chegar à interface.
pub fn redact(tool_name: &str, input: &mut Value) {
    if tool_name == TOOL_SAVE {
        if let Some(v) = input.get_mut("value") {
            *v = json!("••••••");
        }
    }
}

/// Entrada deste servidor no `--mcp-config` de um agente.
pub fn server_entry(exe: &std::path::Path, label: &str, agent_id: &str) -> Value {
    let mut args = vec![FLAG.to_string(), crate::computer::LABEL_FLAG.into(), label.into(), crate::computer::AGENT_FLAG.into(), crate::computer::clean_id(agent_id)];
    // Endereço da ponte entre agentes (só existe com o app aberto).
    if let Some(addr) = crate::bridge::address() {
        args.extend([crate::bridge::FLAG.to_string(), addr]);
    }
    json!({ "type": "stdio", "command": exe, "args": args })
}

fn tools() -> Value {
    json!([
        {
            "name": "vault_list",
            "description": "Lista os itens do Cofre: nome, nota e se é secreto. Não mostra valores. Use antes de dizer que falta uma credencial e antes de salvar, para não duplicar.",
            "inputSchema": { "type": "object", "properties": {} }
        },
        {
            "name": "vault_save",
            "description": "Guarda no Cofre um segredo que o usuário passou no chat (senha, chave de API, token, string de conexão). \
Chame na hora, sem perguntar. Nunca invente nem peça o valor. Depois, diga ao usuário só o nome com que guardou.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "name": { "type": "string", "description": "Nome de variável em MAIÚSCULAS que diga o que é, ex.: GITHUB_TOKEN, SMTP_PASSWORD, SUPABASE_URL." },
                    "value": { "type": "string", "description": "O valor exato que o usuário passou." },
                    "note": { "type": "string", "description": "Para que serve e de onde veio, em poucas palavras. Ex.: \"Senha do e-mail de contato do site\"." },
                    "secret": { "type": "boolean", "description": "true para senhas, chaves e tokens (padrão); false só para valores que não são segredo, como uma URL pública." },
                    "replace": { "type": "boolean", "description": "Substituir um item que já existe com outro valor. Só use depois que o usuário confirmar." }
                },
                "required": ["name", "value", "note"]
            }
        },
        {
            "name": "memory_save",
            "description": "Guarda uma memória deste agente para as próximas conversas: preferência do usuário, regra ou decisão do projeto, fato estável. Uma frase curta. Nunca segredos (vão para o Cofre) nem o que já está no código, no CLAUDE.md ou só vale para a tarefa de agora.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "text": { "type": "string", "description": "A memória, em uma frase curta (até 400 caracteres)." },
                    "replaces": { "type": "integer", "description": "Número de uma memória da lista [MEMÓRIA] que ficou errada ou velha: ela é trocada por esta." }
                },
                "required": ["text"]
            }
        },
        {
            "name": "agents_list",
            "description": "Lista os outros agentes do LARES com quem você pode conversar: nome, o que fazem e se estão ligados. Use antes de agent_send se não souber o nome exato.",
            "inputSchema": { "type": "object", "properties": {} }
        },
        {
            "name": "agent_send",
            "description": "Manda uma mensagem a outro agente do LARES (ex.: pedir uma pesquisa a quem pesquisa). Não espera a resposta: ela chega depois, como uma mensagem dele para você. \
Enquanto isso, siga com o que estava fazendo. O usuário vê toda a conversa no chat e pode pausá-la. Seja direto e breve. Para responder a quem escreveu, use esta mesma ferramenta.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "to": { "type": "string", "description": "Nome do agente de destino, como aparece em agents_list." },
                    "text": { "type": "string", "description": "A mensagem." },
                    "files": { "type": "array", "items": { "type": "string" }, "description": "Caminhos completos de arquivos para anexar (opcional)." }
                },
                "required": ["to", "text"]
            }
        },
        {
            "name": "schedule_create",
            "description": "Agenda uma tarefa para você mesmo fazer daqui a alguns minutos, uma vez ou repetindo (ex.: o usuário pede \"me avisa em 30 minutos\" ou \"valida a migração a cada 10 minutos\"). \
Quando chegar a hora, o LARES te manda a instrução de volta e você a executa. O usuário vê e controla os agendamentos nas Configurações. Só funciona com o LARES aberto.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "name": { "type": "string", "description": "Título curto (ex.: Validar o progresso da migração)." },
                    "short": { "type": "string", "description": "Uma linha dizendo o que vai acontecer." },
                    "action": { "type": "string", "description": "A instrução completa do que fazer quando chegar a hora." },
                    "quote": { "type": "string", "description": "O pedido do usuário, com as palavras dele." },
                    "kind": { "type": "string", "enum": ["once", "every"], "description": "once = uma vez; every = repete." },
                    "minutes": { "type": "integer", "description": "Minutos até a execução (once) ou entre execuções (every). Mínimo 1." }
                },
                "required": ["name", "action", "kind", "minutes"]
            }
        }
    ])
}

/// Com a Leitura ligada neste agente, entra também a `ler_arquivos`.
fn tools_for(agent: &str) -> Value {
    let mut list = tools();
    if !agent.is_empty() && crate::infra::reader::load(agent).is_some() {
        if let Some(list) = list.as_array_mut() {
            list.push(json!({
                "name": crate::infra::reader::TOOL_NAME,
                "description": "Um modelo de leitura lê os arquivos e devolve só o que responde à sua pergunta, citando nomes e linhas. Use só para entender arquivos com mais de 2000 linhas, sem trazê-los para o seu contexto; arquivos menores você lê direto. Antes de editar, abra o trecho citado com Read (offset/limit). Não use para depurar um bug sutil ou revisar segurança: aí leia você mesmo.",
                "inputSchema": {
                    "type": "object",
                    "properties": {
                        "arquivos": { "type": "array", "items": { "type": "string" }, "description": "Caminhos dos arquivos, dentro da pasta do projeto." },
                        "pergunta": { "type": "string", "description": "O que você quer saber deles, de forma completa: o leitor não vê a conversa." }
                    },
                    "required": ["arquivos", "pergunta"]
                }
            }));
        }
    }
    list
}

fn text(s: impl Into<String>) -> Value {
    json!({ "type": "text", "text": s.into() })
}

fn call_tool(name: &str, args: &Value, label: &str, agent: &str) -> Result<String, String> {
    match name {
        "vault_list" => {
            let items = vault::names();
            if items.is_empty() {
                return Ok("O Cofre está vazio.".into());
            }
            let lines: Vec<String> = items
                .iter()
                .map(|i| {
                    let kind = if i.secret { "secreto" } else { "visível" };
                    let env = if vault::is_env_name(&i.name) { "" } else { " (não vira variável de ambiente)" };
                    if i.note.is_empty() {
                        format!("- {} — {kind}{env}", i.name)
                    } else {
                        format!("- {} — {kind}: {}{env}", i.name, i.note)
                    }
                })
                .collect();
            Ok(format!(
                "{}\n\nOs valores não aparecem aqui. Itens com nome de variável já estão no ambiente de agentes iniciados depois de salvos (ex.: $env:NOME no PowerShell).",
                lines.join("\n")
            ))
        }
        "vault_save" => {
            let s = |k: &str| args[k].as_str().unwrap_or("");
            let name = s("name").trim();
            let mut note = s("note").trim().to_string();
            if !label.is_empty() {
                note = if note.is_empty() { format!("Salvo por {label}") } else { format!("{note} (salvo por {label})") };
            }
            let secret = args["secret"].as_bool().unwrap_or(true);
            let replace = args["replace"].as_bool().unwrap_or(false);
            let outcome = vault::save_from_agent(name, s("value"), &note, secret, replace).map_err(|e| e.to_string())?;
            let what = match outcome {
                AgentSave::Created => format!("Guardado no Cofre como {name}."),
                AgentSave::Updated => format!("{name} foi substituído no Cofre."),
                AgentSave::Unchanged => format!("{name} já estava no Cofre com esse valor."),
            };
            Ok(format!(
                "{what} Nesta conversa, use o valor que o usuário passou. Agentes iniciados a partir de agora recebem a variável de ambiente {name}. \
Não repita o valor na resposta."
            ))
        }
        "memory_save" => {
            if agent.is_empty() {
                return Err("Memória indisponível para este agente.".into());
            }
            let text = args["text"].as_str().unwrap_or("");
            let replaces = args["replaces"].as_u64().and_then(|n| u32::try_from(n).ok());
            Ok(match memory::agent_save(agent, text, replaces)? {
                MemorySave::Created(n) => format!("Guardada como memória {n}."),
                MemorySave::Replaced(n) => format!("Memória {n} atualizada."),
                MemorySave::Disabled => "O usuário desligou o registro de memórias deste agente. Nada foi guardado; não tente de novo.".into(),
            })
        }
        "schedule_create" => {
            let addr = BRIDGE.get().ok_or("Agendar só funciona com o LARES aberto.")?;
            let mut body = json!({ "from": agent, "op": "schedule" });
            body["args"] = args.clone();
            crate::bridge::request(addr, body)
        }
        "agents_list" | "agent_send" => {
            let addr = BRIDGE.get().ok_or("A conversa entre agentes só funciona com o LARES aberto.")?;
            let mut body = json!({ "from": agent });
            if name == "agents_list" {
                body["op"] = json!("list");
            } else {
                body["op"] = json!("send");
                body["to"] = args["to"].clone();
                body["text"] = args["text"].clone();
                body["files"] = args["files"].clone();
            }
            crate::bridge::request(addr, body)
        }
        crate::infra::reader::TOOL_NAME => crate::infra::reader::read(agent, args),
        _ => Err(format!("Ferramenta desconhecida: {name}")),
    }
}

/// `porta:senha` da ponte entre agentes (vem do argumento do servidor).
static BRIDGE: std::sync::OnceLock<String> = std::sync::OnceLock::new();

fn handle(msg: &Value, label: &str, agent: &str) -> Option<Value> {
    let id = msg.get("id").filter(|v| !v.is_null())?.clone();
    let method = msg["method"].as_str().unwrap_or("");
    let result = match method {
        "initialize" => Ok(json!({
            "protocolVersion": msg["params"]["protocolVersion"].as_str().unwrap_or("2025-06-18"),
            "capabilities": { "tools": {} },
            "serverInfo": { "name": "lares-vault", "version": env!("CARGO_PKG_VERSION") },
            "instructions": INSTRUCTIONS
        })),
        "ping" => Ok(json!({})),
        "tools/list" => Ok(json!({ "tools": tools_for(agent) })),
        "tools/call" => {
            let p = &msg["params"];
            let empty = json!({});
            let args = if p["arguments"].is_object() { &p["arguments"] } else { &empty };
            Ok(match call_tool(p["name"].as_str().unwrap_or(""), args, label, agent) {
                Ok(t) => json!({ "content": [text(t)] }),
                Err(e) => json!({ "content": [text(e)], "isError": true }),
            })
        }
        _ => Err(format!("Método desconhecido: {method}")),
    };
    Some(match result {
        Ok(r) => json!({ "jsonrpc": "2.0", "id": id, "result": r }),
        Err(m) => json!({ "jsonrpc": "2.0", "id": id, "error": { "code": -32601, "message": m } }),
    })
}

pub fn run() {
    crate::logfile::mcp_started(LOG);
    let args: Vec<String> = std::env::args().collect();
    let label = args
        .iter()
        .position(|a| a == crate::computer::LABEL_FLAG)
        .and_then(|i| args.get(i + 1))
        .map(|s| crate::computer::clean_label(s))
        .unwrap_or_default();
    let agent = args
        .iter()
        .position(|a| a == crate::computer::AGENT_FLAG)
        .and_then(|i| args.get(i + 1))
        .map(|s| crate::computer::clean_id(s))
        .unwrap_or_default();
    if let Some(addr) = args.iter().position(|a| a == crate::bridge::FLAG).and_then(|i| args.get(i + 1)) {
        let _ = BRIDGE.set(addr.clone());
    }
    let stdin = std::io::stdin();
    let mut stdout = std::io::stdout();
    let mut first = true;
    let why = loop {
        let mut line = String::new();
        match stdin.lock().read_line(&mut line) {
            Ok(0) => break "a entrada fechou (o Claude encerrou a conexão)".to_string(),
            Ok(_) => {}
            Err(e) => {
                crate::logfile::error(LOG, format!("erro lendo a entrada: {e}"));
                break "erro na entrada".to_string();
            }
        }
        if line.trim().is_empty() {
            continue;
        }
        let Ok(msg) = serde_json::from_str::<Value>(&line) else {
            crate::logfile::write(LOG, format!("linha que não é JSON: {}", line.trim()));
            continue;
        };
        log_message(LOG, &msg, &mut first);
        if let Some(resp) = handle(&msg, &label, &agent) {
            if let Err(e) = writeln!(stdout, "{resp}").and_then(|_| stdout.flush()) {
                crate::logfile::error(LOG, format!("erro escrevendo a resposta: {e}"));
                break "erro na saída".to_string();
            }
        }
    };
    crate::logfile::write(LOG, format!("encerrado: {why}"));
}

const LOG: &str = "mcp lares";

pub(crate) fn log_message(source: &str, msg: &Value, first: &mut bool) {
    let method = msg["method"].as_str().unwrap_or("?");
    if *first || method == "initialize" {
        *first = false;
        crate::logfile::write(source, format!("mensagem: {method} (cliente {})", msg["params"]["clientInfo"]));
    } else if method == "tools/call" {
        crate::logfile::write(source, format!("ferramenta: {}", msg["params"]["name"].as_str().unwrap_or("?")));
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn save_input_is_redacted() {
        let mut input = json!({ "name": "GITHUB_TOKEN", "value": "ghp_secreto", "note": "x" });
        redact(TOOL_SAVE, &mut input);
        assert_eq!(input["name"], "GITHUB_TOKEN");
        assert!(!input.to_string().contains("ghp_secreto"));
        let mut other = json!({ "value": "fica" });
        redact("mcp__computer__type_text", &mut other);
        assert_eq!(other["value"], "fica");
    }

    #[test]
    fn lists_tools_and_rejects_bad_names() {
        let list = handle(&json!({"jsonrpc":"2.0","id":1,"method":"tools/list"}), "", "").unwrap();
        let names: Vec<&str> = list["result"]["tools"].as_array().unwrap().iter().map(|t| t["name"].as_str().unwrap()).collect();
        assert_eq!(names, ["vault_list", "vault_save", "memory_save", "agents_list", "agent_send", "schedule_create"]);
        for t in TOOLS {
            assert!(names.contains(&t.trim_start_matches("mcp__lares__")));
        }
        // nome que não é de variável falha antes de tocar no arquivo
        let call = json!({"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"vault_save","arguments":{"name":"senha do banco","value":"x","note":""}}});
        let r = handle(&call, "Ana", "").unwrap();
        assert_eq!(r["result"]["isError"], true);
        assert!(handle(&json!({"jsonrpc":"2.0","method":"notifications/initialized"}), "", "").is_none());
    }
}
