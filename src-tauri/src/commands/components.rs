//! Aba "Componentes": verifica tudo o que o Claudios usa neste computador e instala,
//! remove ou testa cada parte, sempre a partir de um clique do usuário.

use std::collections::HashSet;
use std::sync::Mutex;

use serde::Serialize;
use tauri::{AppHandle, Emitter};

use crate::computer::install::{self as cua, CuaStatus};
use crate::error::{AppError, AppResult};
use crate::infra::engines::{self, ClaudeCheck};
use crate::infra::fish::{self, FishStatus};
use crate::infra::sysinfo::{self, Machine};
use crate::infra::toolchain::{self, Tool, VulkanSdk};
use crate::infra::whisper::{self, Engine, Model};
use crate::infra::whisper_setup::{self, Bench};

pub const PROGRESS_EVENT: &str = "components://progress";

/// Tarefas em andamento (uma de cada por vez).
static RUNNING: Mutex<Option<HashSet<String>>> = Mutex::new(None);

struct JobGuard(String);

impl JobGuard {
    fn start(id: &str) -> AppResult<Self> {
        let mut running = RUNNING.lock().unwrap_or_else(|e| e.into_inner());
        let set = running.get_or_insert_with(HashSet::new);
        if !set.insert(id.to_string()) {
            return Err(AppError::Voice("Isso já está em andamento.".into()));
        }
        Ok(Self(id.to_string()))
    }

    fn is_running(id: &str) -> bool {
        RUNNING.lock().unwrap_or_else(|e| e.into_inner()).as_ref().is_some_and(|s| s.contains(id))
    }
}

impl Drop for JobGuard {
    fn drop(&mut self) {
        if let Some(set) = RUNNING.lock().unwrap_or_else(|e| e.into_inner()).as_mut() {
            set.remove(&self.0);
        }
    }
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct JobProgress<'a> {
    id: &'a str,
    percent: u8,
    stage: &'a str,
}

fn emitter<'a>(app: &'a AppHandle, id: &'a str) -> impl Fn(f64, &str) + Send + Sync + 'a {
    move |frac: f64, stage: &str| {
        let percent = (frac * 100.0).round().clamp(0.0, 99.0) as u8;
        let _ = app.emit(PROGRESS_EVENT, JobProgress { id, percent, stage });
    }
}

