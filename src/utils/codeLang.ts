// Linguagens dos blocos de código do chat: nome, etiqueta e cor, reconhecimento pelo conteúdo e realce de sintaxe.

export type LangKey =
  | 'java' | 'kotlin' | 'csharp' | 'cpp' | 'js' | 'ts' | 'python' | 'go' | 'rust' | 'php' | 'ruby' | 'sql' | 'bash'
  | 'powershell' | 'git' | 'docker' | 'json' | 'yaml' | 'html' | 'css' | 'xml' | 'md' | 'txt';

export const LANGS: Record<LangKey, { label: string; tag: string; color: string }> = {
  java: { label: 'Java', tag: 'J', color: '#E76F00' },
  kotlin: { label: 'Kotlin', tag: 'Kt', color: '#8F5BE8' },
  csharp: { label: 'C#', tag: 'C#', color: '#8E4FD0' },
  cpp: { label: 'C++', tag: 'C++', color: '#00599C' },
  js: { label: 'JavaScript', tag: 'JS', color: '#C99A00' },
  ts: { label: 'TypeScript', tag: 'TS', color: '#3178C6' },
  python: { label: 'Python', tag: 'Py', color: '#3776AB' },
  go: { label: 'Go', tag: 'Go', color: '#00A7C7' },
  rust: { label: 'Rust', tag: 'Rs', color: '#B7410E' },
  php: { label: 'PHP', tag: 'php', color: '#777BB4' },
  ruby: { label: 'Ruby', tag: 'Rb', color: '#CC342D' },
  sql: { label: 'SQL', tag: 'DB', color: '#2F7FD8' },
  bash: { label: 'Bash', tag: '$', color: '#3FA34D' },
  powershell: { label: 'PowerShell', tag: 'PS', color: '#2D6DB5' },
  git: { label: 'Git', tag: 'git', color: '#E5492F' },
  docker: { label: 'Dockerfile', tag: 'Dk', color: '#2496ED' },
  json: { label: 'JSON', tag: '{}', color: '#7D8590' },
  yaml: { label: 'YAML', tag: 'yml', color: '#C2415B' },
  html: { label: 'HTML', tag: '<>', color: '#E34F26' },
  css: { label: 'CSS', tag: 'css', color: '#1572B6' },
  xml: { label: 'XML', tag: 'xml', color: '#0E7490' },
  md: { label: 'Markdown', tag: 'md', color: '#6E7681' },
  txt: { label: 'Texto', tag: 'txt', color: '#57606A' },
};

export const LANG_KEYS = Object.keys(LANGS) as LangKey[];

/** Nomes que aparecem depois do ``` e a linguagem de cada um. */
const ALIASES: Record<string, LangKey> = {
  java: 'java', kotlin: 'kotlin', kt: 'kotlin', kts: 'kotlin', csharp: 'csharp', cs: 'csharp', 'c#': 'csharp', dotnet: 'csharp',
  cpp: 'cpp', 'c++': 'cpp', cc: 'cpp', cxx: 'cpp', hpp: 'cpp', c: 'cpp', h: 'cpp',
  js: 'js', javascript: 'js', jsx: 'js', mjs: 'js', cjs: 'js', node: 'js', ts: 'ts', typescript: 'ts', tsx: 'ts',
  python: 'python', py: 'python', python3: 'python', go: 'go', golang: 'go', rust: 'rust', rs: 'rust', php: 'php', ruby: 'ruby', rb: 'ruby',
  sql: 'sql', postgres: 'sql', postgresql: 'sql', mysql: 'sql', sqlite: 'sql', plsql: 'sql', tsql: 'sql',
  bash: 'bash', sh: 'bash', shell: 'bash', zsh: 'bash', console: 'bash', terminal: 'bash', shellscript: 'bash',
  powershell: 'powershell', ps: 'powershell', ps1: 'powershell', pwsh: 'powershell', git: 'git',
  docker: 'docker', dockerfile: 'docker', json: 'json', jsonc: 'json', json5: 'json', yaml: 'yaml', yml: 'yaml',
  html: 'html', htm: 'html', vue: 'html', svelte: 'html', css: 'css', scss: 'css', sass: 'css', less: 'css',
  xml: 'xml', svg: 'xml', xaml: 'xml', csproj: 'xml', md: 'md', markdown: 'md', mdx: 'md',
  txt: 'txt', text: 'txt', plain: 'txt', plaintext: 'txt', output: 'txt', log: 'txt',
};

