//! Quais programas de agente dá para usar neste computador: o Claude Code, a DeepSeek
//! (que roda no próprio Claude Code, então precisa dele instalado) e o OpenCode.

use std::path::PathBuf;

use serde::Serialize;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EnginesStatus {
    /// Claude Code instalado.
    pub claude: bool,
    /// Chave da DeepSeek salva em Configurações › Integrações.
    pub deepseek_key: bool,
    /// OpenCode instalado.
    pub opencode: bool,
}

pub fn home() -> Option<PathBuf> {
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
pub fn search_dirs() -> Vec<PathBuf> {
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

pub fn find_in(dirs: &[PathBuf], base: &str) -> Option<PathBuf> {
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

/// Caminho do OpenCode, se instalado (o instalador oficial põe em `~/.opencode/bin`).
pub fn find_opencode() -> Option<PathBuf> {
    let mut dirs = Vec::new();
    if let Some(h) = home() {
        dirs.push(h.join(".opencode").join("bin"));
    }
    dirs.extend(search_dirs());
    find_in(&dirs, "opencode")
}

pub fn status() -> EnginesStatus {
    EnginesStatus {
        claude: find_claude().is_some(),
        deepseek_key: super::deepseek::has_key(),
        opencode: find_opencode().is_some(),
    }
}

/// Estado do Claude Code para a aba Componentes: achado, versão e login (verificados rodando o programa).
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ClaudeCheck {
    pub path: Option<String>,
    pub version: Option<String>,
    /// `None` quando não deu para saber.
    pub logged_in: Option<bool>,
    /// Como entrou: "claude.ai", "console", "apiKey"…
    pub auth_method: Option<String>,
}

pub async fn claude_check() -> ClaudeCheck {
    use crate::infra::toolchain::first_line;
    let Some(path) = find_claude() else {
        return ClaudeCheck { path: None, version: None, logged_in: None, auth_method: None };
    };
    let version = first_line(&path, &["--version"])
        .await
        .map(|v| v.split_whitespace().next().unwrap_or(&v).to_string());
    // `claude auth status` responde em JSON; guardamos só se entrou e como (nada de e-mail).
    let mut cmd = tokio::process::Command::new(&path);
    cmd.args(["auth", "status"])
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::null())
        .kill_on_drop(true);
    crate::config::hide_console(&mut cmd);
    let status = match tokio::time::timeout(std::time::Duration::from_secs(20), cmd.output()).await {
        Ok(Ok(out)) => serde_json::from_slice::<serde_json::Value>(&out.stdout).ok(),
        _ => None,
    };
    let (logged_in, auth_method) = match status {
        Some(v) => (v["loggedIn"].as_bool(), v["authMethod"].as_str().map(str::to_string)),
        // Versões antigas sem `auth status`: olha se há credenciais salvas.
        None => (home().map(|h| h.join(".claude").join(".credentials.json").is_file()).filter(|b| *b), None),
    };
    ClaudeCheck { path: Some(path.to_string_lossy().to_string()), version, logged_in, auth_method }
}
