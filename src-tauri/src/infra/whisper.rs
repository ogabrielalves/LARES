//! Transcrição de voz 100% local com o `whisper.cpp`.
//! O programa e o modelo são baixados uma única vez para `%LOCALAPPDATA%\Claudios\whisper`.

use std::path::PathBuf;
use std::process::Stdio;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

use serde::Serialize;
use tauri::{AppHandle, Emitter};
use tokio::process::Command;
use tokio::time::{sleep, timeout};

use crate::error::{AppError, AppResult};

pub const PROGRESS_EVENT: &str = "whisper://progress";

#[cfg(windows)]
const ZIP_URL: &str = "https://github.com/ggml-org/whisper.cpp/releases/download/v1.9.2/whisper-bin-x64.zip";
/// No Linux não há binário pronto: baixa o código-fonte e compila (precisa de cmake e g++).
#[cfg(not(windows))]
const SRC_URL: &str = "https://github.com/ggml-org/whisper.cpp/archive/refs/tags/v1.9.2.tar.gz";
#[cfg(not(windows))]
const SRC_DIR: &str = "whisper.cpp-1.9.2";
const MODEL_URL: &str = "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small-q5_1.bin";
const MODEL_FILE: &str = "ggml-small-q5_1.bin";
/// Tamanhos aproximados, só para calcular a porcentagem.
#[cfg(windows)]
const ZIP_BYTES: u64 = 8_200_000;
const MODEL_BYTES: u64 = 190_085_487;
const TRANSCRIBE_TIMEOUT: Duration = Duration::from_secs(120);

static INSTALLING: AtomicBool = AtomicBool::new(false);

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Progress {
    pub percent: u8,
}

fn base_dir() -> PathBuf {
    crate::config::data_dir().join("whisper")
}

#[cfg(windows)]
fn cli_path() -> PathBuf {
    base_dir().join("Release").join("whisper-cli.exe")
}

#[cfg(not(windows))]
fn cli_path() -> PathBuf {
    base_dir().join("build").join("bin").join("whisper-cli")
}

fn model_path() -> PathBuf {
    base_dir().join(MODEL_FILE)
}

pub fn is_ready() -> bool {
    cli_path().is_file() && model_path().is_file()
}

fn hidden(cmd: &mut Command) -> &mut Command {
    #[cfg(windows)]
    cmd.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
    cmd
}

/// Baixa `url` para `dest` (via curl.exe, que já vem no Windows 10/11) emitindo o progresso.
async fn download(app: &AppHandle, url: &str, dest: &PathBuf, expected: u64, base: f64, span: f64) -> AppResult<()> {
    let part = dest.with_extension("part");
    let _ = std::fs::remove_file(&part);
    let mut cmd = Command::new(crate::config::CURL);
    cmd.args(["-L", "--fail", "-s", "-o"]).arg(&part).arg(url).stdout(Stdio::null()).stderr(Stdio::null()).kill_on_drop(true);
    hidden(&mut cmd);
    let mut child = cmd.spawn().map_err(|e| AppError::Voice(format!("Não consegui baixar: {e}")))?;
    loop {
        if let Some(status) = child.try_wait().map_err(|e| AppError::Voice(e.to_string()))? {
            if !status.success() {
                let _ = std::fs::remove_file(&part);
                return Err(AppError::Voice("O download falhou. Verifique a internet e tente de novo.".into()));
            }
            break;
        }
        let size = std::fs::metadata(&part).map(|m| m.len()).unwrap_or(0);
        let frac = (size as f64 / expected as f64).min(1.0);
        let _ = app.emit(PROGRESS_EVENT, Progress { percent: (base + span * frac).round().min(99.0) as u8 });
        sleep(Duration::from_millis(300)).await;
    }
    std::fs::rename(&part, dest).map_err(|e| AppError::Voice(e.to_string()))
}

pub async fn install(app: AppHandle) -> AppResult<()> {
    if is_ready() {
        return Ok(());
    }
    if INSTALLING.swap(true, Ordering::SeqCst) {
        return Err(AppError::Voice("O download já está em andamento.".into()));
    }
    let result = install_inner(&app).await;
    INSTALLING.store(false, Ordering::SeqCst);
    if result.is_ok() {
        let _ = app.emit(PROGRESS_EVENT, Progress { percent: 100 });
    }
    result
}

