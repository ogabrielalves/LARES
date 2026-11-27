import { useEffect, useState } from 'react';
import { Button } from '@/components/atoms/Button';
import { Icon } from '@/components/atoms/Icon';
import { openComponentLink, type Report } from '@/services/components';
import { useComponentsStore } from '@/stores/componentsStore';
import { VENDOR_SITE, claudeMark, cuaMark, fishMark, progress, summary } from './logic';
import { ProgressBar } from '@/components/atoms/ProgressBar';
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
  const prog = report ? progress(report) : null;

  return (
    <section className={settings.section} aria-labelledby="sec-comp">
      <div className={styles.summaryCard}>
        <span aria-hidden="true" className={`${styles.shield} ${sum?.problems ? styles.shieldWarn : ''}`}>
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 3l7 3v5c0 4.5-3 8.2-7 10-4-1.8-7-5.5-7-10V6z" />
            <path d="M9 12l2.2 2.2L15.5 10" />
          </svg>
        </span>
        <div className={styles.summaryText}>
          <h2 id="sec-comp" className={styles.summaryTitle}>Componentes</h2>
          <div className={styles.summary} role="status">
            {checking && !report ? (
              'Verificando…'
            ) : sum ? (
              <>
                <span className={sum.problems ? styles.summaryWarn : styles.summaryOk}>{sum.headline}</span>
                <span> · {sum.detail}</span>
              </>
            ) : (
              checkError
            )}
          </div>
          {prog && (
            <div className={styles.progressRow}>
              <ProgressBar value={prog.total ? Math.round((prog.ok / prog.total) * 100) : 0} color="var(--ok)" label="Componentes prontos" width={260} bordered />
              <span className={styles.progressText}>{prog.ok} de {prog.total} prontos</span>
            </div>
          )}
        </div>
        <Button
          disabled={checking}
          onClick={() => {
            setNotice('');
            void check();
          }}
          icon={checking ? <span className={styles.spin} aria-hidden="true" /> : <Icon name="replay" size={15} />}
        >
          {checking ? 'Verificando…' : 'Verificar de novo'}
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
          <Section title="Voz · agente falando">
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
  const specs: [string, string][] = [
    ['Sistema', m.os || '—'],
    ['Processador', m.cpu || '—'],
    ['Memória', m.ramGb ? `${m.ramGb} GB de RAM` : '—'],
  ];
  if (m.gpus.length === 0) specs.push(['Placa de vídeo', 'nenhuma encontrada']);
  m.gpus.forEach((g, i) =>
    specs.push([
      m.gpus.length > 1 ? `Placa de vídeo ${i + 1}` : 'Placa de vídeo',
      [g.name, g.vramGb ? `${String(g.vramGb).replace('.', ',')} GB` : null, g.driver ? `driver ${g.driver}` : null].filter(Boolean).join(' · '),
    ]),
  );
  const old = m.gpus.filter((g) => g.driverOld);
  return (
    <section className={styles.section}>
      <h3 className={styles.sectionTitle}>Seu computador</h3>
      <dl className={styles.specs}>
        {specs.map(([label, value]) => (
          <div key={label} className={styles.spec}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {old.map((g) => {
        const site = VENDOR_SITE[g.vendor];
        return (
          <p key={g.name} className={styles.driverNote}>
            O driver da {g.name} é de {g.driverDate} e pode estar desatualizado. O Claudios não instala drivers.{' '}
            {site && (
              <button type="button" className={styles.linkBtn} onClick={() => void openComponentLink(site.id)}>
                {site.label}
              </button>
            )}
          </p>
        );
      })}
    </section>
  );
}

function ClaudeRow({ report }: { report: Report }) {
  const c = report.claude;
  const mark = claudeMark(report);
  let detail: string;
  if (!c.path) detail = 'Não encontrei o Claude Code. Instale e abra o Claudios de novo. Sem ele nada funciona.';
  else if (!c.version) detail = 'Encontrei o programa, mas ele não abriu. Reinstale o Claude Code.';
  else if (c.loggedIn === false) detail = `v${c.version} · login não feito. Rode claude login no terminal.`;
  else detail = [`v${c.version}`, c.loggedIn ? 'login feito' : 'login não confirmado'].join(' · ');
  return (
    <Row
      mark={mark}
      title="Claude Code"
      tag="Obrigatório"
      detail={detail}
      mono={c.path ?? undefined}
      actions={
        mark === 'warn' && <Button size="sm" onClick={() => void openComponentLink('claude')}>Como instalar</Button>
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
          <Button size="sm" onClick={() => onGoTo('integracoes')}>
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
    <Section
      title="Controle de tela"
      note="O controle próprio usa o seu mouse e teclado de verdade. O cua-driver age por trás das janelas, então você pode continuar usando o PC; quando ele está instalado, os agentes usam ele."
    >
      <Row
        mark={s.ownControl ? 'ok' : 'na'}
        title="Controle próprio"
        detail={
          s.ownControl
            ? 'Windows · print, clique, teclado'
            : s.cua.installed && s.cuaWorks
              ? 'Não existe neste sistema · aqui o controle de tela funciona pelo cua-driver, logo abaixo'
              : 'Não existe neste sistema · instale o cua-driver abaixo para os agentes controlarem a tela'
        }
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
    </Section>
  );
}

function BuildSection({ report }: { report: Report }) {
  const missing = report.build.filter((t) => !t.ok).length;
  const ready = report.build.length - missing;
  const [open, setOpen] = useState(missing > 0);
  return (
    <section className={styles.section}>
      <h3 className={styles.sectionTitle}>
        <button type="button" className={styles.sectionToggle} aria-expanded={open} onClick={() => setOpen((v) => !v)}>
          <svg className={`${styles.chev} ${open ? styles.chevOpen : ''}`} width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M9 6l6 6-6 6" />
          </svg>
          Para compilar o Claudios
          <span className={`${styles.toggleSummary} ${missing ? styles.summaryWarn : ''}`}>
            {missing ? `falta ${missing}` : `${ready} de ${report.build.length} prontos`}
          </span>
        </button>
      </h3>
      {open && (
        <div className={styles.box}>
          {report.build.map((t) => (
            <Row
              key={t.id}
              mark={t.ok ? 'ok' : 'todo'}
              title={t.label}
              detail={t.ok ? (t.version ? `v${t.version}` : 'instalado') : t.hint}
              actions={
                !t.ok && t.link && (
                  <Button size="sm" onClick={() => void openComponentLink(t.link!)}>Baixar</Button>
                )
              }
            />
          ))}
          <p className={styles.note}>
            Se o app está aberto, você já compilou. Isto importa quando algo some (por exemplo, numa atualização) e para
            compilar o motor de voz com GPU, que usa o compilador e o CMake.
          </p>
        </div>
      )}
    </section>
  );
}
