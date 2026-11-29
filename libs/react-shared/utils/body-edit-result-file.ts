import { bodyEditConfig, BODY_EDIT_MODES, normalizeBodyEditIntensity, type BodyEditMode } from '../../../config/body-editor';
import { normalizeBodyEditFocus } from '../../../config/body-editor-focus';

/** Keep output pixels intact; encode oversized reference inputs within the upload limit. */
export async function loadBodyEditResultFile(input: { imageUrl: string; jobId: string; origin: string; signal: AbortSignal }): Promise<File> {
  const url = new URL(input.imageUrl, input.origin);
  if (url.origin !== input.origin) throw new Error('RESULT_UNAVAILABLE');
  url.searchParams.set('continue', '1');
  const response = await fetch(url, { credentials: 'same-origin', cache: 'no-store', signal: input.signal });
  if (response.status === 401) throw new Error('UNAUTHORIZED');
  if (response.status === 402) throw new Error('INSUFFICIENT_CREDITS');
  const mimeType = response.headers.get('Content-Type')?.split(';')[0] ?? '';
  if (!response.ok || !(bodyEditConfig.allowedMimeTypes as readonly string[]).includes(mimeType)
    || Number(response.headers.get('Content-Length')) > bodyEditConfig.maxOutputBytes) throw new Error('RESULT_UNAVAILABLE');
  const blob = await response.blob();
  if (!blob.size || blob.size > bodyEditConfig.maxOutputBytes) throw new Error('RESULT_UNAVAILABLE');
  input.signal.throwIfAborted();
  const bitmap = await createImageBitmap(blob);
  let canvas: HTMLCanvasElement | undefined;
  try {
    input.signal.throwIfAborted();
    if (!bitmap.width || !bitmap.height) throw new Error('RESULT_UNAVAILABLE');
    if (blob.size <= bodyEditConfig.maxInputBytes) {
      return new File([blob], `ai-body-edit-${input.jobId}.${mimeType.slice('image/'.length)}`, { type: mimeType });
    }
    // This is only the next request's reference. Stored/downloaded output is unchanged.
    canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('RESULT_UNAVAILABLE');
    context.drawImage(bitmap, 0, 0);
    for (const quality of [0.95, 0.9, 0.85, 0.75]) {
      input.signal.throwIfAborted();
      const reference = await new Promise<Blob | null>((resolve) => canvas!.toBlob(resolve, 'image/webp', quality));
      input.signal.throwIfAborted();
      if (reference?.type === 'image/webp' && reference.size > 0 && reference.size <= bodyEditConfig.maxInputBytes) {
        return new File([reference], `ai-body-edit-${input.jobId}.webp`, { type: 'image/webp' });
      }
    }
    throw new Error('RESULT_UNAVAILABLE');
  } finally {
    bitmap.close();
    if (canvas) { canvas.width = 0; canvas.height = 0; }
  }
}

/** History provides the authorized job ID; settings come from its private server DTO. */
export async function loadSavedBodyEdit(input: { jobId: string; origin: string; signal: AbortSignal }) {
  const response = await fetch(`/api/body-edit/${input.jobId}`, { credentials: 'same-origin', cache: 'no-store', signal: input.signal });
  if (response.status === 401) throw new Error('UNAUTHORIZED');
  const body = await response.json();
  if (!response.ok || body.jobId !== input.jobId || body.status !== 'succeeded'
    || !BODY_EDIT_MODES.includes(body.result?.mode) || typeof body.result?.imageUrl !== 'string') throw new Error('RESULT_UNAVAILABLE');
  const intensity = normalizeBodyEditIntensity(body.result.intensity);
  const focus = normalizeBodyEditFocus(body.result.focus, body.result.mode);
  const file = await loadBodyEditResultFile({ ...input, imageUrl: body.result.imageUrl });
  return { file, mode: body.result.mode as BodyEditMode, intensity, ...(focus ? { focus } : {}) };
}
