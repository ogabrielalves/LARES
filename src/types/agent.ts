// Contrato com o backend (espelha src-tauri/src/domain). Se mudar lá, mude aqui.

export type PermissionMode = 'plan' | 'ask' | 'auto' | 'readOnly';
export type AgentColor = 'laranja' | 'azul' | 'verde' | 'roxo' | 'turquesa' | 'rosa' | 'amarelo';
export type ModelId = 'opus' | 'sonnet' | 'haiku';
export type Effort = 'low' | 'medium' | 'high' | 'max';
export type AgentStatus =
  | 'idle'
  | 'thinking'
  | 'runningTool'
  | 'waitingUser'
  | 'done'
  | 'paused'
  | 'error';

/** Quem roda o agente: Claude, DeepSeek (no próprio Claude Code, pela API da DeepSeek), OpenCode ou ChatGPT (Codex). */
export type Engine = 'claude' | 'deepseek' | 'opencode' | 'chatgpt' | 'cursor';

/** Modelos da DeepSeek oferecidos no app. */
export type DeepseekModelId = 'deepseek-flash' | 'deepseek-v4-pro';

/** `claude`: Claude Code instalado; `claudeLogin`: com login; `chatgpt`: Codex instalado e conectado. */
export type EnginesStatus = { claude: boolean; claudeLogin: boolean; deepseekKey: boolean; opencode: boolean; chatgpt: boolean; cursor: boolean };

/** Modelo oferecido pelo OpenCode deste computador (`opencode models`). */
export type OpencodeModel = { id: string; provider: string; name: string; free: boolean };

export type AgentConfig = {
  engine: Engine;
  name: string;
  projectPath: string;
  color: AgentColor;
  /** Número do avatar ("1" a "12"). Guardado no campo antigo `accessory`. */
  accessory: string;
  permissionMode: PermissionMode;
  /** Modelo do Claude (opus/sonnet/haiku), da DeepSeek ou do OpenCode ("provedor/modelo"; vazio = o padrão dele). */
  model: ModelId | DeepseekModelId | string;
  effort: Effort;
  /** "Liberar controle da máquina": pode usar mouse, teclado e ver a tela. */
  screenControl: boolean;
  /** Habilidades desligadas neste agente (somem do contexto dele). */
  disabledSkills?: string[];
  /** "Leitura": quem lê os arquivos grandes e passa o resumo (só Claude e DeepSeek). */
  reader?: ReaderConfig | null;
  /** O que o agente faz, em poucas palavras (aparece embaixo do nome). */
  title?: string;
  /** Como ele trabalha; na criação vira a base das instruções. */
  description?: string;
};

/** O modelo de leitura de um agente. */
export type ReaderConfig = { engine: Engine; model: string; effort: Effort };

export type Instructions = { name: string; text: string };

export type ToolInput = Record<string, unknown>;

export type Block =
  | { kind: 'text'; text: string }
  | { kind: 'toolUse'; id: string; name: string; input: ToolInput };

export type AgentEvent =
  | { type: 'started'; sessionId: string }
  | { type: 'status'; status: AgentStatus; tool: string | null }
  | { type: 'assistant'; blocks: Block[] }
  | { type: 'toolResult'; toolUseId: string; content: string; isError: boolean }
  | {
      type: 'permission';
      requestId: string;
      toolName: string;
      input: ToolInput;
      description: string | null;
      /** Regras sugeridas pelo Claude Code para "sempre permitir" (só existem quando dá para lembrar). */
      suggestions: unknown[] | null;
    }
  | { type: 'turnDone'; ok: boolean; text: string }
  | { type: 'error'; message: string }
  | { type: 'exited'; code: number | null }
  | { type: 'textDelta'; text: string }
  | { type: 'context'; used: number }
  | { type: 'cleared' }
  /** Voltou a rodar com outro cérebro (conversa nova). */
  | { type: 'restarted' }
  | { type: 'contextReport'; text: string }
  | { type: 'compacted'; preTokens: number; postTokens: number }
  | {
      type: 'turnUsage';
      tokens: number;
      contextWindow: number | null;
      costUsd: number | null;
      input: number;
      output: number;
      cacheRead: number;
      cacheCreation: number;
    }
  | { type: 'rateLimits'; fiveHour: QuotaWindow | null; sevenDay: QuotaWindow | null }
  /** Uma tarefa foi para o segundo plano (shell, monitor, subagente). */
  | { type: 'taskStarted'; taskId: string; toolUseId: string | null; description: string; taskType: string }
  /** Lista atual das tarefas em segundo plano que seguem rodando. */
  | { type: 'backgroundTasks'; tasks: { taskId: string; taskType: string; description: string }[] }
  | { type: 'taskEnded'; taskId: string; status: string }
  /** Situação do Cofre nesta sessão (o servidor `lares` do agente). */
  | { type: 'vault'; state: VaultState; detail: string | null };

/** `pending` com `detail`: tentando de novo; `failed`: não carregou (tem o botão de tentar de novo). */
export type VaultState = 'ok' | 'pending' | 'failed';

export type QuotaWindow = { utilization: number; resetsAt: number };

export type AgentEnvelope = { agentId: string; event: AgentEvent };

export type AppError = { kind: string; message: string };

/** Voz do agente quando a mensagem sai: desligada, frase no fim (`[FALA]`) ou leitura em tempo real. */
export type VoiceMode = 'off' | 'summary' | 'live';

