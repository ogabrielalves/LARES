// Resumo de passagem: quando o agente troca de programa (ex.: Claude → OpenCode), a conversa
// não passa de um para o outro. O LARES monta o que aconteceu a partir do chat e entrega ao
// novo cérebro junto da próxima mensagem, para ele continuar de onde parou.
import type { ChatItem } from '@/types/agent';
import { withoutTags } from './voiceStyle';

/** Tamanho máximo do resumo (caracteres): fica com o fim da conversa, que é o que importa. */
const BUDGET = 40_000;
/** Corte de cada mensagem longa. */
const PER_ITEM = 6_000;

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}… [cortado]` : s);

/** Uma linha que diz o que a ferramenta fez (sem o conteúdo, que pode ser enorme). */
function toolLine(name: string, input: Record<string, unknown>, isError?: boolean): string {
  const pick = ['file_path', 'path', 'command', 'pattern', 'url', 'query', 'description'].map((k) => input[k]).find((v) => typeof v === 'string');
  const what = typeof pick === 'string' ? `: ${clip(pick.replace(/\s+/g, ' '), 200)}` : '';
  return `[Ferramenta ${name}${what}]${isError ? ' (falhou)' : ''}`;
}

function lineOf(item: ChatItem): string | null {
  switch (item.kind) {
    case 'user': {
      const files = item.files?.length ? ` (anexos: ${item.files.join(', ')})` : '';
      return `Usuário: ${clip(item.text, PER_ITEM)}${files}`;
    }
    case 'assistant': {
      const text = withoutTags(item.text).trim();
      return text ? `Agente: ${clip(text, PER_ITEM)}` : null;
    }
    case 'tool':
      return toolLine(item.name, item.input, item.isError);
    default:
      return null;
  }
}

/** Monta o resumo da conversa (ou `null` se ainda não houve conversa). */
export function buildHandoff(items: ChatItem[]): string | null {
  if (!items.some((i) => i.kind === 'user')) return null;
  const lines: string[] = [];
  let size = 0;
  let cut = false;
  for (let i = items.length - 1; i >= 0; i--) {
    const line = lineOf(items[i]);
    if (!line) continue;
    if (size + line.length > BUDGET) {
      cut = true;
      break;
    }
    lines.unshift(line);
    size += line.length + 1;
  }
  return [
    '<conversa_anterior>',
    'Esta conversa começou com outro modelo, neste mesmo agente e nesta mesma pasta. Abaixo está o que aconteceu até aqui.',
    'Continue o trabalho a partir disso, como se tivesse participado. Não comente este bloco: responda à mensagem que vem depois dele.',
    '',
    ...(cut ? ['[início da conversa omitido]'] : []),
    ...lines,
    '</conversa_anterior>',
  ].join('\n');
}

/** A mensagem que vai para o agente: o resumo pendente (se houver) e depois o texto do usuário. */
export const withHandoff = (handoff: string | null, text: string) => (handoff ? `${handoff}\n\n${text}` : text);
