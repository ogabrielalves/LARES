import { useMemo } from 'react';
import { Button } from '@/components/atoms/Button';
import { Chip } from '@/components/atoms/Chip';
import { IconButton } from '@/components/atoms/IconButton';
import { Icon } from '@/components/atoms/Icon';
import { AgentCard } from '@/components/organisms/AgentCard';
import { Bot } from '@/components/organisms/Bot';
import { ScreenControlBanner } from '@/components/organisms/ScreenControlBanner';
import { Composer } from '@/components/organisms/Composer';
import { ThemeSwitch } from '@/components/molecules/ThemeSwitch';
import { WindowLayout } from '@/components/templates/WindowLayout';
import { useAgentActions } from '@/hooks/useAgentActions';
import { useAgentList, useAgentsStore } from '@/stores/agentsStore';
import { useUiStore } from '@/stores/uiStore';
import { isBusy } from '@/utils/labels';
import styles from './BoardPage.module.css';

export function BoardPage() {
  const agents = useAgentList();
  const maxAgents = useAgentsStore((s) => s.maxAgents);
  const { target, setTarget, openModal, openConversation, openUsage, openAgents } = useUiStore();
  const { sendTo, pauseAll } = useAgentActions();

  const active = agents.filter((a) => a.alive).length;
  const anyBusy = agents.some((a) => isBusy(a.status));
  const atLimit = agents.length >= maxAgents;
  const effectiveTarget = target === 'all' || agents.some((a) => a.id === target) ? target : 'all';

  const targetIds = useMemo(
    () => (effectiveTarget === 'all' ? agents.filter((a) => a.alive).map((a) => a.id) : [effectiveTarget]),
    [agents, effectiveTarget],
  );

  const header = (
    <>
      <Button size="sm" onClick={() => openAgents()} icon={<Icon name="back" size={16} />} style={{ paddingLeft: 8 }}>
        Agentes
      </Button>
      <h1 className={styles.title} data-tauri-drag-region>Quadro de agentes</h1>
      <span className={styles.count} data-tauri-drag-region>
        {active} {active === 1 ? 'ativo' : 'ativos'}
      </span>
    </>
  );

  const actions = (
    <>
      <ThemeSwitch />
      <Button onClick={() => void pauseAll()} disabled={!anyBusy} icon={<Icon name="pause" size={15} />}>
        Pausar todos
      </Button>
      <IconButton label="Uso" size={38} bordered onClick={openUsage} style={{ borderRadius: 10 }}>
        <Icon name="chart" size={18} />
      </IconButton>
      <IconButton label="Configurações" size={38} bordered onClick={() => openModal({ name: 'settings' })} style={{ borderRadius: 10 }}>
        <Icon name="gear" size={18} />
      </IconButton>
      <Button
        variant="primary"
        onClick={() => openModal({ name: 'new' })}
        disabled={atLimit}
        title={atLimit ? `Limite de ${maxAgents} agentes atingido` : undefined}
        icon={<Icon name="plus" size={16} strokeWidth={2.2} />}
      >
        Novo agente
      </Button>
    </>
  );

  return (
    <WindowLayout headerLeft={header} headerRight={actions} scroll={false}>
      <ScreenControlBanner />
      <main className={styles.main}>
        {agents.length === 0 ? (
          <div className={styles.empty}>
            <Bot color="laranja" accessory="7" size={170} bob label="Nenhum agente ainda" />
            <h2 className={styles.emptyTitle}>Nenhum agente por aqui</h2>
            <p className={styles.emptyText}>Crie um agente (Claude ou DeepSeek), escolha a pasta do projeto e comece a orquestrar.</p>
            <Button variant="primary" size="lg" onClick={() => openModal({ name: 'new' })} icon={<Icon name="plus" size={16} strokeWidth={2.2} />}>
              Novo agente
            </Button>
          </div>
        ) : (
          <div className={styles.grid}>
            {agents.map((a, i) => (
              <AgentCard
                key={a.id}
                agent={a}
                index={i}
                onOpen={() => openConversation(a.id)}
                onDelete={() => openModal({ name: 'delete', id: a.id })}
                onPersonality={() => openModal({ name: 'personality', id: a.id })}
              />
            ))}
          </div>
        )}
      </main>

      {agents.length > 0 && (
        <footer className={styles.footer}>
          <Composer
            id="board-msg"
            label="Mensagem"
            placeholder={effectiveTarget === 'all' ? 'Escreva para todos os agentes…' : 'Escreva uma mensagem…'}
            disabled={targetIds.length === 0}
            onSend={(text) => sendTo(targetIds, text)}
            above={
              <div className={styles.targets}>
                <span className={styles.targetsLabel}>Enviar para:</span>
                <Chip selected={effectiveTarget === 'all'} onSelect={() => setTarget('all')}>
                  Todos
                </Chip>
                {agents.map((a) => (
                  <Chip key={a.id} selected={effectiveTarget === a.id} onSelect={() => setTarget(a.id)} disabled={!a.alive}>
                    {a.config.name}
                  </Chip>
                ))}
              </div>
            }
          />
        </footer>
      )}
    </WindowLayout>
  );
}
