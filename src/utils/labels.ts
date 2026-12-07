import type { AgentColor, AgentStatus, Effort, ModelId, PermissionMode, ToolInput } from '@/types/agent';

export const MODES: { id: PermissionMode; label: string; glyph: string; desc: string }[] = [
  { id: 'plan', label: 'Planejar', glyph: '◇', desc: 'Monta um plano e espera você aprovar.' },
  { id: 'ask', label: 'Perguntar antes', glyph: '?', desc: 'Pede sua permissão a cada ação.' },
  { id: 'auto', label: 'Automático', glyph: '↻', desc: 'Executa sozinho do começo ao fim.' },
  { id: 'readOnly', label: 'Só leitura', glyph: '◎', desc: 'Lê e analisa, sem alterar nada.' },
];

export const modesFor = (engine: string | null) => (engine === 'cursor' ? MODES.filter((m) => m.id !== 'ask') : MODES);

export const modeLabel = (m: PermissionMode) => MODES.find((x) => x.id === m)?.label ?? m;

/**
 * Personagens ("1" a "12"): nome e cor do card vêm do fundo de cada imagem. Ficam em public/avatars,
 * cada um com a versão de olhos fechados (`N-piscando.jpg`) para piscar ao passar o mouse.
 */
export const CHARACTERS: { id: string; name: string; color: AgentColor }[] = [
  { id: '1', name: 'Lucas', color: 'azul' },
  { id: '2', name: 'Helena', color: 'roxo' },
  { id: '3', name: 'Júlia', color: 'rosa' },
  { id: '4', name: 'Pedro', color: 'verde' },
  { id: '5', name: 'Rafael', color: 'amarelo' },
  { id: '6', name: 'Camila', color: 'turquesa' },
  { id: '7', name: 'Davi', color: 'amarelo' },
  { id: '8', name: 'Samantha', color: 'rosa' },
  { id: '9', name: 'Thiago', color: 'azul' },
  { id: '10', name: 'Beatriz', color: 'verde' },
  { id: '11', name: 'Matheus', color: 'roxo' },
  { id: '12', name: 'Larissa', color: 'turquesa' },
];

export const characterOf = (id: string | undefined) => CHARACTERS.find((c) => c.id === id);

/** Personagem da imagem; valores antigos (ex: "nenhum") usam um personagem da cor. */
const avatarId = (avatar: string | undefined, color: AgentColor) =>
  characterOf(avatar)?.id ?? CHARACTERS.find((c) => c.color === color)?.id ?? '7';

/** Caminho da imagem do personagem. */
export function avatarSrc(avatar: string | undefined, color: AgentColor): string {
  return `${import.meta.env.BASE_URL}avatars/${avatarId(avatar, color)}.jpg`;
}

/** Caminho da mesma imagem com os olhos fechados (para piscar). */
export function avatarBlinkSrc(avatar: string | undefined, color: AgentColor): string {
  return `${import.meta.env.BASE_URL}avatars/${avatarId(avatar, color)}-piscando.jpg`;
}

export function statusLabel(status: AgentStatus, tool: string | null): string {
  switch (status) {
    case 'idle':
      return 'Pronto';
    case 'thinking':
      return 'Pensando';
    case 'runningTool':
      return tool ? `Usando ${toolName(tool)}` : 'Trabalhando';
    case 'waitingUser':
      return 'Aguardando você';
    case 'done':
      return 'Concluído';
    case 'paused':
      return 'Pausado';
    case 'error':
      return 'Erro';
  }
}

export const isBusy = (s: AgentStatus) => s === 'thinking' || s === 'runningTool' || s === 'waitingUser';

const TOOL_NAMES: Record<string, string> = {
  Bash: 'terminal',
  PowerShell: 'terminal',
  Read: 'leitura',
  Write: 'escrita',
  Edit: 'edição',
  Glob: 'busca',
  Grep: 'busca',
  WebFetch: 'web',
  WebSearch: 'web',
  Task: 'subagente',
};
/** Ferramentas de controle de tela (servidor "computer" do próprio LARES). */
const COMPUTER_PREFIX = 'mcp__computer__';
const COMPUTER_NAMES: Record<string, string> = {
  screenshot: 'print da tela',
  list_windows: 'janelas',
  window: 'janela',
  open_app: 'abrir',
  click: 'clique',
  move_mouse: 'mouse',
  scroll: 'rolagem',
  drag: 'arrastar',
  type_text: 'digitação',
  press_key: 'teclas',
  wait: 'espera',
  // cua-driver
  get_window_state: 'olhar janela',
  get_desktop_state: 'print da tela',
  launch_app: 'abrir app',
  list_apps: 'apps',
  run_steps: 'ações',
  run_script: 'roteiro',
  double_click: 'clique duplo',
  right_click: 'clique direito',
  hotkey: 'atalho',
  set_value: 'preencher',
  move_cursor: 'cursor',
  bring_to_front: 'trazer janela',
  set_window_frame: 'mover janela',
  invoke_menu: 'menu',
  verify_state: 'conferir',
  kill_app: 'fechar app',
  zoom: 'zoom',
};
export const isComputerTool = (name: string) => name.startsWith(COMPUTER_PREFIX);

