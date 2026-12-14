// ÚNICO lugar que fala com o backend (Tauri). Componentes usam estas funções.
import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { open } from '@tauri-apps/plugin-dialog';
import { getCurrentWindow } from '@tauri-apps/api/window';
import type { AgentConfig, AgentEnvelope, DenyReason, EnginesStatus, OutgoingMessage, ToolInput } from '@/types/agent';

export const EVENT_CHANNEL = 'agent://event';


/** O que o filtro do terminal fez desde `sinceMs`: comandos, bytes antes/depois e segredos escondidos. */
export type ShellSavings = { commands: number; bytesIn: number; bytesOut: number; redacted: number };
export const shellSavings = (sinceMs: number) => invoke<ShellSavings>('shell_savings', { sinceMs });

/** Quais programas de agente estão instalados neste computador. */
export const enginesStatus = () => invoke<EnginesStatus>('engines_status');

/** `session`: conversa a retomar. Devolve `false` se ela foi pedida mas o Claude Code não a tem mais. */
export const createAgent = (id: string, config: AgentConfig, session: string | null = null) =>
  invoke<boolean>('create_agent', { id, config, session });

/** Manda a intenção (texto, anexos, voz); o backend escreve o que vai ao modelo (`src-tauri/src/prompts`). */
export const sendMessage = (ids: string[], message: OutgoingMessage) =>
  invoke<void>('send_message', { ids, message });

export const interruptAgent = (id: string) => invoke<void>('interrupt_agent', { id });

/** Para uma tarefa em segundo plano (shell, monitor). */
export const stopTask = (id: string, taskId: string) => invoke<void>('stop_task', { id, taskId });

/** Fim da saída de uma tarefa em segundo plano (sem os valores do Cofre). */
export const taskOutput = (sessionId: string, taskId: string) => invoke<string>('task_output', { sessionId, taskId });

export const interruptAll = () => invoke<void>('interrupt_all');

export const respondPermission = (args: {
  id: string;
  requestId: string;
  allow: boolean;
  always?: boolean;
  updatedInput?: ToolInput;
  reason?: DenyReason;
}) =>
  invoke<void>('respond_permission', {
    id: args.id,
    requestId: args.requestId,
    allow: args.allow,
    always: args.always ?? false,
    updatedInput: args.updatedInput ?? null,
    reason: args.reason ?? null,
  });

export const configureAgent = (id: string, model: string, effort: string) =>
  invoke<void>('configure_agent', { id, model, effort });

/** Troca o cérebro (programa e modelo): o agente reinicia numa sessão nova. */
export const switchEngine = (id: string, config: AgentConfig) => invoke<void>('switch_engine', { id, config });

export const setPermissionMode = (id: string, config: AgentConfig, session: string | null) =>
  invoke<boolean>('set_permission_mode', { id, config, session });

export const clearAgent = (id: string) => invoke<void>('clear_agent', { id });

/** Liga ou desliga "Liberar controle da máquina" (vale na hora). */
export const setScreenControl = (id: string, enabled: boolean) => invoke<void>('set_screen_control', { id, enabled });
export const compactAgent = (id: string) => invoke<void>('compact_agent', { id });
export const contextReport = (id: string) => invoke<void>('context_report', { id });
/** Texto do `/usage` do Claude Code (cota da assinatura), sem precisar de agente. Local e sem custo. */
export const claudeUsage = () => invoke<string>('claude_usage');
/** Abre um arquivo no programa padrão, ou a pasta dele (`reveal`). */
export const openPath = (path: string, reveal = false) => invoke<void>('open_path', { path, reveal });

export const deleteAgent = (id: string) => invoke<void>('delete_agent', { id });

export const setInstructions = (ids: string[], text: string | null) =>
  invoke<void>('set_instructions', { ids, text });

export const onAgentEvent = (handler: (e: AgentEnvelope) => void): Promise<UnlistenFn> =>
  listen<AgentEnvelope>(EVENT_CHANNEL, (e) => handler(e.payload));

export const pickFolder = async (): Promise<string | null> => {
  // Ponto de entrada para testes automatizados (o seletor nativo não dá para clicar por script).
  const forced = (window as unknown as { __TEST_FOLDER__?: string }).__TEST_FOLDER__;
  if (forced) return forced;
  const picked = await open({ directory: true, multiple: false, title: 'Escolher pasta do projeto' });
  return typeof picked === 'string' ? picked : null;
};

/** Escolhe arquivos para anexar (caminhos completos). */
export const pickFiles = async (): Promise<string[]> => {
  // Ponto de entrada para testes automatizados (o seletor nativo não dá para clicar por script).
  const forced = (window as unknown as { __TEST_FILES__?: string[] }).__TEST_FILES__;
  if (forced) return forced;
  const picked = await open({ directory: false, multiple: true, title: 'Anexar arquivos' });
  return Array.isArray(picked) ? picked : typeof picked === 'string' ? [picked] : [];
};

/** Guarda um texto grande colado num .txt e devolve o caminho. */
export const savePastedText = (text: string) => invoke<string>('save_pasted_text', { text });

/** Guarda uma imagem colada (bytes) e devolve o caminho do arquivo. `ext`: png, jpg, gif ou webp. */
export const savePastedImage = (bytes: Uint8Array, ext: string) =>
  invoke<string>('save_pasted_image', bytes, { headers: { 'x-ext': ext } });

/** Imagem na área de transferência do sistema, já salva num arquivo (só no Linux; nos outros, `null`). */
export const clipboardImagePath = () => invoke<string | null>('clipboard_image');

/** Pedido de um agente (pelas ferramentas do Cofre) para listar os outros ou mandar mensagem a um. */
export type BridgeRequest = { reqId: string; from: string; op: 'list' | 'send' | 'schedule'; to?: string; text?: string; files?: string[]; args?: Record<string, unknown> };
export const onBridgeRequest = (handler: (r: BridgeRequest) => void): Promise<UnlistenFn> =>
  listen<BridgeRequest>('agent://bridge', (e) => handler(e.payload));
/** Responde ao agente que pediu. Com `deliver`, o backend entrega a mensagem ao destino antes de responder. */
export const bridgeReply = (reqId: string, ok: boolean, text: string, deliver?: { toId: string; fromName: string; text: string; files: string[] }) =>
  invoke<void>('bridge_reply', { reqId, ok, text, deliver: deliver ?? null });

/** Tenta de novo carregar o Cofre na sessão do agente (reconecta o servidor do Cofre). */
export const vaultRetry = (id: string) => invoke<void>('vault_retry', { id });

/** Pergunta paralela (/btw): responde numa cópia da conversa, sem parar a tarefa do agente. */
export const btwAsk = (config: AgentConfig, session: string, question: string) =>
  invoke<string>('btw_ask', { config, session, question });

// ---- Janela (barra de título customizada) ----
export const windowControls = {
  close: () => getCurrentWindow().close(),
  minimize: () => getCurrentWindow().minimize(),
  toggleMaximize: () => getCurrentWindow().toggleMaximize(),
};

/** Mensagem legível de um erro vindo do backend. */
export const errorMessage = (e: unknown): string => {
  if (typeof e === 'string') return e;
  if (e && typeof e === 'object' && 'message' in e) return String((e as { message: unknown }).message);
  return 'Algo deu errado.';
};
