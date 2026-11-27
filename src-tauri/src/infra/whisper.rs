//! Transcrição de voz 100% local com o `whisper.cpp`.
//! Os programas e os modelos ficam em `%LOCALAPPDATA%\Claudios\whisper`.
//!
//! - Motor (`Engine`): CPU (binário oficial), Vulkan (compilado aqui, para placas AMD, NVIDIA e
//!   Intel) ou CUDA (binário oficial, só NVIDIA no Windows).
//! - Modelo (`Model`): Small (rápido) ou Turbo (mais preciso).
//!
//! As duas escolhas são separadas e ficam no `config.json` (`whisperEngine`, `whisperModel`).
//! A instalação do motor com GPU e o teste de velocidade ficam em `whisper_setup`.

use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter};
use tokio::process::Command;
use tokio::time::{sleep, timeout};

use crate::config::hide_console;
use crate::error::{AppError, AppResult};

pub const PROGRESS_EVENT: &str = "whisper://progress";
pub const VERSION: &str = "1.9.2";

#[cfg(windows)]
const ZIP_URL: &str = "https://github.com/ggml-org/whisper.cpp/releases/download/v1.9.2/whisper-bin-x64.zip";
/// Código-fonte (no Linux para o motor de CPU; nos dois sistemas para o motor Vulkan).
pub const SRC_URL: &str = "https://github.com/ggml-org/whisper.cpp/archive/refs/tags/v1.9.2.tar.gz";
pub const SRC_DIR: &str = "whisper.cpp-1.9.2";
/// Tamanhos aproximados, só para calcular a porcentagem.
#[cfg(windows)]
const ZIP_BYTES: u64 = 8_200_000;
pub const SRC_BYTES: u64 = 6_000_000;
const TRANSCRIBE_TIMEOUT: Duration = Duration::from_secs(120);

static INSTALLING: AtomicBool = AtomicBool::new(false);

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Progress {
    pub percent: u8,
}

/// Onde a transcrição roda.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Engine {
    Cpu,
    Vulkan,
    Cuda,
}

impl Engine {
    pub const ALL: [Engine; 3] = [Engine::Cpu, Engine::Vulkan, Engine::Cuda];

    pub fn id(self) -> &'static str {
        match self {
            Engine::Cpu => "cpu",
            Engine::Vulkan => "vulkan",
            Engine::Cuda => "cuda",
        }
    }

    pub fn from_id(id: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|e| e.id() == id)
    }

    /// Pasta do motor (o que o "Remover" apaga). O de CPU fica onde sempre ficou.
    pub fn dir(self) -> PathBuf {
        match self {
            #[cfg(windows)]
            Engine::Cpu => base_dir().join("Release"),
            #[cfg(not(windows))]
            Engine::Cpu => base_dir().join("build"),
            Engine::Vulkan => base_dir().join("vulkan"),
            Engine::Cuda => base_dir().join("cuda"),
        }
    }

    /// Caminho do `whisper-cli`, se o motor estiver instalado.
    pub fn cli(self) -> Option<PathBuf> {
        let exe = if cfg!(windows) { "whisper-cli.exe" } else { "whisper-cli" };
        let candidates: Vec<PathBuf> = match self {
            #[cfg(windows)]
            Engine::Cpu => vec![self.dir().join(exe)],
            #[cfg(not(windows))]
            Engine::Cpu => vec![self.dir().join("bin").join(exe)],
            Engine::Vulkan => vec![self.dir().join("bin").join(exe)],
            Engine::Cuda => vec![self.dir().join("Release").join(exe), self.dir().join(exe)],
        };
        candidates.into_iter().find(|p| p.is_file())
    }

    pub fn is_gpu(self) -> bool {
        self != Engine::Cpu
    }
}

/// Modelo de transcrição.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Model {
    Small,
    Turbo,
}

impl Model {
    pub const ALL: [Model; 2] = [Model::Small, Model::Turbo];

