// Regras da aba Componentes (sem React): marcas de cada linha, recomendação de GPU e resumo.
import type { ComponentId, EngineId, Gpu, ModelId, Report } from '@/services/components';

/** ✓ pronto · ○ pendente · ! recomendado · ◌ opcional · ⚠ problema · — não existe aqui. */
export type Mark = 'ok' | 'todo' | 'rec' | 'opt' | 'warn' | 'na';

export const ENGINE_LABEL: Record<EngineId, string> = { cpu: 'CPU', vulkan: 'GPU (Vulkan)', cuda: 'GPU (CUDA)' };
export const MODEL_LABEL: Record<ModelId, string> = { small: 'Small', turbo: 'Turbo' };
export const MODEL_NOTE: Record<ModelId, string> = { small: 'rápido', turbo: 'mais preciso' };

export function formatBytes(bytes: number): string {
  if (bytes >= 1_000_000_000) return `${(bytes / 1_000_000_000).toFixed(1).replace('.', ',')} GB`;
  if (bytes >= 1_000_000) return `${Math.round(bytes / 1_000_000)} MB`;
  if (bytes >= 1000) return `${Math.round(bytes / 1000)} KB`;
  return `${bytes} B`;
}

export const formatSeconds = (s: number) => `${s.toFixed(1).replace('.', ',')} s`;

/** A placa principal: dedicada primeiro, depois a com mais memória. */
export function mainGpu(report: Report): Gpu | null {
  const gpus = [...report.machine.gpus];
  gpus.sort((a, b) => Number(b.discrete) - Number(a.discrete) || (b.vramGb ?? 0) - (a.vramGb ?? 0));
  return gpus[0] ?? null;
}

export const VENDOR_SITE: Record<string, { id: string; label: string }> = {
  amd: { id: 'amd', label: 'Site da AMD' },
  nvidia: { id: 'nvidia', label: 'Site da NVIDIA' },
  intel: { id: 'intel', label: 'Site da Intel' },
};

export type GpuPlan = {
  mark: Mark;
  /** Texto ao lado de "Aceleração por GPU". */
  text: string;
  /** Opções que existem para esta placa. */
  options: ('vulkan' | 'cuda')[];
};

/** O que a aba oferece de aceleração para a placa deste computador. */
export function gpuPlan(report: Report): GpuPlan {
  const w = report.whisper;
  const gpu = mainGpu(report);
  const gpuEngines = w.engines.filter((e) => e.id !== 'cpu' && e.installed);
  if (gpuEngines.some((e) => !e.works)) {
    return { mark: 'warn', text: 'O motor com GPU não abre. Reinstale para corrigir.', options: options(report, gpu) };
  }
  if (gpuEngines.length) {
    const inUse = w.active && w.active.engine !== 'cpu';
    return {
      mark: 'ok',
      text: inUse ? `Em uso${gpu ? ` na ${gpu.name}` : ''}` : 'Instalada, mas a CPU está escolhida',
      options: options(report, gpu),
    };
  }
  if (report.platform === 'macos' || !gpu) return { mark: 'na', text: 'Indisponível, usando a CPU', options: [] };
  if (gpu.discrete) return { mark: 'rec', text: `Recomendado para a sua ${gpu.name}`, options: options(report, gpu) };
  if (gpu.vendor === 'other') return { mark: 'na', text: 'Indisponível para esta placa, usando a CPU', options: [] };
  return { mark: 'opt', text: `Opcional · a ${gpu.name} pode ou não ser mais rápida que a CPU`, options: options(report, gpu) };
}

function options(report: Report, gpu: Gpu | null): ('vulkan' | 'cuda')[] {
  if (gpu?.vendor === 'nvidia' && report.platform === 'windows') return ['vulkan', 'cuda'];
  return ['vulkan'];
}

export type Summary = { problems: number; recommendations: number; text: string; headline: string; detail: string };

/** Marcas de todas as linhas, para o resumo do topo. */
export function marks(report: Report): Mark[] {
  const w = report.whisper;
  const out: Mark[] = [];
  out.push(claudeMark(report));
  const cpu = w.engines.find((e) => e.id === 'cpu');
  if (cpu?.installed && !cpu.works) out.push('warn');
  out.push(gpuPlan(report).mark);
  for (const m of w.models) if (m.installed && !m.intact) out.push('warn');
  out.push(fishMark(report));
  out.push(cuaMark(report));
  return out;
}

export function claudeMark(report: Report): Mark {
  const c = report.claude;
  return c.path && c.version && c.loggedIn !== false ? 'ok' : 'warn';
}

