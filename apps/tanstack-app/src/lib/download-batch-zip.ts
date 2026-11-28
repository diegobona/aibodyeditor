import { BODY_EDIT_BATCH_MAX_FILES, bodyEditConfig } from '../../../../config/body-editor';
import { Zip, ZipPassThrough } from 'fflate';

const DOWNLOAD_CONCURRENCY = 3;
const DOWNLOAD_IDLE_TIMEOUT_MS = 30_000;

const extensions = new Map([
  ['image/png', 'png'],
  ['image/jpeg', 'jpg'],
  ['image/webp', 'webp'],
]);

function archiveFilename(name: string, position: number, extension: string) {
  const basename = name.split(/[\\/]/).pop() ?? '';
  const stem = basename.replace(/\.[^.]*$/, '').normalize('NFC')
    .replace(/[<>:"|?*\p{Cc}\u202A-\u202E\u2066-\u2069]/gu, '_')
    .replace(/^[\s.]+|[\s.]+$/g, '');
  const shortName = Array.from(stem).slice(0, 60).join('') || 'photo';
  return String(position).padStart(2, '0') + '-' + shortName + '.' + extension;
}

function imageExtension(blob: Blob) {
  const extension = extensions.get(blob.type.split(';')[0].trim().toLowerCase());
  if (!extension || !blob.size || blob.size > bodyEditConfig.maxOutputBytes) {
    throw new Error('RESULT_UNAVAILABLE');
  }
  return extension;
}

async function fetchImageBlob(url: URL, controller: AbortController): Promise<Blob> {
  let timer: number | undefined;
  const resetIdleTimeout = () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => controller.abort(new Error('RESULT_TIMEOUT')), DOWNLOAD_IDLE_TIMEOUT_MS);
  };

  try {
    controller.signal.throwIfAborted();
    resetIdleTimeout();
    const response = await fetch(url, {
      credentials: 'same-origin', mode: 'same-origin', redirect: 'error', cache: 'no-store', signal: controller.signal,
    });
    const mime = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase() ?? '';
    if (!response.ok || !extensions.has(mime) || !response.body
      || Number(response.headers.get('content-length')) > bodyEditConfig.maxOutputBytes) {
      void response.body?.cancel().catch(() => undefined);
      throw new Error('RESULT_UNAVAILABLE');
    }

    resetIdleTimeout();
    let size = 0;
    const body = response.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, stream) {
        size += chunk.byteLength;
        if (size > bodyEditConfig.maxOutputBytes) throw new Error('RESULT_UNAVAILABLE');
        if (chunk.byteLength) resetIdleTimeout();
        stream.enqueue(chunk);
      },
    }), { signal: controller.signal });
    // Let the browser buffer the image in a Blob instead of retaining JS chunk arrays.
    const blob = await new Response(body, { headers: { 'Content-Type': mime } }).blob();
    imageExtension(blob);
    return blob;
  } finally {
    window.clearTimeout(timer);
  }
}

export async function downloadBatchZip(
  photos: readonly { name: string; downloadUrl: string; blob?: Blob }[],
  signal: AbortSignal,
  onProgress?: (progress: { done: number; total: number }) => void,
): Promise<void> {
  signal.throwIfAborted();
  if (!photos.length || photos.length > BODY_EDIT_BATCH_MAX_FILES) throw new Error('RESULT_UNAVAILABLE');
  const urls = photos.map((photo) => {
    const url = new URL(photo.downloadUrl, window.location.origin);
    if (url.origin !== window.location.origin) throw new Error('RESULT_UNAVAILABLE');
    if (photo.blob) imageExtension(photo.blob);
    return url;
  });
  const controller = new AbortController();
  const abort = () => controller.abort(signal.reason);
  signal.addEventListener('abort', abort, { once: true });
  if (signal.aborted) abort();

  try {
    const blobs = photos.map((photo) => photo.blob);
    const missing = photos.flatMap((photo, index) => photo.blob ? [] : [index]);
    let done = photos.length - missing.length;
    onProgress?.({ done, total: photos.length });
    let next = 0;
    const downloadNext = async () => {
      try {
        while (next < missing.length) {
          controller.signal.throwIfAborted();
          const index = missing[next++];
          blobs[index] = await fetchImageBlob(urls[index], controller);
          controller.signal.throwIfAborted();
          onProgress?.({ done: ++done, total: photos.length });
        }
      } catch (error) {
        controller.abort(error);
        throw error;
      }
    };
    // Wait for cancellation to settle too, so a retry cannot overlap failed downloads.
    await Promise.allSettled(Array.from({ length: Math.min(DOWNLOAD_CONCURRENCY, missing.length) }, downloadNext));
    controller.signal.throwIfAborted();

    controller.signal.throwIfAborted();
    const parts: Blob[] = [];
    const archive = new Zip((error, chunk) => {
      if (error) throw error;
      // Blob parts can be backed by the browser's storage as the batch grows.
      parts.push(new Blob([new Uint8Array(chunk)]));
    });

    for (const [index, photo] of photos.entries()) {
      controller.signal.throwIfAborted();
      const blob = blobs[index];
      if (!blob) throw new Error('RESULT_UNAVAILABLE');
      // These images are already compressed. Store their exact bytes in queue order.
      const entry = new ZipPassThrough(archiveFilename(photo.name, index + 1, imageExtension(blob)));
      archive.add(entry);
      const reader = blob.stream().getReader();
      try {
        while (true) {
          controller.signal.throwIfAborted();
          const { value, done: finished } = await reader.read();
          if (finished) break;
          entry.push(value);
        }
        entry.push(new Uint8Array(0), true);
      } catch (error) {
        await reader.cancel().catch(() => undefined);
        throw error;
      } finally {
        reader.releaseLock();
      }
      blobs[index] = undefined;
    }

    controller.signal.throwIfAborted();
    archive.end();
    const blobUrl = URL.createObjectURL(new Blob(parts, { type: 'application/zip' }));
    const link = document.createElement('a');
    link.href = blobUrl;
    link.download = 'ai-body-editor-photos.zip';
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(blobUrl), 30_000);
  } finally {
    signal.removeEventListener('abort', abort);
  }
}
