import { useEffect, useState } from 'react';
import { TrafficLights } from '@/components/molecules/TrafficLights';
import styles from './Splash.module.css';

/** Quando a abertura começa a sumir e quando sai de vez (ms). */
const OUT_AT = 9000;
const FADE = 1300;

/** Já tocou nesta abertura do app (recarregar a tela não repete). */
let played = false;

const INK = '#0e0e0e';
type Poly = { p: string; fill: string; sw?: number };

/** Face de um bloco isométrico: contorno escuro, cantos arredondados. */
function Face({ p, fill, sw = 3 }: Poly) {
  return <polygon points={p} fill={fill} stroke={INK} strokeWidth={sw} strokeLinejoin="round" />;
}

/** Uma peça que entra na sala: classe da animação + atraso. */
function Piece({ cls, d, faces }: { cls: string; d?: string; faces: Poly[] }) {
  return (
    <g className={cls} style={d ? ({ '--d': d } as React.CSSProperties) : undefined}>
      {faces.map((f, i) => (
        <Face key={i} {...f} />
      ))}
    </g>
  );
}

/** A sala isométrica que se monta: chão, paredes, janelas, móveis que caem e objetos que voam. */
function Room() {
  return (
    <svg className={styles.room} viewBox="-299 -244 628 610" width="565" height="549" aria-hidden="true">
      <Piece cls={styles.fl} faces={[{ p: '0.0,0.0 239.0,138.0 0.0,276.0 -239.0,138.0', fill: '#ffffff', sw: 3.5 }]} />
      <g className={styles.gb}>
        <polygon points="0.0,23.0 23.9,36.8 -12.0,57.5 8.0,69.0 -27.9,89.7 -8.0,101.2 -43.8,121.9 -23.9,133.4 -63.7,156.4 -147.4,108.1" fill="#00956b" />
      </g>
      <g className={styles.sh}>
        <polygon points="-77.7,123.0 -37.8,146.0 -77.7,169.1 -117.5,146.1" fill="#00956b" />
        <polygon points="8.0,165.6 47.8,188.6 8.0,211.6 -31.9,188.6" fill="#00956b" />
      </g>

      <Piece
        cls={styles.wl}
        d="2.9s"
        faces={[
          { p: '-239.0,138.0 -219.1,149.5 -219.1,-34.5 -239.0,-46.0', fill: '#e1e1dc' },
          { p: '19.9,11.5 -219.1,149.5 -219.1,-34.5 19.9,-172.5', fill: '#131313' },
          { p: '0.0,-184.0 19.9,-172.5 -219.1,-34.5 -239.0,-46.0', fill: '#ffffff' },
        ]}
      />
      <Piece
        cls={styles.wr}
        d="3.1s"
        faces={[
          { p: '-19.9,11.5 147.4,108.1 147.4,-75.9 -19.9,-172.5', fill: '#e1e1dc' },
          { p: '167.3,96.6 147.4,108.1 147.4,-75.9 167.3,-87.4', fill: '#131313' },
          { p: '0.0,-184.0 167.3,-87.4 147.4,-75.9 -19.9,-172.5', fill: '#ffffff' },
          { p: '147.4,108.1 219.1,149.5 219.1,71.3 147.4,29.9', fill: '#e1e1dc' },
          { p: '239.0,138.0 219.1,149.5 219.1,71.3 239.0,59.8', fill: '#131313' },
          { p: '167.3,18.4 239.0,59.8 219.1,71.3 147.4,29.9', fill: '#ffffff' },
        ]}
      />

      <Piece
        cls={styles.win}
        d="3.9s"
        faces={[
          { p: '83.7,-6.9 127.5,18.4 127.5,-46.0 83.7,-71.3', fill: '#2a2a2a' },
          { p: '88.4,-9.7 122.7,10.1 122.7,-13.8 88.4,-33.6', fill: '#ffffff', sw: 2 },
          { p: '88.4,-39.1 122.7,-19.3 122.7,-43.2 88.4,-63.0', fill: '#ffffff', sw: 2 },
        ]}
      />
      <Piece
        cls={styles.win}
        d="4.0s"
        faces={[
          { p: '-75.7,-16.1 -103.6,0.0 -103.6,-59.8 -75.7,-75.9', fill: '#2a2a2a' },
          { p: '-78.9,-18.9 -100.4,-6.4 -100.4,-29.4 -78.9,-41.9', fill: '#ffffff', sw: 2 },
          { p: '-78.9,-47.4 -100.4,-35.0 -100.4,-57.0 -78.9,-69.5', fill: '#ffffff', sw: 2 },
        ]}
      />

      {/* Móveis: caem do alto um depois do outro. */}
      <Piece
        cls={styles.drop}
        d="4.3s"
        faces={[
          { p: '-39.8,69.0 -8.0,87.4 -8.0,-18.4 -39.8,-36.8', fill: '#ffffff' },
          { p: '31.9,64.4 -8.0,87.4 -8.0,-18.4 31.9,-41.4', fill: '#131313' },
          { p: '0.0,-59.8 31.9,-41.4 -8.0,-18.4 -39.8,-36.8', fill: '#ffffff' },
          { p: '-35.9,55.2 -12.0,69.0 -12.0,32.2 -35.9,18.4', fill: '#f4f4f0', sw: 2 },
          { p: '-35.9,11.5 -12.0,25.3 -12.0,-11.5 -35.9,-25.3', fill: '#f4f4f0', sw: 2 },
        ]}
      />
      <Piece
        cls={styles.drop}
        d="4.6s"
        faces={[
          { p: '47.8,105.8 83.7,126.5 83.7,39.1 47.8,18.4', fill: '#ffffff' },
          { p: '119.5,105.8 83.7,126.5 83.7,39.1 119.5,18.4', fill: '#131313' },
          { p: '83.7,-2.3 119.5,18.4 83.7,39.1 47.8,18.4', fill: '#ffffff' },
          { p: '51.8,92.0 79.7,108.1 79.7,71.3 51.8,55.2', fill: '#f4f4f0', sw: 2 },
          { p: '51.8,48.3 79.7,64.4 79.7,27.6 51.8,11.5', fill: '#f4f4f0', sw: 2 },
        ]}
      />
      <g className={styles.drop} style={{ '--d': '4.9s' } as React.CSSProperties}>
        <Face p="-43.8,135.7 -37.4,139.4 -37.4,24.4 -43.8,20.7" fill="#ffffff" />
        <Face p="2.4,116.4 -37.4,139.4 -37.4,24.4 2.4,1.4" fill="#161616" />
        <Face p="-4.0,-2.3 2.4,1.4 -37.4,24.4 -43.8,20.7" fill="#ffffff" />
        <polygon points="-1.6,114.1 -33.5,132.5 -33.5,31.3 -1.6,12.9" fill="none" stroke="#ffffff" strokeWidth={2} strokeLinejoin="round" />
        <polygon points="-23.5,80.7 -27.5,83.0 -27.5,71.5 -23.5,69.2" fill="#ffffff" />
      </g>
      <Piece
        cls={styles.drop}
        d="5.2s"
        faces={[
          { p: '-117.5,146.1 -77.7,169.1 -77.7,148.4 -117.5,125.4', fill: '#e1e1dc' },
          { p: '-37.8,146.0 -77.7,169.1 -77.7,148.4 -37.8,125.3', fill: '#ffffff' },
          { p: '-77.7,102.3 -37.8,125.3 -77.7,148.4 -117.5,125.4', fill: '#eab4f4' },
        ]}
      />
      <Piece cls={styles.drop} d="5.4s" faces={[{ p: '8.0,159.2 47.8,182.2 8.0,205.2 -31.9,182.2', fill: '#f9b94a' }]} />

      {/* Objetos que voam até o lugar e ficam flutuando. */}
      <Piece
        cls={`${styles.fly} ${styles.f1}`}
        faces={[
          { p: '-127.5,-110.4 -95.6,-92.0 -95.6,-128.8 -127.5,-147.2', fill: '#2a7cff' },
          { p: '-63.7,-110.4 -95.6,-92.0 -95.6,-128.8 -63.7,-147.2', fill: '#1f56b8' },
          { p: '-95.6,-165.6 -63.7,-147.2 -95.6,-128.8 -127.5,-147.2', fill: '#ffffff' },
        ]}
      />
      <Piece
        cls={`${styles.fly} ${styles.f2}`}
        faces={[
          { p: '175.3,46.0 195.2,57.5 195.2,34.5 175.3,23.0', fill: '#00e68f' },
          { p: '215.1,46.0 195.2,57.5 195.2,34.5 215.1,23.0', fill: '#00a86a' },
          { p: '195.2,11.5 215.1,23.0 195.2,34.5 175.3,23.0', fill: '#ffffff' },
        ]}
      />
      <g className={`${styles.fly} ${styles.f3}`}>
        <g>
          <rect x="-283.9" y="140.3" width="34" height="22" fill="#e1e1dc" stroke={INK} strokeWidth={3} />
          <ellipse cx="-266.9" cy="140.3" rx="17" ry="9" fill="#00e68f" stroke={INK} strokeWidth={3} />
        </g>
      </g>
      <Piece cls={`${styles.fly} ${styles.f4}`} faces={[{ p: '239.0,-73.6 278.9,-50.6 239.0,-27.6 199.2,-50.6', fill: '#00e68f' }]} />
      <Piece cls={`${styles.fly} ${styles.f5}`} faces={[{ p: '167.3,188.6 123.5,213.9 123.5,108.1 167.3,82.8', fill: '#2a7cff' }]} />
    </svg>
  );
}