export function fishMark(report: Report): Mark {
  const s = report.fish.state;
  return s === 'ok' ? 'ok' : s === 'missing' ? 'opt' : 'warn';
}

export function cuaMark(report: Report): Mark {
  const c = report.screen.cua;
  if (c.installed) return report.screen.cuaWorks ? 'ok' : 'warn';
  return c.canInstall ? 'opt' : 'na';
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function summary(report: Report): Summary {
  const all = marks(report);
  const problems = all.filter((m) => m === 'warn').length;
  const recommendations = all.filter((m) => m === 'rec').length;
  const recText = recommendations
    ? `${plural(recommendations, 'recomendação', 'recomendações')} para deixar a voz mais rápida`
    : '';
  const text = problems
    ? [`⚠ ${plural(problems, 'problema', 'problemas')}`, recText].filter(Boolean).join(' · ')
    : ['Tudo pronto', recText].filter(Boolean).join(' · ');
  const headline = problems ? plural(problems, 'problema', 'problemas') : 'Tudo pronto';
  const detail = recText || (problems ? 'veja os itens marcados abaixo' : 'nada pendente');
  return { problems, recommendations, text, headline, detail };
}

/** Detalhes mostrados antes de cada instalação. */
export type InstallInfo = { title: string; size: string; license: string; source: string; admin: boolean; note?: string };

export function installInfo(id: ComponentId, report: Report): InstallInfo {
  const w = report.whisper;
  const linux = report.platform !== 'windows';
  const whisperSrc = 'github.com/ggml-org/whisper.cpp';
  switch (id) {
    case 'engine:cpu':
      return linux
        ? { title: 'Motor de transcrição', size: '~6 MB de código, compilado aqui', license: 'MIT', source: whisperSrc, admin: false, note: 'Precisa de cmake e g++.' }
        : { title: 'Motor de transcrição', size: '~8 MB', license: 'MIT', source: `${whisperSrc} (programa oficial)`, admin: false };
    case 'model:small':
    case 'model:turbo': {
      const m = w.models.find((x) => `model:${x.id}` === id);
      return {
        title: `Modelo ${MODEL_LABEL[id === 'model:small' ? 'small' : 'turbo']}`,
        size: formatBytes(m?.expectedBytes ?? 0),
        license: 'MIT',
        source: 'huggingface.co/ggerganov/whisper.cpp',
        admin: false,
      };
    }
    case 'vulkanSdk':
      return {
        title: 'Vulkan SDK',
        size: `~${formatBytes(w.vulkanSdkBytes)} para baixar`,
        license: 'Gratuito · licenças abertas (Apache 2.0 e outras)',
        source: 'vulkan.lunarg.com (LunarG, instalador oficial)',
        admin: true,
        note: 'Instala só o básico, na pasta padrão (C:\\VulkanSDK).',
      };
    case 'engine:vulkan':
      return {
        title: 'Motor com GPU (Vulkan)',
        size: '~6 MB de código; compila em ~3 min',
        license: 'MIT',
        source: whisperSrc,
        admin: false,
        note: linux ? 'Usa cmake, g++ e o Vulkan.' : 'Usa o Build Tools do Visual Studio, o CMake e o Vulkan SDK.',
      };
    case 'engine:cuda':
      return {
        title: 'Motor com GPU (CUDA)',
        size: formatBytes(w.cudaBytes),
        license: 'MIT (whisper.cpp) + bibliotecas CUDA da NVIDIA (licença da NVIDIA)',
        source: `${whisperSrc} (programa oficial)`,
        admin: false,
        note: 'Precisa de um driver NVIDIA recente (550 ou mais novo).',
      };
    case 'cua':
      return {
        title: 'cua-driver',
        size: 'definido pelo instalador oficial',
        license: 'MIT',
        source: 'cua.ai/driver (github.com/trycua/cua)',
        admin: false,
        note: 'Instala só para o seu usuário, sem iniciar com o sistema e com as estatísticas de uso desligadas.',
      };
  }
}

/** Barra do topo: quantos itens que contam (sem os opcionais) estão prontos. */
export function progress(report: Report): { ok: number; total: number } {
  const w = report.whisper;
  const engineOk = w.engines.some((e) => e.installed && e.works);
  const gpu = gpuPlan(report).mark;
  const items: boolean[] = [claudeMark(report) === 'ok', engineOk];
  if (gpu === 'ok' || gpu === 'rec' || gpu === 'warn') items.push(gpu === 'ok');
  for (const m of w.models) items.push(m.installed && m.intact);
  return { ok: items.filter(Boolean).length, total: items.length };
}
