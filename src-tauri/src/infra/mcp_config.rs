//! Arquivo `--mcp-config` de cada Claude: os servidores MCP que o próprio executável do
//! LARES oferece. `lares` (Cofre) sempre vai; `computer` (tela) quando há suporte.

use std::path::PathBuf;

use serde_json::json;

pub struct McpConfig {
    pub path: PathBuf,
    /// Ferramentas liberadas sem perguntar (`--allowedTools`).
    pub allowed: Vec<&'static str>,
}

/// Servidores MCP do LARES para este agente (nome -> entrada) e as ferramentas liberadas sem perguntar.
pub fn servers(agent_id: &str, name: &str) -> Option<(serde_json::Map<String, serde_json::Value>, Vec<&'static str>)> {
    let exe = std::env::current_exe().ok()?;
    let label = crate::computer::clean_label(name);
    let mut servers = serde_json::Map::new();
    let mut allowed: Vec<&'static str> = crate::vault_mcp::TOOLS.to_vec();
    servers.insert(crate::vault_mcp::SERVER.into(), crate::vault_mcp::server_entry(&exe, &label, agent_id));
    if let Some(computer) = crate::computer::server_entry(&exe, agent_id, name) {
        servers.insert("computer".into(), computer);
        // Olhar a tela é liberado sem perguntar; clicar e digitar seguem o modo de permissão.
        allowed.extend_from_slice(crate::computer::READ_ONLY_TOOLS);
    }
    // Ler pelo modelo de leitura não altera nada: liberado sem perguntar.
    if crate::infra::reader::load(agent_id).is_some() {
        allowed.push(crate::infra::reader::TOOL);
    }
    Some((servers, allowed))
}

pub fn write(agent_id: &str, name: &str) -> Option<McpConfig> {
    let (servers, allowed) = servers(agent_id, name)?;
    let path = std::env::temp_dir().join(format!("lares-mcp-{}.json", crate::computer::clean_id(agent_id)));
    for (name, e) in &servers {
        let args: Vec<String> =
            e["args"].as_array().into_iter().flatten().map(|a| a.as_str().unwrap_or("").to_string()).collect();
        crate::logfile::write("app", format!("[{agent_id}] servidor {name}: {} {}", e["command"], crate::logfile::args_for_log(&args)));
    }
    if let Err(e) = std::fs::write(&path, json!({ "mcpServers": servers }).to_string()) {
        crate::logfile::error("app", format!("[{agent_id}] não consegui gravar {}: {e}", path.display()));
        return None;
    }
    Some(McpConfig { path, allowed })
}

/// Os mesmos servidores no formato do ACP (`session/new`): `[{name, command, args, env}]`.
pub fn acp_servers(agent_id: &str, name: &str) -> serde_json::Value {
    let Some((servers, _)) = servers(agent_id, name) else { return json!([]) };
    let list: Vec<serde_json::Value> = servers
        .into_iter()
        .map(|(name, e)| json!({ "name": name, "command": e["command"], "args": e["args"], "env": [] }))
        .collect();
    json!(list)
}
