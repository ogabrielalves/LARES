import { useCallback, useEffect, useRef, type RefObject, type UIEvent, type WheelEvent } from 'react';

/** Folga (px) para considerar que você voltou ao fim da conversa. */
const NEAR = 40;

/** Há algo com rolagem própria (código, terminal) entre o alvo e a caixa que ainda pode subir? */
function scrollsInside(target: EventTarget, box: HTMLElement) {
  for (let el = target as HTMLElement | null; el && el !== box; el = el.parentElement) {
    if (el.scrollTop > 0 && el.scrollHeight > el.clientHeight) return true;
  }
  return false;
}

/**
 * Rolagem que acompanha o fim só enquanto você está lá: subiu para ler, ela para de puxar;
 * voltou ao fim, volta a acompanhar.
 */
export function useStickToBottom(ref: RefObject<HTMLElement | null>, deps: unknown[]) {
  const stick = useRef(true);
  const lastTop = useRef(0);

  useEffect(() => {
    const el = ref.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, deps);

  const onScroll = useCallback((e: UIEvent<HTMLElement>) => {
    const el = e.currentTarget;
    const rest = el.scrollHeight - el.scrollTop - el.clientHeight;
    const up = el.scrollTop < lastTop.current;
    lastTop.current = el.scrollTop;
    if (rest <= 1) stick.current = true;
    else if (up) stick.current = false;
    else if (rest < NEAR) stick.current = true;
  }, []);

  // A rodinha solta na hora: um pedaço de texto pode chegar antes do evento de rolagem.
  const onWheel = useCallback((e: WheelEvent<HTMLElement>) => {
    const box = e.currentTarget;
    if (e.deltaY < 0 && box.scrollTop > 0 && !scrollsInside(e.target, box)) stick.current = false;
  }, []);

  const follow = useCallback(() => {
    stick.current = true;
  }, []);

  return { onScroll, onWheel, follow };
}
