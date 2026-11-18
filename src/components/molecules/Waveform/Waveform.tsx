import styles from './Waveform.module.css';

const HEIGHTS = [10, 18, 28, 20, 36, 44, 30, 22, 40, 48, 34, 26, 16, 30, 42, 46, 32, 20, 38, 28, 44, 24, 14, 30, 36, 20, 12, 8];

type WaveformProps = {
  color: string;
  /** Quando falso, as barras ficam paradas e baixas. */
  active: boolean;
};

/** Ondas de áudio animadas (decorativas). */
export function Waveform({ color, active }: WaveformProps) {
  return (
    <div className={`${styles.wave} ${active ? '' : styles.paused}`} aria-hidden="true">
      {HEIGHTS.map((h, i) => (
        <span
          key={i}
          style={{ height: h, background: color, animationDelay: `${(-i * 0.07).toFixed(2)}s`, animationDuration: `${(0.7 + (i % 5) * 0.12).toFixed(2)}s` }}
        />
      ))}
    </div>
  );
}
