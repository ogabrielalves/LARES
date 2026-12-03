use serde::Serialize;
use serde_json::Value;

use super::agent::AgentStatus;

#[derive(Clone, Debug, Serialize)]
#[serde(tag = "kind", rename_all = "camelCase", rename_all_fields = "camelCase")]
pub enum Block {
    Text { text: String },
    ToolUse { id: String, name: String, input: Value },
}

#[derive(Clone, Debug, Serialize)]
#[serde(tag = "type", rename_all = "camelCase", rename_all_fields = "camelCase")]
pub enum AgentEvent {
    Started { session_id: String },
    Status { status: AgentStatus, tool: Option<String> },
    Assistant { blocks: Vec<Block> },
    ToolResult { tool_use_id: String, content: String, is_error: bool },
    Permission {
        request_id: String,
        tool_name: String,
        input: Value,
        description: Option<String>,
        /// Regras que o Claude Code sugere para "sempre permitir" (vão de volta em `updatedPermissions`).
        suggestions: Option<Value>,
    },
    TurnDone { ok: bool, text: String },
    Error { message: String },
    Exited { code: Option<i32> },
    /// O agente voltou a rodar com outro cérebro (o processo anterior foi encerrado; conversa nova).
    Restarted,
    /// Contexto ocupado na última chamada à API.
    Context { used: u64 },
    /// Tokens novos gastos no turno, janela do modelo e custo.
    /// `input`, `output`, `cache_read` e `cache_creation`: o detalhe dos tokens do turno (para a tela de Uso).
    TurnUsage {
        tokens: u64,
        context_window: Option<u64>,
        cost_usd: Option<f64>,
        input: u64,
        output: u64,
        cache_read: u64,
        cache_creation: u64,
    },
    /// Pedaço de texto que o Claude acabou de escrever (a mensagem completa vem depois).
    TextDelta { text: String },
    /// A conversa foi compactada.
    Compacted { pre_tokens: u64, post_tokens: u64 },
    /// A conversa foi zerada (`/clear`).
    Cleared,
    /// Detalhamento do contexto (saída do `/context`, em markdown). Não vira mensagem no chat.
    ContextReport { text: String },
    /// Cota da conta (valem para todos os Claudes).
    RateLimits { five_hour: Option<QuotaWindow>, seven_day: Option<QuotaWindow> },
    /// Uma tarefa foi para o segundo plano (shell, monitor ou subagente) e segue rodando.
    /// `tool_use_id` liga à chamada de ferramenta que a criou (comando, descrição).
    TaskStarted { task_id: String, tool_use_id: Option<String>, description: String, task_type: String },
    /// Lista atual das tarefas em segundo plano que continuam rodando (a que sumir terminou).
    BackgroundTasks { tasks: Vec<BgTask> },
    /// Uma tarefa terminou: `completed`, `failed`, `killed`/`stopped`…
    TaskEnded { task_id: String, status: String },
    /// Situação do servidor do Cofre (`lares`) nesta sessão: carregou, está carregando ou falhou.
    /// `detail`: o motivo (falha) ou "Tentando de novo…" (carregando por tentativa).
    Vault { state: VaultState, detail: Option<String> },
    /// Resposta ao pedido de reconectar o Cofre. Só o actor usa; não vai para a tela.
    #[serde(skip)]
    VaultReconnect { ok: bool, error: Option<String> },
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum VaultState {
    Ok,
    Pending,
    Failed,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BgTask {
    pub task_id: String,
    pub task_type: String,
    pub description: String,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct QuotaWindow {
    /// Fração usada, de 0 a 1.
    pub utilization: f64,
    /// Momento em que zera (segundos desde 1970).
    pub resets_at: i64,
}

/// Payload emitido para a interface no canal `agent://event`.
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentEnvelope {
    pub agent_id: String,
    pub event: AgentEvent,
}