/** O que a tela manda ao backend; as palavras que vão ao modelo saem de `src-tauri/src/prompts`. */
export type OutgoingMessage = { text: string; files: string[]; voice: VoiceMode };

/** Por que o usuário negou um pedido do agente (o backend escolhe a frase). */
export type DenyReason = 'denied' | 'planChanges' | 'editsRejected';

// ---- Estado da interface ----

/** `at`: quando a mensagem apareceu (ms). Opcional para não quebrar itens antigos. */
export type ChatItem = (
  /** `hidden`: mensagem interna (o alerta de um agendamento) que não aparece como balão. */
  | { kind: 'user'; id: string; text: string; files?: string[]; queued?: boolean; hidden?: boolean }
  /** Pergunta paralela (/btw): a tarefa seguiu rodando enquanto isto era respondido. */
  | { kind: 'btw'; id: string; q: string; a: string; state: 'pending' | 'done' | 'error' }
  | { kind: 'assistant'; id: string; text: string; options?: string[] }
  | {
      kind: 'tool';
      id: string;
      toolUseId: string;
      name: string;
      input: ToolInput;
      result?: string;
      isError?: boolean;
    }
  | { kind: 'error'; id: string; text: string }
  | { kind: 'notice'; id: string; text: string }
  | ({ kind: 'decision'; id: string } & Decision)
  /** Conversa com outro agente: um bloco por conversa, com as mensagens que foram e as que vieram. */
  | { kind: 'talk'; id: string; peer: TalkPeer; msgs: TalkMsg[]; paused?: boolean }
  /** Agendamento: `created` quando o agente marcou, `alert` quando chegou a hora. */
  | { kind: 'schedule'; id: string; phase: 'created' | 'alert'; info: ScheduleInfo }
) & { at?: number };

/** Cópia do que importa do agendamento (o cartão segue certo mesmo se ele for apagado). */
export type ScheduleInfo = { scheduleId: string; name: string; act: string; quote: string; kind: 'once' | 'every'; min: number; due: number; /** Quando o usuário pediu (ms). */ made?: number };

/** O outro agente da conversa (guardado aqui para o bloco seguir certo mesmo se ele for apagado). */
export type TalkPeer = { id: string; name: string; accessory: string; color: AgentColor };

/** `mine`: quem escreveu foi este agente (enviada); senão, o outro (recebida). */
export type TalkMsg = { id: string; mine: boolean; text: string; at: number; files?: string[] };

/** Algo que o agente deixou rodando em segundo plano (uma API, um `tail -f`…). */
export type BgTask = {
  id: string;
  kind: 'shell' | 'monitor' | 'agent';
  /** O que é, nas palavras do agente (descrição da ferramenta). */
  title: string;
  /** Comando (vazio para subagentes). */
  cmd: string;
  status: 'running' | 'done' | 'failed' | 'stopped';
  /** `stopping`: você pediu para parar e ainda não confirmou. */
  stopping?: boolean;
  startedAt: number;
  endedAt?: number;
  toolUseId?: string;
};

export type PendingPermission = {
  requestId: string;
  toolName: string;
  input: ToolInput;
  description: string | null;
  /** Dá para "sempre permitir neste projeto". */
  canRemember: boolean;
};

/** Como você respondeu a um pedido do agente (fica no histórico da conversa). */
/** `vault`: um segredo foi guardado no Cofre (o cartão abre o Cofre). */
export type Decision = { tone: 'allow' | 'deny' | 'answer' | 'vault' | 'memory'; title: string; note?: string };

export type Agent = {
  id: string;
  /** Quando foi criado (ms): mantém a ordem da lista entre aberturas do app. */
  createdAt: number;
  config: AgentConfig;
  status: AgentStatus;
  /** Quando o status mudou (ms): base do cronômetro, do "Concluído agora" e do "Inativo há X". */
  statusAt: number;
  tool: string | null;
  items: ChatItem[];
  permission: PendingPermission | null;
  /** Última tarefa enviada pelo usuário. */
  task: string;
  /** Última resposta do Claude (para o card). */
  lastText: string;
  /** Arquivo .md que diz ao Claude quem ele é. */
  instructions: Instructions | null;
  /** Contexto ocupado na última chamada, janela do modelo, tokens novos acumulados e custo. */
  contextUsed: number;
  contextWindow: number;
  totalTokens: number;
  costUsd: number;
  /** Resposta por voz (Fish Audio): ligada/desligada e qual voz. */
  voice: { enabled: boolean; voiceId: string };
  /** Texto que o Claude está escrevendo agora (antes de a mensagem ficar pronta). */
  streaming: string;
  /** Compactando a conversa agora. */
  compacting: boolean;
  /** Último detalhamento do contexto (`/context`, em markdown) e quando chegou. */
  contextReport: { text: string; at: number } | null;
  /** Esperando a resposta do `/context`. */
  contextLoading: boolean;
  /** Claude agendou repetição (/loop) e segue trabalhando. */
  looping: boolean;
  alive: boolean;
  sessionId: string | null;
  /** Tarefas em segundo plano desta sessão (não vão para o disco: morrem com o processo). */
  tasks: BgTask[];
  /** O Cofre carregou nesta sessão? Só vale com o app aberto (não vai para o disco). */
  vault: { state: VaultState; detail: string | null };
  /** Resumo da conversa a entregar ao novo cérebro junto da próxima mensagem (depois de trocar de programa). */
  handoff: string | null;
};
