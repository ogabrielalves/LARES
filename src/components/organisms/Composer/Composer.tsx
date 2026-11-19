import { useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Button } from '@/components/atoms/Button';
import { Icon } from '@/components/atoms/Icon';
import { IconButton } from '@/components/atoms/IconButton';
import { TextArea } from '@/components/atoms/TextArea';
import { AttachmentList } from '@/components/molecules/AttachmentList';
import { DictationBar } from '@/components/molecules/DictationBar';
import { useDictation } from '@/hooks/useDictation';
import { pickFiles } from '@/services/agents';
import { withAttachments } from '@/utils/attachments';
import styles from './Composer.module.css';

type ComposerProps = {
  id: string;
  label: string;
  placeholder: string;
  onSend: (text: string) => void | Promise<void>;
  disabled?: boolean;
  /** Linha acima do campo (ex.: "Enviar para: ..."). */
  above?: ReactNode;
  accent?: string;
};

export function Composer({ id, label, placeholder, onSend, disabled = false, above, accent }: ComposerProps) {
  const [text, setText] = useState('');
  const [files, setFiles] = useState<string[]>([]);
  const ref = useRef<HTMLTextAreaElement>(null);
  const textRef = useRef(text);
  textRef.current = text;
  const filesRef = useRef(files);
  filesRef.current = files;

  const send = (value: string) => {
    const message = withAttachments(value, filesRef.current);
    setText('');
    setFiles([]);
    void onSend(message);
    ref.current?.focus();
  };

  // Ao parar de falar, o que foi dito (junto com o que já estava digitado) é enviado.
  const dictation = useDictation((t) => send(`${textRef.current.trim()} ${t}`.trim()));
  const recording = dictation.status === 'recording';
  const micBusy = dictation.status === 'installing' || dictation.status === 'transcribing';
  const canSend = !disabled && (text.trim().length > 0 || files.length > 0);

  const attach = async () => {
    const picked = await pickFiles();
    if (picked.length) setFiles((cur) => [...cur, ...picked.filter((p) => !cur.includes(p))]);
  };

  const submit = () => {
    if (canSend) send(text);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submit();
    }
  };

  return (
    <form
      className={styles.form}
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      {above}
      <DictationBar
        status={dictation.status}
        seconds={dictation.seconds}
        progress={dictation.progress}
        error={dictation.error}
        onInstall={() => void dictation.install()}
        onCancel={dictation.cancel}
      />
      <AttachmentList files={files} onRemove={(p) => setFiles((cur) => cur.filter((f) => f !== p))} />
      <div className={styles.row}>
        <TextArea
          ref={ref}
          id={id}
          label={label}
          rows={2}
          placeholder={placeholder}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKeyDown}
          disabled={disabled}
        />
        <IconButton
          label={recording ? 'Parar e transcrever' : 'Falar em vez de digitar'}
          size={44}
          bordered
          disabled={disabled || micBusy}
          aria-pressed={recording}
          onClick={() => void dictation.toggle()}
          className={recording ? styles.micOn : undefined}
        >
          <Icon name="mic" size={20} />
        </IconButton>
        <IconButton label="Anexar arquivo" size={44} bordered disabled={disabled} onClick={() => void attach()}>
          <Icon name="paperclip" size={20} />
        </IconButton>
        <Button
          type="submit"
          size="lg"
          disabled={!canSend}
          iconAfter={<Icon name="send" size={18} />}
          style={{ background: accent ?? 'var(--accent)', color: 'var(--accent-fg)', fontWeight: 600 }}
        >
          Enviar
        </Button>
      </div>
    </form>
  );
}
