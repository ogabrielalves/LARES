import { Icon } from '@/components/atoms/Icon';
import { fileBaseName } from '@/utils/attachments';
import styles from './AttachmentList.module.css';

type AttachmentListProps = { files: string[]; onRemove: (path: string) => void };

/** Arquivos escolhidos para anexar, com um X para tirar cada um. */
export function AttachmentList({ files, onRemove }: AttachmentListProps) {
  if (files.length === 0) return null;
  return (
    <ul className={styles.list} aria-label="Arquivos anexados">
      {files.map((f) => (
        <li key={f} className={styles.item} title={f}>
          <Icon name="paperclip" size={13} />
          <span className={styles.name}>{fileBaseName(f)}</span>
          <button type="button" className={styles.remove} aria-label={`Remover ${fileBaseName(f)}`} onClick={() => onRemove(f)}>
            <Icon name="close" size={12} strokeWidth={2.4} />
          </button>
        </li>
      ))}
    </ul>
  );
}
