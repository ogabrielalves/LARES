import { useEffect, useState } from 'react';
import { Button } from '@/components/atoms/Button';
import { Icon } from '@/components/atoms/Icon';
import { Select } from '@/components/atoms/Select';
import { Switch } from '@/components/atoms/Switch';
import { errorMessage } from '@/services/agents';
import { enqueueSpeech, stopSpeech } from '@/services/speaker';
import { setVoiceKey, voiceKeyReady } from '@/services/voice';
import { useAgentsStore } from '@/stores/agentsStore';
import { useSpeechStore } from '@/stores/speechStore';
import { VOICES, voiceName } from '@/utils/voices';
import styles from './VoicePanel.module.css';

/** Liga/desliga a resposta por voz de um Claude e escolhe a voz (Fish Audio). */
export function VoicePanel({ agentId }: { agentId: string }) {
  const agent = useAgentsStore((s) => s.agents[agentId]);
  const setVoice = useAgentsStore((s) => s.setVoice);
  const speaking = useSpeechStore((s) => s.speakingId === agentId);
  const error = useSpeechStore((s) => s.errors[agentId] ?? '');
  const [hasKey, setHasKey] = useState<boolean | null>(null);
  const [editKey, setEditKey] = useState(false);
  const [key, setKey] = useState('');
  const [keyError, setKeyError] = useState('');

  useEffect(() => {
    void voiceKeyReady().then(setHasKey).catch(() => setHasKey(false));
  }, []);

  if (!agent) return null;
  const { enabled, voiceId } = agent.voice;
  const needKey = enabled && hasKey === false;

  const saveKey = async () => {
    setKeyError('');
    try {
      await setVoiceKey(key);
      setHasKey(key.trim().length > 0);
      setKey('');
      setEditKey(false);
    } catch (e) {
      setKeyError(errorMessage(e));
    }
  };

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
          <Select label="Voz do Claude" value={voiceId} onChange={(e) => setVoice(agentId, { voiceId: e.target.value })}>
            {(['Masculinas', 'Femininas'] as const).map((g) => (
              <optgroup key={g} label={g}>
                {VOICES.filter((v) => v.group === g).map((v) => (
                  <option key={v.id} value={v.id}>{v.name}</option>
                ))}
              </optgroup>
            ))}
          </Select>
          <div className={styles.row}>
            <span className={styles.rowText}>Abrir janela ao falar</span>
            <Switch checked={agent.voice.popup} onChange={(p) => setVoice(agentId, { popup: p })} label="Abrir janela de voz ao falar" />
          </div>
          <div className={styles.buttons}>
            {speaking ? (
              <Button size="sm" onClick={() => stopSpeech()} icon={<Icon name="close" size={14} />}>Parar de falar</Button>
            ) : (
              <Button
                size="sm"
                disabled={hasKey === false}
                onClick={() => enqueueSpeech(agentId, `[excited] Olá, eu sou o ${agent.config.name}, com a voz ${voiceName(voiceId)}!`, voiceId)}
              >
                Ouvir amostra
              </Button>
            )}
            {hasKey && !editKey && (
              <button type="button" className={styles.link} onClick={() => setEditKey(true)}>Trocar chave</button>
            )}
          </div>
        </>
      )}

      {(needKey || editKey) && (
        <form
          className={styles.keyForm}
          onSubmit={(e) => {
            e.preventDefault();
            void saveKey();
          }}
        >
          <label htmlFor={`fish-key-${agentId}`} className={styles.keyLabel}>Chave do Fish Audio</label>
          <div className={styles.keyRow}>
            <input
              id={`fish-key-${agentId}`}
              type="password"
              autoComplete="off"
              spellCheck={false}
              value={key}
              onChange={(e) => setKey(e.target.value)}
              placeholder="sk-fish-…"
              className={styles.input}
            />
            <Button size="sm" variant="primary" type="submit" disabled={!key.trim()}>Salvar</Button>
          </div>
          <span className={styles.note}>Fica só neste computador.</span>
        </form>
      )}
      {keyError && <p className={styles.error} role="alert">{keyError}</p>}
      {error && <p className={styles.error} role="alert">{error}</p>}
    </div>
  );
}
