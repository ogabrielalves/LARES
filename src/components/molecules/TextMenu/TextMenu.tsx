import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '@/components/atoms/Icon';
import { useUiStore } from '@/stores/uiStore';
import styles from './TextMenu.module.css';

type Field = HTMLInputElement | HTMLTextAreaElement;
type Menu = { x: number; y: number; text: string; field: Field | null; agentId: string | null };

const isField = (el: Element | null): el is Field =>
  !!el && (el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && !['checkbox', 'radio', 'button', 'submit', 'range', 'file', 'color'].includes(el.type)));

/** Seleciona a palavra sob o cursor (o que o menu nativo fazia) quando não há seleção ali. */
function selectWordAt(x: number, y: number, target: Element) {
  const sel = window.getSelection();
  if (!sel) return;
  if (!sel.isCollapsed && sel.containsNode(target, true)) return;
  const range = document.caretRangeFromPoint?.(x, y);
  if (!range) return;
  sel.removeAllRanges();
  sel.addRange(range);
  sel.modify('move', 'backward', 'word');
  sel.modify('extend', 'forward', 'word');
}

/**
 * Botão direito do app: o menu nativo fica bloqueado, mas texto selecionável ganha "Copiar" e campos de
 * texto ganham Recortar, Copiar e Colar. Menus próprios (agentes, caixa de mensagem) têm prioridade.
 */
export function TextMenu() {
  const [menu, setMenu] = useState<Menu | null>(null);

  useEffect(() => {
    const onContext = (e: MouseEvent) => {
      const handled = e.defaultPrevented; // um menu próprio (agentes, caixa de mensagem) já cuidou deste clique
      e.preventDefault(); // sem o menu nativo (Recarregar, Inspecionar…)
      setMenu(null);
      if (handled) return;
      const target = e.target instanceof Element ? e.target : null;
      if (!target) return;
      const field = isField(target) ? target : null;
      if (field) {
        const text = field.value.slice(field.selectionStart ?? 0, field.selectionEnd ?? 0);
        setMenu({ x: e.clientX, y: e.clientY, text, field, agentId: null });
        return;
      }
      if (!target.closest('.selectable')) return; // só texto que pode ser selecionado (o WebKit não expõe user-select no estilo calculado)
      selectWordAt(e.clientX, e.clientY, target);
      const text = window.getSelection()?.toString() ?? '';
      if (text.trim()) setMenu({ x: e.clientX, y: e.clientY, text, field: null, agentId: target.closest('[data-agent-id]')?.getAttribute('data-agent-id') ?? null });
    };
    document.addEventListener('contextmenu', onContext);
    return () => document.removeEventListener('contextmenu', onContext);
  }, []);

  useEffect(() => {
    if (!menu) return;
    const close = (e?: Event) => {
      if (e?.target instanceof Element && e.target.closest('[aria-label="Texto"]')) return; // clique no próprio menu
      setMenu(null);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', onKey);
    window.addEventListener('blur', close);
    window.addEventListener('resize', close);
    document.addEventListener('scroll', close, true);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('blur', close);
      window.removeEventListener('resize', close);
      document.removeEventListener('scroll', close, true);
    };
  }, [menu]);

  if (!menu) return null;
  const { field, text } = menu;
  const done = () => setMenu(null);
  const copy = () => {
    done();
    if (!text) return;
    void navigator.clipboard.writeText(text).catch(() => document.execCommand('copy'));
  };
  const cut = () => {
    done();
    if (!field || !text) return;
    field.focus();
    document.execCommand('cut');
  };
  const paste = async () => {
    done();
    if (!field) return;
    try {
      const t = await navigator.clipboard.readText();
      if (!t) return;
      field.focus();
      document.execCommand('insertText', false, t);
    } catch {
      /* sem permissão: o Ctrl+V continua funcionando */
    }
  };
  const reply = () => {
    done();
    if (!menu.agentId || !text.trim()) return;
    const quote = text.trim().slice(0, 1500).split(/\r?\n/).map((l) => `> ${l}`.trimEnd()).join('\n');
    useUiStore.getState().fillComposer(menu.agentId, `${quote}\n\n`, true);
  };
  const editable = !!field && !field.readOnly && !field.disabled;
  // Dentro da janela mesmo perto da borda.
  const left = Math.min(menu.x, window.innerWidth - 176);
  const top = Math.min(menu.y, window.innerHeight - (field ? 140 : menu.agentId ? 100 : 60));

  return createPortal(
    <div role="menu" aria-label="Texto" className={styles.menu} style={{ left, top }} onMouseDown={(e) => { e.preventDefault(); e.stopPropagation(); }}>
      {field && (
        <button type="button" role="menuitem" className={styles.item} disabled={!editable || !text} onClick={cut}>
          <Icon name="scissors" size={16} />Recortar
        </button>
      )}
      <button type="button" role="menuitem" className={styles.item} disabled={!text} onClick={copy}>
        <Icon name="copy" size={16} />Copiar
      </button>
      {!field && menu.agentId && (
        <button type="button" role="menuitem" className={styles.item} onClick={reply}>
          <Icon name="replay" size={16} />Responder citação
        </button>
      )}
      {field && (
        <button type="button" role="menuitem" className={styles.item} disabled={!editable} onClick={() => void paste()}>
          <Icon name="clipboard" size={16} />Colar
        </button>
      )}
    </div>,
    document.body,
  );
}
