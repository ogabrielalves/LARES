//! Flags e configurações do app.

/// Pasta de dados do app: `%LOCALAPPDATA%\Lares` no Windows, `~/.local/share/Lares` no Linux.
pub fn data_dir() -> std::path::PathBuf {
    let root = data_root();
    current_or_legacy(root.join(DATA_DIR), root.join(LEGACY_DATA_DIR))
}

const DATA_DIR: &str = "Lares";
const IDENTIFIER: &str = "com.lares.app"; // o mesmo do `tauri.conf.json`
/// Nomes de quando o app se chamava Claudios: só servem para trazer os dados antigos.
const LEGACY_DATA_DIR: &str = "Claudios";
const LEGACY_IDENTIFIER: &str = "com.claudios.app";

/// `%LOCALAPPDATA%` no Windows, `~/.local/share` no Linux.
fn data_root() -> std::path::PathBuf {
    #[cfg(windows)]
    let root = std::env::var_os("LOCALAPPDATA").map(std::path::PathBuf::from);
    #[cfg(not(windows))]
    let root = std::env::var_os("XDG_DATA_HOME")
        .map(std::path::PathBuf::from)
        .or_else(|| std::env::var_os("HOME").map(|h| std::path::PathBuf::from(h).join(".local").join("share")));
    root.unwrap_or_else(std::env::temp_dir)
}

/// A pasta antiga continua valendo enquanto não for movida, para nada sumir da tela.
fn current_or_legacy(current: std::path::PathBuf, legacy: std::path::PathBuf) -> std::path::PathBuf {
    if !current.exists() && legacy.is_dir() {
        legacy
    } else {
        current
    }
}

/// Traz os dados da época do Claudios: a pasta do app (conversas, memória, Cofre, voz) e a do
/// WebView (preferências da tela). Chamar antes de abrir as janelas. Nunca sobrescreve nada; se
/// não der para mover (ex.: o app antigo aberto), tenta de novo na próxima vez.
pub fn migrate_legacy_data() {
    let root = data_root();
    for (old, new) in [(LEGACY_DATA_DIR, DATA_DIR), (LEGACY_IDENTIFIER, IDENTIFIER)] {
        move_dir(&root.join(old), &root.join(new));
    }
}

fn move_dir(old: &std::path::Path, new: &std::path::Path) {
    if !old.is_dir() || new.exists() {
        return;
    }
    if let Err(e) = std::fs::rename(old, new) {
        tracing::warn!("não movi {} para {}: {e}", old.display(), new.display());
    }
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn migra_a_pasta_antiga_sem_sobrescrever() {
        let root = std::env::temp_dir().join(format!("lares-migra-{}", uuid::Uuid::new_v4()));
        let (old, new) = (root.join("antiga"), root.join("nova"));
        std::fs::create_dir_all(&old).unwrap();
        std::fs::write(old.join("vault.json"), "dados").unwrap();

        assert_eq!(current_or_legacy(new.clone(), old.clone()), old);
        move_dir(&old, &new);
        assert_eq!(std::fs::read_to_string(new.join("vault.json")).unwrap(), "dados");
        assert_eq!(current_or_legacy(new.clone(), old.clone()), new);

        // com a nova já existindo, a antiga fica onde está
        std::fs::create_dir_all(&old).unwrap();
        move_dir(&old, &new);
        assert!(old.is_dir());
        assert_eq!(current_or_legacy(new.clone(), old), new);
        let _ = std::fs::remove_dir_all(root);
    }
}
