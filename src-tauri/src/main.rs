#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    // O mesmo executável vira o servidor de controle de tela quando um Claude o chama.
    if std::env::args().any(|a| a == claudios_lib::computer::MCP_FLAG) {
        claudios_lib::computer::run_mcp_server();
        return;
    }
    claudios_lib::run()
}
