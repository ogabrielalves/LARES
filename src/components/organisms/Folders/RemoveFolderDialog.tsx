import { useState } from 'react';
import { Button } from '@/components/atoms/Button';
import { FolderGlyph } from '@/components/atoms/FolderGlyph';
import { Icon } from '@/components/atoms/Icon';
import { Bot } from '@/components/organisms/Bot';
import { ModalLayout } from '@/components/templates/ModalLayout';
import { useAgentActions } from '@/hooks/useAgentActions';
import { useAgentList } from '@/stores/agentsStore';
import { useFoldersStore } from '@/stores/foldersStore';
import { useUiStore } from '@/stores/uiStore';
import styles from './Folders.module.css';

const MAX_FACES = 5;

const joined = (names: string[]) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} e ${names[names.length - 1]}` : (names[0] ?? ''));

/** Remover a pasta: os agentes dela voltam para a lista ou são apagados junto. */
export function RemoveFolderDialog({ id }: { id: string }) {
  const folder = useFoldersStore((s) => s.folders.find((f) => f.id === id));
  const of = useFoldersStore((s) => s.of);
  const agents = useAgentList().filter((a) => of[a.id] === id);
  const closeModal = useUiStore((s) => s.closeModal);
  const { remove } = useAgentActions();
  const [wipe, setWipe] = useState(false);

  if (!folder) return null;
  const n = agents.length;
  const one = n === 1;
  const del = wipe && n > 0;
  const who = joined(agents.map((a) => a.config.name));
  const options = [
    { wipe: false, label: one ? 'Manter o agente' : 'Manter os agentes', desc: one ? 'Ele volta para a lista, sem pasta.' : 'Eles voltam para a lista, sem pasta.' },
    { wipe: true, label: one ? 'Apagar pasta e agente' : 'Apagar pasta e agentes', desc: one ? 'O agente e o histórico deixam de existir.' : `Os ${n} agentes e o histórico deixam de existir.` },
  ];

  const confirm = () => {
    closeModal();
    if (del) for (const a of agents) void remove(a.id);
    useFoldersStore.getState().remove(id);
  };

  return (
    <ModalLayout titleId="rm-titulo" maxWidth={480} role="alertdialog" onClose={closeModal}>
      <div className={styles.rm} data-folder-hue={folder.color}>
        <span className={styles.rmTile}>
          <FolderGlyph size={36} />
        </span>
        <h1 id="rm-titulo" className={styles.rmTitle}>Remover a pasta {folder.name}?</h1>
        <p className={styles.rmText}>{n === 0 ? 'Ela está vazia.' : `Ela tem ${one ? '1 agente' : `${n} agentes`}. Escolha o que acontece com ${one ? 'ele' : 'eles'}.`}</p>
        {n > 0 && (
          <>
            <div role="radiogroup" aria-label="O que fazer com os agentes" className={styles.opts}>
              {options.map((o) => (
                <button key={String(o.wipe)} type="button" role="radio" aria-checked={o.wipe === wipe} className={`${styles.opt} ${o.wipe === wipe ? styles.optOn : ''} ${o.wipe ? styles.optBad : ''}`} onClick={() => setWipe(o.wipe)}>
                  <span className={styles.radio} aria-hidden="true">
                    {o.wipe === wipe && <Icon name="check" size={11} strokeWidth={3.5} />}
                  </span>
                  <span className={styles.optText}>
                    <span className={styles.optLabel}>
                      {o.label}
                      {!o.wipe && <span className={styles.rec}>Recomendado</span>}
                    </span>
                    <span className={styles.optDesc}>{o.desc}</span>
                  </span>
                </button>
              ))}
            </div>
            <div className={styles.faces}>
              <span className={`${styles.stack} ${del ? styles.faded : ''}`}>
                {agents.slice(0, MAX_FACES).map((a) => (
                  <span key={a.id} className={styles.face}>
                    <Bot color={a.config.color} accessory={a.config.accessory} size={32} round label={a.config.name} />
                  </span>
                ))}
              </span>
              <span className={styles.facesText}>
                {del ? `${who} ${one ? 'será apagado' : 'serão apagados'} para sempre.` : `${who} ${one ? 'continua disponível' : 'continuam disponíveis'}, fora de pasta.`}
              </span>
            </div>
          </>
        )}
        <div className={styles.rmActions}>
          <Button size="lg" style={{ flex: 1 }} onClick={closeModal} autoFocus>
            Cancelar
          </Button>
          <Button size="lg" variant={del ? 'danger' : 'primary'} style={{ flex: 1 }} onClick={confirm}>
            {del ? 'Apagar tudo' : 'Remover pasta'}
          </Button>
        </div>
      </div>
    </ModalLayout>
  );
}
