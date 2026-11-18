export type Voice = { id: string; name: string; group: 'Masculinas' | 'Femininas' };

/** Vozes do Fish Audio escolhidas para o app. */
export const VOICES: Voice[] = [
  { id: '82d13948027e4be69892dd3d0104e681', name: 'Jarvis', group: 'Masculinas' },
  { id: '96a2c896ed7846848cdd83e484b23eb3', name: 'Satoru Gojo', group: 'Masculinas' },
  { id: '4e8e6f7ce2b4444bacdc8b9f47922657', name: 'L', group: 'Masculinas' },
  { id: '7c29d3e923b44be1b3de8f40581819ef', name: 'Homem Aranha', group: 'Masculinas' },
  { id: '67d84eb9b69d434eb45c92be05598ad1', name: 'Coraline', group: 'Femininas' },
  { id: '5ff77a8b3143479f99f73ae6d2c88b09', name: 'Camila Fabri', group: 'Femininas' },
  { id: 'd075373d4c584273b71f38d3148600c3', name: 'Katharine Pierce', group: 'Femininas' },
  { id: 'c82a95cdad084a33848d095bf28a3429', name: 'Nico Robin', group: 'Femininas' },
];

export const DEFAULT_VOICE_ID = VOICES[0].id;

export const voiceName = (id: string) => VOICES.find((v) => v.id === id)?.name ?? 'Voz';
