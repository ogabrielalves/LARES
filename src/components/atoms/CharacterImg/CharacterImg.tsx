import type { CSSProperties } from 'react';
import styles from './CharacterImg.module.css';

type CharacterImgProps = {
  src: string;
  /** Mesma imagem com os olhos fechados: o personagem respira e pisca ao passar o mouse. */
  blinkSrc?: string;
  alt?: string;
  className?: string;
  style?: CSSProperties;
};

/** Imagem do personagem: respira de leve e pisca quando o mouse passa por cima. */
export function CharacterImg({ src, blinkSrc, alt = '', className, style }: CharacterImgProps) {
  if (!blinkSrc) return <img className={className} src={src} alt={alt} draggable={false} style={style} />;
  return (
    <span className={`${styles.frame} ${className ?? ''}`} style={style} role={alt ? 'img' : undefined} aria-label={alt || undefined}>
      <span className={styles.breath}>
        <img className={styles.photo} src={src} alt="" draggable={false} />
        <img className={`${styles.photo} ${styles.lid}`} src={blinkSrc} alt="" draggable={false} />
      </span>
    </span>
  );
}
