//! Motores com GPU para o whisper, teste de velocidade e remoção do que o Claudios baixou.
//!
//! - Vulkan: compila o whisper.cpp aqui (precisa do Vulkan SDK e de um compilador C++ com CMake).
//! - CUDA: baixa o binário oficial do whisper.cpp (só NVIDIA no Windows).

use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::time::{Duration, Instant};

use serde::Serialize;
use tokio::process::Command;

use crate::config::hide_console;
use crate::error::{AppError, AppResult};
use crate::infra::toolchain;
use crate::infra::whisper::{self, base_dir, Engine, Model};

#[cfg(windows)]
const CUDA_URL: &str = "https://github.com/ggml-org/whisper.cpp/releases/download/v1.9.2/whisper-cublas-12.4.0-bin-x64.zip";
pub const CUDA_BYTES: u64 = 670_611_449;
const BUILD_TIMEOUT: Duration = Duration::from_secs(40 * 60);
/// Frase de exemplo (voz sintética em português, 16 kHz mono) usada no teste de velocidade.
const SAMPLE_WAV: &[u8] = include_bytes!("../../assets/amostra-voz.wav");

/// Progresso de uma etapa: fração de 0 a 1 e o texto curto da etapa.
pub type OnProgress<'a> = &'a (dyn Fn(f64, &str) + Send + Sync);

fn err(msg: impl Into<String>) -> AppError {
    AppError::Voice(msg.into())
}

/// Arquivo com a saída completa da última compilação (o "Ver detalhes").
pub fn build_log_path() -> PathBuf {
    crate::config::data_dir().join("logs").join("whisper-vulkan.log")
}

/// Tamanho de um arquivo ou pasta, em bytes.
pub fn size_of(path: &Path) -> u64 {
    let Ok(meta) = std::fs::symlink_metadata(path) else { return 0 };
    if meta.is_file() {
        return meta.len();
    }
    std::fs::read_dir(path).map(|rd| rd.flatten().map(|e| size_of(&e.path())).sum()).unwrap_or(0)
}

// ---------- CUDA ----------

#[cfg(windows)]
pub async fn install_cuda(on: OnProgress<'_>) -> AppResult<()> {
    let dir = Engine::Cuda.dir();
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).map_err(|e| err(e.to_string()))?;
    let zip = base_dir().join("whisper-cuda.zip");
    whisper::download(CUDA_URL, &zip, CUDA_BYTES, &|f| on(f * 0.92, "Baixando")).await?;
    on(0.94, "Abrindo o pacote");
    let mut tar = Command::new("tar.exe");
    tar.arg("-xf").arg(&zip).arg("-C").arg(&dir).stdout(Stdio::null()).stderr(Stdio::null());
    hide_console(&mut tar);
    let ok = tar.status().await.map(|s| s.success()).unwrap_or(false);
    let _ = std::fs::remove_file(&zip);
    if !ok || Engine::Cuda.cli().is_none() {
        let _ = std::fs::remove_dir_all(&dir);
        return Err(err("Não consegui abrir o pacote do motor CUDA."));
    }
    whisper::engine_works(Engine::Cuda).await.map_err(|e| err(format!("O motor CUDA não abriu: {e}.")))?;
    Ok(())
}

#[cfg(not(windows))]
pub async fn install_cuda(_on: OnProgress<'_>) -> AppResult<()> {
    Err(err("O motor CUDA pronto só existe para Windows. No Linux, use o Vulkan."))
}

// ---------- Vulkan (compila) ----------

/// Linha que melhor explica a falha (a primeira com "error"), ou a última.
fn error_line(log: &str) -> Option<String> {
    let lines: Vec<&str> = log.lines().map(str::trim).filter(|l| !l.is_empty()).collect();
    let line = lines
        .iter()
        .find(|l| {
            let low = l.to_lowercase();
            (low.contains("error") || low.contains("erro")) && !low.contains("warning") && !low.contains("0 error")
        })
        .or(lines.last())?;
    Some(line.chars().take(240).collect())
}

/// Progresso da compilação lido do log: "[ 45%]" (make/ninja) ou, no MSBuild, pela quantidade de linhas.
fn build_fraction(log: &str) -> f64 {
    let pct = log
        .lines()
        .rev()
        .find_map(|l| {
            let l = l.trim_start();
            let rest = l.strip_prefix('[')?;
            let (n, _) = rest.split_once('%')?;
            n.trim().parse::<f64>().ok()
        });
    match pct {
        Some(p) => (p / 100.0).clamp(0.0, 1.0),
        None => {
            let n = log.lines().count() as f64;
            1.0 - (-n / 180.0).exp()
        }
    }
}

