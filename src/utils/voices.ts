export type Voice = { id: string; name: string; group: 'Masculinas' | 'Femininas' };

/** Vozes do Fish Audio escolhidas para o app. */
export const VOICES: Voice[] = [
  { id: '82d13948027e4be69892dd3d0104e681', name: 'Jarvis', group: 'Masculinas' },
  { id: '96a2c896ed7846848cdd83e484b23eb3', name: 'Satoru Gojo', group: 'Masculinas' },
  { id: 'ff64e0149a7046fba967896da013793f', name: 'Toji', group: 'Masculinas' },
  { id: 'b2966fe298c342a3b6fe6c575ea9c6a6', name: 'Denji', group: 'Masculinas' },
  { id: 'bea4464e6a3e4f6a9269ae42f9cabe24', name: 'Tomioka', group: 'Masculinas' },
  { id: '67d84eb9b69d434eb45c92be05598ad1', name: 'Coraline', group: 'Femininas' },
  { id: '90689f3a566747a994945e907d59e1e5', name: 'Monika', group: 'Femininas' },
  { id: 'd075373d4c584273b71f38d3148600c3', name: 'Katharine Pierce', group: 'Femininas' },
  { id: 'c82a95cdad084a33848d095bf28a3429', name: 'Nico Robin', group: 'Femininas' },
  { id: 'fcc0fb727beb481890006b2996f26bec', name: 'Rem', group: 'Femininas' },
];

/** Vozes que saíram da lista -> a que ficou no lugar (agentes antigos continuam com uma voz parecida). */
export const REPLACED_VOICES: Record<string, string> = {
  '0784aeee9fb14ef8a7d1e50e45809ebf': 'bea4464e6a3e4f6a9269ae42f9cabe24', // Cartman -> Tomioka
};

export const DEFAULT_VOICE_ID = VOICES[0].id;

export const voiceName = (id: string) => VOICES.find((v) => v.id === id)?.name ?? 'Voz';
