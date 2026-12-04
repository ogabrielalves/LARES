import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '@/components/atoms/Icon';
import { copyText } from '@/utils/clipboard';
import { detectLang, LANG_KEYS, LANGS, langFromFence, tokenize, type LangKey } from '@/utils/codeLang';
import styles from './CodeCard.module.css';

/** Acima disto o bloco abre recolhido, mostrando as primeiras SHOWN linhas. */
const FOLD = 11;
const SHOWN = 9;

type CodeCardProps = {
  code: string;
  /** O que veio depois do ``` (pode ser vazio ou uma linguagem que o LARES não conhece). */
  lang?: string;
};

/**
 * Código que o agente escreveu no chat (design "Chat com código V2"): bloco escuro fora das bolhas,
 * com a cor e a etiqueta da linguagem, realce de sintaxe, números de linha, troca de linguagem e Copiar.
 */
export const CodeCard = memo(function CodeCard({ code, lang = '' }: CodeCardProps) {
  const named = langFromFence(lang);
  const detected = useMemo(() => (named ? null : detectLang(code)), [named, code]);
  const [over, setOver] = useState<LangKey | null>(null);
  const key: LangKey = over ?? named ?? detected ?? 'bash';
  const L = LANGS[key];
  const auto = !named && !over;

  const all = useMemo(() => code.replace(/\n$/, '').split('\n'), [code]);
  const fold = all.length > FOLD;
  const [open, setOpen] = useState(false);
  const visible = fold && !open ? all.slice(0, SHOWN) : all;
  const lines = useMemo(() => visible.map((ln) => tokenize(ln, key)), [visible, key]);

  const [copied, setCopied] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const copy = async () => {
    if (!(await copyText(code))) return;
    setCopied(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className={styles.card} style={{ borderTopColor: L.color }}>
      <div className={styles.bar}>
        <span className={styles.tag} style={{ background: L.color }} aria-hidden="true">
          {L.tag}
        </span>
        <span className={styles.label}>{L.label}</span>
        {auto && (
          <span className={styles.auto} title="A linguagem foi reconhecida pelo conteúdo">
            <Icon name="sparkles" size={11} fill="currentColor" stroke="none" />
            Detectada
          </span>
        )}
        <span className={styles.grow} />
        <label className={styles.pick}>
          <select aria-label="Trocar linguagem" value={key} onChange={(e) => setOver(e.target.value as LangKey)}>
            {LANG_KEYS.map((k) => (
              <option key={k} value={k}>
                {LANGS[k].label}
              </option>
            ))}
          </select>
          <Icon name="chevronDown" size={11} strokeWidth={3} />
        </label>
        <button type="button" className={`${styles.copy} ${copied ? styles.copied : ''}`} aria-label={copied ? 'Código copiado' : 'Copiar código'} onClick={() => void copy()}>
          <span key={String(copied)} className={copied ? styles.pop : styles.ico}>
            <Icon name={copied ? 'check' : 'copy'} size={14} strokeWidth={copied ? 2.6 : 2} />
          </span>
          {copied ? 'Copiado' : 'Copiar'}
        </button>
      </div>
      <div className={`${styles.body} selectable`}>
        {lines.map((toks, i) => (
          <div key={i} className={styles.line} style={key === 'git' && /^\+/.test(visible[i]) ? { background: 'rgba(46,160,67,0.16)' } : undefined}>
            <span className={styles.num} aria-hidden="true">
              {i + 1}
            </span>
            <span className={styles.src}>
              {toks.map((tk, j) => (
                <span key={j} style={{ color: tk.color, fontStyle: tk.italic ? 'italic' : undefined }}>
                  {tk.t}
                </span>
              ))}
            </span>
          </div>
        ))}
      </div>
      {fold && (
        <button type="button" className={styles.more} aria-expanded={open} onClick={() => setOpen(!open)}>
          <Icon name="chevronDown" size={13} strokeWidth={2.4} style={{ transform: open ? 'rotate(180deg)' : undefined }} />
          {open ? 'Mostrar menos' : `Mostrar mais ${all.length - SHOWN} linhas`}
        </button>
      )}
    </div>
  );
});
