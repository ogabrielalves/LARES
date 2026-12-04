//! Ferramentas de desenvolvimento que o LARES procura: Node.js, Rust, Build Tools do Visual
//! Studio (C++ e CMake), WebView2 e o Vulkan SDK (para compilar o whisper com GPU).
//! Só olha; quem instala é o usuário (exceto o Vulkan SDK, que tem botão na aba Componentes).

use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::time::Duration;

use serde::Serialize;
use tokio::process::Command;

use crate::config::hide_console;
#[cfg(windows)]
use crate::error::{AppError, AppResult};
use crate::infra::engines::{find_in, home, search_dirs};

/// Roda `exe args` e devolve a primeira linha não vazia da saída.
pub async fn first_line(exe: &Path, args: &[&str]) -> Option<String> {
    let mut cmd = Command::new(exe);
    cmd.args(args).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped()).kill_on_drop(true);
    hide_console(&mut cmd);
    let out = tokio::time::timeout(Duration::from_secs(15), cmd.output()).await.ok()?.ok()?;
    if !out.status.success() {
        return None;
    }
    let text = if out.stdout.is_empty() { out.stderr } else { out.stdout };
    String::from_utf8_lossy(&text).lines().map(str::trim).find(|l| !l.is_empty()).map(str::to_string)
}

/// Procura um programa no PATH (também no PATH do usuário salvo no registro).
pub fn find_exe(name: &str) -> Option<PathBuf> {
    let mut dirs = search_dirs();
    if let Some(h) = home() {
        dirs.push(h.join(".cargo").join("bin"));
    }
    find_in(&dirs, name)
}

#[cfg(windows)]
pub fn reg_string(root: windows::Win32::System::Registry::HKEY, subkey: &str, value: &str) -> Option<String> {
    use windows::core::HSTRING;
    use windows::Win32::System::Registry::{RegGetValueW, RRF_RT_REG_EXPAND_SZ, RRF_RT_REG_SZ, RRF_NOEXPAND};
    let mut buf = vec![0u16; 4096];
    let mut len = (buf.len() * 2) as u32;
    unsafe {
        RegGetValueW(
            root,
            &HSTRING::from(subkey),
            &HSTRING::from(value),
            RRF_RT_REG_SZ | RRF_RT_REG_EXPAND_SZ | RRF_NOEXPAND,
            None,
            Some(buf.as_mut_ptr().cast()),
            Some(&mut len),
        )
        .ok()
        .ok()?;
    }
    let s = String::from_utf16_lossy(&buf[..(len as usize / 2)]).trim_end_matches('\0').trim().to_string();
    (!s.is_empty()).then_some(s)
}

// ---------- Visual Studio Build Tools e CMake ----------

#[cfg(windows)]
fn vswhere() -> Option<PathBuf> {
    let pf = std::env::var_os("ProgramFiles(x86)").map(PathBuf::from)?;
    let p = pf.join("Microsoft Visual Studio").join("Installer").join("vswhere.exe");
    p.is_file().then_some(p)
}

/// Pasta do Visual Studio / Build Tools que tem o compilador C++.
#[cfg(windows)]
pub async fn vs_with_cpp() -> Option<PathBuf> {
    let vswhere = vswhere()?;
    let args = ["-latest", "-products", "*", "-requires", "Microsoft.VisualStudio.Component.VC.Tools.x86.x64"];
    let path = first_line(&vswhere, &[&args[..], &["-property", "installationPath"]].concat()).await?;
    Some(PathBuf::from(path))
}

/// CMake: o que vem com o Build Tools (Windows) ou o do PATH.
pub async fn cmake() -> Option<PathBuf> {
    #[cfg(windows)]
    if let Some(vs) = vs_with_cpp().await {
        let p = vs.join(r"Common7\IDE\CommonExtensions\Microsoft\CMake\CMake\bin\cmake.exe");
        if p.is_file() {
            return Some(p);
        }
    }
    find_exe("cmake")
}

