import { useEffect, useState } from 'react';
import { ClaudeIntegration } from './ClaudeIntegration';
import { Button } from '@/components/atoms/Button';
import { enginesStatus } from '@/services/agents';
import { EngineIcon, FishAudioIcon } from '@/components/atoms/EngineIcon';
import { deepseekBalance, deepseekKeyReady, formatBalance, openDeepseekSite, setDeepseekKey, testDeepseek } from '@/services/deepseek';
import {
  opencodeOpenDocs,
  opencodeProviders,
  opencodeSetKey,
  opencodeTestKey,
  resetOpencodeModels,
  type OpencodeProvider,
} from '@/services/opencode';
import { openFishSite, setVoiceKey, speak } from '@/services/voice';
import { DEFAULT_VOICE_ID } from '@/utils/voices';
import { IntegrationCard } from './IntegrationCard';
import styles from '../SettingsPage.module.css';
import { useT } from '@/i18n';

const CODEX_INSTALL = 'npm install -g @openai/codex @agentclientprotocol/codex-acp && codex login';

type IntegrationsTabProps = {
  /** Há chave do Fish Audio salva (a falta dela marca a aba com um aviso). */
  fishSaved: boolean;
  onFishSaved: () => void;
};

/** Serviços externos: Claude Code, Fish Audio (voz), DeepSeek, Codex e OpenCode. Cada chave é salva no próprio cartão. */
export function IntegrationsTab({ fishSaved, onFishSaved }: IntegrationsTabProps) {
  const t = useT();
  const [dsSaved, setDsSaved] = useState(false);
  const [dsBalance, setDsBalance] = useState<string | null>(null);
  const [providers, setProviders] = useState<OpencodeProvider[]>([]);
  const [provider, setProvider] = useState('');
  const [codexOn, setCodexOn] = useState<boolean | null>(null);
  const [cursorOn, setCursorOn] = useState<boolean | null>(null);
  const [copied, setCopied] = useState(false);

  const copyCodexInstall = () => {
    void navigator.clipboard.writeText(CODEX_INSTALL).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }).catch(() => undefined);
  };

  const loadBalance = () => void deepseekBalance().then((b) => setDsBalance(formatBalance(b))).catch(() => undefined);

  useEffect(() => {
    void deepseekKeyReady()
      .then((has) => {
        setDsSaved(has);
        if (has) loadBalance();
      })
      .catch(() => setDsSaved(false));
    void enginesStatus()
      .then((st) => {
        setCodexOn(st.chatgpt);
        setCursorOn(st.cursor);
      })
      .catch(() => {
        setCodexOn(false);
        setCursorOn(false);
      });
    void opencodeProviders()
      .then((list) => {
        setProviders(list);
        // Abre no primeiro provedor com chave; sem nenhuma, no primeiro da lista.
        setProvider((cur) => cur || (list.find((p) => p.saved) ?? list[0])?.id || '');
      })
      .catch(() => setProviders([]));
  }, []);

  const prov = providers.find((p) => p.id === provider);

  return (
    <section className={styles.section} aria-labelledby="sec-api">
      <div>
        <h2 id="sec-api" className={styles.h2}>{t('int.title')}</h2>
        <p className={styles.sub}>{t('int.sub')}</p>
      </div>

      <ClaudeIntegration />

      <IntegrationCard
        id="fish"
        icon={<FishAudioIcon size={22} />}
        name="Fish Audio"
        desc={t('int.fish.desc')}
        saved={fishSaved}
        savedText={t('int.savedHere')}
        onSave={async (key) => {
          await setVoiceKey(key);
          onFishSaved();
        }}
        onTest={async () => {
          await speak('Ok.', DEFAULT_VOICE_ID, '');
          return t('int.testOk');
        }}
        onLink={() => void openFishSite().catch(() => undefined)}
      />

      <IntegrationCard
        id="deepseek"
        icon={<EngineIcon engine="deepseek" size={24} />}
        name="DeepSeek"
        desc={t('int.deepseek.desc')}
        saved={dsSaved}
        savedText={dsBalance ? t('int.savedBalance', { balance: dsBalance }) : t('int.savedHere')}
        onSave={async (key) => {
          await setDeepseekKey(key);
          setDsSaved(true);
          loadBalance();
        }}
        onTest={async () => t('int.deepseek.ok', { detail: await testDeepseek('') })}
        onLink={() => void openDeepseekSite().catch(() => undefined)}
      />

      <div className={styles.intCard}>
        <div className={styles.intToggle}>
          <span className={styles.intIcon}><EngineIcon engine="chatgpt" size={24} /></span>
          <div className={styles.intText}>
            <strong>ChatGPT (Codex)</strong>
            <p className={styles.sub} role="status">
              {codexOn === null ? t('int.codex.checking') : codexOn ? t('int.connected') : t('int.codex.notInstalled')}
            </p>
          </div>
        </div>
        {codexOn === false && (
          <div className={styles.intPanel}>
            <code className={styles.intPath}>{CODEX_INSTALL}</code>
            <div className={styles.intActions}>
              <Button size="sm" onClick={copyCodexInstall}>{copied ? t('int.codex.copied') : t('int.codex.copy')}</Button>
            </div>
          </div>
        )}
      </div>

      <div className={styles.intCard}>
        <div className={styles.intToggle}>
          <span className={styles.intIcon}><EngineIcon engine="cursor" size={22} /></span>
          <div className={styles.intText}>
            <strong>Cursor</strong>
            <p className={styles.sub} role="status">
              {cursorOn === null ? t('int.codex.checking') : cursorOn ? t('int.connected') : t('int.cursor.notInstalled')}
            </p>
          </div>
        </div>
        {cursorOn === false && (
          <div className={styles.intPanel}>
            <code className={styles.intPath}>cursor-agent login</code>
          </div>
        )}
      </div>

      {providers.length > 0 && (
        <IntegrationCard
          id="opencode"
          icon={<EngineIcon engine="opencode" size={20} />}
          name="OpenCode"
          desc={t('int.opencode.desc')}
          saved={!!prov?.saved}
          provider={{ value: provider, options: providers, onChange: setProvider }}
          keyLabel={t('int.opencode.keyLabel', { name: prov?.name ?? '' })}
          savedText={t('int.opencode.saved', { name: prov?.name ?? '' })}
          onSave={async (key) => {
            await opencodeSetKey(provider, key);
            setProviders((list) => list.map((p) => (p.id === provider ? { ...p, saved: true } : p)));
            // Os modelos desse provedor passam a aparecer na escolha de modelo.
            resetOpencodeModels();
          }}
          onTest={() => opencodeTestKey(provider)}
          onLink={() => void opencodeOpenDocs().catch(() => undefined)}
        />
      )}
    </section>
  );
}
