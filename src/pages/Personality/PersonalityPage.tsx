import { useState, type ChangeEvent, type DragEvent } from 'react';
import { Button } from '@/components/atoms/Button';
import { Icon } from '@/components/atoms/Icon';
import { IconButton } from '@/components/atoms/IconButton';
import { Bot } from '@/components/organisms/Bot';
import { ModalLayout } from '@/components/templates/ModalLayout';
import { useAgentActions } from '@/hooks/useAgentActions';
import { useAgentsStore } from '@/stores/agentsStore';
import { useUiStore } from '@/stores/uiStore';
import type { Personality } from '@/types/agent';
import styles from './PersonalityPage.module.css';

const MAX_CHARS = 20000;

const isMarkdown = (f: File) => /\.(md|markdown)$/i.test(f.name) || f.type === 'text/markdown';

const SAMPLE: Personality = {
  name: 'personalidade-dev.md',
  text: '# Personalidade\n\nVocê é um parceiro de programação direto e amigável.\n\n## Tom\n- Fala em português, sem enrolação\n- Explica o porquê de cada mudança\n\n## Regras\n- Roda os testes antes de entregar\n- Pergunta antes de apagar arquivos\n- Mostra o plano antes de mudanças grandes',
};

export function PersonalityPage({ id }: { id: string }) {
  const agent = useAgentsStore((s) => s.agents[id]);
  const closeModal = useUiStore((s) => s.closeModal);
  const { applyPersonality } = useAgentActions();
  const [file, setFile] = useState<Personality | null>(agent?.personality ?? null);
  const [over, setOver] = useState(false);
  const [error, setError] = useState('');

  if (!agent) return null;
  const { config } = agent;

  const load = async (f: File | undefined) => {
    if (!f) return;
    if (!isMarkdown(f)) {
      setError('Só arquivos .md são aceitos.');
      return;
    }
    const text = (await f.text()).slice(0, MAX_CHARS);
    setError('');
    setFile({ name: f.name, text });
  };

  const onInput = (e: ChangeEvent<HTMLInputElement>) => {
    void load(e.target.files?.[0]);
    e.target.value = '';
  };
  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    void load(e.dataTransfer.files[0]);
  };

  const close = () => closeModal();
  const apply = () => {
    void applyPersonality(id, file);
    close();
  };

  const removing = !file && !!agent.personality;
  const lines = file ? file.text.split('\n').length : 0;
  const kb = file ? Math.max(1, Math.round(new Blob([file.text]).size / 1024)) : 0;

  return (
    <ModalLayout titleId="pers-titulo" maxWidth={720} onClose={close}>
      <div className={styles.top} data-hue={config.color}>
        <Bot color={config.color} accessory={config.accessory} size={52} label={config.name} />
        <div className={styles.titles}>
          <h1 id="pers-titulo" className={styles.title}>Personalidade do {config.name}</h1>
          <p className={styles.sub}>Carregue um arquivo .md com o jeito de pensar, falar e trabalhar do Claude.</p>
        </div>
        <IconButton label="Fechar" tone="muted" size={40} onClick={close}>
          <Icon name="close" size={18} />
        </IconButton>
      </div>

      <div className={styles.body}>
        {!file ? (
          <>
            <label
              className={`${styles.drop} ${over ? styles.dropOver : ''}`}
              onDragOver={(e) => {
                e.preventDefault();
                setOver(true);
              }}
              onDragLeave={() => setOver(false)}
              onDrop={onDrop}
            >
              <span className={styles.dropIcon}><Icon name="fileUp" size={28} strokeWidth={1.8} /></span>
              <span className={styles.dropTitle}>Arraste o arquivo .md aqui</span>
              <span className={styles.dropSub}>
                ou <span className={styles.underline}>clique para escolher</span> · só arquivos .md
              </span>
              <input type="file" accept=".md,.markdown,text/markdown" onChange={onInput} className={styles.hiddenInput} />
            </label>
            <Button size="sm" onClick={() => setFile(SAMPLE)} style={{ alignSelf: 'center' }}>
              Usar um modelo de exemplo
            </Button>
          </>
        ) : (
          <div className={styles.loaded}>
            <div className={styles.fileRow}>
              <span className={styles.md}>.MD</span>
              <div className={styles.fileText}>
                <div className={styles.fileName}>{file.name}</div>
                <div className={styles.fileInfo}>{kb} KB · {lines} linhas</div>
              </div>
              <label className={styles.swap}>
                Trocar
                <input type="file" accept=".md,.markdown,text/markdown" onChange={onInput} className={styles.hiddenInput} />
              </label>
              <IconButton label="Remover arquivo" tone="danger" size={36} onClick={() => setFile(null)}>
                <Icon name="trash" size={16} />
              </IconButton>
            </div>
            <div>
              <div className={styles.previewLabel}>Prévia</div>
              <pre className={`${styles.preview} selectable`}>{file.text}</pre>
            </div>
          </div>
        )}
        {error && <p className={styles.error} role="alert">{error}</p>}
      </div>

      <div className={styles.footer}>
        <span className={styles.note}>
          {removing ? `Ao confirmar, ${config.name} volta ao comportamento padrão` : `Vale só para o ${config.name} e substitui a personalidade atual`}
        </span>
        <div className={styles.actions}>
          <Button size="lg" onClick={close}>Cancelar</Button>
          <Button variant="primary" size="lg" disabled={!file && !removing} onClick={apply}>
            {removing ? 'Remover personalidade' : 'Aplicar personalidade'}
          </Button>
        </div>
      </div>
    </ModalLayout>
  );
}
