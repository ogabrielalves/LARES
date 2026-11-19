import type { Accessory, AgentColor, AgentStatus, Effort, ModelId, PermissionMode, ToolInput } from '@/types/agent';

export const MODES: { id: PermissionMode; label: string; glyph: string; desc: string }[] = [
  { id: 'plan', label: 'Planejar', glyph: '◇', desc: 'Monta um plano e espera você aprovar.' },
  { id: 'ask', label: 'Perguntar antes', glyph: '?', desc: 'Pede sua permissão a cada ação.' },
  { id: 'auto', label: 'Automático', glyph: '↻', desc: 'Executa sozinho do começo ao fim.' },
  { id: 'readOnly', label: 'Só leitura', glyph: '◎', desc: 'Lê e analisa, sem alterar nada.' },
];

export const modeLabel = (m: PermissionMode) => MODES.find((x) => x.id === m)?.label ?? m;

export const COLORS: { id: AgentColor; label: string; hex: string }[] = [
  { id: 'laranja', label: 'Laranja', hex: '#F07A45' },
  { id: 'azul', label: 'Azul', hex: '#4C8EEA' },
  { id: 'verde', label: 'Verde', hex: '#4DB65E' },
  { id: 'roxo', label: 'Roxo', hex: '#9465DF' },
  { id: 'turquesa', label: 'Turquesa', hex: '#2BB3A2' },
  { id: 'rosa', label: 'Rosa', hex: '#E8669A' },
];

export const ACCESSORIES: { id: Accessory; label: string }[] = [
  { id: 'nenhum', label: 'Nenhum' },
  { id: 'lupa', label: 'Lupa' },
  { id: 'fone', label: 'Fone' },
  { id: 'lapis', label: 'Lápis' },
  { id: 'boina', label: 'Boina' },
];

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
export const toolName = (name: string) => TOOL_NAMES[name] ?? name;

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
    default:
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

export const modelName = (m: ModelId) => MODELS.find((x) => x.id === m)?.name ?? m;
export const effortName = (e: Effort) => (EFFORTS.find((x) => x.id === e)?.name ?? e).toLowerCase();
