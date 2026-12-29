import { useEffect, useRef, useState, type ReactNode } from 'react';
import { FolderGlyph } from '@/components/atoms/FolderGlyph';
import { Icon } from '@/components/atoms/Icon';
import { useFoldersStore, type Folder } from '@/stores/foldersStore';
import { useUiStore } from '@/stores/uiStore';
import styles from './Folders.module.css';

type FolderSectionProps = {
  folder: Folder;
  count: number;
  /** Algum agente dela espera você. */
  needs: boolean;
  /** Aberta à força (durante uma busca). */
  forceOpen?: boolean;
  /** Um agente está sendo arrastado para cima dela. */
  dropping?: boolean;
  children: ReactNode;
};

/** Uma pasta da lista: cabeçalho (abrir, novo agente, opções) e os agentes dentro dela. */
export function FolderSection({ folder, count, needs, forceOpen = false, dropping = false, children }: FolderSectionProps) {
  const toggle = useFoldersStore((s) => s.toggle);
  const openModal = useUiStore((s) => s.openModal);
  const [menu, setMenu] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const open = forceOpen || folder.open;

  useEffect(() => {
    if (!menu) return;
    const onDown = (e: Event) => {
      if (!ref.current?.contains(e.target as Node)) setMenu(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMenu(false);
    const close = () => setMenu(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('wheel', onDown);
    document.addEventListener('keydown', onKey);
    window.addEventListener('blur', close);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('wheel', onDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('blur', close);
    };
  }, [menu]);

  return (
    <section className={`${styles.folder} ${dropping ? styles.dropping : ''}`} data-folder-hue={folder.color} data-drop={folder.id}>
      <div
        ref={ref}
        className={`${styles.head} ${menu ? styles.headOn : ''}`}
        onContextMenu={(e) => {
          e.preventDefault();
          setMenu(true);
        }}
      >
        <button type="button" className={styles.toggle} aria-expanded={open} aria-label={`${open ? 'Minimizar' : 'Expandir'} ${folder.name}`} onClick={() => toggle(folder.id)}>
          <span className={`${styles.chevron} ${open ? styles.chevronOpen : ''}`}>
            <Icon name="chevron" size={14} strokeWidth={2.6} />
          </span>
          <span className={styles.tile}>
            <FolderGlyph size={15} open={open} />
          </span>
          <span className={styles.name}>{folder.name}</span>
          {needs && !open && <span className={styles.needs} role="img" aria-label="Tem agente que precisa de você" />}
          <span className={styles.count}>{count}</span>
        </button>
        <button type="button" className={styles.headBtn} aria-label={`Novo agente em ${folder.name}`} title="Novo agente nesta pasta" onClick={() => openModal({ name: 'new', folderId: folder.id })}>
          <Icon name="plus" size={17} strokeWidth={2.2} />
        </button>
        <button type="button" className={`${styles.headBtn} ${styles.more}`} aria-haspopup="menu" aria-expanded={menu} aria-label={`Opções da pasta ${folder.name}`} onClick={() => setMenu((v) => !v)}>
          <Icon name="more" size={17} strokeWidth={3.4} />
        </button>
        {menu && (
          <div role="menu" className={`${styles.menu} ${styles.headMenu}`}>
            <button
              type="button"
              role="menuitem"
              className={styles.menuItem}
              autoFocus
              onClick={() => {
                setMenu(false);
                openModal({ name: 'folder', id: folder.id });
              }}
            >
              <Icon name="pencil" size={16} />
              Editar pasta
            </button>
            <div className={styles.menuSep} />
            <button
              type="button"
              role="menuitem"
              className={`${styles.menuItem} ${styles.menuDanger}`}
              onClick={() => {
                setMenu(false);
                openModal({ name: 'removeFolder', id: folder.id });
              }}
            >
              <Icon name="trash" size={16} />
              Remover pasta
            </button>
          </div>
        )}
      </div>
      <div className={`${styles.grid} ${open ? styles.gridOpen : ''}`} aria-hidden={!open}>
        <div className={styles.clip}>
          <div className={styles.items}>{children}</div>
        </div>
      </div>
    </section>
  );
}
