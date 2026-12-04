//! Instala o cua-driver pelo instalador oficial (https://cua.ai/driver), sem ligar nada a mais:
//! sem iniciar com o sistema, sem conectar a outros agentes (Claude Code, Codex, Cursor) e
//! com as estatísticas de uso desligadas.

use std::process::Stdio;
use std::time::Duration;

use serde::Serialize;
use tokio::process::Command;

use super::find_cua_driver;

#[cfg(windows)]
const WINDOWS_INSTALLER: &str = "https://cua.ai/driver/install.ps1";
const UNIX_INSTALLER: &str = "https://cua.ai/driver/install.sh";
const TIMEOUT: Duration = Duration::from_secs(600);

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CuaStatus {
    pub installed: bool,
    pub version: Option<String>,
    /// "windows", "linux" ou "macos".
    pub platform: &'static str,
    /// Se este sistema tem o instalador automático.
    pub can_install: bool,
}

fn platform() -> &'static str {
    if cfg!(windows) {
        "windows"
    } else if cfg!(target_os = "macos") {
        "macos"
    } else {
        "linux"
    }
}

fn hide_window(cmd: &mut Command) {
    #[cfg(windows)]
    cmd.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
    #[cfg(not(windows))]
    let _ = cmd;
}

pub async fn status() -> CuaStatus {
    let path = find_cua_driver();
    let mut version = None;
    if let Some(p) = &path {
        let mut cmd = Command::new(p);
        cmd.arg("--version").stdin(Stdio::null()).stderr(Stdio::null());
        hide_window(&mut cmd);
        if let Ok(Ok(out)) = tokio::time::timeout(Duration::from_secs(10), cmd.output()).await {
            let v = String::from_utf8_lossy(&out.stdout).trim().trim_start_matches("cua-driver").trim().to_string();
            version = (!v.is_empty()).then_some(v);
        }
    }
    CuaStatus {
        installed: path.is_some(),
        version,
        platform: platform(),
        can_install: cfg!(any(windows, target_os = "linux")),
    }
}

/// Últimas linhas da saída, para explicar um erro.
fn tail(bytes: &[u8]) -> String {
    let s = String::from_utf8_lossy(bytes);
    let lines: Vec<&str> = s.lines().filter(|l| !l.trim().is_empty()).collect();
    lines[lines.len().saturating_sub(6)..].join("\n")
}

fn installer_command() -> Command {
    #[cfg(windows)]
    {
        // Baixa o script para um arquivo e roda com as opções (irm | iex não aceita opções).
        let script = format!(
            "$ErrorActionPreference='Stop'; $p = Join-Path $env:TEMP 'lares-cua-install.ps1'; \
             Invoke-RestMethod '{WINDOWS_INSTALLER}' -OutFile $p; \
             & powershell -NoProfile -ExecutionPolicy Bypass -File $p -NoAutoStart -NoConnect; \
             $code = $LASTEXITCODE; Remove-Item $p -ErrorAction SilentlyContinue; exit $code"
        );
        let mut cmd = Command::new("powershell");
        cmd.args(["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", &script]);
        cmd
    }
    #[cfg(not(windows))]
    {
        let mut cmd = Command::new("bash");
        cmd.args(["-c", &format!("curl -fsSL '{UNIX_INSTALLER}' | bash -s -- --no-connect --no-test")]);
        cmd
    }
}

pub async fn install() -> Result<CuaStatus, String> {
    if !cfg!(any(windows, target_os = "linux")) {
        return Err("A instalação automática funciona no Windows e no Linux.".into());
    }
    let _ = UNIX_INSTALLER; // usado só fora do Windows
    let mut cmd = installer_command();
    cmd.env("CUA_DRIVER_RS_TELEMETRY_ENABLED", "0")
        .env("CUA_TELEMETRY_ENABLED", "0")
        .env("CUA_DRIVER_NO_CONNECT", "1")
        .env("CUA_DRIVER_NO_TEST", "1")
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true);
    hide_window(&mut cmd);
    let out = match tokio::time::timeout(TIMEOUT, cmd.output()).await {
        Err(_) => return Err("A instalação demorou demais. Confira sua internet e tente de novo.".into()),
        Ok(Err(e)) => return Err(format!("Não consegui rodar o instalador: {e}")),
        Ok(Ok(o)) => o,
    };
    let Some(driver) = find_cua_driver() else {
        let detail = tail(&out.stderr);
        let detail = if detail.is_empty() { tail(&out.stdout) } else { detail };
        return Err(if detail.is_empty() {
            "O instalador terminou, mas não achei o cua-driver.".into()
        } else {
            format!("A instalação falhou:\n{detail}")
        });
    };
    // Desliga as estatísticas de uso (o cua-driver vem com elas ligadas).
    let mut t = Command::new(&driver);
    t.args(["telemetry", "disable"]).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null());
    hide_window(&mut t);
    let _ = tokio::time::timeout(Duration::from_secs(20), t.status()).await;
    Ok(status().await)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tail_keeps_last_lines() {
        let t = tail(b"a\n\nb\nc\nd\ne\nf\ng\nh\n");
        assert_eq!(t, "c\nd\ne\nf\ng\nh");
    }
}
