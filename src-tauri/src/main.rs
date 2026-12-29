#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    // O mesmo executável vira um servidor MCP quando um Claude o chama: Cofre ou controle de tela.
    if std::env::args().any(|a| a == lares_lib::vault_mcp::FLAG) {
        lares_lib::vault_mcp::run();
        return;
    }
    if std::env::args().any(|a| a == lares_lib::computer::MCP_FLAG) {
        lares_lib::computer::run_mcp_server();
        return;
    }
    // Filtro do terminal dos agentes (chamado pelo script do prefixo de cada comando).
    if std::env::args().any(|a| a == lares_lib::shell_filter::FLAG) {
        lares_lib::shell_filter::run();
        return;
    }
    // Hook que manda as leituras grandes para o modelo de leitura.
    if std::env::args().any(|a| a == lares_lib::reader::GUARD_FLAG) {
        lares_lib::reader::run_guard();
        return;
    }
    lares_lib::run()
}
