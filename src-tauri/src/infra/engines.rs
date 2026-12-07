//! Quais programas de agente dá para usar neste computador: o Claude Code, a DeepSeek
//! (que roda no próprio Claude Code, então precisa dele instalado), o OpenCode e o Codex.

use std::path::PathBuf;

use serde::Serialize;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EnginesStatus {
    /// Claude Code instalado.
    pub claude: bool,
    /// Claude Code com login feito (a DeepSeek não precisa: usa a chave dela).
    pub claude_login: bool,
    /// Chave da DeepSeek salva em Configurações › Integrações.
    pub deepseek_key: bool,
    /// OpenCode instalado.
    pub opencode: bool,
    /// Adaptador do Codex instalado e conta conectada (`codex login`).
    pub chatgpt: bool,
    pub cursor: bool,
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
    let dirs: Vec<PathBuf> = std::env::var_os("PATH").map(|p| std::env::split_paths(&p).collect()).unwrap_or_default();
    #[cfg(windows)]
    let dirs: Vec<PathBuf> = dirs.into_iter().chain(user_path_from_registry().iter().flat_map(std::env::split_paths)).collect();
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

pub fn find_cursor() -> Option<PathBuf> {
    let mut dirs = Vec::new();
    if let Some(h) = home() {
        dirs.push(h.join(".local").join("bin"));
    }
    #[cfg(windows)]
    if let Some(local) = std::env::var_os("LOCALAPPDATA") {
        dirs.push(PathBuf::from(local).join("cursor-agent"));
    }
    dirs.extend(search_dirs());
    find_in(&dirs, "cursor-agent")
}

/// Pastas onde o npm global põe os executáveis.
fn npm_dirs() -> Vec<PathBuf> {
    #[allow(unused_mut)]
    let mut dirs = search_dirs();
    #[cfg(windows)]
    if let Some(appdata) = std::env::var_os("APPDATA") {
        dirs.push(PathBuf::from(appdata).join("npm"));
    }
    dirs
}

pub fn find_codex_acp() -> Option<PathBuf> {
    find_in(&npm_dirs(), "codex-acp")
}

/// Codex CLI (`CODEX_PATH` tem prioridade, como no adaptador).
pub fn find_codex() -> Option<PathBuf> {
    std::env::var_os("CODEX_PATH")
        .map(PathBuf::from)
        .filter(|p| p.is_file())
        .or_else(|| find_in(&npm_dirs(), "codex"))
}

/// A conta do Codex está conectada? Pergunta ao `codex login status` (sai com 0 quando entrou);
/// sem o CLI, olha se há credenciais salvas.
pub async fn codex_logged_in() -> bool {
    if let Some(path) = find_codex() {
        let mut cmd = tokio::process::Command::new(path);
        cmd.args(["login", "status"])
            .stdin(std::process::Stdio::null())
            .stdout(std::process::Stdio::null())
            .stderr(std::process::Stdio::null())
            .kill_on_drop(true);
        crate::config::hide_console(&mut cmd);
        if let Ok(Ok(st)) = tokio::time::timeout(std::time::Duration::from_secs(20), cmd.status()).await {
            return st.success();
        }
    }
    std::env::var_os("CODEX_HOME")
        .map(PathBuf::from)
        .or_else(|| home().map(|h| h.join(".codex")))
        .is_some_and(|d| d.join("auth.json").is_file())
}

/// Só mostra como opção o que está instalado e conectado.
pub async fn status() -> EnginesStatus {
    let claude_path = find_claude();
    let claude_login = async {
        match &claude_path {
            Some(p) => claude_auth(p).await.0 != Some(false),
            None => false,
        }
    };
    let chatgpt = async { find_codex_acp().is_some() && codex_logged_in().await };
    let (claude_login, chatgpt, cursor) = tokio::join!(claude_login, chatgpt, super::cursor::logged_in());
    EnginesStatus {
        claude: claude_path.is_some(),
        claude_login,
        deepseek_key: super::deepseek::has_key(),
        opencode: find_opencode().is_some(),
        chatgpt,
        cursor,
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

/// Login do Claude Code e como entrou: "claude.ai", "console", "apiKey"… (`None`: não deu para saber).
async fn claude_auth(path: &std::path::Path) -> (Option<bool>, Option<String>) {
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
    match status {
        Some(v) => (v["loggedIn"].as_bool(), v["authMethod"].as_str().map(str::to_string)),
        // Versões antigas sem `auth status`: olha se há credenciais salvas.
        None => (home().map(|h| h.join(".claude").join(".credentials.json").is_file()).filter(|b| *b), None),
    }
}

pub async fn claude_check() -> ClaudeCheck {
    use crate::infra::toolchain::first_line;
    let Some(path) = find_claude() else {
        return ClaudeCheck { path: None, version: None, logged_in: None, auth_method: None };
    };
    let version = first_line(&path, &["--version"])
        .await
        .map(|v| v.split_whitespace().next().unwrap_or(&v).to_string());
    let (logged_in, auth_method) = claude_auth(&path).await;
    ClaudeCheck { path: Some(path.to_string_lossy().to_string()), version, logged_in, auth_method }
}
