import { create } from 'zustand';
import { errorMessage } from '@/services/agents';
import {
  checkComponents,
  installComponent,
  onComponentProgress,
  removeComponent,
  runBenchmark,
  setWhisperChoice,
  type Bench,
  type ComponentId,
  type EngineId,
  type ModelId,
  type Report,
} from '@/services/components';

type Job = { percent: number; stage: string };

type ComponentsState = {
  report: Report | null;
  checking: boolean;
  checkError: string;
  /** Instalações em andamento, por id. */
  jobs: Record<string, Job>;
  /** Último erro de cada instalação. */
  errors: Record<string, string>;
  /** Instalação esperando confirmação (mostra tamanho, licença, origem). */
  confirmId: ComponentId | null;
  ask: (id: ComponentId | null) => void;
  bench: Bench | null;
  benchRunning: boolean;
  benchError: string;
  check: () => Promise<void>;
  install: (id: ComponentId) => Promise<void>;
  remove: (id: ComponentId) => Promise<number | null>;
  choose: (engine: EngineId, model: ModelId) => Promise<void>;
  benchmark: () => Promise<void>;
  clearError: (id: string) => void;
};

let listening = false;

/**
 * Estado da aba Componentes. Fica fora da aba para que uma instalação longa
 * continue aparecendo ao trocar de aba ou fechar e abrir as Configurações.
 */
export const useComponentsStore = create<ComponentsState>((set, get) => {
  const listenOnce = () => {
    if (listening) return;
    listening = true;
    void onComponentProgress(({ id, percent, stage }) => {
      if (id === 'bench') return;
      set((s) => (s.jobs[id] ? { jobs: { ...s.jobs, [id]: { percent, stage } } } : {}));
    });
  };

  return {
    report: null,
    checking: false,
    checkError: '',
    jobs: {},
    errors: {},
    confirmId: null,
    ask: (id) => set({ confirmId: id }),
    bench: null,
    benchRunning: false,
    benchError: '',

    check: async () => {
      if (get().checking) return;
      set({ checking: true, checkError: '' });
      try {
        set({ report: await checkComponents() });
      } catch (e) {
        set({ checkError: errorMessage(e) });
      } finally {
        set({ checking: false });
      }
    },

    install: async (id) => {
      listenOnce();
      if (get().jobs[id]) return;
      set({ confirmId: null });
      set((s) => {
        const errors = { ...s.errors };
        delete errors[id];
        return { jobs: { ...s.jobs, [id]: { percent: 0, stage: 'Começando' } }, errors };
      });
      try {
        await installComponent(id);
      } catch (e) {
        set((s) => ({ errors: { ...s.errors, [id]: errorMessage(e) } }));
      } finally {
        set((s) => {
          const jobs = { ...s.jobs };
          delete jobs[id];
          return { jobs };
        });
        await get().check();
      }
    },

    remove: async (id) => {
      try {
        const freed = await removeComponent(id);
        await get().check();
        return freed;
      } catch (e) {
        set((s) => ({ errors: { ...s.errors, [id]: errorMessage(e) } }));
        return null;
      }
    },

    choose: async (engine, model) => {
      try {
        await setWhisperChoice(engine, model);
      } catch (e) {
        set({ benchError: errorMessage(e) });
      }
      await get().check();
    },

    benchmark: async () => {
      if (get().benchRunning) return;
      set({ benchRunning: true, benchError: '', bench: null });
      try {
        set({ bench: await runBenchmark() });
      } catch (e) {
        set({ benchError: errorMessage(e) });
      } finally {
        set({ benchRunning: false });
      }
    },

    clearError: (id) =>
      set((s) => {
        const errors = { ...s.errors };
        delete errors[id];
        return { errors };
      }),
  };
});