const STROKES: [string, number, number, number][] = [["M52 30 C38 60 34 105 44 126 C52 140 78 134 104 120", 14.9, 0, 0.51], ["M120 130 C130 95 142 58 153 30", 6.9, 0.46, 0.27], ["M153 30 C158 70 165 105 174 130", 14.9, 0.71, 0.32], ["M134 94 C148 87 162 89 178 93", 6.9, 0.99, 0.23], ["M200 28 C198 70 195 105 192 132", 14.9, 1.2, 0.36], ["M200 34 C232 24 246 52 224 70 C214 78 206 79 200 79", 9.2, 1.54, 0.41], ["M212 78 C224 98 236 118 258 128", 13.8, 1.91, 0.32], ["M306 44 C286 28 266 44 272 62 C276 72 292 71 296 70 C274 73 262 92 270 114 C278 136 304 134 318 118", 10.3, 2.2, 0.74], ["M376 46 C356 26 328 40 342 60 C352 74 378 82 374 106 C370 134 336 138 324 118", 10.3, 2.86, 0.74], ["M340 134 C384 144 436 130 480 116", 11.5, 3.53, 0.55]];

/** Abertura do app: a assinatura "Lares" é escrita, a sala isométrica se monta acima, uma onda
 *  branca vira o fundo e entra o subtítulo. Clicar ou apertar uma tecla pula. Os botões da
 *  janela ficam por cima o tempo todo. */
