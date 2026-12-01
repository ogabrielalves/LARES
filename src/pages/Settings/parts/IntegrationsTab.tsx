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

const CODEX_INSTALL = 'npm install -g @openai/codex @agentclientprotocol/codex-acp && codex login';

type IntegrationsTabProps = {
  /** Há chave do Fish Audio salva (a falta dela marca a aba com um aviso). */
  fishSaved: boolean;
  onFishSaved: () => void;
};

/** Serviços externos: Claude Code, Fish Audio (voz), DeepSeek, Codex e OpenCode. Cada chave é salva no próprio cartão. */
export function IntegrationsTab({ fishSaved, onFishSaved }: IntegrationsTabProps) {
  const [dsSaved, setDsSaved] = useState(false);
  const [dsBalance, setDsBalance] = useState<string | null>(null);
  const [providers, setProviders] = useState<OpencodeProvider[]>([]);
  const [provider, setProvider] = useState('');
  const [codexOn, setCodexOn] = useState<boolean | null>(null);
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
      .then((st) => setCodexOn(st.chatgpt))
      .catch(() => setCodexOn(false));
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
        <h2 id="sec-api" className={styles.h2}>Integrações</h2>
        <p className={styles.sub}>Serviços externos que o app usa. As chaves ficam salvas só neste computador.</p>
      </div>

      <ClaudeIntegration />

      <IntegrationCard
        id="fish"
        icon={<FishAudioIcon size={22} />}
        name="Fish Audio"
        desc="Gera as vozes dos agentes."
        saved={fishSaved}
        savedText="Chave salva neste computador."
        onSave={async (key) => {
          await setVoiceKey(key);
          onFishSaved();
        }}
        onTest={async () => {
          await speak('Ok.', DEFAULT_VOICE_ID, '');
          return 'Conexão funcionando.';
        }}
        onLink={() => void openFishSite().catch(() => undefined)}
      />

      <IntegrationCard
        id="deepseek"
        icon={<EngineIcon engine="deepseek" size={24} />}
        name="DeepSeek"
        desc="Os agentes DeepSeek rodam no Claude Code usando esta chave (V4 Flash e V4 Pro)."
        saved={dsSaved}
        savedText={`Chave salva neste computador${dsBalance ? ` · saldo ${dsBalance}` : ''}.`}
        onSave={async (key) => {
          await setDeepseekKey(key);
          setDsSaved(true);
          loadBalance();
        }}
        onTest={async () => `Conexão funcionando. ${await testDeepseek('')}`}
        onLink={() => void openDeepseekSite().catch(() => undefined)}
      />

      <div className={styles.intCard}>
        <div className={styles.intToggle}>
          <span className={styles.intIcon}><EngineIcon engine="chatgpt" size={24} /></span>
          <div className={styles.intText}>
            <strong>ChatGPT (Codex)</strong>
            <p className={styles.sub} role="status">
              {codexOn === null ? 'Verificando…' : codexOn ? 'Conectado.' : (
                <>Não instalado. Rode o comando abaixo no terminal e escolha ChatGPT no login.</>
              )}
            </p>
          </div>
        </div>
        {codexOn === false && (
          <div className={styles.intPanel}>
            <code className={styles.intPath}>{CODEX_INSTALL}</code>
            <div className={styles.intActions}>
              <Button size="sm" onClick={copyCodexInstall}>{copied ? 'Copiado!' : 'Copiar código'}</Button>
            </div>
          </div>
        )}
      </div>

      {providers.length > 0 && (
        <IntegrationCard
          id="opencode"
          icon={<EngineIcon engine="opencode" size={20} />}
          name="OpenCode"
          desc="Os agentes OpenCode usam a chave do provedor escolhido abaixo."
          saved={!!prov?.saved}
          provider={{ value: provider, options: providers, onChange: setProvider }}
          keyLabel={`Chave da API · ${prov?.name ?? ''}`}
          savedText={`Chave de ${prov?.name ?? ''} salva neste computador.`}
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
