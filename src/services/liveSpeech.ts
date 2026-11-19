// Fala "em tempo real": lê cada frase assim que o Claude a escreve, sem esperar o fim da resposta.
type State = { spoken: number; buffer: string; any: boolean };

const states = new Map<string, State>();
/** Frases muito curtas esperam a próxima, para a voz não ficar picotada. */
const MIN_CHARS = 40;

const get = (id: string): State => {
  let s = states.get(id);
  if (!s) {
    s = { spoken: 0, buffer: '', any: false };
    states.set(id, s);
  }
  return s;
};

/** Texto de dentro de um bloco de código não é lido: corta no começo do bloco aberto. */
function readableEnd(buffer: string): number {
  const fences = (buffer.match(/```/g) ?? []).length;
  return fences % 2 === 1 ? buffer.lastIndexOf('```') : buffer.length;
}

/** Chega mais texto: devolve as frases completas que ainda não foram faladas (ou `null`). */
export function feedLive(agentId: string, buffer: string): string | null {
  const st = get(agentId);
  st.buffer = buffer;
  const end = readableEnd(buffer);
  const region = buffer.slice(st.spoken, end);
  let cut = 0;
  for (const m of region.matchAll(/[.!?…]+["')\]]*\s|\n/g)) cut = (m.index ?? 0) + m[0].length;
  if (cut === 0) return null;
  const chunk = region.slice(0, cut);
  if (chunk.trim().length < MIN_CHARS && !chunk.includes('\n\n')) return null;
  st.spoken += cut;
  st.any = true;
  return chunk;
}

/** O bloco de texto terminou: devolve o que sobrou para falar (ou `null`). */
export function flushLive(agentId: string): string | null {
  const st = get(agentId);
  const rest = st.buffer.slice(st.spoken, readableEnd(st.buffer));
  st.spoken = 0;
  st.buffer = '';
  if (!rest.trim()) return null;
  st.any = true;
  return rest;
}

/** O turno acabou. Devolve se algo foi falado (se não, quem chamou usa o plano B). */
export function endTurnLive(agentId: string): boolean {
  const st = get(agentId);
  const spoke = st.any;
  states.delete(agentId);
  return spoke;
}

export function resetLive(agentId?: string) {
  if (agentId) states.delete(agentId);
  else states.clear();
}
