import { VoiceList } from '@/components/molecules/VoiceList';
import type { Voice } from '@/utils/voices';
import styles from '../ClaudeSettingsPage.module.css';

type VoiceTabProps = {
  /** Voz deste Claude. */
  voice: string;
  playing: string | null;
  error: string;
  onPick: (id: string) => void;
  onTest: (v: Voice) => void;
};

/** Aba Voz: as vozes para escolher e testar. Cada Claude tem a sua. */
export function VoiceTab({ voice, playing, error, onPick, onTest }: VoiceTabProps) {
  return (
    <fieldset className={`${styles.panel} ${styles.voicePanel}`}>
      <legend className={styles.srOnly}>Voz</legend>
      <p className={styles.note}>Escolha a voz deste Claude. Cada um tem a sua.</p>
      <VoiceList compact value={voice} playing={playing} onPick={onPick} onTest={onTest} />
      {error && <p className={styles.error} role="alert">{error}</p>}
    </fieldset>
  );
}
