import { Button } from '@/components/atoms/Button';
import { ProgressBar } from '@/components/atoms/ProgressBar';
import { ThinkingDots } from '@/components/atoms/ThinkingDots';
import type { DictationStatus } from '@/hooks/useDictation';
import styles from './DictationBar.module.css';

type DictationBarProps = {
  status: DictationStatus;
  seconds: number;
  progress: number;
  error: string;
  onInstall: () => void;
  onCancel: () => void;
};

const BARS = [10, 16, 26, 18, 30, 22, 14, 28, 20, 12, 24, 16];
const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

/** Faixa acima da caixa de mensagem com o estado do ditado por voz. */
export function DictationBar({ status, seconds, progress, error, onInstall, onCancel }: DictationBarProps) {
  if (status === 'idle' && !error) return null;
  return (
    <div className={styles.bar} role="status" aria-live="polite">
      {status === 'asking' && (
        <>
          <span>Para ditar por voz, baixe o modelo de voz (cerca de 200 MB, só uma vez). Tudo roda no seu computador.</span>
          <span className={styles.actions}>
            <Button size="sm" variant="primary" onClick={onInstall}>Baixar</Button>
            <Button size="sm" onClick={onCancel}>Agora não</Button>
          </span>
        </>
      )}
      {status === 'installing' && (
        <>
          <span>Baixando o modelo de voz… {progress}%</span>
          <ProgressBar value={progress} color="#4C8EEA" label="Download do modelo de voz" width={180} bordered />
        </>
      )}
      {status === 'recording' && (
        <>
          <span className={styles.rec} aria-hidden="true" />
          <span className={styles.time}>Gravando {clock(seconds)}</span>
          <span className={styles.wave} aria-hidden="true">
            {BARS.map((h, i) => (
              <span key={i} style={{ height: h, animationDelay: `${-i * 0.07}s`, animationDuration: `${0.7 + (i % 5) * 0.12}s` }} />
            ))}
          </span>
          <span className={styles.hint}>Para sozinho quando você parar de falar</span>
          <Button size="sm" onClick={onCancel} style={{ marginLeft: 'auto' }}>Cancelar</Button>
        </>
      )}
      {status === 'transcribing' && (
        <>
          <span>Transcrevendo…</span>
          <ThinkingDots />
        </>
      )}
      {status === 'idle' && error && <span className={styles.error} role="alert">{error}</span>}
    </div>
  );
}