// ---------- Vulkan SDK ----------

/// URL e tamanho do instalador oficial da LunarG (Windows).
#[cfg_attr(not(windows), allow(dead_code))]
pub const VULKAN_SDK_URL: &str = "https://sdk.lunarg.com/sdk/download/latest/windows/vulkan-sdk.exe";
pub const VULKAN_SDK_BYTES: u64 = 303_066_832;
/// No Linux o usuário roda este comando (precisa de sudo).
/// `spirv-headers`: o CMake do whisper.cpp (ggml-vulkan) exige o `SPIRV-HeadersConfig.cmake`.
pub const VULKAN_LINUX_CMD: &str = "sudo apt install libvulkan-dev mesa-vulkan-drivers vulkan-tools glslc spirv-headers";

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VulkanSdk {
    pub installed: bool,
    pub version: Option<String>,
    /// Pasta do SDK (Windows), passada ao CMake como `VULKAN_SDK`.
    #[serde(skip)]
    pub root: Option<PathBuf>,
}

/// Pasta do Vulkan SDK: variável do processo, variável do sistema salva no registro
/// (o app pode ter aberto antes da instalação) ou a versão mais nova em `C:\VulkanSDK`.
#[cfg(windows)]
fn vulkan_sdk_root() -> Option<PathBuf> {
    use windows::Win32::System::Registry::{HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE};
    let has_glslc = |p: &Path| p.join("Bin").join("glslc.exe").is_file();
    let from_env = std::env::var_os("VULKAN_SDK").map(PathBuf::from);
    let from_reg = reg_string(HKEY_LOCAL_MACHINE, r"SYSTEM\CurrentControlSet\Control\Session Manager\Environment", "VULKAN_SDK")
        .or_else(|| reg_string(HKEY_CURRENT_USER, "Environment", "VULKAN_SDK"))
        .map(PathBuf::from);
    if let Some(p) = from_env.into_iter().chain(from_reg).find(|p| has_glslc(p)) {
        return Some(p);
    }
    let drive = std::env::var("SystemDrive").unwrap_or_else(|_| "C:".into());
    let mut dirs: Vec<PathBuf> = std::fs::read_dir(format!("{drive}\\VulkanSDK"))
        .ok()?
        .flatten()
        .map(|e| e.path())
        .filter(|p| has_glslc(p))
        .collect();
    dirs.sort_by_key(|p| version_key(&p.file_name().unwrap_or_default().to_string_lossy()));
    dirs.pop()
}

#[cfg(any(windows, test))]
fn version_key(v: &str) -> Vec<u32> {
    v.split('.').map(|p| p.parse().unwrap_or(0)).collect()
}

pub async fn vulkan_sdk() -> VulkanSdk {
    #[cfg(windows)]
    {
        let Some(root) = vulkan_sdk_root() else {
            return VulkanSdk { installed: false, version: None, root: None };
        };
        // Confere que o compilador de shaders roda de verdade.
        let works = first_line(&root.join("Bin").join("glslc.exe"), &["--version"]).await.is_some();
        let version = root.file_name().map(|n| n.to_string_lossy().to_string());
        VulkanSdk { installed: works, version, root: works.then_some(root) }
    }
    #[cfg(not(windows))]
    {
        let glslc = match find_exe("glslc") {
            Some(p) => first_line(&p, &["--version"]).await,
            None => None,
        };
        let headers = Path::new("/usr/include/vulkan/vulkan.h").is_file();
        VulkanSdk { installed: glslc.is_some() && headers && has_spirv_headers(), version: None, root: None }
    }
}

/// O pacote `spirv-headers` (pedido pelo CMake do motor com GPU) está instalado?
#[cfg(not(windows))]
fn has_spirv_headers() -> bool {
    ["/usr/share/cmake", "/usr/lib/cmake", "/usr/lib/x86_64-linux-gnu/cmake", "/usr/lib/aarch64-linux-gnu/cmake", "/usr/local/share/cmake", "/usr/local/lib/cmake"]
        .iter()
        .any(|d| Path::new(d).join("SPIRV-Headers").join("SPIRV-HeadersConfig.cmake").is_file())
}

