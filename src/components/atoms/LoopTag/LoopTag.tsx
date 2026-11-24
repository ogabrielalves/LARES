import { Icon } from '@/components/atoms/Icon';
import styles from './LoopTag.module.css';

/** Etiqueta "Looping": o Claude agendou repetições (/loop) e continua trabalhando. */
export function LoopTag() {
  return (
    <span className={styles.tag} title="Em looping: continua trabalhando em repetição">
      <Icon name="replay" size={12} />
      Looping
    </span>
  );
}
