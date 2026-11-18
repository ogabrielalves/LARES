use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum PermissionMode {
    /// Monta um plano e espera aprovação.
    Plan,
    /// Pede permissão a cada ação.
    Ask,
    /// Executa sozinho do começo ao fim.
    Auto,
    /// Só lê e analisa; qualquer alteração é negada.
    ReadOnly,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentConfig {
    pub name: String,
    pub project_path: String,
    pub color: String,
    pub accessory: String,
    pub permission_mode: PermissionMode,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum AgentStatus {
    Idle,
    Thinking,
    RunningTool,
    WaitingUser,
    Done,
    Paused,
    Error,
}
