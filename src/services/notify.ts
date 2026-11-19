// Notificações do sistema (só quando a janela do Claudios não está em foco).
import { isPermissionGranted, requestPermission, sendNotification } from '@tauri-apps/plugin-notification';
import { useSettingsStore } from '@/stores/settingsStore';

export async function notify(title: string, body: string) {
  if (!useSettingsStore.getState().notifications) return;
  if (document.hasFocus()) return;
  try {
    let ok = await isPermissionGranted();
    if (!ok) ok = (await requestPermission()) === 'granted';
    if (ok) sendNotification({ title, body: body.slice(0, 140) });
  } catch {
    /* sem notificação: tudo bem */
  }
}
