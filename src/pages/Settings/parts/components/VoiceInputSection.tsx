import { Button } from '@/components/atoms/Button';
import { Icon } from '@/components/atoms/Icon';
import { openComponentLink, type EngineId, type ModelId, type Report } from '@/services/components';
import { useComponentsStore } from '@/stores/componentsStore';
import { ENGINE_LABEL, MODEL_LABEL, MODEL_NOTE, formatBytes, formatSeconds, gpuPlan } from './logic';
import { CopyCommand, InstallButton, JobStatus, RemoveMenu, Row, Section, Segmented } from './Parts';
import styles from './Components.module.css';

type Props = { report: Report; onNotice: (text: string) => void };

/** Voz · ouvir você: motor de transcrição, aceleração por GPU, modelos e teste de velocidade. */
export function VoiceInputSection({ report, onNotice }: Props) {
  const w = report.whisper;
  const choose = useComponentsStore((s) => s.choose);
  const engine = (id: EngineId) => w.engines.find((e) => e.id === id)!;
  const cpu = engine('cpu');
  const installedEngines = w.engines.filter((e) => e.installed && e.works);
  const installedModels = w.models.filter((m) => m.installed);
  const active = w.active;
  const plan = gpuPlan(report);
  const removed = (what: string) => (freed: number) => onNotice(`${what} removido · ${formatBytes(freed)} liberados`);

  const engineDetail = active
    ? `whisper.cpp ${w.version} · rodando ${active.engine === 'cpu' ? 'na CPU' : `na ${ENGINE_LABEL[active.engine]}`}`
    : cpu.installed
      ? `whisper.cpp ${w.version}`
      : 'Não instalado · usado para ditar pelo microfone';

  return (
    <Section title="Voz · ouvir você">
      <Row
        mark={cpu.installed ? (cpu.works ? 'ok' : 'warn') : installedEngines.length ? 'ok' : 'opt'}
        title="Motor de transcrição"
        detail={cpu.installed && !cpu.works ? `O programa não abre (${cpu.error}).` : engineDetail}
        actions={
          <>
            {installedEngines.length > 1 && active && (
              <Segmented
                label="Onde a transcrição roda"
                value={active.engine}
                options={installedEngines.map((e) => ({ id: e.id, label: e.id === 'cpu' ? 'CPU' : 'GPU' + (installedEngines.filter((x) => x.id !== 'cpu').length > 1 ? ` (${e.id === 'cuda' ? 'CUDA' : 'Vulkan'})` : '') }))}
                onChange={(id) => void choose(id, active.model)}
              />
            )}
            {!cpu.installed && <InstallButton id="engine:cpu" />}
            {cpu.installed && !cpu.works && <InstallButton id="engine:cpu" label="Corrigir" />}
          </>
        }
      >
        <JobStatus id="engine:cpu" report={report} />
      </Row>

      <GpuRows report={report} planText={plan.text} planMark={plan.mark} options={plan.options} onRemoved={removed} />

      {w.models.map((m, index) => {
        const isActive = active?.model === m.id;
        const broken = m.installed && !m.intact;
        const title = isActive || (!active && index === 0) ? 'Modelo' : 'Outros modelos';
        return (
          <Row
            key={m.id}
            mark={broken ? 'warn' : m.installed ? 'ok' : undefined}
            title={title}
            detail={
              broken
                ? `${MODEL_LABEL[m.id]} · arquivo incompleto (${formatBytes(m.sizeBytes)} de ${formatBytes(m.expectedBytes)})`
                : `${MODEL_LABEL[m.id]} · ${formatBytes(m.expectedBytes)} · ${MODEL_NOTE[m.id]}`
            }
            actions={
              <>
                {isActive && installedModels.length > 1 && (
                  <Segmented<ModelId>
                    label="Modelo"
                    value={m.id}
                    options={installedModels.map((x) => ({ id: x.id, label: MODEL_LABEL[x.id] }))}
                    onChange={(id) => void choose(active!.engine, id)}
                  />
                )}
                {!m.installed && <InstallButton id={`model:${m.id}`} label="Baixar" />}
                {broken && <InstallButton id={`model:${m.id}`} label="Corrigir" />}
                {m.installed && (
                  <RemoveMenu id={`model:${m.id}`} bytesLabel={formatBytes(m.sizeBytes)} onRemoved={removed(`Modelo ${MODEL_LABEL[m.id]}`)} />
                )}
              </>
            }
          >
            <JobStatus id={`model:${m.id}`} report={report} />
          </Row>
        );
      })}

      <BenchArea report={report} />
    </Section>
  );
}

type GpuRowsProps = {
  report: Report;
  planText: string;
  planMark: ReturnType<typeof gpuPlan>['mark'];
  options: ('vulkan' | 'cuda')[];
  onRemoved: (what: string) => (freed: number) => void;
};

