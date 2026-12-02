import { useLayoutEffect, useRef, useState, type ClipboardEvent, type KeyboardEvent } from 'react';
import { Icon } from '@/components/atoms/Icon';
import { AttachmentList } from '@/components/molecules/AttachmentList';
import { DictationBar } from '@/components/molecules/DictationBar';
import { useDictation } from '@/hooks/useDictation';
import { pickFiles, savePastedText } from '@/services/agents';
import { useUiStore } from '@/stores/uiStore';
import styles from './ChatComposer.module.css';

type ChatComposerProps = {
  id: string;
  /** Nome do agente: vira o rótulo e o placeholder. */
  name: string;
  onSend: (text: string, files: string[]) => void | Promise<void>;
  disabled?: boolean;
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

/** Caixa de mensagem do chat: anexar, texto, voz, microfone e enviar (estilo mensageiro). */
export function ChatComposer({ id, name, onSend, disabled = false, voice, onToggleVoice, speaking = false, onStopSpeaking, missingVoiceKey = false, onOpenSettings }: ChatComposerProps) {
  const [text, setText] = useState('');
  const [files, setFiles] = useState<string[]>([]);
  const ref = useRef<HTMLTextAreaElement>(null);
  const textRef = useRef(text);
  textRef.current = text;
  const filesRef = useRef(files);
  filesRef.current = files;

  // Pedido de fora para preencher a caixa (ex.: "Usar no chat" de uma habilidade).
  const fill = useUiStore((s) => (s.composerFill?.id === id ? s.composerFill : null));
  useLayoutEffect(() => {
    if (!fill) return;
    setText(fill.text);
    const el = ref.current;
    if (el) {
      el.focus();
      el.setSelectionRange(fill.text.length, fill.text.length);
    }
    useUiStore.setState({ composerFill: null }); // usado: não volta ao trocar de tela
  }, [fill]);

  // O campo cresce com o texto até um limite.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, MAX_HEIGHT)}px`;
  }, [text]);

  const send = (value: string) => {
    const message = value.trim();
    const attached = filesRef.current;
    if (!message && attached.length === 0) return;
    setText('');
    setFiles([]);
    void onSend(message, attached);
    ref.current?.focus();
  };

  const dictation = useDictation((t) => send(`${textRef.current.trim()} ${t}`.trim()));
  const recording = dictation.status === 'recording';
  const micBusy = dictation.status === 'installing' || dictation.status === 'transcribing';
  const canSend = !disabled && (text.trim().length > 0 || files.length > 0);

  const attach = async () => {
    const picked = await pickFiles();
    if (picked.length) setFiles((cur) => [...cur, ...picked.filter((p) => !cur.includes(p))]);
  };

  const onPaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const pasted = e.clipboardData.getData('text');
    if (pasted.length <= PASTE_LIMIT && pasted.split(/\r?\n/).length <= PASTE_LINES) return;
    e.preventDefault();
    void savePastedText(pasted)
      .then((path) => setFiles((cur) => [...cur, path]))
      .catch(() => setText((cur) => cur + pasted)); // não deu para salvar: cola como texto mesmo
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      if (canSend) send(text);
    }
  };

  const voiceHint = voice ? 'Respostas por voz ligadas' : 'Respostas por voz desligadas';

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
      <form
        className={styles.form}
        onSubmit={(e) => {
          e.preventDefault();
          if (canSend) send(text);
        }}
      >
        {files.length > 0 && (
          <div className={styles.files}>
            <AttachmentList files={files} onRemove={(p) => setFiles((cur) => cur.filter((f) => f !== p))} />
          </div>
        )}
        <div className={styles.row}>
          <button type="button" className={`${styles.round} ${styles.soft}`} aria-label="Anexar arquivo" title="Anexar arquivo" disabled={disabled} onClick={() => void attach()}>
            <Icon name="plus" size={20} />
          </button>
          <label htmlFor={id} className={styles.srOnly}>
            Mensagem para {name}
          </label>
          <textarea
            ref={ref}
            id={id}
            rows={1}
            className={`${styles.input} selectable`}
            placeholder={`Mensagem para ${name}`}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={onKeyDown}
            onPaste={onPaste}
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
          <button type="submit" className={`${styles.round} ${canSend ? styles.sendOn : styles.soft}`} aria-label="Enviar" title="Enviar" disabled={!canSend}>
            <Icon name="arrowUp" size={19} strokeWidth={2.4} />
          </button>
        </div>
      </form>
    </div>
  );
}
