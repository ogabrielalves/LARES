import { savePastedImage } from '@/services/agents';

const EXT: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp' };

/** Extensão de um tipo de imagem aceito, ou `null` (BMP e afins viram PNG no navegador ao colar). */
export const imageExt = (type: string): string | null => EXT[type] ?? (type.startsWith('image/') ? 'png' : null);

/** Guarda uma imagem colada num arquivo e devolve o caminho. */
export async function savePastedBlob(blob: Blob): Promise<string> {
  const ext = imageExt(blob.type) ?? 'png';
  return savePastedImage(new Uint8Array(await blob.arrayBuffer()), ext);
}

/** Imagem na área de transferência (a que o usuário copiou), se houver. Pode pedir permissão ao sistema. */
export async function clipboardImage(): Promise<Blob | null> {
  try {
    for (const item of await navigator.clipboard.read()) {
      const type = item.types.find((t) => t.startsWith('image/'));
      if (type) return await item.getType(type);
    }
  } catch {
    /* sem permissão ou sem imagem */
  }
  return null;
}
