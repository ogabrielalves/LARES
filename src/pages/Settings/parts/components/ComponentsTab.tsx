import { useEffect, useState } from 'react';
import { Button } from '@/components/atoms/Button';
import { Icon } from '@/components/atoms/Icon';
import { openComponentLink, type Report } from '@/services/components';
import { useComponentsStore } from '@/stores/componentsStore';
import { VENDOR_SITE, claudeMark, cuaMark, fishMark, summary } from './logic';
import { InstallButton, JobStatus, Row, Section } from './Parts';
import { VoiceInputSection } from './VoiceInputSection';
import settings from '../../SettingsPage.module.css';
import styles from './Components.module.css';

type Props = {
  /** Abre outra aba das Configurações (ex.: Integrações, onde fica a chave do Fish Audio). */
  onGoTo: (tab: 'integracoes') => void;
};

/** Tudo o que o Claudios usa no computador, se está funcionando e o que dá para melhorar. */
export function ComponentsTab({ onGoTo }: Props) {
  const { report, checking, checkError, check } = useComponentsStore();
  const [notice, setNotice] = useState('');

  useEffect(() => {
    void check();
  }, [check]);

  const sum = report ? summary(report) : null;

  return (
    <section className={settings.section} aria-labelledby="sec-comp">
      <div className={styles.head}>
        <div className={styles.headText}>
          <h2 id="sec-comp" className={settings.h2}>Componentes</h2>
          <p className={styles.summary} role="status">
            {checking && !report ? (
              'Verificando…'
            ) : sum ? (
              <span className={sum.problems ? styles.summaryWarn : styles.summaryOk}>{sum.text}</span>
            ) : (
              checkError
            )}
          </p>
        </div>
        <Button
          size="sm"
          disabled={checking}
          onClick={() => {
            setNotice('');
            void check();
          }}
          icon={checking ? <span className={styles.spin} aria-hidden="true" /> : <Icon name="replay" size={14} />}
        >
          Verificar de novo
        </Button>
      </div>

      {notice && <p className={styles.notice} role="status">{notice}</p>}
      {checkError && report && <p className={settings.error}>{checkError}</p>}

      {report && (
        <>
          <MachineSection report={report} />
          <Section title="Essencial">
            <ClaudeRow report={report} />
          </Section>
          <VoiceInputSection report={report} onNotice={setNotice} />
          <Section title="Voz · Claude falando">
            <FishRow report={report} onGoTo={onGoTo} />
          </Section>
          <ScreenSection report={report} />
          <BuildSection report={report} />
        </>
      )}
    </section>
  );
}

