import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '@/components/atoms/Button';
import { Icon } from '@/components/atoms/Icon';
import { IconButton } from '@/components/atoms/IconButton';
import { SegmentedControl } from '@/components/molecules/SegmentedControl';
import { Markdown } from '@/components/molecules/Markdown';
import { ModalLayout } from '@/components/templates/ModalLayout';
import { skillBody, skillCreate, skillSlug, type Skill } from '@/services/skills';
import styles from '../ClaudeSettingsPage.module.css';

const errText = (e: unknown) => (typeof e === 'object' && e && 'message' in e ? String((e as { message: unknown }).message) : String(e));

/** Janela por cima da seção Habilidades, do tamanho do conteúdo. */
function Sheet({ titleId, onClose, children }: { titleId: string; onClose: () => void; children: ReactNode }) {
  return createPortal(
    <ModalLayout titleId={titleId} maxWidth={660} onClose={onClose}>
      <div className={styles.sheet}>{children}</div>
    </ModalLayout>,
    document.body,
  );
}

function SheetHead({ titleId, title, onClose }: { titleId: string; title: string; onClose: () => void }) {
  return (
    <div className={styles.sheetTop}>
      <span className={styles.skIcon} aria-hidden="true">
        <Icon name="puzzle" size={20} />
      </span>
      <h2 id={titleId} className={styles.sheetTitle}>{title}</h2>
      <IconButton label="Fechar" tone="muted" size={40} onClick={onClose}>
        <Icon name="close" size={18} />
      </IconButton>
    </div>
  );
}

type DetailProps = { skill: Skill; projectPath: string; onClose: () => void; onUse: () => void };

/** Uma habilidade aberta: para que serve, atalho para usar no chat e o passo a passo. */
export function SkillDetailDialog({ skill, projectPath, onClose, onUse }: DetailProps) {
  const [body, setBody] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    void skillBody(skill.dir, projectPath)
      .then((b) => alive && setBody(b))
      .catch((e) => alive && setBody(`Não consegui ler o arquivo: ${errText(e)}`));
    return () => {
      alive = false;
    };
  }, [skill.dir, projectPath]);

  return (
    <Sheet titleId="sk-titulo" onClose={onClose}>
      <SheetHead titleId="sk-titulo" title={skill.name} onClose={onClose} />
      <div className={styles.sheetBody}>
        {skill.description && <p className={styles.sheetDesc}>{skill.description}</p>}
        <div className={styles.skHero}>
          <span className={styles.skGlow} aria-hidden="true" />
          <button type="button" className={styles.skTry} onClick={onUse} title="Colocar na caixa de mensagem">
            <span className={styles.skChip}>/{skill.name}</span>
            <span className={styles.skTryText}>Usar esta habilidade no chat</span>
            <span className={styles.skTryGo} aria-hidden="true">
              <Icon name="arrowRight" size={15} />
            </span>
          </button>
        </div>
        <div>
          <div className={styles.skSection}>Procedimento</div>
          {body === null ? <p className={styles.note}>Carregando…</p> : <Markdown text={body || 'O arquivo não tem passo a passo.'} />}
        </div>
      </div>
    </Sheet>
  );
}

type CreateProps = { projectPath: string; onClose: () => void; onCreated: (name: string) => void };

/** "Um passo por linha": texto corrido vira lista numerada; quem já escreveu em Markdown fica como está. */
const numbered = (text: string) => {
  const lines = text.split('\n').filter((l) => l.trim());
  if (text.includes('```') || lines.some((l) => /^(\s|[#>|*+-])/.test(l))) return text;
  return lines.map((l, i) => `${i + 1}. ${l.replace(/^\d+[.)]\s*/, '')}`).join('\n');
};

/** Nova habilidade: vira um SKILL.md na pasta do projeto (Local) ou na sua pasta pessoal. */
export function SkillCreateDialog({ projectPath, onClose, onCreated }: CreateProps) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [body, setBody] = useState('');
  const [source, setSource] = useState<'project' | 'user'>('user');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const slug = skillSlug(name);
  const ready = !!slug && !!description.trim() && !!body.trim() && !busy;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!ready) return;
    setBusy(true);
    setError('');
    void skillCreate({ projectPath, source, name, description, body: numbered(body) })
      .then(onCreated)
      .catch((err) => setError(errText(err)))
      .finally(() => setBusy(false));
  };

  return (
    <Sheet titleId="skn-titulo" onClose={onClose}>
      <SheetHead titleId="skn-titulo" title="Nova habilidade" onClose={onClose} />
      <form className={styles.sheetForm} onSubmit={submit}>
        <div className={styles.sheetBody}>
          <p className={styles.sheetDesc}>O passo a passo de um tipo de tarefa, para o agente reaproveitar. Ele só lê o nome e o “quando usar” até precisar dela.</p>
          <label className={styles.skField}>
            <span className={styles.skLabel}>Nome</span>
            <input className={`${styles.skInput} selectable`} value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Gerar changelog" maxLength={64} autoComplete="off" autoFocus />
            {slug && <span className={`${styles.skHint} ${styles.mono}`}>Comando: /{slug}</span>}
          </label>
          <label className={styles.skField}>
            <span className={styles.skLabel}>Quando usar</span>
            <input className={`${styles.skInput} selectable`} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Ex.: Monta o changelog da versão. Use quando pedirem as notas de uma versão." maxLength={600} autoComplete="off" />
          </label>
          <label className={styles.skField}>
            <span className={styles.skLabel}>Passo a passo</span>
            <textarea className={`${styles.skInput} ${styles.skArea} selectable`} rows={7} value={body} onChange={(e) => setBody(e.target.value)} placeholder={'1. Ache a última tag e liste os commits desde ela.\n2. Agrupe em novidades, correções e mudanças internas.\n3. Escreva para quem usa, sem jargão.'} />
            <span className={styles.skHint}>Um passo por linha. A numeração é opcional.</span>
          </label>
          <div className={styles.skField}>
            <span className={styles.skLabel}>Onde guardar</span>
            <div className={styles.skScope}>
              <SegmentedControl<'project' | 'user'>
                label="Onde guardar"
                value={source}
                onChange={setSource}
                options={[
                  { value: 'user', label: 'Todos os projetos' },
                  ...(projectPath ? [{ value: 'project' as const, label: 'Só este projeto' }] : []),
                ]}
              />
            </div>
            <span className={styles.skHint}>{source === 'user' ? 'Fica disponível em qualquer projeto.' : 'Vale só no projeto aberto agora.'}</span>
          </div>
          {error && <p className={styles.error} role="alert">{error}</p>}
        </div>
        <div className={styles.sheetFoot}>
          <Button size="lg" onClick={onClose}>Cancelar</Button>
          <Button size="lg" variant="primary" type="submit" className={styles.skCreate} disabled={!ready}>
            {busy ? 'Criando…' : 'Criar habilidade'}
          </Button>
        </div>
      </form>
    </Sheet>
  );
}
