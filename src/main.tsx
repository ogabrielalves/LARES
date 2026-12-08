import '@/utils/migrateStorage';
import React from 'react';
import ReactDOM from 'react-dom/client';
import { getCurrentWindow } from '@tauri-apps/api/window';
import '@fontsource-variable/inter';
import '@fontsource-variable/bricolage-grotesque';
import '@/styles/tokens.css';
import '@/styles/global.css';
import { App } from '@/app/App';
import { Island } from '@/island/Island';
import { Dock } from '@/island/Dock';
import { DOCK_LABEL, ISLAND_LABEL } from '@/services/island';
import { installErrorLogging } from '@/services/logs';
import { installRoundedWindow } from '@/utils/roundedWindow';

// A mesma página serve as três janelas: o app, a ilha do topo e o dock lateral.
const label = (() => {
  try {
    return getCurrentWindow().label;
  } catch {
    return 'main';
  }
})();

installErrorLogging(label);
if (label === 'main') installRoundedWindow();

// No Windows o WebView2 aplica "reduzir movimento" do sistema e apagava as animações do app; marca o
// sistema para o CSS ignorar essa preferência só lá (no Linux segue o comportamento de sempre).
if (/windows/i.test(navigator.userAgent)) document.documentElement.dataset.os = 'windows';

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>{label === ISLAND_LABEL ? <Island /> : label === DOCK_LABEL ? <Dock /> : <App />}</React.StrictMode>,
);
