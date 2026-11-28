// Guarda os agentes e as conversas no disco e os traz de volta ao abrir o app.
import { useEffect } from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { createAgent, errorMessage, setInstructions } from '@/services/agents';
import { deleteHistory, loadHistory, saveHistory } from '@/services/history';
import { useAgentsStore } from '@/stores/agentsStore';
import { newAgent } from '@/stores/newAgent';
import { useUiStore } from '@/stores/uiStore';
import { fromSaved, isSaved, savedParts, toSaved, type SavedAgent } from '@/utils/snapshot';

/** Intervalo máximo entre uma mudança e a gravação. */
const SAVE_DELAY = 500;
/** Fechar a janela nunca espera mais que isto. */
const CLOSE_TIMEOUT = 2000;

/** O que já está no disco, por agente. */
const written = new Map<string, unknown[]>();
/** Gravações e exclusões em fila: uma gravação atrasada nunca recria um agente apagado. */
let queue: Promise<void> = Promise.resolve();
const enqueue = (job: () => Promise<void>) => {
  queue = queue.then(job).catch((e) => console.warn('[Claudios] conversa não guardada:', errorMessage(e)));
  return queue;
};

/** Grava o que mudou desde a última vez. */
function flush() {
  return enqueue(async () => {
    for (const id of useAgentsStore.getState().order) {
      // Lido a cada volta: o agente pode ter sido apagado enquanto o anterior era gravado.
      const a = useAgentsStore.getState().agents[id];
      if (!a) continue;
      const seen = useUiStore.getState().seen[id] ?? 0;
      const parts = savedParts(a, seen);
      const last = written.get(id);
      if (last && parts.every((p, i) => p === last[i])) continue;
      await saveHistory(id, toSaved(a, seen));
      written.set(id, parts);
    }
  });
}

/** Volta a rodar um agente guardado, retomando a conversa. */
async function reopen({ id, config, sessionId, instructions, items }: SavedAgent) {
  try {
    const resumed = await createAgent(id, config, sessionId);
    // Só avisa se havia conversa para lembrar.
    if (!resumed && items.some((i) => i.kind === 'user')) useAgentsStore.getState().forgetSession(id);
    if (instructions) await setInstructions([id], instructions.text);
  } catch (e) {
    // Ex.: a pasta do projeto sumiu. O agente e o histórico continuam; tenta de novo na próxima abertura.
    const { applyEvent, agents } = useAgentsStore.getState();
    const message = `Não consegui reabrir este agente: ${errorMessage(e)}`;
    const history = agents[id]?.items ?? [];
    const last = history[history.length - 1];
    if (!(last?.kind === 'error' && last.text === message)) applyEvent({ agentId: id, event: { type: 'error', message } });
    applyEvent({ agentId: id, event: { type: 'status', status: 'error', tool: null } });
    applyEvent({ agentId: id, event: { type: 'exited', code: null } });
  }
}

let restored = false;

/** Traz os agentes da última vez (uma vez por abertura). Chame já ouvindo os eventos do backend. */
export async function restoreAgents() {
  if (restored) return;
  restored = true;
  let list: SavedAgent[];
  try {
    list = (await loadHistory()).filter(isSaved).sort((a, b) => a.createdAt - b.createdAt);
  } catch (e) {
    console.warn('[Claudios] não li as conversas guardadas:', errorMessage(e));
    return;
  }
  const { markSeen } = useUiStore.getState();
  for (const s of list) markSeen(s.id, s.seen);
  useAgentsStore.getState().restoreAgents(list.map((s) => fromSaved(newAgent(s.id, s.config), s)));
  await Promise.all(list.map(reopen));
}

/** Na janela principal: grava as mudanças, apaga junto com o agente e termina de gravar antes de fechar. */
export function usePersistence() {
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    // Não reinicia a espera a cada mudança: numa resposta longa grava no meio também.
    const schedule = () => {
      timer ??= setTimeout(() => {
        timer = undefined;
        void flush();
      }, SAVE_DELAY);
    };
    const unsubs = [
      useAgentsStore.subscribe((s, prev) => {
        for (const id of prev.order) {
          if (s.agents[id]) continue;
          void enqueue(async () => {
            written.delete(id);
            await deleteHistory(id);
          });
        }
        schedule();
      }),
      useUiStore.subscribe(schedule),
    ];
    const closing = getCurrentWindow().onCloseRequested(async () => {
      await Promise.race([flush(), new Promise((r) => setTimeout(r, CLOSE_TIMEOUT))]);
    });

    return () => {
      if (timer) clearTimeout(timer);
      unsubs.forEach((u) => u());
      void closing.then((fn) => fn());
    };
  }, []);
}