/// Baixa o instalador oficial e roda pedindo permissão de administrador (UAC).
#[cfg(windows)]
pub async fn install_vulkan_sdk(on_progress: &(dyn Fn(f64) + Send + Sync)) -> AppResult<()> {
    let dir = crate::config::data_dir().join("downloads");
    std::fs::create_dir_all(&dir).map_err(|e| AppError::Voice(e.to_string()))?;
    let exe = dir.join("vulkan-sdk.exe");
    crate::infra::whisper::download(VULKAN_SDK_URL, &exe, VULKAN_SDK_BYTES, &|f| on_progress(f * 0.8)).await?;
    on_progress(0.85);
    let path = exe.to_string_lossy().replace('\'', "''");
    let script = format!(
        "try {{ $p = Start-Process -FilePath '{path}' -ArgumentList '--accept-licenses','--default-answer','--confirm-command','install' \
         -Verb RunAs -Wait -PassThru -ErrorAction Stop; exit $p.ExitCode }} \
         catch {{ $e = $_.Exception; while ($e) {{ if ($e.NativeErrorCode -eq 1223) {{ exit 1223 }}; $e = $e.InnerException }}; \
         [Console]::Error.WriteLine($_.Exception.Message); exit 1 }}"
    );
    let mut cmd = Command::new("powershell");
    cmd.args(["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", &script])
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    hide_console(&mut cmd);
    let out = cmd.output().await.map_err(|e| AppError::Voice(format!("Não consegui abrir o instalador: {e}")))?;
    let _ = std::fs::remove_file(&exe);
    match out.status.code() {
        Some(0) => {}
        Some(1223) => return Err(AppError::Voice("A instalação foi cancelada na janela de permissão do Windows.".into())),
        code => {
            let msg = String::from_utf8_lossy(&out.stderr).trim().to_string();
            return Err(AppError::Voice(if msg.is_empty() {
                format!("O instalador do Vulkan SDK terminou com erro ({}).", code.unwrap_or(-1))
            } else {
                format!("O instalador do Vulkan SDK falhou: {msg}")
            }));
        }
    }
    if !vulkan_sdk().await.installed {
        return Err(AppError::Voice("O instalador terminou, mas não achei o Vulkan SDK.".into()));
    }
    Ok(())
}

// ---------- Ferramentas para compilar ----------

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Tool {
    pub id: &'static str,
    pub label: String,
    pub ok: bool,
    pub version: Option<String>,
    /// O que fazer quando falta.
    pub hint: Option<String>,
    /// Página oficial para baixar (aberta pelo `components_open_link`).
    pub link: Option<&'static str>,
}

/// Versão curta: "v22.11.0" -> "22.11.0"; "rustc 1.84.0 (..)" -> "1.84.0".
fn short_version(line: &str) -> String {
    line.split_whitespace()
        .find(|w| w.trim_start_matches('v').chars().next().is_some_and(|c| c.is_ascii_digit()))
        .map(|w| w.trim_start_matches('v').to_string())
        .unwrap_or_else(|| line.to_string())
}

async fn tool_version(name: &str, args: &[&str]) -> Option<String> {
    let exe = find_exe(name)?;
    first_line(&exe, args).await.map(|l| short_version(&l))
}