/** Ferramentas do Cofre (servidor "lares"). O valor do segredo nunca chega à tela. */
export const VAULT_SAVE_TOOL = 'mcp__lares__vault_save';
/** O agente guardou uma memória (vira cartão no chat). */
export const MEMORY_SAVE_TOOL = 'mcp__lares__memory_save';
const VAULT_NAMES: Record<string, string> = {
  mcp__lares__vault_list: 'cofre',
  [VAULT_SAVE_TOOL]: 'guardar no cofre',
  [MEMORY_SAVE_TOOL]: 'guardar memória',
};

export const toolName = (name: string) =>
  TOOL_NAMES[name] ??
  VAULT_NAMES[name] ??
  (isComputerTool(name) ? COMPUTER_NAMES[name.slice(COMPUTER_PREFIX.length)] ?? 'tela' : name);

const str = (v: unknown) => (typeof v === 'string' ? v : '');

/** Resumo curto de uma chamada de ferramenta, para mostrar no chat. */
export function summarizeTool(name: string, input: ToolInput): string {
  switch (name) {
    case 'Bash':
    case 'PowerShell':
      return str(input.command);
    case 'Read':
    case 'Write':
    case 'Edit':
    case 'NotebookEdit':
      return str(input.file_path) || str(input.notebook_path);
    case 'Glob':
    case 'Grep':
      return str(input.pattern);
    case 'WebFetch':
      return str(input.url);
    case 'WebSearch':
      return str(input.query);
    case 'Task':
      return str(input.description);
    case 'mcp__lares__vault_save':
      return str(input.name);
    case MEMORY_SAVE_TOOL:
      return str(input.text);
    default:
      if (isComputerTool(name)) {
        const xy = typeof input.x === 'number' && typeof input.y === 'number' ? `${input.x}, ${input.y}` : '';
        return str(input.text) || str(input.keys) || str(input.target) || str(input.action) || xy;
      }
      return str(input.description) || str(input.command) || str(input.file_path) || '';
  }
}

/** Tira a marcação markdown simples (crases, negrito, títulos) para mostrar texto corrido. */
export const plainText = (s: string) =>
  s.replace(/```[a-z]*\n?/gi, '').replace(/`([^`]+)`/g, '$1').replace(/\*\*([^*]+)\*\*/g, '$1').replace(/^#{1,6}\s+/gm, '');

export const isShellTool = (name: string) => name === 'Bash' || name === 'PowerShell';

/** Texto que aparece no lugar do nome da pasta de um Claude criado "sem pasta". */
export const NO_FOLDER = 'Sem pasta';

export function folderName(path: string): string {
  if (!path) return NO_FOLDER;
  const parts = path.split(/[\\/]+/).filter(Boolean);
  return parts[parts.length - 1] ?? path;
}

export const MODELS: { id: ModelId; name: string; desc: string }[] = [
  { id: 'opus', name: 'Opus', desc: 'O mais capaz, para tarefas difíceis' },
  { id: 'sonnet', name: 'Sonnet', desc: 'Equilíbrio entre qualidade e velocidade' },
  { id: 'haiku', name: 'Haiku', desc: 'O mais rápido e leve' },
];

export const EFFORTS: { id: Effort; name: string; hint: string }[] = [
  { id: 'low', name: 'Baixo', hint: 'Responde rápido, pensa pouco. Bom para coisas simples.' },
  { id: 'medium', name: 'Médio', hint: 'Pensa um pouco antes de responder.' },
  { id: 'high', name: 'Alto', hint: 'Pensa com calma. Bom para código e problemas maiores.' },
  { id: 'max', name: 'Máximo', hint: 'Pensa o máximo possível. Mais lento e usa mais cota.' },
];

/** Nome do modelo (Claude, ou DeepSeek: V4 Flash / V4 Pro). */
export const modelName = (m: string) => MODELS.find((x) => x.id === m)?.name ?? DEEPSEEK_NAMES[m] ?? m;
const DEEPSEEK_NAMES: Record<string, string> = { 'deepseek-flash': 'DeepSeek V4 Flash', 'deepseek-v4-pro': 'DeepSeek V4 Pro' };
export const effortName = (e: Effort) => (EFFORTS.find((x) => x.id === e)?.name ?? e).toLowerCase();
