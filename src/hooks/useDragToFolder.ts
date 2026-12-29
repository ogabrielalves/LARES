import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { useFoldersStore } from '@/stores/foldersStore';

/** Quanto o mouse anda (px) antes de um clique virar arraste. */
const THRESHOLD = 6;
/** Faixa (px) nas bordas da lista que faz ela rolar. */
const EDGE = 36;

/** `over`: pasta sob o cursor ('' = "Sem pasta", null = nenhum destino). */
export type AgentDrag = { id: string; x: number; y: number; over: string | null };

/**
 * Arrastar um agente para uma pasta. Os destinos têm `data-drop="<id da pasta>"` (vazio = sem pasta).
 * Feito com eventos de ponteiro: o arraste nativo do HTML varia entre WebView2 e WebKitGTK.
 */
export function useDragToFolder() {
  const [drag, setDrag] = useState<AgentDrag | null>(null);
  const stop = useRef<() => void>(() => undefined);
  useEffect(() => () => stop.current(), []);

  const start = useCallback((e: ReactPointerEvent<HTMLElement>, id: string) => {
    if (e.button !== 0) return;
    stop.current();
    const list = e.currentTarget.closest<HTMLElement>('[data-drag-list]');
    const x0 = e.clientX;
    const y0 = e.clientY;
    let last: AgentDrag | null = null;

    const move = (ev: PointerEvent) => {
      if (!last && Math.hypot(ev.clientX - x0, ev.clientY - y0) < THRESHOLD) return;
      if (list) {
        const r = list.getBoundingClientRect();
        if (ev.clientY < r.top + EDGE) list.scrollTop -= 12;
        else if (ev.clientY > r.bottom - EDGE) list.scrollTop += 12;
      }
      const target = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('[data-drop]');
      last = { id, x: ev.clientX, y: ev.clientY, over: target?.getAttribute('data-drop') ?? null };
      setDrag(last);
    };
    const end = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', end);
      window.removeEventListener('blur', end);
      window.removeEventListener('keydown', key);
      if (last) {
        // Soltar não pode contar como clique na conversa.
        const swallow = (ev: Event) => ev.stopPropagation();
        window.addEventListener('click', swallow, true);
        setTimeout(() => window.removeEventListener('click', swallow, true), 0);
      }
      last = null;
      setDrag(null);
    };
    const up = () => {
      if (last && last.over !== null) useFoldersStore.getState().move(id, last.over || null);
      end();
    };
    const key = (ev: KeyboardEvent) => ev.key === 'Escape' && end();
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', end);
    window.addEventListener('blur', end);
    window.addEventListener('keydown', key);
    stop.current = end;
  }, []);

  return { drag, start };
}
