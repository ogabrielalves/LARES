use std::collections::HashMap;
use std::path::Path;
use std::sync::Mutex;
use std::time::Duration;

use tauri::async_runtime::JoinHandle;
use tauri::AppHandle;
use tokio::sync::mpsc;

use crate::domain::agent::{AgentConfig, Engine};
use crate::error::{AppError, AppResult};
use crate::infra::claude_process::{self, Cmd};
use crate::infra::{opencode, opencode_process};

struct AgentHandle {
    tx: mpsc::Sender<Cmd>,
    join: JoinHandle<()>,
}

#[derive(Default)]
pub struct AgentManager {
    agents: Mutex<HashMap<String, AgentHandle>>,
}

impl AgentManager {
    pub fn new() -> Self {
        Self::default()
    }

    /// O `id` vem da interface (que já registra o agente antes de chamar),
    /// assim nenhum evento chega antes de a UI conhecer o Claude.
    /// `session`: conversa guardada a retomar. Devolve `false` se ela foi pedida mas não existe mais.
    pub fn create(&self, app: AppHandle, id: String, mut cfg: AgentConfig, session: Option<String>) -> AppResult<bool> {
        // "Sem pasta": o Claude trabalha na pasta do usuário (perguntas, ajustes no PC).
        if cfg.project_path.trim().is_empty() {
            if let Some(home) = std::env::var_os("USERPROFILE").or_else(|| std::env::var_os("HOME")) {
                cfg.project_path = home.to_string_lossy().into_owned();
            }
        }
        if !Path::new(&cfg.project_path).is_dir() {
            return Err(AppError::InvalidFolder(cfg.project_path));
        }
        let mut agents = self.agents.lock().unwrap();
        // A tela recarregou e o Claude continua rodando: não abre outro por cima.
        if agents.get(&id).is_some_and(|h| !h.tx.is_closed()) {
            return Ok(true);
        }
        let wanted = session.is_some();
        let resume = match cfg.engine {
            // O OpenCode confere na hora de abrir; se a conversa sumiu, ele começa outra e avisa.
            Engine::Opencode => session.filter(|s| opencode::valid_session(s)),
            Engine::Claude | Engine::Deepseek => claude_process::resumable(session),
        };
        let resumed = !wanted || resume.is_some();
        let (tx, rx) = mpsc::channel(64);
        // Claude e DeepSeek rodam no mesmo Claude Code (a DeepSeek só troca o endereço da API);
        // o OpenCode tem actor próprio, que fala o protocolo ACP.
        let join = match cfg.engine {
            Engine::Opencode => tauri::async_runtime::spawn(opencode_process::run(app, id.clone(), cfg, resume, rx)),
            Engine::Claude | Engine::Deepseek => tauri::async_runtime::spawn(claude_process::run(app, id.clone(), cfg, resume, rx)),
        };
        agents.insert(id, AgentHandle { tx, join });
        Ok(resumed)
    }

    fn sender(&self, id: &str) -> AppResult<mpsc::Sender<Cmd>> {
        self.agents
            .lock()
            .unwrap()
            .get(id)
            .map(|h| h.tx.clone())
            .ok_or(AppError::AgentNotFound)
    }

    pub async fn send(&self, id: &str, cmd: Cmd) -> AppResult<()> {
        let tx = self.sender(id)?;
        tx.send(cmd).await.map_err(|_| AppError::AgentGone)
    }

    pub async fn interrupt_all(&self) {
        let senders: Vec<_> = self.agents.lock().unwrap().values().map(|h| h.tx.clone()).collect();
        for tx in senders {
            let _ = tx.send(Cmd::Interrupt).await;
        }
    }

    pub async fn delete(&self, id: &str) -> AppResult<()> {
        let handle = self.agents.lock().unwrap().remove(id).ok_or(AppError::AgentNotFound)?;
        let _ = handle.tx.send(Cmd::Shutdown).await;
        let _ = tokio::time::timeout(Duration::from_secs(4), handle.join).await;
        Ok(())
    }

    /// Encerra todos os Claudes (as conversas guardadas no disco continuam).
    pub fn shutdown_all(&self) {
        let handles: Vec<AgentHandle> =
            self.agents.lock().unwrap().drain().map(|(_, h)| h).collect();
        if handles.is_empty() {
            return;
        }
        tauri::async_runtime::block_on(async {
            for h in &handles {
                let _ = h.tx.send(Cmd::Shutdown).await;
            }
            for h in handles {
                let _ = tokio::time::timeout(Duration::from_secs(3), h.join).await;
            }
        });
    }
}
