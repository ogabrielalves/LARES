/**
 * Preferências salvas quando o app se chamava Claudios: passam para as chaves novas.
 * Precisa ser o primeiro import da entrada, porque as stores leem o storage ao carregar.
 */
const KEYS = ['voice', 'speech-mode', 'notifications', 'island', 'dock', 'theme', 'usage-v1'];

try {
  for (const key of KEYS) {
    const old = localStorage.getItem(`claudios-${key}`);
    if (old === null) continue;
    if (localStorage.getItem(`lares-${key}`) === null) localStorage.setItem(`lares-${key}`, old);
    localStorage.removeItem(`claudios-${key}`);
  }
} catch {
  /* sem storage: não há o que trazer */
}

export {};