function GpuRows({ report, planText, planMark, options, onRemoved }: GpuRowsProps) {
  const w = report.whisper;
  const linux = report.platform !== 'windows';
  const sdk = w.vulkanSdk;
  const vulkan = w.engines.find((e) => e.id === 'vulkan')!;
  const cuda = w.engines.find((e) => e.id === 'cuda')!;
  const both = options.length > 1;

  return (
    <Row mark={planMark} title="Aceleração por GPU" detail={planText}>
      {options.includes('vulkan') && (
        <>
          {both && <div className={styles.step}><span className={styles.stepText}><strong>Vulkan (compila)</strong></span><span /></div>}
          {vulkan.installed ? (
            <div className={styles.step}>
              <span className={styles.stepText}>
                {vulkan.works ? <span className={styles.good}>✓ Motor Vulkan instalado</span> : <span className={styles.bad}>⚠ Motor Vulkan não abre ({vulkan.error})</span>}
                {' · '}{formatBytes(vulkan.sizeBytes)}
              </span>
              <span className={styles.rowActions}>
                {!vulkan.works && <InstallButton id="engine:vulkan" label="Corrigir" disabled={!sdk.installed} />}
                <RemoveMenu id="engine:vulkan" bytesLabel={formatBytes(vulkan.sizeBytes)} onRemoved={onRemoved('Motor Vulkan')} />
              </span>
            </div>
          ) : (
            <>
              <div className={styles.step}>
                <span className={styles.stepText}>
                  Precisa de: <strong>Vulkan SDK</strong>{' '}
                  {sdk.installed ? (
                    <span className={styles.good}>✓ {sdk.version ?? 'instalado'}</span>
                  ) : (
                    <span className={styles.bad}>✗ não instalado{linux ? '' : ` (~${formatBytes(w.vulkanSdkBytes)})`}</span>
                  )}
                </span>
                <span className={styles.rowActions}>
                  {!sdk.installed && !linux && <InstallButton id="vulkanSdk" />}
                  {!sdk.installed && linux && (
                    <Button size="sm" variant="ghost" onClick={() => void openComponentLink('vulkan')}>Sobre</Button>
                  )}
                </span>
              </div>
              {!sdk.installed && linux && (
                <div className={styles.step}>
                  <CopyCommand command={w.vulkanLinuxCommand} />
                  <span />
                </div>
              )}
              <JobStatus id="vulkanSdk" report={report} />
              {w.buildMissing.length > 0 && (
                <div className={styles.step}>
                  <span className={styles.stepText}>
                    Precisa de: <strong>{w.buildMissing.join(', ')}</strong> <span className={styles.bad}>✗</span>
                  </span>
                  {!linux && (
                    <Button size="sm" variant="ghost" onClick={() => void openComponentLink('buildtools')}>Baixar</Button>
                  )}
                </div>
              )}
              <div className={styles.step}>
                <span className={styles.stepText}>Depois: compilar o motor com GPU (~3 min)</span>
                <InstallButton id="engine:vulkan" label="Ativar GPU" variant="primary" disabled={!sdk.installed || w.buildMissing.length > 0} />
              </div>
            </>
          )}
          <JobStatus id="engine:vulkan" report={report} />
        </>
      )}
      {options.includes('cuda') && (
        <>
          <div className={styles.step}>
            <span className={styles.stepText}>
              <strong>CUDA pronto (só baixar)</strong>
              {cuda.installed
                ? cuda.works
                  ? <> · <span className={styles.good}>✓ instalado</span> · {formatBytes(cuda.sizeBytes)}</>
                  : <> · <span className={styles.bad}>⚠ não abre ({cuda.error})</span></>
                : ` · ${formatBytes(w.cudaBytes)}`}
            </span>
            <span className={styles.rowActions}>
              {!cuda.installed && <InstallButton id="engine:cuda" label="Baixar" />}
              {cuda.installed && !cuda.works && <InstallButton id="engine:cuda" label="Corrigir" />}
              {cuda.installed && <RemoveMenu id="engine:cuda" bytesLabel={formatBytes(cuda.sizeBytes)} onRemoved={onRemoved('Motor CUDA')} />}
            </span>
          </div>
          <JobStatus id="engine:cuda" report={report} />
        </>
      )}
    </Row>
  );
}

function BenchArea({ report }: { report: Report }) {
  const { bench, benchRunning, benchError, benchmark, choose } = useComponentsStore();
  const w = report.whisper;
  const canRun = w.engines.some((e) => e.installed && e.works) && w.models.some((m) => m.intact);
  return (
    <div className={styles.bench}>
      <div>
        <Button size="sm" disabled={!canRun || benchRunning} onClick={() => void benchmark()} icon={benchRunning ? <span className={styles.spin} aria-hidden="true" /> : <Icon name="play" size={14} />}>
          {benchRunning ? 'Testando… (cada combinação roda duas vezes)' : 'Testar velocidade no meu PC'}
        </Button>
      </div>
      {!canRun && <span className={styles.infoMuted}>Instale o motor e um modelo para testar.</span>}
      {benchError && <span className={styles.bad} role="alert">{benchError}</span>}
      {bench && (
        <>
          {bench.results.map((r, i) => {
            const isBest = bench.best === i;
            const inUse = w.active?.engine === r.engine && w.active?.model === r.model;
            const fellBack = r.engine !== 'cpu' && !r.error && !r.gpuUsed;
            return (
              <div key={`${r.engine}-${r.model}`} className={styles.benchRow}>
                <span>{MODEL_LABEL[r.model]} · {r.engine === 'cpu' ? 'CPU' : 'GPU'}</span>
                <span>{r.seconds !== null ? `${formatSeconds(r.seconds)} por frase` : '—'}</span>
                <span className={isBest ? styles.benchBest : styles.infoMuted}>
                  {r.error ? `erro: ${r.error}` : fellBack ? 'a placa não foi usada (rodou na CPU)' : isBest ? '← melhor para você' : ''}
                </span>
                <span>
                  {isBest && !inUse && <Button size="sm" variant="primary" onClick={() => void choose(r.engine, r.model)}>Usar esta</Button>}
                  {inUse && <span className={styles.infoMuted}>em uso</span>}
                </span>
              </div>
            );
          })}
          <span className={styles.infoMuted}>Frase de exemplo de {formatSeconds(bench.sampleSeconds)}; o tempo inclui carregar o modelo, como acontece ao ditar.</span>
        </>
      )}
    </div>
  );
}
