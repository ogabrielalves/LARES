import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { Button } from '@/components/atoms/Button';
import { Icon } from '@/components/atoms/Icon';
import { MoveToFolder } from '@/components/organisms/Folders';
import { ModalLayout } from '@/components/templates/ModalLayout';
import { useAgentActions } from '@/hooks/useAgentActions';
import { useUiStore } from '@/stores/uiStore';
import type { Agent } from '@/types/agent';
import { isBusy } from '@/utils/labels';
import { frameHeight, frameWidth, windowGap } from '@/utils/roundedWindow';
import styles from './AgentChat.module.css';

/** Dá para limpar agora: vivo, parado e com algo para apagar. */
export const canClear = (agent: Agent) =>
  agent.alive && !isBusy(agent.status) && !agent.compacting && (agent.items.length > 0 || agent.contextUsed > 0);

/** Confirmação de "Limpar conversa". */
export function ClearConfirm({ agent, onClose }: { agent: Agent; onClose: () => void }) {
  const { clear } = useAgentActions();
  return (
    <ModalLayout titleId="limpar-titulo" maxWidth={420} role="alertdialog" onClose={onClose}>
      <div className={styles.confirm}>
        <h2 id="limpar-titulo" className={styles.confirmTitle}>
          Limpar tudo de {agent.config.name}?
        </h2>
        <p className={styles.confirmText}>Apaga todas as mensagens e zera o contexto. As configurações, a voz e as instruções continuam.</p>
        <div className={styles.confirmBtns}>
          <Button size="lg" style={{ flex: 1 }} onClick={onClose}>
            Cancelar
          </Button>
          <Button
            size="lg"
            variant="danger"
            style={{ flex: 1 }}
            onClick={() => {
              onClose();
              void clear(agent.id);
            }}
          >
            Limpar tudo
          </Button>
        </div>
      </div>
    </ModalLayout>
  );
}

/** Fecha o menu ao clicar fora, apertar Esc, rolar ou a janela perder o foco. */
function useDismiss(open: boolean, ref: RefObject<HTMLElement | null>, close: () => void) {
  useEffect(() => {
    if (!open) return;
    const onDown = (e: Event) => {
      if (ref.current && !ref.current.contains(e.target as Node)) close();
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    window.addEventListener('blur', close);
    // Rodinha e não `scroll`: o chat rola sozinho enquanto o agente escreve.
    document.addEventListener('wheel', onDown);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('blur', close);
      document.removeEventListener('wheel', onDown);
    };
  }, [open, ref, close]);
}

/** Menu do botão direito numa conversa da lista: abrir, mover de pasta, limpar e apagar. */
export function AgentContextMenu({ agent, x, y, onClose }: { agent: Agent; x: number; y: number; onClose: () => void }) {
  const openModal = useUiStore((s) => s.openModal);
  const openConversation = useUiStore((s) => s.openConversation);
  const { duplicate } = useAgentActions();
  const [confirm, setConfirm] = useState(false);
  const [menu, setMenu] = useState(true);
  const ref = useRef<HTMLDivElement>(null);
  const closeMenu = useCallback(() => {
    setMenu(false);
    if (!confirm) onClose();
  }, [confirm, onClose]);
  useDismiss(menu, ref, closeMenu);

  // Não deixa o menu sair da janela.
  const W = 264;
  const H = 232;
  const left = Math.min(x - windowGap(), frameWidth() - W - 8);
  const top = Math.min(y - windowGap(), frameHeight() - H - 8);

  return (
    <>
      {menu && (
        <div ref={ref}>
        <div role="menu" aria-label={`Opções de ${agent.config.name}`} className={`${styles.menu} ${styles.menuAt}`} style={{ left, top }}>
          <button
            type="button"
            role="menuitem"
            className={styles.menuItem}
            autoFocus
            onClick={() => {
              onClose();
              openConversation(agent.id);
            }}
          >
            <Icon name="chats" size={16} />
            Abrir conversa
          </button>
          <MoveToFolder agent={agent} itemClass={styles.menuItem} onDone={onClose} />
          <button
            type="button"
            role="menuitem"
            className={styles.menuItem}
            onClick={() => {
              onClose();
              void duplicate(agent.id);
            }}
          >
            <Icon name="copy" size={16} />
            Criar outro na mesma pasta
          </button>
          <button
            type="button"
            role="menuitem"
            className={styles.menuItem}
            disabled={!canClear(agent)}
            onClick={() => {
              setMenu(false);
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
              onClose();
              openModal({ name: 'delete', id: agent.id });
            }}
          >
            <Icon name="trash" size={16} />
            Apagar agente
          </button>
        </div>
        </div>
      )}
      {confirm && <ClearConfirm agent={agent} onClose={onClose} />}
    </>
  );
}

/** Botão "⋯" do cabeçalho: tema, limpar conversa (com confirmação) e apagar agente. */
export function AgentMenu({ agent }: { agent: Agent }) {
  const { id } = agent;
  const theme = useUiStore((s) => s.theme);
  const setTheme = useUiStore((s) => s.setTheme);
  const openModal = useUiStore((s) => s.openModal);
  const { duplicate } = useAgentActions();
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  const close = useCallback(() => setOpen(false), []);
  useDismiss(open, ref, close);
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
            onClick={() => {
              setOpen(false);
              void duplicate(id);
            }}
          >
            <Icon name="copy" size={16} />
            Criar outro na mesma pasta
          </button>
          <button
            type="button"
            role="menuitem"
            className={styles.menuItem}
            disabled={!canClear(agent)}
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
      {confirm && <ClearConfirm agent={agent} onClose={() => setConfirm(false)} />}
    </div>
  );
}
