import { createPortal } from 'react-dom';
import { useEffect, useLayoutEffect, useRef, useState, type ClipboardEvent, type KeyboardEvent, type MouseEvent } from 'react';
import { Icon, type IconName } from '@/components/atoms/Icon';
import { AttachmentList } from '@/components/molecules/AttachmentList';
import { DictationBar } from '@/components/molecules/DictationBar';
import { useDictation } from '@/hooks/useDictation';
import { pickFiles, savePastedText } from '@/services/agents';
import { useUiStore } from '@/stores/uiStore';
import { clipboardImagePath } from '@/services/agents';
import { withQuote } from '@/utils/quote';
import { clipboardImage, imageExt, savePastedBlob } from '@/utils/pastedImage';
import { frameHeight, frameWidth, windowGap } from '@/utils/roundedWindow';
import styles from './ChatComposer.module.css';

type ChatComposerProps = {
  id: string;
  /** Agente da conversa: dono da citação e dos preenchimentos de fora. */
  agentId?: string;
  /** Nome do agente: vira o rótulo e o placeholder. */
  name: string;
  onSend: (text: string, files: string[]) => void | Promise<void>;
  disabled?: boolean;
  /** O agente está trabalhando (ou esperando você): enviar pergunta como escolha entre /btw, fila ou interromper. */
  busy?: boolean;
  /** Dá para fazer pergunta paralela (/btw) com este agente. */
  canBtw?: boolean;
  onBtw?: (text: string) => void;
  /** Interrompe a tarefa e envia a mensagem. */
  onInterruptSend?: (text: string, files: string[]) => void | Promise<void>;
  /** Pausa a tarefa (comando /pausar). */
  onPause?: () => void;
  /** Resposta por voz ligada. */
  voice: boolean;
  onToggleVoice: () => void;
  /** O agente está falando agora: mostra "Parar de falar". */
  speaking?: boolean;
  onStopSpeaking?: () => void;
  /** Voz ligada mas sem a chave do Fish Audio: mostra o aviso com o atalho. */
  missingVoiceKey?: boolean;
  onOpenSettings?: () => void;
};

const MAX_HEIGHT = 180;
/** Textos colados maiores que isso (em caracteres ou linhas) viram um arquivo .txt anexado. */
const PASTE_LIMIT = 2000;
const PASTE_LINES = 20;

type Command = { id: 'btw' | 'pausar'; name: string; desc: string; icon: IconName; badge?: string };

