import type { ImageAttachment } from '../api/types';

export const fileToBase64 = (file: File): Promise<{ mimeType: string; data: string }> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = () => {
      const result = reader.result as string;
      const mimeType = result.split(';')[0].split(':')[1];
      const data = result.split(',')[1];
      resolve({ mimeType, data });
    };
    reader.onerror = () => reject(reader.error ?? new Error('Falha ao ler imagem'));
  });

const MAX_DIMENSION = 2048;

/**
 * Converte para um MIME aceito pelo modelo quando necessário e limita a resolução
 * para manter o payload dentro dos limites de contexto dos provedores do Go.
 */
export async function prepareImage(
  file: File,
  acceptedMimeTypes?: string[],
): Promise<ImageAttachment & { preview: string }> {
  const needsConversion =
    !acceptedMimeTypes ||
    acceptedMimeTypes.length === 0 ||
    !acceptedMimeTypes.includes(file.type);

  if (!needsConversion) {
    const { mimeType, data } = await fileToBase64(file);
    return { mimeType, data, preview: `data:${mimeType};base64,${data}` };
  }

  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_DIMENSION / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas indisponível para converter a imagem');
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();

  const target = acceptedMimeTypes?.includes('image/jpeg') ? 'image/jpeg' : 'image/png';
  const dataUrl = canvas.toDataURL(target, 0.88);
  return {
    mimeType: target,
    data: dataUrl.split(',')[1],
    preview: dataUrl,
  };
}
