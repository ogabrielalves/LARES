import { Icon } from '@/components/atoms/Icon';
import { RadioDot } from '@/components/atoms/RadioDot';
import { VoiceList } from '@/components/molecules/VoiceList';
import type { Voice } from '@/utils/voices';
import styles from '../ClaudeSettingsPage.module.css';

type VoiceTabProps = {
  /** Voz deste Claude (`null` = usa a padrão das Configurações). */
  voice: string | null;
  defaultVoiceName: string;
  playing: string | null;
  error: string;
  onPick: (id: string | null) => void;
  onTest: (v: Voice) => void;
};

/** Aba Voz: a linha "Padrão" e as vozes para escolher e testar. */
export function VoiceTab({ voice, defaultVoiceName, playing, error, onPick, onTest }: VoiceTabProps) {
  const usingDefault = voice === null;
  return (
    <fieldset className={`${styles.panel} ${styles.voicePanel}`}>
      <legend className={styles.srOnly}>Voz</legend>
      <p className={styles.note}>Escolha a voz deste Claude. Cada um pode ter a sua.</p>
      <div className={`${styles.defaultRow} ${usingDefault ? styles.defaultOn : ''}`}>
        <button type="button" role="radio" aria-checked={usingDefault} className={styles.defaultPick} onClick={() => onPick(null)}>
          <span className={styles.defaultIcon} aria-hidden="true"><Icon name="volume" size={15} /></span>
          <span className={styles.defaultText}>
            <span className={styles.defaultTitle}>Padrão</span>
            <span className={styles.defaultHint}>Usa a voz das Configurações gerais ({defaultVoiceName})</span>
          </span>
          <RadioDot checked={usingDefault} />
        </button>
      </div>
      <VoiceList compact value={voice} playing={playing} onPick={onPick} onTest={onTest} />
      {error && <p className={styles.error} role="alert">{error}</p>}
    </fieldset>
  );
}
