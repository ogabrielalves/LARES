import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/atoms/Button';
import { Icon } from '@/components/atoms/Icon';
import { ModalLayout } from '@/components/templates/ModalLayout';
import { useAgentActions } from '@/hooks/useAgentActions';
import { useUiStore } from '@/stores/uiStore';
import type { Agent } from '@/types/agent';
import { isBusy } from '@/utils/labels';
import styles from './AgentChat.module.css';

/** Botão "⋯" do cabeçalho: tema, limpar conversa (com confirmação) e apagar agente. */
export function AgentMenu({ agent }: { agent: Agent }) {
  const { id, config } = agent;
  const theme = useUiStore((s) => s.theme);
  const setTheme = useUiStore((s) => s.setTheme);
  const openModal = useUiStore((s) => s.openModal);
  const { clear } = useAgentActions();
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const canClear = agent.alive && !isBusy(agent.status) && !agent.compacting && (agent.items.length > 0 || agent.contextUsed > 0);
  const dark = theme === 'dark';

  return (
    <div ref={ref} className={styles.menuWrap}>
      <button
        type="button"
        className={styles.square}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Mais opções"
        title="Mais opções"
        onClick={() => setOpen((v) => !v)}
      >
        <Icon name="more" size={18} strokeWidth={3.4} />
      </button>
      {open && (
        <div role="menu" className={styles.menu}>
          <button
            type="button"
            role="menuitem"
            className={styles.menuItem}
            onClick={() => {
              setTheme(dark ? 'light' : 'dark');
              setOpen(false);
            }}
          >
            <Icon name={dark ? 'sun' : 'moon'} size={16} />
            {dark ? 'Tema claro' : 'Tema escuro'}
          </button>
          <button
            type="button"
            role="menuitem"
            className={styles.menuItem}
            disabled={!canClear}
            onClick={() => {
              setOpen(false);
              setConfirm(true);
            }}
          >
            <Icon name="eraser" size={16} />
            Limpar conversa
          </button>
          <div className={styles.menuSep} />
          <button
            type="button"
            role="menuitem"
            className={`${styles.menuItem} ${styles.menuDanger}`}
            onClick={() => {
              setOpen(false);
              openModal({ name: 'delete', id });
            }}
          >
            <Icon name="trash" size={16} />
            Apagar agente
          </button>
        </div>
      )}
      {confirm && (
        <ModalLayout titleId="limpar-titulo" maxWidth={420} role="alertdialog" onClose={() => setConfirm(false)}>
          <div className={styles.confirm}>
            <h2 id="limpar-titulo" className={styles.confirmTitle}>
              Limpar tudo de {config.name}?
            </h2>
            <p className={styles.confirmText}>Apaga todas as mensagens e zera o contexto. As configurações, a voz e a personalidade continuam.</p>
            <div className={styles.confirmBtns}>
              <Button size="lg" style={{ flex: 1 }} onClick={() => setConfirm(false)}>
                Cancelar
              </Button>
              <Button
                size="lg"
                variant="danger"
                style={{ flex: 1 }}
                onClick={() => {
                  setConfirm(false);
                  void clear(id);
                }}
              >
                Limpar tudo
              </Button>
            </div>
          </div>
        </ModalLayout>
      )}
    </div>
  );
}
