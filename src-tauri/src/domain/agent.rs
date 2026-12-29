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

/// Programa que roda o agente.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Engine {
    /// Claude Code (`claude`).
    #[default]
    Claude,
    /// DeepSeek, rodando no próprio Claude Code apontado para a API da DeepSeek.
    Deepseek,
    /// OpenCode (`opencode acp`): outro programa, com vários provedores de modelo.
    Opencode,
    /// OpenAI Codex via ACP.
    Chatgpt,
    Cursor,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentConfig {
    #[serde(default)]
    pub engine: Engine,
    pub name: String,
    pub project_path: String,
    pub color: String,
    pub accessory: String,
    pub permission_mode: PermissionMode,
    /// "opus", "sonnet" ou "haiku"; no OpenCode, "provedor/modelo" (vazio = o padrão dele).
    #[serde(default = "default_model")]
    pub model: String,
    /// "low", "medium", "high" ou "max".
    #[serde(default = "default_effort")]
    pub effort: String,
    /// "Liberar controle da máquina": pode usar mouse, teclado e ver a tela.
    #[serde(default)]
    pub screen_control: bool,
    /// Habilidades desligadas neste agente (somem do contexto dele).
    #[serde(default)]
    pub disabled_skills: Vec<String>,
    /// "Leitura": quem lê os arquivos grandes e passa o resumo (`None`: o próprio cérebro lê).
    #[serde(default)]
    pub reader: Option<ReaderConfig>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReaderConfig {
    pub engine: Engine,
    pub model: String,
    #[serde(default = "default_reader_effort")]
    pub effort: String,
}

fn default_reader_effort() -> String {
    "low".into()
}

fn default_model() -> String {
    "sonnet".into()
}

fn default_effort() -> String {
    "high".into()
}

/// Só aceita valores conhecidos (nada do que vem da tela vai direto para a linha de comando).
pub fn valid_model(m: &str) -> Option<&'static str> {
    ["opus", "sonnet", "haiku"].into_iter().find(|x| *x == m)
}

pub fn valid_effort(e: &str) -> Option<&'static str> {
    ["low", "medium", "high", "max"].into_iter().find(|x| *x == e)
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
