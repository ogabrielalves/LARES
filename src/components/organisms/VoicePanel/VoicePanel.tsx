import { useEffect, useState } from 'react';
import { Button } from '@/components/atoms/Button';
import { Icon } from '@/components/atoms/Icon';
import { Switch } from '@/components/atoms/Switch';
import { stopSpeech } from '@/services/speaker';
import { voiceKeyReady } from '@/services/voice';
import { useAgentsStore } from '@/stores/agentsStore';
import { useSpeechStore } from '@/stores/speechStore';
import { useUiStore } from '@/stores/uiStore';
import styles from './VoicePanel.module.css';

/** Liga/desliga a resposta por voz de um Claude. A voz e a chave ficam em Configurações. */
export function VoicePanel({ agentId }: { agentId: string }) {
  const agent = useAgentsStore((s) => s.agents[agentId]);
  const setVoice = useAgentsStore((s) => s.setVoice);
  const openModal = useUiStore((s) => s.openModal);
  const modal = useUiStore((s) => s.modal);
  const speaking = useSpeechStore((s) => s.speakingId === agentId);
  const error = useSpeechStore((s) => s.errors[agentId] ?? '');
  const [hasKey, setHasKey] = useState<boolean | null>(null);

  // Confere a chave de novo sempre que a janela de Configurações fecha.
  useEffect(() => {
    if (modal?.name === 'settings') return;
    void voiceKeyReady().then(setHasKey).catch(() => setHasKey(false));
  }, [modal]);

  if (!agent) return null;
  const { enabled, popup } = agent.voice;

  const toggle = (v: boolean) => {
    setVoice(agentId, { enabled: v });
    if (!v) stopSpeech(agentId);
  };

  return (
    <div className={styles.panel}>
      <div className={styles.label}>
        <Icon name="volume" size={14} />
        Voz
      </div>
      <div className={styles.row}>
        <span className={styles.rowText}>Responder por voz</span>
        <Switch checked={enabled} onChange={toggle} label="Responder por voz" />
      </div>

      {enabled && (
        <>
          <div className={styles.row}>
            <span className={styles.rowText}>Abrir janela ao falar</span>
            <Switch checked={popup} onChange={(p) => setVoice(agentId, { popup: p })} label="Abrir janela de voz ao falar" />
          </div>
          {speaking && (
            <Button size="sm" onClick={() => stopSpeech()} icon={<Icon name="close" size={14} />}>Parar de falar</Button>
          )}
          {hasKey === false && (
            <div className={styles.keyForm}>
              <span className={styles.note}>Falta a chave do Fish Audio para o Claude falar.</span>
              <Button size="sm" variant="primary" onClick={() => openModal({ name: 'settings' })} icon={<Icon name="gear" size={14} />}>
                Abrir configurações
              </Button>
            </div>
          )}
        </>
      )}
      {error && <p className={styles.error} role="alert">{error}</p>}
    </div>
  );
}
