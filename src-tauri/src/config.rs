//! Flags e limites do app.

/// Quantidade máxima de Claudes ao mesmo tempo.
pub const MAX_AGENTS: usize = 4;

/// Pasta de dados do app: `%LOCALAPPDATA%\Claudios` no Windows, `~/.local/share/Claudios` no Linux.
pub fn data_dir() -> std::path::PathBuf {
    #[cfg(windows)]
    let root = std::env::var_os("LOCALAPPDATA").map(std::path::PathBuf::from);
    #[cfg(not(windows))]
    let root = std::env::var_os("XDG_DATA_HOME")
        .map(std::path::PathBuf::from)
        .or_else(|| std::env::var_os("HOME").map(|h| std::path::PathBuf::from(h).join(".local").join("share")));
    root.unwrap_or_else(std::env::temp_dir).join("Claudios")
}

fn settings_path() -> std::path::PathBuf {
    data_dir().join("config.json")
}

/// Lê o `config.json` do app (vazio se não existir).
pub fn read_settings() -> serde_json::Value {
    std::fs::read_to_string(settings_path())
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .filter(serde_json::Value::is_object)
        .unwrap_or_else(|| serde_json::json!({}))
}

/// Grava (ou, com `None`, apaga) uma opção no `config.json`, sem mexer nas outras.
pub fn write_setting(key: &str, value: Option<serde_json::Value>) -> std::io::Result<()> {
    let mut cfg = read_settings();
    if let Some(obj) = cfg.as_object_mut() {
        match value {
            Some(v) => obj.insert(key.to_string(), v),
            None => obj.remove(key),
        };
    }
    let path = settings_path();
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir)?;
    }
    std::fs::write(path, cfg.to_string())
}

/// Esconde a janela preta do console ao rodar um programa no Windows.
pub fn hide_console(cmd: &mut tokio::process::Command) -> &mut tokio::process::Command {
    #[cfg(windows)]
    cmd.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
    cmd
}

#[cfg(windows)]
pub const CURL: &str = "curl.exe";
#[cfg(not(windows))]
pub const CURL: &str = "curl";