/** A linguagem que o agente escreveu depois do ```, se o LARES conhece. */
export const langFromFence = (name: string): LangKey | null => ALIASES[name.trim().toLowerCase()] ?? null;

/** Reconhece a linguagem pelo conteúdo (quando o bloco veio sem nome). */
export function detectLang(code: string): LangKey {
  const sc = Object.fromEntries(LANG_KEYS.map((k) => [k, 0])) as Record<LangKey, number>;
  // Texto puro só ganha quando nada mais pontua.
  const add = (re: RegExp, k: LangKey, n: number) => {
    if (re.test(code)) sc[k] += n;
  };
  add(/^\s*git\s+\w+/m, 'git', 6);
  add(/^\s*(select|insert\s+into|update\s+\w+\s+set|delete\s+from|create\s+table|with)\b/im, 'sql', 4);
  add(/\bfrom\b[\s\S]*\b(where|join|order\s+by|group\s+by)\b/i, 'sql', 3);
  add(/^\s*(#!\/bin\/|\$ |sudo |cd |ls |npm |npx |cargo |export |echo |\.\/)/m, 'bash', 4);
  add(/\b(async\s+Task|await\s|namespace\s|using\s+System|\{\s*get;|\bvar\s+\w+\s*=|\?\?)/, 'csharp', 4);
  add(/\b(public|private)\s+(async\s+)?(Task|string|decimal|bool)\b/, 'csharp', 2);
  add(/(@Service|@Override|@Autowired|@Transactional|import\s+java|System\.out|public\s+class|BigDecimal)/, 'java', 4);
  add(/\bfun\s+\w+|\bval\s+\w+\s*[:=]|println\(/, 'kotlin', 4);
  add(/#include\s*[<"]|std::|cout\s*<</, 'cpp', 6);
  add(/\b(const|let)\s+\w+\s*=|=>|function\s*\w*\(|console\.log|require\(/, 'js', 3);
  add(/\binterface\s+\w+|:\s*(string|number|boolean)\b|Promise<|\bas\s+const\b/, 'ts', 5);
  add(/^\s*(def\s+\w+\(.*\)\s*:|import\s+\w+$|from\s+\w+\s+import|class\s+\w+.*:\s*$)/m, 'python', 5);
  add(/\bprint\(|\braise\s+\w+|\bself\b/, 'python', 2);
  add(/^package\s+\w+|\bfunc\s+(\(\w+\s+\*?\w+\)\s*)?\w*\(|:=/m, 'go', 5);
  add(/\bfn\s+\w+\(|\blet\s+mut\b|println!|\bimpl\s/, 'rust', 6);
  add(/<\?php|\$\w+\s*=\s*[^;\n]*;|\w+->\w+\(/, 'php', 5);
  add(/^\s*(def\s+\w+|end$|puts\s|require\s+')/m, 'ruby', 3);
  add(/\b(Get|Set|New|Remove)-\w+|Write-Host/, 'powershell', 6);
  add(/^\s*(FROM|RUN|CMD|COPY|WORKDIR|EXPOSE|ENTRYPOINT)\s/m, 'docker', 7);
  add(/^\s*[[{]\s*\n?\s*"[\w-]+"\s*:/, 'json', 7);
  // Tags em minúsculas: <A> em TypeScript (genérico) não é HTML.
  add(/<\/?(div|html|body|span|a|p|head|ul|li|script|button|input|img|form|section)[\s>/]|<!doctype/, 'html', 6);
  add(/<!DOCTYPE/i, 'html', 6);
  add(/<\?xml|<\/\w+>/, 'xml', 3);
  add(/[.#]?[\w-]+\s*\{[^}]*:[^}]*;/, 'css', 5);
  add(/@media|@import|@font-face/, 'css', 3);
  if ((code.match(/^\s*(?:-\s+)?[\w./-]+:(\s|$)/gm) ?? []).length >= 3 && !/[{;]/.test(code)) sc.yaml += 6;
  add(/^#{1,6}\s\w|\*\*\w[^*]*\*\*/m, 'md', 3);
  // Nada parecido com código: texto puro.
  return LANG_KEYS.reduce((a, k) => (sc[k] > sc[a] ? k : a), 'txt' as LangKey);
}

type Kind = 'kw' | 'str' | 'cmt' | 'num' | 'type' | 'fn' | 'ann' | 'vr' | 'flag' | 'def' | 'op' | 'plus';

/** Cores do realce (tema escuro do bloco de código, igual nos dois temas do app). */
const COLORS: Record<Kind, string> = {
  kw: '#FF7B72', str: '#A5D6FF', cmt: '#8B949E', num: '#79C0FF', type: '#FFA657', fn: '#D2A8FF',
  ann: '#E3B341', vr: '#79C0FF', flag: '#7EE787', def: '#E6EDF3', op: '#FF7B72', plus: '#7EE787',
};

/**
 * Uma regra de realce. `first`: só no começo da linha (depois de espaços);
 * `after`: o texto antes do trecho precisa combinar (no lugar de lookbehind).
 */
type Rule = { re: RegExp; c: Kind; first?: boolean; after?: RegExp };
const R = (re: RegExp, c: Kind, o?: { first?: boolean; after?: RegExp }): Rule => ({ re: new RegExp(re.source, re.flags.replace('y', '') + 'y'), c, ...o });
const SPACE_BEFORE = /(^|\s)$/;

const cl = (kw: string, extra: Rule[] = []): Rule[] => [
  R(/\/\/.*/, 'cmt'), R(/\/\*.*?\*\//, 'cmt'), ...extra,
  R(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`/, 'str'), R(/@\w+/, 'ann'), R(/\b\d[\d_]*(?:\.\d+)?\w*\b/, 'num'),
  R(new RegExp('\\b(?:' + kw + ')\\b'), 'kw'), R(/\b[A-Za-z_$][\w$]*(?=\()/, 'fn'), R(/\b[A-Z]\w*\b/, 'type'), R(/=>|->|::|[=<>!+\-*/&|?:%^~]+/, 'op'),
];
const JSKW = 'const|let|var|function|return|if|else|for|while|new|class|extends|import|from|export|default|async|await|throw|try|catch|this|null|undefined|true|false|typeof|of|in';

const RULES: Record<LangKey, Rule[]> = {
  java: [R(/\/\/.*/, 'cmt'), R(/"(?:[^"\\]|\\.)*"/, 'str'), R(/@\w+/, 'ann'), R(/\b\d+(?:\.\d+)?[LlFfDd]?\b/, 'num'), R(/\b(?:public|private|protected|static|final|class|interface|return|new|if|else|for|while|throw|throws|try|catch|import|package|void|this|extends|implements|null|true|false|var|int|long|boolean)\b/, 'kw'), R(/\b[a-z_]\w*(?=\()/, 'fn'), R(/\b[A-Z]\w*\b/, 'type'), R(/->|[=<>!+\-*/&|?:]+/, 'op')],
  csharp: [R(/\/\/.*/, 'cmt'), R(/\$?"(?:[^"\\]|\\.)*"/, 'str'), R(/\b\d+(?:\.\d+)?[mMfFdDlL]?\b/, 'num'), R(/\b(?:public|private|protected|internal|static|async|await|class|namespace|using|return|new|if|else|for|foreach|while|throw|try|catch|void|this|null|true|false|var|int|long|bool|string|decimal|readonly|override|get|set)\b/, 'kw'), R(/\b[A-Za-z_]\w*(?=[<(])/, 'fn'), R(/\b[A-Z]\w*\b/, 'type'), R(/=>|\?\?|[=<>!+\-*/&|?:]+/, 'op')],
  bash: [R(/#.*/, 'cmt'), R(/"(?:[^"\\]|\\.)*"|'[^']*'/, 'str'), R(/\$\{?\w+\}?/, 'vr'), R(/--?[A-Za-z][\w-]*(?:=\S*)?/, 'flag', { after: SPACE_BEFORE }), R(/\b(?:cd|export|echo|sudo|if|then|fi|for|do|done|source|exit)\b/, 'kw'), R(/[\w./~-]+/, 'fn', { first: true }), R(/\b\d+\b/, 'num')],
  sql: [R(/--.*/, 'cmt'), R(/'(?:[^']|'')*'/, 'str'), R(/\b\d+(?:\.\d+)?\b/, 'num'), R(/\b(?:select|from|where|join|inner|left|right|on|order|by|group|having|limit|insert|into|values|update|set|delete|create|table|and|or|not|null|as|desc|asc|distinct|in|is|like|between|case|when|then|else|end)\b/i, 'kw'), R(/\b\w+(?=\()/, 'fn'), R(/[=<>!+\-*/]+/, 'op')],
  git: [R(/#.*/, 'cmt'), R(/"(?:[^"\\]|\\.)*"|'[^']*'/, 'str'), R(/--?[A-Za-z][\w-]*/, 'flag', { after: SPACE_BEFORE }), R(/git\b/, 'kw', { first: true }), R(/[a-z-]+/, 'fn', { after: /^\s*git\s$/ }), R(/\b(?:fix|feat|chore|main|master|origin|HEAD)[\w/.-]*/, 'type'), R(/\b[\w./-]+\.\w+\b/, 'num'), R(/[+]\s.*/, 'plus', { first: true })],
  js: cl(JSKW),
  ts: cl(JSKW + '|interface|type|enum|implements|private|public|readonly|string|number|boolean|void'),
  kotlin: cl('fun|val|var|class|object|if|else|when|for|while|return|import|package|null|true|false|is|in|override|private|public|data|suspend'),
  go: cl('func|package|import|var|const|type|struct|interface|return|if|else|for|range|go|defer|nil|true|false|map|chan|switch|case|select|string|int|error'),
  rust: cl('fn|let|mut|pub|struct|enum|impl|trait|use|mod|return|if|else|for|while|loop|match|self|Self|true|false|async|await|const|static|ref|move|where', [R(/\w+!/, 'fn')]),
  cpp: cl('int|long|char|bool|void|float|double|class|struct|namespace|using|return|if|else|for|while|new|delete|const|static|auto|nullptr|true|false|template|typename|public|private|virtual', [R(/#\w+/, 'ann')]),
  php: [R(/\/\/.*|#.*/, 'cmt'), R(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/, 'str'), R(/\$\w+/, 'vr'), R(/\b\d+(?:\.\d+)?\b/, 'num'), R(/<\?php|\?>/, 'kw'), R(/\b(?:function|class|public|private|protected|static|return|if|else|foreach|as|echo|new|use|namespace|null|true|false|throw)\b/, 'kw'), R(/\b[A-Za-z_]\w*(?=\()/, 'fn'), R(/\b[A-Z]\w*\b/, 'type'), R(/=>|->|::|[=<>!+\-*/&|?:.]+/, 'op')],
  python: [R(/#.*/, 'cmt'), R(/[fFrRbB]?"(?:[^"\\]|\\.)*"|[fFrRbB]?'(?:[^'\\]|\\.)*'/, 'str'), R(/@\w+/, 'ann'), R(/\b\d+(?:\.\d+)?\b/, 'num'), R(/\b(?:def|class|return|if|elif|else|for|while|in|not|and|or|import|from|as|with|try|except|finally|raise|lambda|None|True|False|pass|yield|async|await|self)\b/, 'kw'), R(/\b[A-Za-z_]\w*(?=\()/, 'fn'), R(/\b[A-Z]\w*\b/, 'type'), R(/[=<>!+\-*/%&|:]+/, 'op')],
  ruby: [R(/#.*/, 'cmt'), R(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/, 'str'), R(/@\w+/, 'vr'), R(/:[A-Za-z_]\w*/, 'ann'), R(/\b\d+(?:\.\d+)?\b/, 'num'), R(/\b(?:def|end|class|module|if|elsif|else|unless|while|do|return|puts|require|nil|true|false|self|yield|begin|rescue|raise)\b/, 'kw'), R(/\b[a-z_]\w*[?!]?(?=\()/, 'fn'), R(/\b[A-Z]\w*\b/, 'type'), R(/=>|[=<>!+\-*/&|]+/, 'op')],
  powershell: [R(/#.*/, 'cmt'), R(/"[^"]*"|'[^']*'/, 'str'), R(/\$\w+/, 'vr'), R(/\b[A-Z][a-z]+-[A-Za-z]+\b/, 'fn'), R(/-[A-Za-z]+/, 'flag', { after: /\s$/ }), R(/\b(?:if|else|foreach|function|return|param|in|try|catch)\b/i, 'kw'), R(/\b\d+\b/, 'num')],
  docker: [R(/#.*/, 'cmt'), R(/(?:FROM|RUN|CMD|COPY|ADD|WORKDIR|EXPOSE|ENTRYPOINT|ENV|ARG|USER|VOLUME|LABEL)\b/, 'kw', { first: true }), R(/"(?:[^"\\]|\\.)*"|'[^']*'/, 'str'), R(/\$\{?\w+\}?/, 'vr'), R(/--?[\w-]+(?:=\S*)?/, 'flag', { after: /\s$/ }), R(/\bAS\b/, 'kw'), R(/\b\d+\b/, 'num')],
  json: [R(/"(?:[^"\\]|\\.)*"(?=\s*:)/, 'type'), R(/"(?:[^"\\]|\\.)*"/, 'str'), R(/-?\b\d+(?:\.\d+)?(?:[eE][+-]?\d+)?\b/, 'num'), R(/\b(?:true|false|null)\b/, 'kw')],
  yaml: [R(/#.*/, 'cmt'), R(/(?:-\s+)?[\w./-]+(?=:)/, 'fn', { first: true }), R(/"(?:[^"\\]|\\.)*"|'[^']*'/, 'str'), R(/[&*]\w+/, 'vr'), R(/\b(?:true|false|null|yes|no)\b/, 'kw'), R(/\b\d+(?:\.\d+)?\b/, 'num')],
  html: [R(/<!--.*?-->/, 'cmt'), R(/<\/?[A-Za-z][\w:-]*/, 'kw'), R(/\/?>/, 'kw'), R(/[\w:-]+(?==)/, 'type'), R(/"[^"]*"|'[^']*'/, 'str'), R(/&\w+;/, 'num')],
  xml: [R(/<!--.*?-->/, 'cmt'), R(/<\?[\w-]+|\?>/, 'ann'), R(/<\/?[A-Za-z][\w:.-]*/, 'kw'), R(/\/?>/, 'kw'), R(/[\w:-]+(?==)/, 'type'), R(/"[^"]*"|'[^']*'/, 'str')],
  css: [R(/\/\*.*?\*\//, 'cmt'), R(/@[\w-]+/, 'kw'), R(/"[^"]*"|'[^']*'/, 'str'), R(/#[0-9a-fA-F]{3,8}\b/, 'num'), R(/-?\b\d+(?:\.\d+)?(?:px|rem|em|%|vh|vw|ms|s|deg)?\b/, 'num'), R(/[\w-]+(?=\s*:)/, 'fn'), R(/[.#][A-Za-z_][\w-]*/, 'type'), R(/!important/, 'kw')],
  txt: [],
  md: [R(/#{1,6}\s.*/, 'kw', { first: true }), R(/\*\*[^*]+\*\*/, 'type'), R(/`[^`]+`/, 'str'), R(/\[[^\]]*\]\([^)]*\)/, 'fn'), R(/(?:[-*]|\d+\.)\s/, 'op', { first: true })],
};

export type Token = { t: string; color: string; italic: boolean };

/** Quebra uma linha em trechos coloridos. */
export function tokenize(line: string, lang: LangKey): Token[] {
  const rules = RULES[lang];
  const out: { t: string; c: Kind }[] = [];
  let i = 0;
  while (i < line.length) {
    let hit: { t: string; c: Kind } | null = null;
    for (const r of rules) {
      if (r.first && !/^\s*$/.test(line.slice(0, i))) continue;
      if (r.after && !r.after.test(line.slice(0, i))) continue;
      r.re.lastIndex = i;
      const m = r.re.exec(line);
      if (m && m[0].length) {
        hit = { t: m[0], c: r.c };
        break;
      }
    }
    const kind: Kind = hit ? hit.c : 'def';
    const text = hit ? hit.t : line[i];
    const last = out[out.length - 1];
    if (last && last.c === kind && kind === 'def') last.t += text;
    else out.push({ t: text, c: kind });
    i += text.length;
  }
  return out.map((x) => ({ t: x.t, color: COLORS[x.c], italic: x.c === 'cmt' }));
}
