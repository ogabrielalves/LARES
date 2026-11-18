import { useId } from 'react';
import type { Accessory, AgentColor } from '@/types/agent';
import styles from './Bot.module.css';

type Palette = { l: string; s: string; m: string; d: string; e: string };

const PALETTES: Record<AgentColor, Palette> = {
  laranja: { l: '#FFE3D3', s: '#F4B394', m: '#F07A45', d: '#8E3313', e: '#FFB070' },
  azul: { l: '#E2EEFF', s: '#9DBFEF', m: '#4C8EEA', d: '#163B80', e: '#5FD0FF' },
  verde: { l: '#E3F8DC', s: '#A3D9A0', m: '#4DB65E', d: '#185A27', e: '#7CF08C' },
  roxo: { l: '#F1E8FF', s: '#C2A8EE', m: '#9465DF', d: '#3F207B', e: '#D6A8FF' },
  turquesa: { l: '#DCF8F3', s: '#8ED8CC', m: '#2BB3A2', d: '#0D554D', e: '#6FFFEA' },
  rosa: { l: '#FFE6F0', s: '#F2A9C6', m: '#E8669A', d: '#7E1E47', e: '#FF9CC6' },
};

type BotProps = {
  color: AgentColor;
  accessory?: Accessory;
  size?: number;
  label?: string;
  /** Flutua suavemente (o robô "respira"). */
  bob?: boolean;
  /** Estado "pensando": olhos piscam mais rápido. */
  delay?: number;
  /** O que o Claude está fazendo: muda o jeito do boneco se mexer. */
  mood?: 'idle' | 'thinking' | 'working' | 'waiting' | 'speaking';
};

