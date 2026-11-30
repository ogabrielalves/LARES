import { useEffect, useState } from 'react';
import { Bot } from '@/components/organisms/Bot';
import { CHARACTERS } from '@/utils/labels';
import styles from './Splash.module.css';

/** O traço do símbolo: um laço que se desenha e termina numa ponta. */
const PATH = 'M60 270 C 60 120, 170 40, 290 55 C 410 70, 470 170, 410 245 C 350 315, 220 295, 205 205 C 192 125, 280 100, 345 150';
const LETTERS = ['L', 'A', 'R', 'E', 'S'];
/** Quando a abertura começa a sumir e quando sai de vez (ms). */
const OUT_AT = 7700;
const FADE = 1100;

/** Já tocou nesta abertura do app (recarregar a tela não repete). */
let played = false;

/** Abertura do app: o símbolo se desenha, o nome entra letra a letra e os personagens aparecem.
 *  Clicar ou apertar uma tecla pula. */
export function Splash() {
  const [phase, setPhase] = useState<'play' | 'out' | 'done'>(played ? 'done' : 'play');

  // Tocando: some sozinha no fim, ou antes, com uma tecla.
  useEffect(() => {
    if (phase !== 'play') return;
    const skip = () => setPhase('out');
    const t = setTimeout(skip, OUT_AT);
    window.addEventListener('keydown', skip);
    return () => {
      clearTimeout(t);
      window.removeEventListener('keydown', skip);
    };
  }, [phase]);

  useEffect(() => {
    if (phase === 'done') played = true;
    if (phase !== 'out') return;
    const t = setTimeout(() => setPhase('done'), FADE);
    return () => clearTimeout(t);
  }, [phase]);

  if (phase === 'done') return null;

  return (
    <div
      className={`${styles.splash} ${phase === 'out' ? styles.out : ''}`}
      role="status"
      aria-label="Abrindo o LARES"
      onClick={() => setPhase('out')}
    >
      <div className={styles.stack}>
        <div className={styles.mark}>
          <div className={styles.markInner}>
            <svg className={styles.svg} width="520" height="330" viewBox="0 0 520 330" aria-hidden="true">
              <path className={styles.ring} pathLength={1} d={PATH} />
              <path className={styles.core} pathLength={1} d={PATH} />
            </svg>
            <div className={styles.head} style={{ offsetPath: `path("${PATH}")` }} />
          </div>
        </div>
        <h1 className={styles.title} aria-label="LARES">
          {LETTERS.map((ch, i) => (
            <span key={ch + i} className={styles.letter} aria-hidden="true" style={{ animationDelay: `${(3.7 + i * 0.15).toFixed(2)}s` }}>
              {ch}
            </span>
          ))}
        </h1>
        <div className={styles.under} aria-hidden="true" />
        <div className={styles.avatars} aria-hidden="true">
          {CHARACTERS.map((c, i) => (
            <span key={c.id} className={styles.avatar} style={{ animationDelay: `${(5.6 + i * 0.07).toFixed(2)}s` }}>
              <Bot color={c.color} accessory={c.id} size={58} label="" round />
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