async fn install_inner(app: &AppHandle) -> AppResult<()> {
    let dir = base_dir();
    std::fs::create_dir_all(&dir).map_err(|e| AppError::Voice(e.to_string()))?;

    #[cfg(windows)]
    if !cli_path().is_file() {
        let zip = dir.join("whisper-bin.zip");
        download(app, ZIP_URL, &zip, ZIP_BYTES, 0.0, 4.0).await?;
        let mut tar = Command::new("tar.exe");
        tar.arg("-xf").arg(&zip).arg("-C").arg(&dir).stdout(Stdio::null()).stderr(Stdio::null());
        hidden(&mut tar);
        let ok = tar.status().await.map(|s| s.success()).unwrap_or(false);
        let _ = std::fs::remove_file(&zip);
        if !ok || !cli_path().is_file() {
            return Err(AppError::Voice("Não consegui abrir o programa de voz baixado.".into()));
        }
    }
    #[cfg(not(windows))]
    if !cli_path().is_file() {
        let tgz = dir.join("whisper-src.tar.gz");
        download(app, SRC_URL, &tgz, 6_000_000, 0.0, 2.0).await?;
        let mut tar = Command::new("tar");
        tar.arg("-xzf").arg(&tgz).arg("-C").arg(&dir).stdout(Stdio::null()).stderr(Stdio::null());
        let ok = tar.status().await.map(|s| s.success()).unwrap_or(false);
        let _ = std::fs::remove_file(&tgz);
        if !ok {
            return Err(AppError::Voice("Não consegui abrir o código do programa de voz.".into()));
        }
        let build = dir.join("build");
        let jobs = std::thread::available_parallelism().map(|n| n.get()).unwrap_or(4).to_string();
        let steps: [Vec<std::ffi::OsString>; 2] = [
            vec!["-S".into(), dir.join(SRC_DIR).into(), "-B".into(), build.clone().into(),
                 "-DCMAKE_BUILD_TYPE=Release".into(), "-DBUILD_SHARED_LIBS=OFF".into(),
                 "-DWHISPER_BUILD_TESTS=OFF".into()],
            vec!["--build".into(), build.clone().into(), "--config".into(), "Release".into(),
                 "-j".into(), jobs.into(), "--target".into(), "whisper-cli".into()],
        ];
        for args in steps {
            let ok = Command::new("cmake").args(&args).stdout(Stdio::null()).stderr(Stdio::null())
                .status().await.map(|s| s.success()).unwrap_or(false);
            if !ok {
                return Err(AppError::Voice("Não consegui compilar o programa de voz (instale cmake e g++).".into()));
            }
        }
        let _ = app.emit(PROGRESS_EVENT, Progress { percent: 4 });
        if !cli_path().is_file() {
            return Err(AppError::Voice("Não consegui compilar o programa de voz.".into()));
        }
    }
    if !model_path().is_file() {
        download(app, MODEL_URL, &model_path(), MODEL_BYTES, 4.0, 95.0).await?;
    }
    Ok(())
}

/// Recebe um WAV (16 kHz, mono, 16 bits) e devolve o texto em português.
pub async fn transcribe(wav: Vec<u8>) -> AppResult<String> {
    if !is_ready() {
        return Err(AppError::Voice("O modelo de voz ainda não foi baixado.".into()));
    }
    let file = std::env::temp_dir().join(format!("claudios-voz-{}.wav", uuid::Uuid::new_v4()));
    std::fs::write(&file, &wav).map_err(|e| AppError::Voice(e.to_string()))?;

    let threads = std::thread::available_parallelism().map(|n| n.get().min(8)).unwrap_or(4).to_string();
    let mut cmd = Command::new(cli_path());
    cmd.arg("-m").arg(model_path()).arg("-f").arg(&file).args(["-l", "pt", "-nt", "-np", "-t", &threads])
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .kill_on_drop(true);
    hidden(&mut cmd);
    let run = timeout(TRANSCRIBE_TIMEOUT, cmd.output()).await;
    let _ = std::fs::remove_file(&file);
    let out = run
        .map_err(|_| AppError::Voice("A transcrição demorou demais.".into()))?
        .map_err(|e| AppError::Voice(format!("Não consegui transcrever: {e}")))?;
    if !out.status.success() {
        return Err(AppError::Voice("A transcrição falhou.".into()));
    }
    Ok(clean(&String::from_utf8_lossy(&out.stdout)))
}

/// Junta as linhas e tira marcações como "[BLANK_AUDIO]".
fn clean(raw: &str) -> String {
    let joined = raw.lines().map(str::trim).filter(|l| !l.is_empty()).collect::<Vec<_>>().join(" ");
    let t = joined.trim();
    let is_tag = t.starts_with('[') && t.ends_with(']') || t.starts_with('(') && t.ends_with(')');
    if is_tag { String::new() } else { t.to_string() }
}

#[cfg(test)]
mod tests {
    use super::clean;

    #[test]
    fn cleans_output() {
        assert_eq!(clean("\n Olá mundo.\n\n"), "Olá mundo.");
        assert_eq!(clean(" [BLANK_AUDIO]\n"), "");
        assert_eq!(clean(" Linha um.\n Linha dois.\n"), "Linha um. Linha dois.");
    }
}
