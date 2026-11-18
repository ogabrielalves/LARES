import { Icon } from '@/components/atoms/Icon';
import styles from './ProjectTag.module.css';

type ProjectTagProps = { name: string; title?: string };

export function ProjectTag({ name, title }: ProjectTagProps) {
  return (
    <span className={styles.tag} title={title ?? name}>
      <Icon name="folder" size={14} />
      <span className={styles.name}>{name}</span>
    </span>
  );
}