// ---------- Relatório ----------

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EngineReport {
    id: Engine,
    installed: bool,
    works: bool,
    error: Option<String>,
    size_bytes: u64,
    busy: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ModelReport {
    id: Model,
    installed: bool,
    intact: bool,
    size_bytes: u64,
    expected_bytes: u64,
    busy: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Choice {
    engine: Engine,
    model: Model,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WhisperReport {
    version: &'static str,
    engines: Vec<EngineReport>,
    models: Vec<ModelReport>,
    active: Option<Choice>,
    vulkan_sdk: VulkanSdk,
    vulkan_sdk_bytes: u64,
    vulkan_linux_command: &'static str,
    /// O que falta para compilar com GPU (compilador, CMake).
    build_missing: Vec<String>,
    cuda_bytes: u64,
    /// Há um log da última compilação.
    has_build_log: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScreenReport {
    /// Controle próprio do Claudios (print, clique, teclado): só no Windows.
    own_control: bool,
    cua: CuaStatus,
    /// O cua-driver respondeu à pergunta de versão.
    cua_works: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Report {
    platform: &'static str,
    machine: Machine,
    claude: ClaudeCheck,
    whisper: WhisperReport,
    fish: FishStatus,
    screen: ScreenReport,
    build: Vec<Tool>,
}

async fn whisper_report() -> WhisperReport {
    let mut engines = Vec::new();
    for e in Engine::ALL {
        let installed = e.cli().is_some();
        let check = if installed { whisper::engine_works(e).await } else { Err(String::new()) };
        engines.push(EngineReport {
            id: e,
            installed,
            works: check.is_ok(),
            error: check.err().filter(|m| installed && !m.is_empty()),
            size_bytes: if installed { whisper_setup::size_of(&e.dir()) } else { 0 },
            busy: JobGuard::is_running(&format!("engine:{}", e.id())),
        });
    }
    let models = Model::ALL
        .into_iter()
        .map(|m| ModelReport {
            id: m,
            installed: m.is_installed(),
            intact: m.is_intact(),
            size_bytes: whisper_setup::size_of(&m.path()),
            expected_bytes: m.bytes(),
            busy: JobGuard::is_running(&format!("model:{}", m.id())),
        })
        .collect();
    let (vulkan_sdk, build_missing) = tokio::join!(toolchain::vulkan_sdk(), toolchain::missing_for_gpu_build());
    WhisperReport {
        version: whisper::VERSION,
        engines,
        models,
        active: whisper::active().map(|(engine, model)| Choice { engine, model }),
        vulkan_sdk,
        vulkan_sdk_bytes: toolchain::VULKAN_SDK_BYTES,
        vulkan_linux_command: toolchain::VULKAN_LINUX_CMD,
        build_missing,
        cuda_bytes: whisper_setup::CUDA_BYTES,
        has_build_log: whisper_setup::build_log_path().is_file(),
    }
}

/// Verifica tudo (roda as checagens ao mesmo tempo).
#[tauri::command]
pub async fn components_check() -> Report {
    let (machine, claude, whisper, fish, cua, build) = tokio::join!(
        sysinfo::machine(),
        engines::claude_check(),
        whisper_report(),
        fish::check(),
        cua::status(),
        toolchain::build_tools(),
    );
    let cua_works = cua.installed && cua.version.is_some();
    Report {
        platform: if cfg!(windows) { "windows" } else if cfg!(target_os = "macos") { "macos" } else { "linux" },
        machine,
        claude,
        whisper,
        fish,
        screen: ScreenReport { own_control: cfg!(windows), cua, cua_works },
        build,
    }
}

// ---------- Ações ----------

/// Instala um componente. `id`: "engine:cpu|vulkan|cuda", "model:small|turbo", "vulkanSdk" ou "cua".
#[tauri::command]
pub async fn components_install(app: AppHandle, id: String) -> AppResult<()> {
    let _guard = JobGuard::start(&id)?;
    let on = emitter(&app, &id);
    on(0.0, "Começando");
    let result = match id.as_str() {
        "engine:cpu" => whisper::install_cpu(&|f| on(f, "Baixando")).await,
        "engine:vulkan" => whisper_setup::build_vulkan(&on).await,
        "engine:cuda" => whisper_setup::install_cuda(&on).await,
        "model:small" | "model:turbo" => {
            let model = Model::from_id(&id[6..]).expect("modelo");
            whisper::download_model(model, &|f| on(f, "Baixando")).await
        }
        #[cfg(windows)]
        "vulkanSdk" => toolchain::install_vulkan_sdk(&|f| on(f, if f < 0.8 { "Baixando" } else { "Instalando" })).await,
        "cua" => {
            on(0.0, "Instalando");
            cua::install().await.map(|_| ()).map_err(AppError::Computer)
        }
        _ => Err(AppError::Voice("Componente desconhecido.".into())),
    };
    if result.is_ok() {
        let _ = app.emit(PROGRESS_EVENT, JobProgress { id: &id, percent: 100, stage: "Pronto" });
    }
    result
}

/// Remove um motor ou modelo baixado pelo Claudios e devolve quantos bytes liberou.
#[tauri::command]
pub fn components_remove(id: String) -> AppResult<u64> {
    if JobGuard::is_running(&id) {
        return Err(AppError::Voice("Espere a instalação terminar.".into()));
    }
    if let Some(e) = id.strip_prefix("engine:").and_then(Engine::from_id) {
        return whisper_setup::remove_engine(e);
    }
    if let Some(m) = id.strip_prefix("model:").and_then(Model::from_id) {
        return whisper_setup::remove_model(m);
    }
    Err(AppError::Voice("Esse componente não pode ser removido pelo app.".into()))
}

/// Saída da última compilação do motor com GPU (últimas linhas).
#[tauri::command]
pub fn components_build_log() -> String {
    let text = std::fs::read_to_string(whisper_setup::build_log_path()).unwrap_or_default();
    let lines: Vec<&str> = text.lines().collect();
    lines[lines.len().saturating_sub(200)..].join("\n")
}

/// Escolhe o motor e o modelo da transcrição.
#[tauri::command]
pub fn whisper_set_choice(engine: String, model: String) -> AppResult<()> {
    let e = Engine::from_id(&engine).ok_or_else(|| AppError::Voice("Motor inválido.".into()))?;
    let m = Model::from_id(&model).ok_or_else(|| AppError::Voice("Modelo inválido.".into()))?;
    whisper::set_choice(e, m)
}

/// Testa a velocidade de cada combinação instalada com uma frase gravada de exemplo.
#[tauri::command]
pub async fn whisper_benchmark(app: AppHandle) -> AppResult<Bench> {
    let _guard = JobGuard::start("bench")?;
    let on = emitter(&app, "bench");
    whisper_setup::benchmark(&on).await
}

/// Abre uma página oficial no navegador. Só endereços fixos desta lista; nada vem da tela.
#[tauri::command]
pub fn components_open_link(id: String) -> AppResult<()> {
    let url = match id.as_str() {
        "node" => "https://nodejs.org/pt",
        "rust" => "https://rustup.rs",
        "buildtools" => "https://visualstudio.microsoft.com/pt-br/visual-cpp-build-tools/",
        "webview2" => "https://developer.microsoft.com/pt-br/microsoft-edge/webview2/",
        "vulkan" => "https://vulkan.lunarg.com/sdk/home",
        "amd" => "https://www.amd.com/pt/support/download/drivers.html",
        "nvidia" => "https://www.nvidia.com/pt-br/drivers/",
        "intel" => "https://www.intel.com.br/content/www/br/pt/support/detect.html",
        "cua" => "https://github.com/trycua/cua",
        "claude" => "https://docs.claude.com/pt/docs/claude-code/setup",
        _ => return Err(AppError::Voice("Endereço desconhecido.".into())),
    };
    #[cfg(windows)]
    let mut cmd = std::process::Command::new("rundll32");
    #[cfg(windows)]
    cmd.args(["url.dll,FileProtocolHandler", url]);
    #[cfg(not(windows))]
    let mut cmd = std::process::Command::new("xdg-open");
    #[cfg(not(windows))]
    cmd.arg(url);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
    }
    cmd.spawn().map(|_| ()).map_err(|e| AppError::Voice(e.to_string()))
}

#[cfg(test)]
mod tests {
    /// Mostra o relatório deste computador: `cargo test --lib relatorio -- --ignored --nocapture`.
    #[test]
    #[ignore]
    fn relatorio_deste_pc() {
        let report = tauri::async_runtime::block_on(super::components_check());
        println!("{}", serde_json::to_string_pretty(&report).unwrap());
    }
}
