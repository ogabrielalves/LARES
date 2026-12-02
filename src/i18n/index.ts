// Idiomas do app: português (origem), inglês, espanhol e russo.
import { create } from 'zustand';
import { pt, type Key } from './pt';
import { en } from './en';
import { es } from './es';
import { ru } from './ru';

export type Lang = 'pt' | 'en' | 'es' | 'ru';
export type { Key };

/** Nome de cada idioma escrito na própria língua (como aparece no seletor). */
export const LANGS: { id: Lang; label: string }[] = [
  { id: 'pt', label: 'Português' },
  { id: 'en', label: 'English' },
  { id: 'es', label: 'Español' },
  { id: 'ru', label: 'Русский' },
];

const DICTS: Record<Lang, Record<Key, string>> = { pt, en, es, ru };
const STORAGE_KEY = 'lares-lang';

const isLang = (v: string | null | undefined): v is Lang => v === 'pt' || v === 'en' || v === 'es' || v === 'ru';

/** Idioma salvo; na primeira vez, o do sistema (se for um dos quatro) ou português. */
const initialLang = (): Lang => {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (isLang(saved)) return saved;
    const sys = navigator.language.slice(0, 2).toLowerCase();
    if (isLang(sys)) return sys;
  } catch {
    /* sem storage: português */
  }
  return 'pt';
};

type Vars = Record<string, string | number>;

/** Texto de uma chave no idioma dado; `{nome}` é trocado pelo valor em `vars`. */
export function translate(lang: Lang, key: Key, vars?: Vars): string {
  const text = DICTS[lang][key] ?? pt[key];
  return vars ? text.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : text;
}

type LangState = { lang: Lang; setLang: (l: Lang) => void };

export const useLangStore = create<LangState>((set) => ({
  lang: initialLang(),
  setLang: (lang) => {
    try {
      localStorage.setItem(STORAGE_KEY, lang);
    } catch {
      /* vale só até fechar */
    }
    document.documentElement.lang = lang === 'pt' ? 'pt-BR' : lang;
    set({ lang });
  },
}));

document.documentElement.lang = useLangStore.getState().lang === 'pt' ? 'pt-BR' : useLangStore.getState().lang;

/** Para componentes: devolve `t(chave, vars)` e redesenha quando o idioma muda. */
export function useT() {
  const lang = useLangStore((s) => s.lang);
  return (key: Key, vars?: Vars) => translate(lang, key, vars);
}