async fn run_logged(cmd: &mut Command, log: &Path, on_tick: &(dyn Fn(&str) + Send + Sync)) -> Result<bool, String> {
    let file = std::fs::OpenOptions::new().create(true).append(true).open(log).map_err(|e| e.to_string())?;
    let file2 = file.try_clone().map_err(|e| e.to_string())?;
    cmd.stdin(Stdio::null()).stdout(Stdio::from(file)).stderr(Stdio::from(file2)).kill_on_drop(true);
    hide_console(cmd);
    let mut child = cmd.spawn().map_err(|e| e.to_string())?;
    let started = Instant::now();
    loop {
        if let Some(status) = child.try_wait().map_err(|e| e.to_string())? {
            return Ok(status.success());
        }
        if started.elapsed() > BUILD_TIMEOUT {
            let _ = child.kill().await;
            return Err("A compilação passou de 40 minutos e foi interrompida.".into());
        }
        on_tick(&std::fs::read_to_string(log).unwrap_or_default());
        tokio::time::sleep(Duration::from_millis(700)).await;
    }
}

pub async fn build_vulkan(on: OnProgress<'_>) -> AppResult<()> {
    let sdk = toolchain::vulkan_sdk().await;
    if !sdk.installed {
        return Err(err("Instale o Vulkan SDK antes de ativar a GPU."));
    }
    let missing = toolchain::missing_for_gpu_build().await;
    if !missing.is_empty() {
        return Err(err(format!("Para compilar falta: {}.", missing.join(", "))));
    }
    let cmake = toolchain::cmake().await.ok_or_else(|| err("Não achei o CMake."))?;

    let work = base_dir().join("vulkan-work");
    let _ = std::fs::remove_dir_all(&work);
    std::fs::create_dir_all(&work).map_err(|e| err(e.to_string()))?;
    let log = build_log_path();
    if let Some(d) = log.parent() {
        std::fs::create_dir_all(d).map_err(|e| err(e.to_string()))?;
    }
    std::fs::write(&log, "").map_err(|e| err(e.to_string()))?;

    let result = build_in(&work, &cmake, sdk.root.as_deref(), &log, on).await;
    let _ = std::fs::remove_dir_all(&work);
    result
}

async fn build_in(work: &Path, cmake: &Path, sdk_root: Option<&Path>, log: &Path, on: OnProgress<'_>) -> AppResult<()> {
    let fail = |prefix: &str| {
        let text = std::fs::read_to_string(log).unwrap_or_default();
        match error_line(&text) {
            Some(l) => err(format!("{prefix}: {l}")),
            None => err(format!("{prefix}.")),
        }
    };

    on(0.0, "Baixando o código");
    let tgz = work.join("src.tar.gz");
    whisper::download(whisper::SRC_URL, &tgz, whisper::SRC_BYTES, &|f| on(f * 0.06, "Baixando o código")).await?;
    let mut tar = Command::new(if cfg!(windows) { "tar.exe" } else { "tar" });
    tar.arg("-xzf").arg(&tgz).arg("-C").arg(work).stdout(Stdio::null()).stderr(Stdio::null());
    hide_console(&mut tar);
    if !tar.status().await.map(|s| s.success()).unwrap_or(false) {
        return Err(err("Não consegui abrir o código do whisper."));
    }
    let src = work.join(whisper::SRC_DIR);
    let build = work.join("build");

    let with_env = |cmd: &mut Command| {
        if let Some(root) = sdk_root {
            cmd.env("VULKAN_SDK", root);
            let bin = root.join("Bin");
            let path = std::env::var_os("PATH").unwrap_or_default();
            let joined = std::env::join_paths(std::iter::once(bin).chain(std::env::split_paths(&path)));
            if let Ok(p) = joined {
                cmd.env("PATH", p);
            }
        }
    };

    on(0.07, "Preparando");
    let mut configure = Command::new(cmake);
    configure
        .arg("-S").arg(&src)
        .arg("-B").arg(&build)
        .args([
            "-DGGML_VULKAN=ON",
            "-DBUILD_SHARED_LIBS=OFF",
            "-DWHISPER_BUILD_TESTS=OFF",
            "-DWHISPER_BUILD_SERVER=OFF",
            "-DCMAKE_BUILD_TYPE=Release",
        ]);
    with_env(&mut configure);
    match run_logged(&mut configure, log, &|_| on(0.1, "Preparando")).await {
        Ok(true) => {}
        Ok(false) => return Err(fail("A preparação da compilação falhou")),
        Err(e) => return Err(err(e)),
    }

    let jobs = std::thread::available_parallelism().map(|n| n.get()).unwrap_or(4).to_string();
    let mut compile = Command::new(cmake);
    compile
        .arg("--build").arg(&build)
        .args(["--config", "Release", "-j", &jobs, "--target", "whisper-cli"]);
    with_env(&mut compile);
    let start_lines = std::fs::read_to_string(log).map(|s| s.lines().count()).unwrap_or(0);
    let tick = |text: &str| {
        let own: String = text.lines().skip(start_lines).collect::<Vec<_>>().join("\n");
        on(0.12 + 0.84 * build_fraction(&own), "Compilando");
    };
    match run_logged(&mut compile, log, &tick).await {
        Ok(true) => {}
        Ok(false) => return Err(fail("A compilação falhou")),
        Err(e) => return Err(err(e)),
    }

    on(0.97, "Conferindo");
    let exe = if cfg!(windows) { "whisper-cli.exe" } else { "whisper-cli" };
    let built = [build.join("bin").join("Release").join(exe), build.join("bin").join(exe)]
        .into_iter()
        .find(|p| p.is_file())
        .ok_or_else(|| err("A compilação terminou, mas não achei o whisper-cli."))?;
    let dest = Engine::Vulkan.dir().join("bin");
    let _ = std::fs::remove_dir_all(Engine::Vulkan.dir());
    std::fs::create_dir_all(&dest).map_err(|e| err(e.to_string()))?;
    // Copia o programa e as bibliotecas que tiverem ficado ao lado dele.
    if let Some(dir) = built.parent() {
        for entry in std::fs::read_dir(dir).map_err(|e| err(e.to_string()))?.flatten() {
            let p = entry.path();
            let name = p.file_name().unwrap_or_default().to_string_lossy().to_lowercase();
            if p == built || name.ends_with(".dll") || name.ends_with(".so") {
                std::fs::copy(&p, dest.join(entry.file_name())).map_err(|e| err(e.to_string()))?;
            }
        }
    }
    if let Err(e) = whisper::engine_works(Engine::Vulkan).await {
        let _ = std::fs::remove_dir_all(Engine::Vulkan.dir());
        return Err(err(format!("O motor compilado não abriu: {e}.")));
    }
    Ok(())
}

