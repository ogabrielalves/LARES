import { useState, type FormEvent } from 'react';
import { Button } from '@/components/atoms/Button';
import { FolderGlyph } from '@/components/atoms/FolderGlyph';
import { Icon } from '@/components/atoms/Icon';
import { IconButton } from '@/components/atoms/IconButton';
import { ModalLayout } from '@/components/templates/ModalLayout';
import { FOLDER_COLORS, useFoldersStore } from '@/stores/foldersStore';
import { useUiStore } from '@/stores/uiStore';
import styles from './Folders.module.css';

/** Nova pasta (sem `id`) ou editar. `agentId`: quem entra na pasta recém-criada. */
export function FolderDialog({ id, agentId }: { id?: string; agentId?: string }) {
  const folder = useFoldersStore((s) => s.folders.find((f) => f.id === id));
  const { add, edit, move } = useFoldersStore.getState();
  const closeModal = useUiStore((s) => s.closeModal);
  const openModal = useUiStore((s) => s.openModal);
  const [name, setName] = useState(folder?.name ?? '');
  const [color, setColor] = useState(folder?.color ?? 'laranja');
  const ok = name.trim().length > 0;

  const save = (e: FormEvent) => {
    e.preventDefault();
    if (!ok) return;
    if (folder) edit(folder.id, name.trim(), color);
    else {
      const created = add(name.trim(), color);
      if (agentId) move(agentId, created);
    }
    closeModal();
  };

  return (
    <ModalLayout titleId="pasta-titulo" maxWidth={560} onClose={closeModal}>
      <form onSubmit={save}>
        <div className={styles.formTop} data-folder-hue={color}>
          <span className={styles.formTile}>
            <FolderGlyph size={24} />
          </span>
          <div className={styles.formHead}>
            <h1 id="pasta-titulo" className={styles.formTitle}>{folder ? 'Editar pasta' : 'Nova pasta'}</h1>
            <p className={styles.formSub}>{folder ? 'Troque o nome ou a cor da pasta.' : 'Depois é só clicar com o botão direito num agente para movê-lo para cá.'}</p>
          </div>
          <IconButton label="Fechar" tone="muted" size={36} onClick={closeModal}>
            <Icon name="close" size={18} />
          </IconButton>
        </div>

        <div className={styles.formBody}>
          <div>
            <label htmlFor="pasta-nome" className={styles.label}>Nome da pasta</label>
            <input id="pasta-nome" className={`${styles.input} selectable`} value={name} maxLength={30} placeholder="Ex.: Site novo" onChange={(e) => setName(e.target.value)} autoFocus />
          </div>
          <div>
            <span className={styles.label}>Cor</span>
            <div role="radiogroup" aria-label="Cor da pasta" className={styles.swatches}>
              {FOLDER_COLORS.map((c) => (
                <button key={c.id} type="button" role="radio" aria-checked={c.id === color} aria-label={c.name} title={c.name} data-folder-hue={c.id} className={`${styles.swatch} ${c.id === color ? styles.swatchOn : ''}`} onClick={() => setColor(c.id)}>
                  <span />
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className={styles.formFoot}>
          {folder && (
            <Button variant="ghost" size="lg" className={styles.formRemove} icon={<Icon name="trash" size={16} />} onClick={() => openModal({ name: 'removeFolder', id: folder.id })}>
              Remover pasta
            </Button>
          )}
          <Button size="lg" className={styles.push} onClick={closeModal}>
            Cancelar
          </Button>
          <Button type="submit" variant="primary" size="lg" disabled={!ok}>
            {folder ? 'Salvar alterações' : 'Criar pasta'}
          </Button>
        </div>
      </form>
    </ModalLayout>
  );
}
