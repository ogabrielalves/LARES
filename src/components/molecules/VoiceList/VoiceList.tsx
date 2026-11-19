import { Icon } from '@/components/atoms/Icon';
import { RadioDot } from '@/components/atoms/RadioDot';
import { VOICES, type Voice } from '@/utils/voices';
import styles from './VoiceList.module.css';

const GROUPS = [
  { title: 'Masculinas', group: 'Masculinas', dot: '#3A73D9', colors: ['#3A73D9', '#2E5BB0', '#5B8FE6', '#1F4E8C'] },
  { title: 'Femininas', group: 'Femininas', dot: '#D9578E', colors: ['#D9578E', '#B8406F', '#E87AA6', '#9C3460'] },
] as const;

const initials = (name: string) => name.split(' ').map((w) => w[0]).join('').slice(0, 2).toUpperCase();

type VoiceListProps = {
  /** Id da voz escolhida (ou `null` quando nenhuma desta lista está marcada). */
  value: string | null;
  /** Id da voz que está tocando agora. */
  playing: string | null;
  onPick: (id: string) => void;
  onTest: (v: Voice) => void;
  /** Linhas menores, com o botão de testar só com ícone. */
  compact?: boolean;
};

/** As vozes em duas colunas (masculinas e femininas): escolher pela bolinha e ouvir pelo ▶. */
export function VoiceList({ value, playing, onPick, onTest, compact = false }: VoiceListProps) {
  return (
    <div className={`${styles.cols} ${compact ? styles.compact : ''}`}>
      {GROUPS.map((g) => (
        <div key={g.group} className={styles.group}>
          <div className={styles.groupTitle}>
            <span className={styles.groupDot} style={{ background: g.dot }} aria-hidden="true" />
            {g.title}
          </div>
          <div className={styles.list} role="radiogroup" aria-label={g.title}>
            {VOICES.filter((v) => v.group === g.group).map((v, i) => {
              const on = value === v.id;
              const isPlaying = playing === v.id;
              return (
                <div key={v.id} className={`${styles.row} ${on ? styles.rowOn : ''}`}>
                  <button type="button" role="radio" aria-checked={on} className={styles.pick} title={v.name} onClick={() => onPick(v.id)}>
                    <span
                      className={styles.avatar}
                      style={{ background: `linear-gradient(145deg, ${g.colors[i % 4]}, ${g.colors[(i + 1) % 4]})` }}
                      aria-hidden="true"
                    >
                      {initials(v.name)}
                    </span>
                    <span className={`${styles.name} ${on ? styles.nameOn : ''}`}>{v.name}</span>
                    <RadioDot checked={on} size={compact ? 18 : 20} />
                  </button>
                  <button
                    type="button"
                    className={`${styles.test} ${isPlaying ? styles.testOn : ''}`}
                    aria-label={`Testar voz ${v.name}`}
                    title="Testar"
                    onClick={() => onTest(v)}
                  >
                    {isPlaying ? (
                      <>
                        <span className={styles.bars} aria-hidden="true">
                          {[0, 0.15, 0.3, 0.45].map((d) => <span key={d} style={{ animationDelay: `${d}s` }} />)}
                        </span>
                        {!compact && 'Tocando'}
                      </>
                    ) : (
                      <>
                        <Icon name="play" size={12} fill="currentColor" stroke="none" />
                        {!compact && 'Testar'}
                      </>
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
