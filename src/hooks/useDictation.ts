import { useCallback, useEffect, useRef, useState } from 'react';
import { errorMessage } from '@/services/agents';
import { onWhisperProgress, transcribe, whisperInstall, whisperReady } from '@/services/voice';
import { startRecording, type Recording } from '@/utils/recorder';

export type DictationStatus = 'idle' | 'asking' | 'installing' | 'recording' | 'transcribing';

const MAX_SECONDS = 120;

/** Explica por que o microfone não abriu, conforme o erro do navegador. */
function micError(e: unknown): string {
  const name = e instanceof DOMException ? e.name : '';
  switch (name) {
    case 'NotFoundError':
      return 'Nenhum microfone encontrado. Conecte um microfone. Se você usa Área de Trabalho Remota (RDP), ative "Gravar do computador local" nas opções de Áudio da conexão.';
    case 'NotAllowedError':
      return 'O acesso ao microfone foi bloqueado. Em Configurações do Windows > Privacidade > Microfone, permita que aplicativos da área de trabalho usem o microfone.';
    case 'NotReadableError':
      return 'O microfone está em uso por outro programa ou não respondeu. Feche o outro programa e tente de novo.';
    default:
      return `Não consegui usar o microfone${name ? ` (${name})` : ''}.`;
  }
}

/** Ditado por voz: grava, transcreve localmente e entrega o texto a `onText`. */
export function useDictation(onText: (text: string) => void, opts: { autoStop?: boolean } = {}) {
  const autoStop = opts.autoStop ?? true;
  const [status, setStatus] = useState<DictationStatus>('idle');
  const [seconds, setSeconds] = useState(0);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const rec = useRef<Recording | null>(null);
  const onTextRef = useRef(onText);
  onTextRef.current = onText;

  // Cronômetro da gravação (e parada automática).
  useEffect(() => {
    if (status !== 'recording') return;
    setSeconds(0);
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [status]);

  const finishRef = useRef<() => Promise<void>>(async () => undefined);
  const finish = useCallback(async () => {
    const r = rec.current;
    rec.current = null;
    if (!r) return;
    setStatus('transcribing');
    try {
      const wav = await r.stop();
      if (!wav) {
        setError('Não ouvi nada. Confira o microfone e tente de novo.');
        return;
      }
      const text = (await transcribe(wav)).trim();
      if (text) onTextRef.current(text);
      else setError('Não consegui entender o áudio.');
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setStatus('idle');
    }
  }, []);
  finishRef.current = finish;

  useEffect(() => {
    if (status === 'recording' && seconds >= MAX_SECONDS) void finish();
  }, [status, seconds, finish]);

  // Ao desmontar, solta o microfone.
  useEffect(() => () => rec.current?.cancel(), []);

  const begin = useCallback(async () => {
    setError('');
    try {
      rec.current = await startRecording(autoStop ? { onSilence: () => void finishRef.current() } : {});
      setStatus('recording');
    } catch (e) {
      setError(micError(e));
      setStatus('idle');
    }
  }, [autoStop]);

  const toggle = useCallback(async () => {
    if (status === 'recording') return finish();
    if (status !== 'idle' && status !== 'asking') return;
    setError('');
    try {
      if (!(await whisperReady())) {
        setStatus('asking');
        return;
      }
    } catch (e) {
      setError(errorMessage(e));
      return;
    }
    await begin();
  }, [status, finish, begin]);

  const install = useCallback(async () => {
    setStatus('installing');
    setProgress(0);
    const un = await onWhisperProgress(setProgress);
    try {
      await whisperInstall();
    } catch (e) {
      setError(errorMessage(e));
      setStatus('idle');
      return;
    } finally {
      un();
    }
    await begin();
  }, [begin]);

  const cancel = useCallback(() => {
    rec.current?.cancel();
    rec.current = null;
    setError('');
    setStatus('idle');
  }, []);

  return { status, seconds, progress, error, toggle, install, cancel };
}
