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

#[cfg(windows)]
pub const CURL: &str = "curl.exe";
#[cfg(not(windows))]
pub const CURL: &str = "curl";