    pub fn id(self) -> &'static str {
        match self {
            Model::Small => "small",
            Model::Turbo => "turbo",
        }
    }

    pub fn from_id(id: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|m| m.id() == id)
    }

    fn file(self) -> &'static str {
        match self {
            Model::Small => "ggml-small-q5_1.bin",
            Model::Turbo => "ggml-large-v3-turbo-q5_0.bin",
        }
    }

    pub fn url(self) -> String {
        format!("https://huggingface.co/ggerganov/whisper.cpp/resolve/main/{}", self.file())
    }

    /// Tamanho exato do arquivo publicado (usado para conferir o download).
    pub fn bytes(self) -> u64 {
        match self {
            Model::Small => 190_085_487,
            Model::Turbo => 574_041_195,
        }
    }

    pub fn path(self) -> PathBuf {
        base_dir().join(self.file())
    }

    pub fn is_installed(self) -> bool {
        self.path().is_file()
    }

    /// Arquivo presente e com o tamanho certo.
    pub fn is_intact(self) -> bool {
        std::fs::metadata(self.path()).map(|m| m.len() == self.bytes()).unwrap_or(false)
    }
}

pub fn base_dir() -> PathBuf {
    crate::config::data_dir().join("whisper")
}

/// Motor e modelo escolhidos (se ainda existirem); senão, o primeiro instalado.
pub fn active() -> Option<(Engine, Model)> {
    let cfg = crate::config::read_settings();
    let want_engine = cfg["whisperEngine"].as_str().and_then(Engine::from_id);
    let want_model = cfg["whisperModel"].as_str().and_then(Model::from_id);
    let engine = want_engine
        .filter(|e| e.cli().is_some())
        .or_else(|| Engine::ALL.into_iter().find(|e| e.cli().is_some()))?;
    let model = want_model
        .filter(|m| m.is_installed())
        .or_else(|| Model::ALL.into_iter().find(|m| m.is_installed()))?;
    Some((engine, model))
}

/// Guarda a escolha de motor e modelo (os dois precisam estar instalados).
pub fn set_choice(engine: Engine, model: Model) -> AppResult<()> {
    if engine.cli().is_none() {
        return Err(AppError::Voice("Esse motor não está instalado.".into()));
    }
    if !model.is_installed() {
        return Err(AppError::Voice("Esse modelo não está instalado.".into()));
    }
    let save = |k: &str, v: &str| crate::config::write_setting(k, Some(serde_json::Value::String(v.into())));
    save("whisperEngine", engine.id())
        .and_then(|_| save("whisperModel", model.id()))
        .map_err(|e| AppError::Voice(e.to_string()))
}

pub fn is_ready() -> bool {
    active().is_some()
}

fn hidden(cmd: &mut Command) -> &mut Command {
    hide_console(cmd)
}

/// Baixa `url` para `dest` (via curl, que já vem no Windows 10/11) avisando o progresso (0 a 1).
pub async fn download(url: &str, dest: &Path, expected: u64, on_progress: &(dyn Fn(f64) + Send + Sync)) -> AppResult<()> {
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
        on_progress((size as f64 / expected.max(1) as f64).min(1.0));
        sleep(Duration::from_millis(300)).await;
    }
    let _ = std::fs::remove_file(dest);
    std::fs::rename(&part, dest).map_err(|e| AppError::Voice(e.to_string()))
}

/// Baixa um modelo e confere o tamanho.
pub async fn download_model(model: Model, on_progress: &(dyn Fn(f64) + Send + Sync)) -> AppResult<()> {
    std::fs::create_dir_all(base_dir()).map_err(|e| AppError::Voice(e.to_string()))?;
    download(&model.url(), &model.path(), model.bytes(), on_progress).await?;
    if !model.is_intact() {
        let _ = std::fs::remove_file(model.path());
        return Err(AppError::Voice("O modelo baixado veio incompleto. Tente de novo.".into()));
    }
    Ok(())
}

