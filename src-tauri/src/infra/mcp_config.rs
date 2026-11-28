//! Arquivo `--mcp-config` de cada Claude: os servidores MCP que o próprio executável do
//! Claudios oferece. `claudios` (Cofre) sempre vai; `computer` (tela) quando há suporte.

use std::path::PathBuf;

use serde_json::json;

pub struct McpConfig {
    pub path: PathBuf,
    /// Ferramentas liberadas sem perguntar (`--allowedTools`).
    pub allowed: Vec<&'static str>,
}

pub fn write(agent_id: &str, name: &str) -> Option<McpConfig> {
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
    let path = std::env::temp_dir().join(format!("claudios-mcp-{}.json", crate::computer::clean_id(agent_id)));
    std::fs::write(&path, json!({ "mcpServers": servers }).to_string()).ok()?;
    Some(McpConfig { path, allowed })
}