function MachineSection({ report }: { report: Report }) {
  const m = report.machine;
  const line = [m.os, m.cpu, m.ramGb ? `${m.ramGb} GB de RAM` : null].filter(Boolean).join(' · ');
  return (
    <Section title="Seu computador">
      <div className={styles.info}>
        <div>{line || 'Não consegui ler as informações do sistema.'}</div>
        {m.gpus.length === 0 && <div className={styles.infoMuted}>Placa de vídeo: nenhuma encontrada</div>}
        {m.gpus.map((g) => {
          const site = VENDOR_SITE[g.vendor];
          return (
            <div key={g.name}>
              Placa de vídeo: {[g.name, g.vramGb ? `${String(g.vramGb).replace('.', ',')} GB` : null, g.driver ? `driver ${g.driver}` : null].filter(Boolean).join(' · ')}
              {g.driverOld && (
                <div className={styles.infoMuted}>
                  O driver é de {g.driverDate} e pode estar desatualizado. O Claudios não instala drivers.{' '}
                  {site && (
                    <button type="button" className={styles.linkBtn} onClick={() => void openComponentLink(site.id)}>
                      {site.label}
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </Section>
  );
}

function ClaudeRow({ report }: { report: Report }) {
  const c = report.claude;
  const mark = claudeMark(report);
  let detail: string;
  if (!c.path) detail = 'Não encontrei o Claude Code. Instale e abra o Claudios de novo. Sem ele nada funciona.';
  else if (!c.version) detail = `Encontrei em ${c.path}, mas ele não abriu. Reinstale o Claude Code.`;
  else if (c.loggedIn === false) detail = `v${c.version} · login não feito. Rode claude login no terminal.`;
  else detail = [`v${c.version}`, c.path, c.loggedIn ? 'login feito' : 'login não confirmado'].join(' · ');
  return (
    <Row
      mark={mark}
      title="Claude Code"
      detail={detail}
      actions={
        <>
          <span className={styles.infoMuted}>obrigatório</span>
          {mark === 'warn' && (
            <Button size="sm" variant="ghost" onClick={() => void openComponentLink('claude')}>Como instalar</Button>
          )}
        </>
      }
    />
  );
}

function FishRow({ report, onGoTo }: { report: Report; onGoTo: Props['onGoTo'] }) {
  const f = report.fish;
  const detail =
    f.state === 'ok'
      ? `Chave configurada · conexão OK · modelo ${f.model}`
      : f.state === 'missing'
        ? 'Opcional · sem chave, o Claude não fala em voz alta'
        : `Chave configurada · ${f.message ?? 'erro na conexão'}`;
  return (
    <Row
      mark={fishMark(report)}
      title="Fish Audio"
      detail={detail}
      actions={
        f.state !== 'ok' && (
          <Button size="sm" variant="ghost" onClick={() => onGoTo('integracoes')}>
            {f.state === 'missing' ? 'Configurar chave' : 'Ver a chave'}
          </Button>
        )
      }
    />
  );
}

function ScreenSection({ report }: { report: Report }) {
  const s = report.screen;
  const mark = cuaMark(report);
  return (
    <Section title="Controle de tela">
      <Row
        mark={s.ownControl ? 'ok' : 'na'}
        title="Controle próprio"
        detail={s.ownControl ? 'Windows · print, clique, teclado' : 'Só existe no Windows'}
      />
      <Row
        mark={mark}
        title="cua-driver"
        detail={
          s.cua.installed
            ? s.cuaWorks
              ? `Em uso${s.cua.version ? ` · v${s.cua.version}` : ''} · mexe nas janelas sem tomar o seu mouse · MIT`
              : 'Instalado, mas não respondeu. Reinstale para corrigir.'
            : s.cua.canInstall
              ? 'Opcional · mexe nas janelas sem tomar o seu mouse, funciona também no Linux · MIT'
              : 'Indisponível neste sistema'
        }
        actions={
          <>
            {!s.cua.installed && s.cua.canInstall && <InstallButton id="cua" />}
            {mark === 'warn' && <InstallButton id="cua" label="Corrigir" />}
          </>
        }
      >
        <JobStatus id="cua" report={report} />
      </Row>
      <div className={styles.info}>
        <span className={styles.infoMuted}>
          O controle próprio usa o seu mouse e teclado de verdade. O cua-driver age por trás das janelas, então você pode
          continuar usando o PC; quando ele está instalado, os Claudes usam ele.
        </span>
      </div>
    </Section>
  );
}

function BuildSection({ report }: { report: Report }) {
  const missing = report.build.filter((t) => !t.ok).length;
  const [open, setOpen] = useState(missing > 0);
  return (
    <section className={styles.section}>
      <h3 className={styles.sectionTitle}>
        <button type="button" className={styles.sectionToggle} aria-expanded={open} onClick={() => setOpen((v) => !v)}>
          <span className={`${styles.chev} ${open ? styles.chevOpen : ''}`} aria-hidden="true">▸</span>
          Para compilar o Claudios
          {missing > 0 && <span className={styles.markWarn}> · falta {missing}</span>}
        </button>
      </h3>
      {open && (
        <div className={styles.box}>
          {report.build.map((t) => (
            <Row
              key={t.id}
              mark={t.ok ? 'ok' : 'opt'}
              title={t.label}
              detail={t.ok ? (t.version ? `v${t.version}` : 'instalado') : t.hint}
              actions={
                !t.ok && t.link && (
                  <Button size="sm" variant="ghost" onClick={() => void openComponentLink(t.link!)}>Baixar</Button>
                )
              }
            />
          ))}
          <div className={styles.info}>
            <span className={styles.infoMuted}>
              Se o app está aberto, você já compilou. Isto importa quando algo some (por exemplo, numa atualização) e para
              compilar o motor de voz com GPU, que usa o compilador e o CMake.
            </span>
          </div>
        </div>
      )}
    </section>
  );
}
