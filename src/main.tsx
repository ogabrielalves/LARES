import React from 'react';
import ReactDOM from 'react-dom/client';
import { getCurrentWindow } from '@tauri-apps/api/window';
import '@fontsource-variable/inter';
import '@fontsource-variable/bricolage-grotesque';
import '@/styles/tokens.css';
import '@/styles/global.css';
import { App } from '@/app/App';
import { Island } from '@/island/Island';
import { ISLAND_LABEL } from '@/services/island';

// A mesma página serve as duas janelas: o app e a ilha de status do topo da tela.
const isIsland = (() => {
  try {
    return getCurrentWindow().label === ISLAND_LABEL;
  } catch {
    return false;
  }
})();

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>{isIsland ? <Island /> : <App />}</React.StrictMode>,
);
