import { VoiceList } from '@/components/molecules/VoiceList';
import type { Voice } from '@/utils/voices';
import styles from '../SettingsPage.module.css';

type VoiceTabProps = {
  voice: string;
  playing: string | null;
  error: string;
  onPick: (id: string) => void;
  onTest: (v: Voice) => void;
};

/** Aba Voz: a voz padrão dos Claudes. */
export function VoiceTab({ voice, playing, error, onPick, onTest }: VoiceTabProps) {
  return (
    <section className={styles.section} aria-labelledby="sec-voz">
      <div>
        <h2 id="sec-voz" className={styles.h2}>Voz</h2>
        <p className={styles.sub}>Escolha a voz que os Claudes usam quando falam. Toque em ▶ para ouvir.</p>
      </div>
      <VoiceList value={voice} playing={playing} onPick={onPick} onTest={onTest} />
      {error && <p className={styles.error} role="alert">{error}</p>}
    </section>
  );
}
