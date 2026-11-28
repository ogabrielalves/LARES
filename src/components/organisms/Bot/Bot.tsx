import type { AgentColor } from '@/types/agent';
import { CharacterImg } from '@/components/atoms/CharacterImg';
import { avatarBlinkSrc, avatarSrc } from '@/utils/labels';
import styles from './Bot.module.css';

type BotProps = {
  color: AgentColor;
  /** Número do avatar ("1" a "12"). Valores antigos caem no avatar da cor. */
  accessory?: string;
  size?: number;
  label?: string;
  /** Flutua suavemente. */
  bob?: boolean;
  delay?: number;
  /** O que o Claude está fazendo: muda o jeito do avatar se mexer. */
  mood?: 'idle' | 'thinking' | 'working' | 'waiting' | 'speaking';
  /** Avatar em círculo (lista e chat). */
  round?: boolean;
};

/** Avatar do Claude (personagem em imagem, com cantos arredondados). */
export function Bot({ color, accessory, size = 140, label, bob = false, delay = 0, mood = 'idle', round = false }: BotProps) {
  return (
    <div className={bob ? styles.bob : undefined} data-mood={mood} style={{ display: 'inline-block', lineHeight: 0, animationDelay: `${delay}s` }}>
      <CharacterImg
        className={styles.avatar}
        src={avatarSrc(accessory, color)}
        blinkSrc={avatarBlinkSrc(accessory, color)}
        alt={label ?? `Claude ${color}`}
        style={{ width: size, height: size, borderRadius: round ? '50%' : Math.round(size * 0.24), ['--ring' as string]: `${size >= 80 ? 3 : 2}px` }}
      />
    </div>
  );
}