// ---------- Teste de velocidade ----------

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BenchResult {
    pub engine: Engine,
    pub model: Model,
    /// Segundos para transcrever a frase de exemplo (melhor de duas).
    pub seconds: Option<f64>,
    /// O motor com GPU usou mesmo a placa (senão, caiu na CPU).
    pub gpu_used: bool,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Bench {
    pub results: Vec<BenchResult>,
    /// Índice do resultado sugerido.
    pub best: Option<usize>,
    /// Duração da frase de exemplo, em segundos.
    pub sample_seconds: f64,
}

/// Sugestão: entre os que ficaram perto do mais rápido, o modelo mais preciso.
fn pick_best(results: &[BenchResult]) -> Option<usize> {
    let valid: Vec<(usize, f64)> = results
        .iter()
        .enumerate()
        .filter(|(_, r)| r.error.is_none() && (!r.engine.is_gpu() || r.gpu_used))
        .filter_map(|(i, r)| r.seconds.map(|s| (i, s)))
        .collect();
    let fastest = valid.iter().map(|(_, s)| *s).fold(f64::INFINITY, f64::min);
    let limit = (fastest * 1.35).max(fastest + 0.6);
    valid
        .iter()
        .filter(|(_, s)| *s <= limit)
        .max_by(|(ia, sa), (ib, sb)| {
            let rank = |i: usize| (results[i].model == Model::Turbo) as u8;
            rank(*ia).cmp(&rank(*ib)).then(sb.partial_cmp(sa).unwrap_or(std::cmp::Ordering::Equal))
        })
        .map(|(i, _)| *i)
}

fn sample_seconds() -> f64 {
    // WAV PCM 16 kHz, 16 bits, mono: 32 000 bytes por segundo depois do cabeçalho.
    (SAMPLE_WAV.len().saturating_sub(44)) as f64 / 32_000.0
}

pub async fn benchmark(on: OnProgress<'_>) -> AppResult<Bench> {
    let mut combos = Vec::new();
    for engine in Engine::ALL {
        if whisper::engine_works(engine).await.is_ok() {
            for model in Model::ALL.into_iter().filter(|m| m.is_intact()) {
                combos.push((engine, model));
            }
        }
    }
    if combos.is_empty() {
        return Err(err("Instale o motor de transcrição e um modelo antes de testar."));
    }
    let wav = std::env::temp_dir().join(format!("claudios-teste-{}.wav", uuid::Uuid::new_v4()));
    std::fs::write(&wav, SAMPLE_WAV).map_err(|e| err(e.to_string()))?;
    let total = combos.len() as f64;
    let mut results = Vec::new();
    for (i, (engine, model)) in combos.into_iter().enumerate() {
        let mut best: Option<f64> = None;
        let mut gpu_used = false;
        let mut error = None;
        for round in 0..2 {
            on((i as f64 * 2.0 + round as f64) / (total * 2.0), &format!("{} · {}", model.id(), engine.id()));
            let t = Instant::now();
            match whisper::run_cli(engine, model, &wav).await {
                Ok(run) => {
                    let s = t.elapsed().as_secs_f64();
                    best = Some(best.map_or(s, |b| b.min(s)));
                    gpu_used |= run.gpu_used;
                }
                Err(e) => {
                    error = Some(e.to_string());
                    break;
                }
            }
        }
        results.push(BenchResult { engine, model, seconds: best, gpu_used, error });
    }
    let _ = std::fs::remove_file(&wav);
    on(1.0, "Pronto");
    Ok(Bench { best: pick_best(&results), results, sample_seconds: sample_seconds() })
}

// ---------- Remover ----------

/// Apaga um motor ou modelo baixado pelo Claudios e devolve quantos bytes liberou.
pub fn remove_engine(engine: Engine) -> AppResult<u64> {
    let dir = engine.dir();
    let size = size_of(&dir);
    if dir.exists() {
        std::fs::remove_dir_all(&dir).map_err(|e| err(format!("Não consegui apagar ({e}). Feche o que estiver usando a voz e tente de novo.")))?;
    }
    Ok(size)
}

pub fn remove_model(model: Model) -> AppResult<u64> {
    let path = model.path();
    let size = size_of(&path);
    if path.exists() {
        std::fs::remove_file(&path).map_err(|e| err(format!("Não consegui apagar ({e}).")))?;
    }
    Ok(size)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn r(engine: Engine, model: Model, s: f64, gpu: bool) -> BenchResult {
        BenchResult { engine, model, seconds: Some(s), gpu_used: gpu, error: None }
    }

    #[test]
    fn prefers_turbo_when_close() {
        let res = vec![r(Engine::Cpu, Model::Small, 2.4, false), r(Engine::Vulkan, Model::Turbo, 2.8, true)];
        assert_eq!(pick_best(&res), Some(1));
    }

    #[test]
    fn prefers_fast_when_turbo_slow() {
        let res = vec![r(Engine::Cpu, Model::Small, 2.4, false), r(Engine::Cpu, Model::Turbo, 9.0, false)];
        assert_eq!(pick_best(&res), Some(0));
    }

    #[test]
    fn ignores_gpu_that_fell_back_to_cpu() {
        let res = vec![r(Engine::Cpu, Model::Small, 3.0, false), r(Engine::Vulkan, Model::Turbo, 1.0, false)];
        assert_eq!(pick_best(&res), Some(0));
    }

    #[test]
    fn reads_build_progress() {
        assert!((build_fraction("[ 10%] a\n[ 50%] b\n") - 0.5).abs() < 1e-9);
        assert!(build_fraction("x\ny\n") > 0.0);
    }

    #[test]
    fn finds_error_line() {
        let log = "ok\nfoo.cpp(3): error C2065: 'x': undeclared\nmais\n";
        assert!(error_line(log).unwrap().contains("C2065"));
        assert_eq!(error_line("a\nb\n").as_deref(), Some("b"));
    }

    #[test]
    fn sample_is_a_few_seconds() {
        let s = sample_seconds();
        assert!(s > 3.0 && s < 15.0, "{s}");
    }

    /// Instala o motor de CPU e o Small numa pasta temporária e roda o teste de velocidade:
    /// `cargo test --lib teste_real -- --ignored --nocapture` (baixa ~200 MB).
    #[test]
    #[ignore]
    fn teste_real_de_velocidade() {
        let tmp = std::env::temp_dir().join("claudios-teste-componentes");
        std::env::set_var(if cfg!(windows) { "LOCALAPPDATA" } else { "XDG_DATA_HOME" }, &tmp);
        tauri::async_runtime::block_on(async {
            if Engine::Cpu.cli().is_none() {
                whisper::install_cpu(&|_| {}).await.unwrap();
            }
            if !Model::Small.is_intact() {
                whisper::download_model(Model::Small, &|_| {}).await.unwrap();
            }
            whisper::engine_works(Engine::Cpu).await.unwrap();
            let bench = benchmark(&|f, s| println!("{:.0}% {s}", f * 100.0)).await.unwrap();
            println!("{}", serde_json::to_string_pretty(&bench).unwrap());
            let file = std::env::temp_dir().join("claudios-amostra.wav");
            std::fs::write(&file, SAMPLE_WAV).unwrap();
            println!("texto: {}", whisper::run_cli(Engine::Cpu, Model::Small, &file).await.unwrap().text);
            assert_eq!(remove_model(Model::Small).unwrap(), Model::Small.bytes());
        });
    }
}
