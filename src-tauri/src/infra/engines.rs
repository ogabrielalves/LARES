//! Quais programas de agente dá para usar neste computador: o Claude Code, e a DeepSeek
//! (que roda no próprio Claude Code, então precisa dele instalado).

use std::path::PathBuf;

use serde::Serialize;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EnginesStatus {
    /// Claude Code instalado.
    pub claude: bool,
    /// Chave da DeepSeek salva em Configurações › Integrações.
    pub deepseek_key: bool,
}

fn home() -> Option<PathBuf> {
    std::env::var_os("USERPROFILE").or_else(|| std::env::var_os("HOME")).map(PathBuf::from)
}

/// Nomes do executável no Windows (instalador nativo, npm .cmd) e no Linux.
fn exe_names(base: &str) -> Vec<String> {
    if cfg!(windows) {
        vec![format!("{base}.exe"), format!("{base}.cmd")]
    } else {
        vec![base.to_string()]
    }
}

/// Pastas do PATH do processo e também do PATH do usuário salvo no registro
/// (assim um programa instalado com o app aberto também é achado).
fn search_dirs() -> Vec<PathBuf> {
    let mut dirs: Vec<PathBuf> = std::env::var_os("PATH").map(|p| std::env::split_paths(&p).collect()).unwrap_or_default();
    #[cfg(windows)]
    if let Some(user_path) = user_path_from_registry() {
        dirs.extend(std::env::split_paths(&user_path));
    }
    dirs
}

#[cfg(windows)]
fn user_path_from_registry() -> Option<String> {
    use windows::core::w;
    use windows::Win32::System::Registry::{RegGetValueW, HKEY_CURRENT_USER, RRF_RT_REG_EXPAND_SZ, RRF_RT_REG_SZ};
    let mut buf = vec![0u16; 32 * 1024];
    let mut len = (buf.len() * 2) as u32;
    unsafe {
        RegGetValueW(
            HKEY_CURRENT_USER,
            w!("Environment"),
            w!("Path"),
            RRF_RT_REG_SZ | RRF_RT_REG_EXPAND_SZ,
            None,
            Some(buf.as_mut_ptr().cast()),
            Some(&mut len),
        )
        .ok()
        .ok()?;
    }
    let raw: Vec<u16> = buf[..(len as usize / 2)].to_vec();
    // expande %VARIAVEIS%
    let mut out = vec![0u16; 32 * 1024];
    let n = unsafe { windows::Win32::System::Environment::ExpandEnvironmentStringsW(windows::core::PCWSTR(raw.as_ptr()), Some(&mut out)) };
    if n == 0 || n as usize > out.len() {
        return Some(String::from_utf16_lossy(&raw).trim_end_matches('\0').to_string());
    }
    Some(String::from_utf16_lossy(&out[..(n as usize).saturating_sub(1)]))
}

fn find_in(dirs: &[PathBuf], base: &str) -> Option<PathBuf> {
    let names = exe_names(base);
    dirs.iter().flat_map(|d| names.iter().map(move |n| d.join(n))).find(|p| p.is_file())
}

/// Caminho do Claude Code, se instalado.
pub fn find_claude() -> Option<PathBuf> {
    let mut dirs = Vec::new();
    if let Some(h) = home() {
        dirs.push(h.join(".local").join("bin"));
    }
    dirs.extend(search_dirs());
    find_in(&dirs, "claude")
}

pub fn status() -> EnginesStatus {
    EnginesStatus { claude: find_claude().is_some(), deepseek_key: super::deepseek::has_key() }
}
