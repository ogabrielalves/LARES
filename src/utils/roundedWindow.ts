import { getCurrentWindow } from '@tauri-apps/api/window';

const GAP = 16;

export const windowGap = () => (document.documentElement.hasAttribute('data-rounded') ? GAP : 0);

export const frameWidth = () => window.innerWidth - 2 * windowGap();

export const frameHeight = () => window.innerHeight - 2 * windowGap();

export function installRoundedWindow() {
  if (!/linux/i.test(navigator.userAgent) || !('__TAURI_INTERNALS__' in window)) return;
  const win = getCurrentWindow();
  const sync = async () => {
    const maximized = await win.isMaximized();
    document.documentElement.toggleAttribute('data-rounded', !maximized);
  };
  void sync();
  void win.onResized(() => void sync());
}
