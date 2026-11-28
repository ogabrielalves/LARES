#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    // O mesmo executável vira um servidor MCP quando um Claude o chama: Cofre ou controle de tela.
    if std::env::args().any(|a| a == claudios_lib::vault_mcp::FLAG) {
        claudios_lib::vault_mcp::run();
        return;
    }
    if std::env::args().any(|a| a == claudios_lib::computer::MCP_FLAG) {
        claudios_lib::computer::run_mcp_server();
        return;
    }
    claudios_lib::run()
}
