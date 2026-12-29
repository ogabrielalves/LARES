import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '@/components/atoms/Icon';
import styles from './SelectBox.module.css';

export type SelectOption<T extends string = string> = { id: T; name: string; desc: string };

type Props<T extends string> = {
  label: string;
  value: T;
  /** `null`: ainda buscando. */
  options: SelectOption<T>[] | null;
  onChange: (id: T) => void;
  /** Texto do campo de busca; sem ele, a lista não tem busca. */
  search?: string;
  /** Mostra quantas opções há, ao lado do rótulo. */
  count?: string;
  loadingText?: string;
  error?: string;
};

/** Onde a lista abre: fora da janela (posição fixa), para não ser cortada nem criar rolagem. */
type Place = { left: number; width: number; top?: number; bottom?: number; max: number };

/** Lista suspensa: o escolhido com a descrição; ao abrir, as opções (com busca, se houver). */
export function SelectBox<T extends string>({ label, value, options, onChange, search, count, loadingText, error }: Props<T>) {
  const [place, setPlace] = useState<Place | null>(null);
  const [query, setQuery] = useState('');
  const trigger = useRef<HTMLButtonElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const labelId = useId();
  const open = place !== null;
  const current = options?.find((o) => o.id === value);

  const close = () => {
    setPlace(null);
    setQuery('');
    trigger.current?.focus();
  };

  const toggle = () => {
    if (open) return close();
    const r = trigger.current!.getBoundingClientRect();
    const above = r.top - 16;
    const below = window.innerHeight - r.bottom - 16;
    const up = above > below;
    setPlace({ left: r.left, width: r.width, max: Math.min(300, up ? above : below), ...(up ? { bottom: window.innerHeight - r.top + 6 } : { top: r.bottom + 6 }) });
  };

  useEffect(() => {
    if (!open) return;
    const el = popup.current;
    const chosen = el?.querySelector<HTMLElement>('[aria-selected="true"]');
    chosen?.scrollIntoView({ block: 'nearest' });
    (el?.querySelector<HTMLElement>('input') ?? chosen ?? el?.querySelector<HTMLElement>('[role="option"]'))?.focus();
    // Esc fecha só a lista; a janela atrás continua aberta.
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      close();
    };
    const onResize = () => setPlace(null);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('resize', onResize);
    };
  }, [open]);

  /** Setas andam pelas opções. */
  const onArrows = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const items = [...(popup.current?.querySelectorAll<HTMLElement>('[role="option"]') ?? [])];
    const at = items.indexOf(document.activeElement as HTMLElement);
    items[Math.max(0, Math.min(items.length - 1, at + (e.key === 'ArrowDown' ? 1 : -1)))]?.focus();
  };

  const needle = query.trim().toLowerCase();
  const shown = (options ?? []).filter((o) => !needle || `${o.name} ${o.desc} ${o.id}`.toLowerCase().includes(needle));

  return (
    <div className={styles.wrap}>
      <div className={styles.head}>
        <span id={labelId} className={styles.label}>{label}</span>
        {count && <span role="status" className={styles.count}>{count}</span>}
      </div>
      {error ? (
        <p className={styles.error} role="alert">{error}</p>
      ) : (
        <button
          ref={trigger}
          type="button"
          className={`${styles.trigger} ${open ? styles.open : ''}`}
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-labelledby={labelId}
          disabled={!options}
          onClick={toggle}
        >
          <span className={styles.text}>
            <span className={styles.name}>{!options ? loadingText : (current?.name ?? (value || 'Escolha uma opção'))}</span>
            {current && <span className={styles.desc}>{current.desc}</span>}
          </span>
          <Icon name="chevron" size={16} strokeWidth={2.4} />
        </button>
      )}
      {place &&
        createPortal(
          <>
            <div className={styles.backdrop} onMouseDown={close} />
            <div ref={popup} className={styles.popup} style={{ left: place.left, width: place.width, top: place.top, bottom: place.bottom, maxHeight: place.max }} onKeyDown={onArrows}>
              {search && (
                <div className={styles.search}>
                  <Icon name="search" size={16} />
                  <input
                    type="text"
                    className="selectable"
                    aria-label={search}
                    placeholder={search}
                    autoComplete="off"
                    spellCheck={false}
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                </div>
              )}
              <div role="listbox" aria-label={label} className={styles.list}>
                {shown.map((o) => (
                  <button
                    key={o.id || 'padrao'}
                    type="button"
                    role="option"
                    aria-selected={o.id === value}
                    className={styles.option}
                    title={o.id || undefined}
                    onClick={() => {
                      onChange(o.id);
                      close();
                    }}
                  >
                    <span className={styles.text}>
                      <span className={styles.optName}>{o.name}</span>
                      <span className={styles.desc}>{o.desc}</span>
                    </span>
                    {o.id === value && <Icon name="check" size={16} strokeWidth={2.8} />}
                  </button>
                ))}
                {shown.length === 0 && <div className={styles.empty}>Nada para “{query.trim()}”.</div>}
              </div>
            </div>
          </>,
          document.body,
        )}
    </div>
  );
}