/// Instalação mínima para ditar (motor de CPU + modelo Small), usada pelo microfone.
pub async fn install(app: AppHandle) -> AppResult<()> {
    if is_ready() {
        return Ok(());
    }
    if INSTALLING.swap(true, Ordering::SeqCst) {
        return Err(AppError::Voice("O download já está em andamento.".into()));
    }
    let emit = |p: f64| {
        let _ = app.emit(PROGRESS_EVENT, Progress { percent: p.round().min(99.0) as u8 });
    };
    let result = async {
        if Engine::ALL.iter().all(|e| e.cli().is_none()) {
            install_cpu(&|f| emit(4.0 * f)).await?;
        }
        if Model::ALL.iter().all(|m| !m.is_installed()) {
            download_model(Model::Small, &|f| emit(4.0 + 95.0 * f)).await?;
        }
        Ok(())
    }
    .await;
    INSTALLING.store(false, Ordering::SeqCst);
    if result.is_ok() {
        let _ = app.emit(PROGRESS_EVENT, Progress { percent: 100 });
    }
    result
}

/// Instala o motor de CPU: no Windows baixa o binário oficial; no Linux compila (cmake e g++).
pub async fn install_cpu(on_progress: &(dyn Fn(f64) + Send + Sync)) -> AppResult<()> {
    let dir = base_dir();
    std::fs::create_dir_all(&dir).map_err(|e| AppError::Voice(e.to_string()))?;

    #[cfg(windows)]
    {
        let zip = dir.join("whisper-bin.zip");
        download(ZIP_URL, &zip, ZIP_BYTES, on_progress).await?;
        let mut tar = Command::new("tar.exe");
        tar.arg("-xf").arg(&zip).arg("-C").arg(&dir).stdout(Stdio::null()).stderr(Stdio::null());
        hidden(&mut tar);
        let ok = tar.status().await.map(|s| s.success()).unwrap_or(false);
        let _ = std::fs::remove_file(&zip);
        if !ok || Engine::Cpu.cli().is_none() {
            return Err(AppError::Voice("Não consegui abrir o programa de voz baixado.".into()));
        }
    }
    #[cfg(not(windows))]
    {
        let tgz = dir.join("whisper-src.tar.gz");
        download(SRC_URL, &tgz, SRC_BYTES, &|f| on_progress(f * 0.5)).await?;
        let mut tar = Command::new("tar");
        tar.arg("-xzf").arg(&tgz).arg("-C").arg(&dir).stdout(Stdio::null()).stderr(Stdio::null());
        let ok = tar.status().await.map(|s| s.success()).unwrap_or(false);
        let _ = std::fs::remove_file(&tgz);
        if !ok {
            return Err(AppError::Voice("Não consegui abrir o código do programa de voz.".into()));
        }
        let build = Engine::Cpu.dir();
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
        on_progress(1.0);
        if Engine::Cpu.cli().is_none() {
            return Err(AppError::Voice("Não consegui compilar o programa de voz.".into()));
        }
    }
    Ok(())
}

/// Resultado de uma transcrição com detalhes (para o teste de velocidade).
pub struct Run {
    pub text: String,
    /// O whisper disse no log que usou a placa de vídeo.
    pub gpu_used: bool,
}

/// Transcreve o arquivo `wav` com o motor e o modelo dados.
pub async fn run_cli(engine: Engine, model: Model, wav: &Path) -> AppResult<Run> {
    let cli = engine.cli().ok_or_else(|| AppError::Voice("O motor de voz não está instalado.".into()))?;
    let threads = std::thread::available_parallelism().map(|n| n.get().min(8)).unwrap_or(4).to_string();
    let mut cmd = Command::new(&cli);
    cmd.arg("-m").arg(model.path()).arg("-f").arg(wav).args(["-l", "pt", "-nt", "-np", "-t", &threads]);
    if let Some(dir) = cli.parent() {
        cmd.current_dir(dir); // acha as DLLs que vêm junto (CUDA)
    }
    cmd.stdout(Stdio::piped()).stderr(Stdio::piped()).kill_on_drop(true);
    hidden(&mut cmd);
    let out = timeout(TRANSCRIBE_TIMEOUT, cmd.output())
        .await
        .map_err(|_| AppError::Voice("A transcrição demorou demais.".into()))?
        .map_err(|e| AppError::Voice(format!("Não consegui transcrever: {e}")))?;
    if !out.status.success() {
        return Err(AppError::Voice("A transcrição falhou.".into()));
    }
    Ok(Run {
        text: clean(&String::from_utf8_lossy(&out.stdout)),
        gpu_used: engine.is_gpu() && used_gpu(&String::from_utf8_lossy(&out.stderr)),
    })
}

