import { useState } from 'react';
import { Button } from '@/components/atoms/Button';
import { Icon } from '@/components/atoms/Icon';
import { IconButton } from '@/components/atoms/IconButton';
import { Switch } from '@/components/atoms/Switch';
import { SegmentedControl } from '@/components/molecules/SegmentedControl';
import { setAgentSkills, skillDelete, type Skill } from '@/services/skills';
import { useAgentsStore } from '@/stores/agentsStore';
import type { Agent } from '@/types/agent';
import { SkillCreateDialog, SkillDetailDialog } from './SkillDialogs';
import styles from '../ClaudeSettingsPage.module.css';

type Filter = 'todas' | 'local' | 'ativadas';

const SOURCE_TAG: Record<Skill['source'], string> = { project: 'Local', user: '', account: 'Da conta' };

const errText = (e: unknown) => (typeof e === 'object' && e && 'message' in e ? String((e as { message: unknown }).message) : String(e));

type SkillsTabProps = {
  agent: Agent;
  skills: Skill[] | null;
  reload: () => void;
  /** Fecha as configurações e coloca `/nome ` na caixa de mensagem. */
  onUse: (name: string) => void;
};

/** Seção Habilidades: o passo a passo de cada tipo de tarefa que este agente sabe fazer.
 *  Ligar e desligar vale na hora e só para este agente; criar e excluir mexem nos arquivos. */
export function SkillsTab({ agent, skills, reload, onUse }: SkillsTabProps) {
  const setConfig = useAgentsStore((s) => s.setConfig);
  const [filter, setFilter] = useState<Filter>('todas');
  const [open, setOpen] = useState<Skill | null>(null);
  const [creating, setCreating] = useState(false);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [error, setError] = useState('');

  const { id, config } = agent;
  const off = config.disabledSkills ?? [];
  const isOn = (s: Skill) => !off.includes(s.name);

  const toggle = (s: Skill, on: boolean) => {
    const next = on ? off.filter((n) => n !== s.name) : [...off, s.name];
    setConfig(id, { disabledSkills: next });
    if (agent.alive) void setAgentSkills(id, next).catch(() => undefined); // parado: vale ao iniciar
  };

  const remove = (s: Skill) => {
    setError('');
    void skillDelete(s.dir, config.projectPath)
      .then(() => {
        if (off.includes(s.name)) setConfig(id, { disabledSkills: off.filter((n) => n !== s.name) });
        setOpen(null);
      })
      .catch((e) => setError(errText(e)))
      .finally(() => {
        setConfirm(null);
        reload();
      });
  };

  if (!skills) return <div className={styles.panel} />;
  const shown = skills.filter((s) => filter === 'todas' || (filter === 'local' && s.source === 'project') || (filter === 'ativadas' && isOn(s)));

  return (
    <div className={`${styles.panel} ${styles.panelSkills}`}>
      <div className={styles.skBar}>
        <SegmentedControl<Filter>
          label="Filtrar habilidades"
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'todas', label: 'Todas' },
            { value: 'local', label: 'Local' },
            { value: 'ativadas', label: 'Ativadas' },
          ]}
        />
        <Button size="lg" onClick={() => setCreating(true)} style={{ marginLeft: 'auto' }}>
          Criar habilidade
        </Button>
      </div>

      {error && <p className={styles.error} role="alert">{error}</p>}

      {shown.length > 0 ? (
        <ul className={styles.skList}>
          {shown.map((s) => {
            const tag = SOURCE_TAG[s.source];
            const confirming = confirm === s.dir;
            return (
              <li key={s.dir} className={styles.skRow}>
                <button type="button" className={styles.skOpen} aria-label={`Abrir ${s.name}`} onClick={() => setOpen(s)}>
                  <span className={styles.skIcon} aria-hidden="true">
                    <Icon name="puzzle" size={19} />
                  </span>
                  <span className={styles.skText}>
                    <span className={styles.skTitle}>
                      <span className={styles.skName}>{s.name}</span>
                      {tag && <span className={styles.skTag}>{tag}</span>}
                    </span>
                    <span className={styles.skDesc}>{s.description || 'Sem descrição.'}</span>
                  </span>
                </button>
                {confirming ? (
                  <>
                    <span className={styles.skAsk}>Excluir?</span>
                    <Button onClick={() => setConfirm(null)}>Cancelar</Button>
                    <Button variant="danger" onClick={() => remove(s)}>Excluir</Button>
                  </>
                ) : (
                  <>
                    <Switch label={`Ativar ${s.name}`} checked={isOn(s)} onChange={(v) => toggle(s, v)} />
                    {s.deletable && (
                      <IconButton label={`Excluir ${s.name}`} tone="muted" size={34} onClick={() => setConfirm(s.dir)}>
                        <Icon name="trash" size={16} />
                      </IconButton>
                    )}
                  </>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <div className={styles.memEmpty}>
          {skills.length === 0 ? `Nenhuma habilidade ainda. Crie uma para ensinar a ${config.name} o passo a passo de um tipo de tarefa.` : 'Nenhuma habilidade aqui.'}
        </div>
      )}

      {open && (
        <SkillDetailDialog
          skill={open}
          projectPath={config.projectPath}
          onClose={() => setOpen(null)}
          onUse={() => onUse(open.name)}
        />
      )}
      {creating && (
        <SkillCreateDialog
          projectPath={config.projectPath}
          onClose={() => setCreating(false)}
          onCreated={() => {
            setCreating(false);
            setFilter('todas');
            reload();
          }}
        />
      )}
    </div>
  );
}