/** Caixa de mensagem do chat: anexar, texto, voz, microfone e enviar (estilo mensageiro). */
export function ChatComposer({
  id,
  agentId,
  name,
  onSend,
  disabled = false,
  busy = false,
  canBtw = false,
  onBtw,
  onInterruptSend,
  onPause,
  voice,
  onToggleVoice,
  speaking = false,
  onStopSpeaking,
  missingVoiceKey = false,
  onOpenSettings,
}: ChatComposerProps) {
  const [text, setText] = useState('');
  const [files, setFiles] = useState<string[]>([]);
  /** Modo /btw ligado (o chip aparece na caixa). */
  const [btw, setBtw] = useState(false);
  /** Escolha de como enviar, aberta quando o agente está ocupado. */
  const [ask, setAsk] = useState(false);
  const [pick, setPick] = useState(0);
  const [ctx, setCtx] = useState<{ x: number; y: number } | null>(null);
  const ref = useRef<HTMLTextAreaElement>(null);
  const textRef = useRef(text);
  textRef.current = text;
  const filesRef = useRef(files);
  filesRef.current = files;
  const btwOn = btw && canBtw && busy;

  // Pedido de fora para preencher a caixa (ex.: "Usar no chat" de uma habilidade).
  const fill = useUiStore((s) => (s.composerFill?.id === (agentId ?? id) ? s.composerFill : null));
  useLayoutEffect(() => {
    if (!fill) return;
    // Citação: entra depois do que já estava escrito, numa linha nova.
    const next = fill.append && text.trim() ? `${text.replace(/\s+$/, '')}\n\n${fill.text}` : fill.text;
    setText(next);
    const el = ref.current;
    if (el) {
      el.focus();
      requestAnimationFrame(() => el.setSelectionRange(next.length, next.length));
    }
    useUiStore.setState({ composerFill: null }); // usado: não volta ao trocar de tela
  }, [fill]);

  // Citação ("Responder citação" no botão direito): cartão acima da caixa, vai junto com a próxima mensagem.
  const quote = useUiStore((s) => (agentId ? s.quotes[agentId] : undefined));
  const setQuote = useUiStore((s) => s.setQuote);
  const quoteRef = useRef(quote);
  quoteRef.current = quote;
  useEffect(() => {
    if (quote) ref.current?.focus();
  }, [quote]);

  // O campo cresce com o texto até um limite.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, MAX_HEIGHT)}px`;
  }, [text]);

  // O agente terminou: some a escolha e o modo /btw (volta a conversa normal).
  useEffect(() => {
    if (!busy) {
      setAsk(false);
      setBtw(false);
    }
  }, [busy]);

  // Esc fecha a escolha de envio; clicar fora fecha o menu do botão direito.
  useEffect(() => {
    if (!ask && !ctx) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setAsk(false);
      setCtx(null);
    };
    const close = (e?: Event) => {
      if (e?.target instanceof Element && e.target.closest('[aria-label="Editar texto"]')) return; // clique no próprio menu
      setCtx(null);
    };
    document.addEventListener('keydown', onKey);
    if (ctx) {
      document.addEventListener('mousedown', close);
      window.addEventListener('blur', close);
    }
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', close);
      window.removeEventListener('blur', close);
    };
  }, [ask, ctx]);

  const clear = () => {
    setText('');
    setFiles([]);
    setAsk(false);
    ref.current?.focus();
  };

  /** Envia de verdade (sem perguntar nada). */
  const deliver = (how: 'normal' | 'btw' | 'interrupt') => {
    const typed = textRef.current.trim();
    const attached = filesRef.current;
    if (!typed && attached.length === 0) return;
    const message = how === 'btw' ? typed : withQuote(quoteRef.current, typed);
    if (how === 'btw') {
      if (!message) return;
      onBtw?.(message);
      setText('');
      setBtw(false);
      setAsk(false);
      ref.current?.focus();
      return;
    }
    clear();
    if (agentId) setQuote(agentId, null);
    void (how === 'interrupt' && onInterruptSend ? onInterruptSend(message, attached) : onSend(message, attached));
  };

  /** Enter ou botão enviar: no modo /btw sai direto; com o agente ocupado pergunta como; senão envia. */
  const trySend = (value?: string) => {
    if (value !== undefined) {
      textRef.current = value;
    }
    const message = textRef.current.trim();
    if (!message && filesRef.current.length === 0) return;
    if (btwOn) return deliver('btw');
    if (busy) {
      setPick(0);
      setAsk(true);
      return;
    }
    deliver('normal');
  };

  const dictation = useDictation((t) => trySend(`${textRef.current.trim()} ${t}`.trim()));
  const recording = dictation.status === 'recording';
  const micBusy = dictation.status === 'installing' || dictation.status === 'transcribing';
  const canSend = !disabled && (text.trim().length > 0 || files.length > 0);

  const attach = async () => {
    const picked = await pickFiles();
    if (picked.length) setFiles((cur) => [...cur, ...picked.filter((p) => !cur.includes(p))]);
  };

  /** Quando o evento de colar já trouxe a imagem (evita anexar duas vezes). */
  const pasteImageAt = useRef(0);
  /** Linux: o WebKitGTK não dispara "colar" com só uma imagem na área de transferência; pergunta ao sistema. */
  const pasteSystemImage = async () => {
    try {
      const path = await clipboardImagePath();
      if (path && Date.now() - pasteImageAt.current > 600) setFiles((cur) => (cur.includes(path) ? cur : [...cur, path]));
    } catch {
      /* sem imagem */
    }
  };

  const addImage = (blob: Blob) =>
    void savePastedBlob(blob)
      .then((path) => setFiles((cur) => [...cur, path]))
      .catch(() => undefined);

  const insertText = (t: string) => {
    const el = ref.current;
    if (!el) return setText((cur) => cur + t);
    const [a, b] = [el.selectionStart, el.selectionEnd];
    setText(el.value.slice(0, a) + t + el.value.slice(b));
    requestAnimationFrame(() => el.setSelectionRange(a + t.length, a + t.length));
  };

  const pasteText = (pasted: string) => {
    if (pasted.length <= PASTE_LIMIT && pasted.split(/\r?\n/).length <= PASTE_LINES) return insertText(pasted);
    void savePastedText(pasted)
      .then((path) => setFiles((cur) => [...cur, path]))
      .catch(() => insertText(pasted)); // não deu para salvar: cola como texto mesmo
  };

  const onPaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    // Imagem copiada (print, "copiar imagem"…): vira anexo.
    const images = [...e.clipboardData.files].filter((f) => imageExt(f.type));
    if (images.length) {
      pasteImageAt.current = Date.now();
      e.preventDefault();
      images.forEach(addImage);
      return;
    }
    const pasted = e.clipboardData.getData('text');
    if (pasted.length <= PASTE_LIMIT && pasted.split(/\r?\n/).length <= PASTE_LINES) return;
    e.preventDefault();
    pasteText(pasted);
  };

  /** "Colar" do botão direito: imagem da área de transferência, se tiver; senão o texto. */
  const pasteFromMenu = async () => {
    setCtx(null);
    ref.current?.focus();
    const img = await clipboardImage();
    if (img) return addImage(img);
    const sys = await clipboardImagePath().catch(() => null);
    if (sys) return setFiles((cur) => (cur.includes(sys) ? cur : [...cur, sys]));
    try {
      const t = await navigator.clipboard.readText();
      if (t) pasteText(t);
    } catch {
      /* sem permissão: o Ctrl+V continua funcionando */
    }
  };

  const onContextMenu = (e: MouseEvent<HTMLTextAreaElement>) => {
    e.preventDefault();
    ref.current?.focus();
    setCtx({ x: Math.min(e.clientX - windowGap(), frameWidth() - 200), y: Math.min(e.clientY - windowGap(), frameHeight() - 150) });
  };

  const menuOn = busy && !btwOn && text.startsWith('/') && !text.includes(' ') && !ask;
  const q = text.toLowerCase();
  const commands = menuOn
    ? ([
        ...(canBtw ? [{ id: 'btw', name: '/btw', desc: 'Pergunta ou avisa algo sem interromper o que ele está fazendo.', icon: 'branch', badge: 'sem parar a tarefa' }] : []),
        { id: 'pausar', name: '/pausar', desc: 'Pausa a tarefa e espera você.', icon: 'pause' },
      ] as Command[]).filter((c) => c.name.startsWith(q === '' ? '/' : q))
    : [];
  const menuIndex = Math.min(pick, Math.max(0, commands.length - 1));

  const runCommand = (c: Command) => {
    setText('');
    setPick(0);
    if (c.id === 'btw') setBtw(true);
    else onPause?.();
    ref.current?.focus();
  };

  const onChange = (value: string) => {
    // "/btw " digitado vira o chip de btw.
    if (busy && canBtw && !btw && /^\/btw\s/i.test(value)) {
      setBtw(true);
      setText(value.replace(/^\/btw\s+/i, ''));
      return;
    }
    setText(value);
    setPick(0);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'v') void pasteSystemImage();
    if (commands.length > 0) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const n = commands.length;
        setPick((menuIndex + (e.key === 'ArrowDown' ? 1 : n - 1)) % n);
        return;
      }
      if ((e.key === 'Enter' || e.key === 'Tab') && !e.shiftKey && !e.nativeEvent.isComposing) {
        e.preventDefault();
        runCommand(commands[menuIndex]);
        return;
      }
    }
    if (e.key === 'Backspace' && btwOn && text === '') {
      setBtw(false);
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      if (canSend) trySend();
    }
  };

  const voiceHint = voice ? 'Respostas por voz ligadas' : 'Respostas por voz desligadas';
  const placeholder = btwOn ? `Pergunte algo a ${name}, sem parar a tarefa…` : busy ? `Mensagem para ${name}, ou / para comandos` : `Mensagem para ${name}`;
  const hint = btwOn
    ? `Vai aparecer ao lado da tarefa. ${name} responde e continua trabalhando.`
    : busy && canBtw
      ? `${name} está trabalhando. Digite / e escolha btw para falar sem interromper.`
      : '';

  return (
    <div className={styles.wrap}>
      <DictationBar
        status={dictation.status}
        seconds={dictation.seconds}
        progress={dictation.progress}
        error={dictation.error}
        onInstall={() => void dictation.install()}
        onCancel={dictation.cancel}
      />
      {voice && missingVoiceKey && (
        <div className={styles.keyNote} role="status">
          Falta a chave do Fish Audio para o agente falar.
          {onOpenSettings && (
            <button type="button" className={styles.keyLink} onClick={onOpenSettings}>
              Abrir configurações
            </button>
          )}
        </div>
      )}
      {speaking && onStopSpeaking && (
        <button type="button" className={styles.stop} onClick={onStopSpeaking}>
          <Icon name="close" size={13} />
          Parar de falar
        </button>
      )}

      <div className={styles.anchor}>
        {commands.length > 0 && (
          <div role="listbox" aria-label="Comandos" className={styles.popover}>
            <div className={styles.popHead}>Comandos</div>
            {commands.map((c, i) => (
              <button
                key={c.id}
                type="button"
                role="option"
                aria-selected={i === menuIndex}
                className={`${styles.cmd} ${i === menuIndex ? styles.cmdOn : ''}`}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => runCommand(c)}
              >
                <span className={`${styles.cmdIcon} ${c.id === 'btw' ? styles.cmdBtw : ''}`}>
                  <Icon name={c.icon} size={17} />
                </span>
                <span className={styles.cmdText}>
                  <span className={styles.cmdName}>
                    {c.name}
                    {c.badge && <span className={styles.badge}>{c.badge}</span>}
                  </span>
                  <span className={styles.cmdDesc}>{c.desc}</span>
                </span>
              </button>
            ))}
          </div>
        )}

        {ask && (
          <div role="dialog" aria-label="Enviar durante a tarefa" className={styles.popover}>
            <div className={styles.askTitle}>{name} está trabalhando</div>
            <div className={styles.askSub}>Como você quer enviar essa mensagem?</div>
            <div className={`${styles.askGrid} ${canBtw ? '' : styles.askTwo}`}>
              {canBtw && (
                <button type="button" className={`${styles.askBtn} ${styles.askBtw}`} disabled={!text.trim()} onClick={() => deliver('btw')} autoFocus>
                  <span className={styles.askName}>Enviar com /btw</span>
                  <span className={styles.askDesc}>{name} responde e a tarefa continua.</span>
                </button>
              )}
              <button type="button" className={styles.askBtn} onClick={() => deliver('normal')} autoFocus={!canBtw}>
                <span className={styles.askName}>Colocar na fila</span>
                <span className={styles.askDesc}>Responde quando terminar a tarefa.</span>
              </button>
              <button type="button" className={styles.askBtn} onClick={() => deliver('interrupt')}>
                <span className={styles.askName}>Interromper e enviar</span>
                <span className={styles.askDesc}>Para a tarefa agora.</span>
              </button>
            </div>
          </div>
        )}

        <form
          className={`${styles.form} ${btwOn ? styles.formBtw : ''}`}
          onSubmit={(e) => {
            e.preventDefault();
            if (canSend) trySend();
          }}
        >
          {quote && (
            <div className={styles.quote}>
              <Icon name="replay" size={15} style={{ flex: 'none', color: 'var(--muted)' }} />
              <div className={styles.quoteBody}>
                <span className={styles.quoteLabel}>Respondendo a</span>
                <span className={styles.quoteText}>{quote}</span>
              </div>
              <button type="button" className={styles.quoteX} aria-label="Remover citação" title="Remover citação" onClick={() => agentId && setQuote(agentId, null)}>
                <Icon name="close" size={14} strokeWidth={2.2} />
              </button>
            </div>
          )}
          {files.length > 0 && (
            <div className={styles.files}>
              <AttachmentList files={files} onRemove={(p) => setFiles((cur) => cur.filter((f) => f !== p))} />
            </div>
          )}
          <div className={styles.row}>
            <button type="button" className={`${styles.round} ${styles.soft}`} aria-label="Anexar arquivo" title="Anexar arquivo" disabled={disabled} onClick={() => void attach()}>
              <Icon name="plus" size={20} />
            </button>
            {btwOn && (
              <button type="button" className={styles.chip} aria-label="Remover btw" title="Remover btw" onClick={() => setBtw(false)}>
                <Icon name="branch" size={14} strokeWidth={2.2} />
                btw
                <Icon name="close" size={12} strokeWidth={2.4} />
              </button>
            )}
            {!btwOn && busy && canBtw && (
              <button type="button" className={`${styles.round} ${styles.soft}`} aria-label="Falar sem parar a tarefa (btw)" title="Falar sem parar a tarefa (btw)" onClick={() => setBtw(true)}>
                <Icon name="branch" size={19} />
              </button>
            )}
            <label htmlFor={id} className={styles.srOnly}>
              Mensagem para {name}
            </label>
            <textarea
              ref={ref}
              id={id}
              rows={1}
              className={`${styles.input} selectable`}
              placeholder={placeholder}
              value={text}
              onChange={(e) => onChange(e.target.value)}
              onKeyDown={onKeyDown}
              onPaste={onPaste}
              onContextMenu={onContextMenu}
              disabled={disabled}
            />
            <button
              type="button"
              className={`${styles.round} ${voice ? styles.voiceOn : styles.soft}`}
              aria-pressed={voice}
              aria-label={voiceHint}
              title={voiceHint}
              onClick={onToggleVoice}
            >
              <Icon name="volume" size={19} />
            </button>
            <button
              type="button"
              className={`${styles.round} ${recording ? styles.micOn : styles.soft}`}
              aria-pressed={recording}
              aria-label={recording ? 'Parar e transcrever' : 'Falar por voz'}
              title={recording ? 'Parar e transcrever' : 'Falar por voz'}
              disabled={disabled || micBusy}
              onClick={() => void dictation.toggle()}
            >
              <Icon name="mic" size={19} />
            </button>
            <button
              type="submit"
              className={`${styles.round} ${canSend ? (btwOn ? styles.sendBtw : styles.sendOn) : styles.soft}`}
              aria-label={btwOn ? 'Enviar sem parar' : 'Enviar'}
              title={btwOn ? 'Enviar sem parar' : 'Enviar'}
              disabled={!canSend}
            >
              <Icon name="arrowUp" size={19} strokeWidth={2.4} />
            </button>
          </div>
        </form>
      </div>
      {hint && <div className={`${styles.hint} ${btwOn ? styles.hintBtw : ''}`}>{hint}</div>}

      {ctx && createPortal(
        <div role="menu" aria-label="Editar texto" className={styles.ctx} style={{ left: ctx.x, top: ctx.y }} onMouseDown={(e) => e.stopPropagation()}>
          <button
            type="button"
            role="menuitem"
            className={styles.ctxItem}
            disabled={disabled}
            onClick={() => void pasteFromMenu()}
          >
            <Icon name="clipboard" size={16} />
            Colar
          </button>
          <button
            type="button"
            role="menuitem"
            className={styles.ctxItem}
            onClick={() => {
              setCtx(null);
              ref.current?.focus();
              document.execCommand('copy');
            }}
          >
            <Icon name="copy" size={16} />
            Copiar
          </button>
          <button
            type="button"
            role="menuitem"
            className={styles.ctxItem}
            disabled={disabled}
            onClick={() => {
              setCtx(null);
              ref.current?.focus();
              document.execCommand('cut');
            }}
          >
            <Icon name="scissors" size={16} />
            Recortar
          </button>
        </div>
        ,
        document.body,
      )}
    </div>
  );
}