/// Recebe um WAV (16 kHz, mono, 16 bits) e devolve o texto em português.
pub async fn transcribe(wav: Vec<u8>) -> AppResult<String> {
    let Some((engine, model)) = active() else {
        return Err(AppError::Voice("O modelo de voz ainda não foi baixado.".into()));
    };
    let file = std::env::temp_dir().join(format!("claudios-voz-{}.wav", uuid::Uuid::new_v4()));
    std::fs::write(&file, &wav).map_err(|e| AppError::Voice(e.to_string()))?;
    let mut run = run_cli(engine, model, &file).await;
    // Se o motor com GPU falhar (ex.: driver trocado), tenta na CPU para não perder a fala.
    if run.is_err() && engine.is_gpu() && Engine::Cpu.cli().is_some() {
        run = run_cli(Engine::Cpu, model, &file).await;
    }
    let _ = std::fs::remove_file(&file);
    Ok(run?.text)
}

/// O motor roda de verdade? (pede a ajuda do programa, sem carregar modelo)
pub async fn engine_works(engine: Engine) -> Result<(), String> {
    let cli = engine.cli().ok_or("não instalado")?;
    let mut cmd = Command::new(&cli);
    cmd.arg("-h").stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped()).kill_on_drop(true);
    if let Some(dir) = cli.parent() {
        cmd.current_dir(dir);
    }
    hidden(&mut cmd);
    let out = timeout(Duration::from_secs(15), cmd.output())
        .await
        .map_err(|_| "o programa não respondeu".to_string())?
        .map_err(|e| format!("o programa não abriu: {e}"))?;
    let text = format!("{}{}", String::from_utf8_lossy(&out.stdout), String::from_utf8_lossy(&out.stderr));
    if text.contains("usage") {
        Ok(())
    } else {
        Err(match out.status.code() {
            Some(c) => format!("o programa fechou com erro ({c:#x})"),
            None => "o programa fechou com erro".to_string(),
        })
    }
}

/// O whisper conta no log qual placa usou.
fn used_gpu(stderr: &str) -> bool {
    let s = stderr.to_lowercase();
    if s.contains("no gpu found") {
        return false;
    }
    s.contains("using vulkan") || s.contains("using cuda") || s.contains("ggml_vulkan: found") || s.contains("ggml_cuda_init: found")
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
    use super::*;

    #[test]
    fn cleans_output() {
        assert_eq!(clean("\n Olá mundo.\n\n"), "Olá mundo.");
        assert_eq!(clean(" [BLANK_AUDIO]\n"), "");
        assert_eq!(clean(" Linha um.\n Linha dois.\n"), "Linha um. Linha dois.");
    }

    #[test]
    fn detects_gpu_in_log() {
        assert!(used_gpu("whisper_backend_init_gpu: using Vulkan0 backend"));
        assert!(!used_gpu("whisper_backend_init_gpu: no GPU found"));
        assert!(!used_gpu("system_info: n_threads = 8"));
    }

    #[test]
    fn ids_round_trip() {
        for e in Engine::ALL {
            assert_eq!(Engine::from_id(e.id()), Some(e));
        }
        for m in Model::ALL {
            assert_eq!(Model::from_id(m.id()), Some(m));
        }
        assert_eq!(Engine::from_id("x"), None);
    }
}
