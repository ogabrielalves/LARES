import { useEffect, useState } from 'react';

/** Hora atual (ms), atualizada a cada `every` ms. `every = 0` não atualiza (sem timer). */
export function useNow(every: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!every) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), every);
    return () => clearInterval(t);
  }, [every]);
  return now;
}
