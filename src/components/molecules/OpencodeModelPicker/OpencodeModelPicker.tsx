import { useEffect, useRef, useState } from 'react';
import { Icon } from '@/components/atoms/Icon';
import { errorMessage } from '@/services/agents';
import { OPENCODE_DEFAULT, opencodeModels } from '@/services/opencode';
import type { OpencodeModel } from '@/types/agent';
import styles from './OpencodeModelPicker.module.css';

type Option = { id: string; name: string; desc: string };

const toOptions = (models: OpencodeModel[]): Option[] => [
  { id: OPENCODE_DEFAULT, name: 'Padrão do OpenCode', desc: 'O modelo configurado lá' },
  ...models.map((m) => ({ id: m.id, name: m.name, desc: m.free ? `${m.provider} · grátis` : m.provider })),
];

type Props = {
  value: string;
  onChange: (id: string) => void;
  /** Rótulo do campo (fica na mesma linha do contador). */
  label?: string;
};

/** Modelos do OpenCode: busca, cartões numa faixa que desliza e o contador do que a busca achou. */
export function OpencodeModelPicker({ value, onChange, label = 'Modelo' }: Props) {
  const [options, setOptions] = useState<Option[] | null>(null);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const track = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let alive = true;
    opencodeModels()
      .then((m) => alive && setOptions(toOptions(m)))
      .catch((e) => alive && setError(errorMessage(e)));
    return () => {
      alive = false;
    };
  }, []);

  // Abre já mostrando o modelo escolhido.
  useEffect(() => {
    track.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [options]);

  const needle = query.trim().toLowerCase();
  const shown = (options ?? []).filter((o) => !needle || `${o.name} ${o.desc} ${o.id}`.toLowerCase().includes(needle));
  const scroll = (dir: number) => track.current?.scrollBy({ left: dir * 250, behavior: 'smooth' });

  return (
    <div className={styles.wrap}>
      <div className={styles.head}>
        <span className={styles.label}>{label}</span>
        {options && (
          <span role="status" className={styles.count}>
            {shown.length} de {options.length} modelos
          </span>
        )}
      </div>

      <div className={styles.search}>
        <Icon name="search" size={16} />
        <label htmlFor="oc-busca" className={styles.srOnly}>Buscar modelo</label>
        <input
          id="oc-busca"
          type="text"
          className={`${styles.input} selectable`}
          value={query}
          placeholder="Buscar modelo do OpenCode…"
          autoComplete="off"
          spellCheck={false}
          onChange={(e) => setQuery(e.target.value)}
        />
        {query && (
          <button type="button" className={styles.clear} aria-label="Limpar busca" onClick={() => setQuery('')}>
            <Icon name="close" size={12} strokeWidth={2.6} />
          </button>
        )}
      </div>

      {error ? (
        <p className={styles.error} role="alert">Não deu para listar os modelos do OpenCode: {error}</p>
      ) : !options ? (
        <div className={styles.empty}>
          <span className={styles.emptyText}>Buscando modelos do OpenCode…</span>
        </div>
      ) : shown.length === 0 ? (
        <div className={styles.empty}>
          <span className={styles.emptyTitle}>Nenhum modelo encontrado</span>
          <span className={styles.emptyText}>Nada para “{query.trim()}”.</span>
          <button type="button" className={styles.emptyBtn} onClick={() => setQuery('')}>Limpar busca</button>
        </div>
      ) : (
        <>
          <div ref={track} role="radiogroup" aria-label={label} className={styles.track}>
            {shown.map((o) => (
              <button
                key={o.id || 'padrao'}
                type="button"
                role="radio"
                aria-checked={o.id === value}
                className={`${styles.card} ${o.id === value ? styles.on : ''}`}
                title={o.id || undefined}
                onClick={() => onChange(o.id)}
              >
                <span className={styles.name}>{o.name}</span>
                <span className={styles.desc}>{o.desc}</span>
              </button>
            ))}
          </div>
          <div className={styles.nav}>
            <button type="button" className={styles.navBtn} aria-label="Ver anteriores" onClick={() => scroll(-1)}>
              <Icon name="back" size={16} strokeWidth={2.2} />
            </button>
            <button type="button" className={styles.navBtn} aria-label="Ver próximos" onClick={() => scroll(1)}>
              <Icon name="chevron" size={16} strokeWidth={2.2} />
            </button>
            <span className={styles.hint}>Deslize para ver mais</span>
          </div>
        </>
      )}
    </div>
  );
}