pub async fn build_tools() -> Vec<Tool> {
    let (node, rust) = tokio::join!(tool_version("node", &["-v"]), tool_version("rustc", &["-V"]));
    let mut tools = vec![
        Tool {
            id: "node",
            label: "Node.js".into(),
            ok: node.is_some(),
            hint: node.is_none().then(|| "Instale o Node.js 18 ou mais novo.".to_string()),
            version: node,
            link: Some("node"),
        },
        Tool {
            id: "rust",
            label: "Rust".into(),
            ok: rust.is_some(),
            hint: rust.is_none().then(|| "Instale pelo rustup.".to_string()),
            version: rust,
            link: Some("rust"),
        },
    ];
    #[cfg(windows)]
    {
        use windows::Win32::System::Registry::{HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE};
        let vs = vs_with_cpp().await;
        let cmake = cmake().await;
        let (ok, hint) = match (&vs, &cmake) {
            (Some(_), Some(_)) => (true, None),
            (Some(_), None) => (false, Some("Falta o CMake: no instalador do Visual Studio, marque \"Ferramentas do CMake do C++ para Windows\".".to_string())),
            (None, _) => (false, Some("Instale com a carga \"Desenvolvimento para desktop com C++\".".to_string())),
        };
        tools.push(Tool {
            id: "buildtools",
            label: "Visual Studio Build Tools (C++, CMake)".into(),
            ok,
            // O vswhere devolve números internos (ex.: "18"), que não ajudam; mostra só se tem.
            version: None,
            hint,
            link: Some("buildtools"),
        });
        const WV2: &str = r"Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}";
        let wv = reg_string(HKEY_LOCAL_MACHINE, &format!(r"SOFTWARE\WOW6432Node\{WV2}"), "pv")
            .or_else(|| reg_string(HKEY_LOCAL_MACHINE, &format!(r"SOFTWARE\{WV2}"), "pv"))
            .or_else(|| reg_string(HKEY_CURRENT_USER, &format!(r"SOFTWARE\{WV2}"), "pv"))
            .filter(|v| v != "0.0.0.0");
        tools.push(Tool {
            id: "webview2",
            label: "WebView2".into(),
            ok: wv.is_some(),
            hint: wv.is_none().then(|| "Instale o WebView2 Runtime da Microsoft.".to_string()),
            version: wv,
            link: Some("webview2"),
        });
    }
    #[cfg(not(windows))]
    {
        let (cmake, gpp) = tokio::join!(tool_version("cmake", &["--version"]), tool_version("g++", &["--version"]));
        let webkit = match find_exe("pkg-config") {
            Some(p) => first_line(&p, &["--modversion", "webkit2gtk-4.1"]).await,
            None => None,
        };
        for (id, label, version, pkg) in [
            ("cmake", "CMake", cmake, "cmake"),
            ("gpp", "g++", gpp, "build-essential"),
            ("webkit", "WebKitGTK 4.1", webkit, "libwebkit2gtk-4.1-dev"),
        ] {
            tools.push(Tool {
                id,
                label: label.into(),
                ok: version.is_some(),
                hint: version.is_none().then(|| format!("sudo apt install {pkg}")),
                version,
                link: None,
            });
        }
    }
    tools
}

/// O que falta para compilar o whisper com GPU (vazio = tudo certo).
pub async fn missing_for_gpu_build() -> Vec<String> {
    let mut missing = Vec::new();
    #[cfg(windows)]
    {
        if vs_with_cpp().await.is_none() {
            missing.push("Visual Studio Build Tools com C++".to_string());
        } else if cmake().await.is_none() {
            missing.push("CMake (componente do Build Tools)".to_string());
        }
    }
    #[cfg(not(windows))]
    {
        if cmake().await.is_none() {
            missing.push("cmake".to_string());
        }
        if find_exe("g++").is_none() {
            missing.push("g++".to_string());
        }
    }
    missing
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn short_versions() {
        assert_eq!(short_version("v22.11.0"), "22.11.0");
        assert_eq!(short_version("rustc 1.84.0 (9fc6b4312 2025-01-07)"), "1.84.0");
        assert_eq!(short_version("cmake version 3.28.3"), "3.28.3");
    }

    #[test]
    fn sorts_versions() {
        assert!(version_key("1.4.321.1") > version_key("1.3.296.0"));
    }
}