/** Mascote do Claude. Mesmo desenho do design, parametrizado por cor e acessório. */
export function Bot({ color, accessory = 'nenhum', size = 140, label, bob = false, delay = 0, mood = 'idle' }: BotProps) {
  const uid = useId().replace(/[^A-Za-z0-9_-]/g, '');
  const p = PALETTES[color] ?? PALETTES.laranja;
  const ref = (n: string) => `url(#${uid}-${n})`;
  const id = (n: string) => `${uid}-${n}`;
  const showAntenna = accessory !== 'boina' && accessory !== 'fone';
  const h = Math.round((size * 150) / 140);

  return (
    <div className={bob ? styles.bob : undefined} data-mood={mood} style={{ display: 'inline-block', lineHeight: 0, animationDelay: `${delay}s` }}>
      <svg width={size} height={h} viewBox="0 0 140 150" role="img" aria-label={label ?? `Claude ${color}`}>
        <defs>
          <radialGradient id={id('shell')} cx="30%" cy="22%" r="95%">
            <stop offset="0" stopColor="#FFFFFF" />
            <stop offset="0.55" stopColor={p.l} />
            <stop offset="1" stopColor={p.s} />
          </radialGradient>
          <radialGradient id={id('body')} cx="30%" cy="20%" r="95%">
            <stop offset="0" stopColor={p.l} />
            <stop offset="0.5" stopColor={p.m} />
            <stop offset="1" stopColor={p.d} />
          </radialGradient>
          <radialGradient id={id('navy')} cx="35%" cy="25%" r="85%">
            <stop offset="0" stopColor="#3A3F86" />
            <stop offset="1" stopColor="#0E0F2E" />
          </radialGradient>
          <linearGradient id={id('visor')} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#2C3070" />
            <stop offset="1" stopColor="#0A0B24" />
          </linearGradient>
          <radialGradient id={id('btn')} cx="35%" cy="30%" r="75%">
            <stop offset="0" stopColor="#FFFFFF" />
            <stop offset="0.35" stopColor={p.e} />
            <stop offset="1" stopColor={p.m} />
          </radialGradient>
          <linearGradient id={id('metal')} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#F4F4F2" />
            <stop offset="0.5" stopColor="#B9BABD" />
            <stop offset="1" stopColor="#6E6F74" />
          </linearGradient>
          <filter id={id('glow')} x="-80%" y="-80%" width="260%" height="260%">
            <feGaussianBlur stdDeviation="2" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <filter id={id('blur')} x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="3.5" />
          </filter>
          <filter id={id('soft')} x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="1.4" />
          </filter>
        </defs>

        <ellipse className={styles.shadow} cx="70" cy="145" rx="34" ry="4.5" fill="#000000" opacity="0.25" filter={ref('blur')} />
        <ellipse cx="70" cy="124" rx="30" ry="17" fill={ref('navy')} />
        <ellipse cx="60" cy="117" rx="10" ry="4" fill="#FFFFFF" opacity="0.18" filter={ref('soft')} />
        <g className={styles.armL}>
        <path d="M34 96 C20 100 10 92 14 76" stroke={ref('navy')} strokeWidth="9" fill="none" strokeLinecap="round" />
        <ellipse cx="15" cy="72" rx="7.5" ry="8.5" fill={ref('shell')} />
        </g>
        <path d="M106 96 C122 102 130 92 124 78" stroke={ref('navy')} strokeWidth="9" fill="none" strokeLinecap="round" />
        <rect x="28" y="72" width="84" height="54" rx="20" fill={ref('body')} />
        <ellipse cx="46" cy="80" rx="12" ry="4" fill="#FFFFFF" opacity="0.45" filter={ref('soft')} />
        <rect x="39" y="83" width="62" height="20" rx="8" fill={ref('visor')} />
        <rect className={styles.l1} x="45" y="89" width="14" height="8" rx="3" fill={p.e} opacity="0.95" filter={ref('glow')} />
        <rect className={styles.l2} x="63" y="89" width="14" height="8" rx="3" fill={p.e} opacity="0.6" />
        <rect className={styles.l3} x="81" y="89" width="14" height="8" rx="3" fill={p.e} opacity="0.3" />
        <circle cx="54" cy="114" r="8" fill={ref('shell')} />
        <circle cx="54" cy="114" r="5.5" fill={ref('btn')} />
        <rect x="72" y="108" width="3" height="12" rx="1.5" fill={p.d} opacity="0.5" />
        <rect x="80" y="108" width="3" height="12" rx="1.5" fill={p.d} opacity="0.5" />
        <rect x="88" y="108" width="3" height="12" rx="1.5" fill={p.d} opacity="0.5" />
        <rect x="69" y="111" width="9" height="4" rx="1.5" fill={ref('shell')} />
        <rect x="77" y="114" width="9" height="4" rx="1.5" fill={ref('shell')} />
        <rect x="85" y="109" width="9" height="4" rx="1.5" fill={ref('shell')} />

        <g className={styles.head}>
        {showAntenna && (
          <>
            <line x1="70" y1="27" x2="70" y2="15" stroke={ref('navy')} strokeWidth="3.5" strokeLinecap="round" />
            <circle className={styles.bulb} cx="70" cy="12" r="5" fill={p.e} filter={ref('glow')} />
          </>
        )}

        <rect x="36" y="25" width="68" height="52" rx="25" fill={ref('shell')} />
        <ellipse cx="54" cy="33" rx="13" ry="4" transform="rotate(-12 54 33)" fill="#FFFFFF" opacity="0.9" filter={ref('soft')} />
        <rect x="43" y="37" width="54" height="30" rx="14" fill={ref('visor')} />
        <path d="M49 43 Q53 40 62 40" stroke="#FFFFFF" strokeOpacity="0.22" strokeWidth="2.5" fill="none" strokeLinecap="round" />
        <circle className={styles.eye} cx="58" cy="51" r="6.5" fill={p.e} filter={ref('glow')} />
        <circle className={styles.eye} cx="82" cy="51" r="6.5" fill={p.e} filter={ref('glow')} />
        <path d="M66 57 Q70 61 74 57" stroke={p.e} strokeWidth="2.2" fill="none" strokeLinecap="round" />
        <ellipse cx="124" cy="74" rx="7.5" ry="8.5" fill={ref('shell')} />

        {accessory === 'lupa' && (
          <>
            <line x1="124" y1="68" x2="127" y2="58" stroke={ref('navy')} strokeWidth="5" strokeLinecap="round" />
            <circle cx="129" cy="46" r="11" fill="#BFE3FF" fillOpacity="0.5" stroke={ref('metal')} strokeWidth="4" />
            <ellipse cx="125" cy="42" rx="4" ry="2.2" transform="rotate(-30 125 42)" fill="#FFFFFF" opacity="0.9" />
          </>
        )}
        {accessory === 'fone' && (
          <>
            <path d="M36 50 Q36 15 70 15 Q104 15 104 50" stroke={ref('navy')} strokeWidth="5" fill="none" strokeLinecap="round" />
            <rect x="28" y="38" width="13" height="24" rx="6.5" fill={ref('body')} />
            <rect x="99" y="38" width="13" height="24" rx="6.5" fill={ref('body')} />
            <path d="M33 60 Q36 72 52 70" stroke={ref('navy')} strokeWidth="2.5" fill="none" strokeLinecap="round" />
            <circle cx="54" cy="70" r="3.5" fill={p.e} filter={ref('glow')} />
          </>
        )}
        {accessory === 'lapis' && (
          <>
            <g transform="rotate(20 126 56)">
              <rect x="121" y="30" width="10" height="6" rx="2" fill="#E98A8A" />
              <rect x="121" y="36" width="10" height="30" rx="1.5" fill="#F3C23A" />
              <rect x="121" y="36" width="10" height="3" fill="#BEBBB3" />
              <rect x="123" y="39" width="2.5" height="27" fill="#FFE08A" opacity="0.8" />
              <path d="M121 66 L126 76 L131 66 Z" fill="#F1D3A6" />
              <path d="M124.6 72.5 L126 76 L127.4 72.5 Z" fill="#1A1A1A" />
            </g>
            <ellipse cx="124" cy="74" rx="7.5" ry="8.5" fill={ref('shell')} />
          </>
        )}
        {accessory === 'boina' && (
          <g transform="rotate(-10 68 26)">
            <ellipse cx="68" cy="28" rx="34" ry="8" fill="#1E2740" />
            <ellipse cx="66" cy="22" rx="28" ry="10" fill="#2B3758" />
            <ellipse cx="57" cy="18" rx="12" ry="3.5" fill="#FFFFFF" opacity="0.18" />
            <rect x="64" y="9" width="4" height="6" rx="2" fill="#1E2740" />
          </g>
        )}
        </g>
      </svg>
    </div>
  );
}