export function Splash() {
  const [phase, setPhase] = useState<'play' | 'out' | 'done'>(played ? 'done' : 'play');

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
    <>
      <div
        className={`${styles.splash} ${phase === 'out' ? styles.out : ''}`}
        role="status"
        aria-label="Abrindo o LARES"
        onClick={() => setPhase('out')}
      >
        <div className={styles.inner}>
          <div className={styles.wipe} />
          <div className={styles.rw}>
            <Room />
          </div>
          <div className={styles.stage}>
            <div className={styles.mk} aria-hidden="true">
              <div className={styles.orb} />
              <svg className={styles.tri} viewBox="0 0 40 40" width="40" height="40">
                <circle className={styles.tc} cx="20" cy="20" r="11" fill="#fff" />
                <path className={styles.tt} d="M33 8 L33 32 L7 20 Z" fill="#fff" stroke="#fff" strokeWidth="4" strokeLinejoin="round" />
              </svg>
              <svg className={styles.sig} viewBox="-20 -10 540 170">
                <g transform="translate(18 0) skewX(-8)">
                  {STROKES.map(([d, w, sd, su]) => (
                    <path
                      key={d}
                      className={styles.sg}
                      pathLength={1}
                      d={d}
                      fill="none"
                      strokeWidth={w}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      style={{ '--sd': `${sd}s`, '--su': `${su}s` } as React.CSSProperties}
                    />
                  ))}
                </g>
              </svg>
              <div className={styles.sub}>PAINEL DE AGENTES</div>
            </div>
          </div>
        </div>
      </div>
      {/* Botões da janela (e faixa de arrasto) acima da abertura, como no macOS. */}
      <div className={styles.bar} data-tauri-drag-region>
        <TrafficLights />
      </div>
    </>
  );
}
