mod bridge;
mod commands;
pub mod computer;
mod config;
mod domain;
mod error;
mod infra;
pub(crate) mod logfile;
mod prompts;
pub mod vault_mcp;
pub use infra::reader;
pub use infra::shell_filter;
mod services;

use tauri::{Manager, RunEvent};

use services::agent_manager::AgentManager;

pub fn run() {
    // Garante que nenhum `claude` fique órfão se o app fechar de qualquer jeito.
    infra::job_object::init();
    {
        use tracing_subscriber::prelude::*;
        tracing_subscriber::registry()
            .with(tracing_subscriber::fmt::layer().with_filter(tracing_subscriber::filter::LevelFilter::INFO))
            .with(logfile::TracingLayer)
            .try_init()
            .ok();
    }
    // Antes das janelas: o WebView trava a pasta dele assim que abre.
    config::migrate_legacy_data();
    infra::vault::migrate_config_keys();
    logfile::write(
        "app",
        format!(
            "LARES {} aberto ({} {}), exe {}, Claude em {}",
            env!("CARGO_PKG_VERSION"),
            std::env::consts::OS,
            std::env::consts::ARCH,
            std::env::current_exe().map(|p| p.display().to_string()).unwrap_or_default(),
            infra::claude_process::claude_binary().display()
        ),
    );

    bridge::bind();

    let app = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .manage(AgentManager::new())
        .setup(|app| {
            bridge::start(app.handle().clone());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::history::history_load,
            commands::history::history_save,
            commands::history::history_delete,
            commands::memory::memory_list,
            commands::memory::memory_add,
            commands::memory::memory_edit,
            commands::memory::memory_delete,
            commands::memory::memory_clear,
            commands::memory::memory_set_enabled,
            commands::skills::skills_list,
            commands::skills::skill_body,
            commands::skills::skill_create,
            commands::skills::skill_delete,
            commands::agents::set_skills,
            commands::agents::create_agent,
            commands::agents::engines_status,
            commands::agents::opencode_models,
            commands::agents::codex_models,
            commands::agents::cursor_models,
            commands::agents::cursor_reader_models,
            commands::agents::opencode_providers,
            commands::agents::opencode_set_key,
            commands::agents::opencode_test_key,
            commands::agents::opencode_open_docs,
            commands::agents::send_message,
            commands::agents::stop_task,
            commands::agents::task_output,
            commands::agents::interrupt_agent,
            commands::agents::interrupt_all,
            commands::agents::respond_permission,
            commands::agents::delete_agent,
            commands::agents::set_instructions,
            commands::agents::configure_agent,
            commands::agents::set_permission_mode,
            commands::agents::switch_engine,
            commands::agents::compact_agent,
            commands::agents::context_report,
            commands::agents::claude_usage,
            commands::agents::claude_check,
            commands::agents::codex_usage,
            commands::agents::cursor_usage,
            commands::agents::shell_savings,
            commands::agents::open_path,
            commands::agents::clear_agent,
            commands::agents::set_screen_control,
            commands::voice::whisper_ready,
            commands::voice::whisper_install,
            commands::voice::transcribe,
            commands::voice::voice_key_ready,
            commands::voice::voice_set_key,
            commands::voice::speak,
            commands::voice::open_fish_site,
            commands::links::open_link,
            commands::links::save_pasted_text,
            commands::links::save_pasted_image,
            commands::links::clipboard_image,
            commands::agents::btw_ask,
            commands::agents::vault_retry,
            commands::logs::logs_read,
            commands::logs::logs_clear,
            commands::logs::logs_size,
            commands::logs::logs_open,
            commands::logs::log_error,
            commands::agents::bridge_reply,
            commands::computer::cua_status,
            commands::computer::cua_install,
            commands::overlay::place_overlay,
            commands::deepseek::deepseek_key_ready,
            commands::deepseek::deepseek_set_key,
            commands::deepseek::deepseek_test,
            commands::deepseek::deepseek_balance,
            commands::deepseek::deepseek_usage,
            commands::deepseek::deepseek_open_site,
            commands::overlay::overlay_cursor_inside,
            commands::components::components_check,
            commands::components::components_install,
            commands::components::components_remove,
            commands::components::components_build_log,
            commands::components::components_open_link,
            commands::components::whisper_set_choice,
            commands::components::whisper_benchmark,
            commands::vault::vault_list,
            commands::vault::vault_save,
            commands::vault::vault_delete,
            commands::vault::vault_value,
        ])
        .build(tauri::generate_context!())
        .expect("erro ao iniciar o app");

    app.run(|handle, event| match event {
        // A ilha fica aberta escondida; fechar a janela principal encerra o app.
        RunEvent::WindowEvent { label, event: tauri::WindowEvent::Destroyed, .. } if label == "main" => {
            handle.exit(0);
        }
        RunEvent::Exit => handle.state::<AgentManager>().shutdown_all(),
        _ => {}
    });
}
