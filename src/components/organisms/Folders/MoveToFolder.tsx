import { useLayoutEffect, useRef, useState } from 'react';
import { FolderGlyph } from '@/components/atoms/FolderGlyph';
import { Icon } from '@/components/atoms/Icon';
import { useFoldersStore } from '@/stores/foldersStore';
import { useUiStore } from '@/stores/uiStore';
import type { Agent } from '@/types/agent';
import { frameHeight, frameWidth } from '@/utils/roundedWindow';
import styles from './Folders.module.css';

/** Item "Mover para pasta" do menu do agente, com o submenu das pastas ao lado. */
export function MoveToFolder({ agent, itemClass, onDone }: { agent: Agent; itemClass: string; onDone: () => void }) {
  const folders = useFoldersStore((s) => s.folders);
  const current = useFoldersStore((s) => s.of[agent.id] ?? null);
  const move = useFoldersStore((s) => s.move);
  const openModal = useUiStore((s) => s.openModal);
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);
  const sub = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

  // Ao lado do item; sem espaço à direita, abre à esquerda. Nunca passa da janela.
  // Posição relativa ao menu: ele tem `transform` (animação), então `fixed` aqui dentro não valeria.
  useLayoutEffect(() => {
    if (!open || !anchor.current || !sub.current) return;
    const menu = anchor.current.parentElement as HTMLElement;
    const { offsetWidth: w, offsetHeight: h } = sub.current;
    const fits = menu.offsetLeft + menu.offsetWidth + 4 + w <= frameWidth() - 8;
    setPos({ left: fits ? menu.offsetWidth + 4 : -w - 4, top: Math.min(anchor.current.offsetTop - 6, frameHeight() - h - 8 - menu.offsetTop) });
  }, [open, folders.length]);

  const pick = (folderId: string | null) => {
    move(agent.id, folderId);
    onDone();
  };

  return (
    <>
      <button
        ref={anchor}
        type="button"
        role="menuitem"
        aria-haspopup="menu"
        aria-expanded={open}
        className={`${itemClass} ${open ? styles.itemOn : ''}`}
        onClick={() => setOpen(true)}
        onMouseEnter={() => setOpen(true)}
      >
        <FolderGlyph size={16} />
        <span className={styles.grow}>Mover para pasta</span>
        <Icon name="chevron" size={14} strokeWidth={2.6} />
      </button>
      {open && (
        <div ref={sub} role="menu" aria-label={`Mover ${agent.config.name} para`} className={`${styles.menu} ${styles.sub}`} style={pos ?? { visibility: 'hidden' }}>
          <div className={styles.subTitle}>Mover {agent.config.name} para</div>
          <div className={styles.subList}>
            {folders.map((f) => (
              <button key={f.id} type="button" role="menuitemradio" aria-checked={f.id === current} data-folder-hue={f.color} className={`${styles.menuItem} ${f.id === current ? styles.itemOn : ''}`} onClick={() => pick(f.id)}>
                <span className={styles.optTile}>
                  <FolderGlyph size={15} />
                </span>
                <span className={styles.name}>{f.name}</span>
                {f.id === current && <Icon name="check" size={16} strokeWidth={2.8} />}
              </button>
            ))}
            <button type="button" role="menuitemradio" aria-checked={current === null} className={`${styles.menuItem} ${current === null ? styles.itemOn : ''}`} onClick={() => pick(null)}>
              <span className={`${styles.optTile} ${styles.noneTile}`}>
                <Icon name="close" size={13} strokeWidth={2.4} />
              </span>
              <span className={styles.name}>Sem pasta</span>
              {current === null && <Icon name="check" size={16} strokeWidth={2.8} />}
            </button>
          </div>
          <div className={styles.menuSep} />
          <button
            type="button"
            role="menuitem"
            className={styles.menuItem}
            onClick={() => {
              onDone();
              openModal({ name: 'folder', agentId: agent.id });
            }}
          >
            <span className={`${styles.optTile} ${styles.newTile}`}>
              <Icon name="plus" size={12} strokeWidth={2.6} />
            </span>
            Nova pasta com ele
          </button>
        </div>
      )}
    </>
  );
}
