import { useEffect, useId, useRef, useState } from "react";
import { ChevronsLeftRight, LoaderCircle } from "lucide-react";
import { Button } from "../ui/button";
import { bodyEditConfig } from "../../../config/body-editor";
import { cn } from "@libs/ui/utils/cn";
import type { ImageFileMetadata } from '../utils/image-file-metadata';

const PREVIEW_IDLE_TIMEOUT_MS = 30_000;

/** Actual source and saved output are separate images, unlike the promotional diptychs. */
export function BodyEditComparison({
  beforeSrc,
  afterSrc,
  beforeAlt,
  afterAlt,
  beforeLabel,
  afterLabel,
  controlLabel,
  hint,
  loadingLabel,
  loadErrorLabel,
  reloadLabel,
  className,
  frameClassName,
  onMetadataChange,
  onBlobReady,
  cachedBlob,
}: {
  beforeSrc: string | null;
  afterSrc: string;
  beforeAlt: string;
  afterAlt: string;
  beforeLabel: string;
  afterLabel: string;
  controlLabel: string;
  hint: string;
  loadingLabel: string;
  loadErrorLabel: string;
  reloadLabel: string;
  className?: string;
  frameClassName?: string;
  onMetadataChange?: (metadata: ImageFileMetadata | null) => void;
  onBlobReady?: (blob: Blob) => void;
  cachedBlob?: Blob;
}) {
  const [position, setPosition] = useState(50);
  const [imageState, setImageState] = useState<'loading' | 'loaded' | 'retrying' | 'failed'>('loading');
  const [attempt, setAttempt] = useState(0);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const automaticRetries = useRef(0);
  const hintId = useId();
  const fileInfo = useRef<{ mimeType: string; byteLength: number } | null>(null);
  const resultBlob = useRef<Blob | null>(null);
  function failImage() {
    if (automaticRetries.current < 2) {
      automaticRetries.current += 1;
      setImageState('retrying');
    } else setImageState('failed');
  }
  useEffect(() => {
    const controller = new AbortController();
    let disposed = false;
    let objectUrl: string | undefined;
    let idleTimer: number | undefined;
    function allowTimeForNextChunk() {
      window.clearTimeout(idleTimer);
      idleTimer = window.setTimeout(() => controller.abort(), PREVIEW_IDLE_TIMEOUT_MS);
    }
    setImageUrl(null);
    fileInfo.current = null;
    resultBlob.current = null;
    onMetadataChange?.(null);
    setImageState('loading');
    // Private dynamic API paths must be fetched with the session. In Node dev,
    // Nitro routes direct <img> requests to the static asset middleware instead.
    void (async () => {
      try {
        // Let a discarded development effect clean up before starting its request.
        await Promise.resolve();
        if (disposed) return;
        let blob = cachedBlob;
        if (!blob) {
          allowTimeForNextChunk();
          const response = await fetch(afterSrc, { credentials: 'same-origin', cache: 'no-store', signal: controller.signal });
          const mime = response.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() ?? '';
          if (!response.ok || !response.body || !(bodyEditConfig.allowedMimeTypes as readonly string[]).includes(mime)
            || Number(response.headers.get('Content-Length')) > bodyEditConfig.maxOutputBytes) throw new Error('RESULT_UNAVAILABLE');
          allowTimeForNextChunk();
          let bytesReceived = 0;
          const checkedBody = response.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
            transform(chunk, output) {
              if (!chunk.byteLength) return;
              bytesReceived += chunk.byteLength;
              if (bytesReceived > bodyEditConfig.maxOutputBytes) throw new Error('RESULT_UNAVAILABLE');
              allowTimeForNextChunk();
              output.enqueue(chunk);
            },
          }), { signal: controller.signal });
          blob = await new Response(checkedBody, { headers: { 'Content-Type': mime } }).blob();
        }
        const mime = blob.type.split(';')[0].trim().toLowerCase();
        if (!blob.size || blob.size > bodyEditConfig.maxOutputBytes
          || !(bodyEditConfig.allowedMimeTypes as readonly string[]).includes(mime)) throw new Error('RESULT_UNAVAILABLE');
        if (disposed) return;
        fileInfo.current = { mimeType: mime, byteLength: blob.size };
        resultBlob.current = blob;
        objectUrl = URL.createObjectURL(blob);
        setImageUrl(objectUrl);
      } catch {
        controller.abort();
        if (!disposed) failImage();
      } finally { window.clearTimeout(idleTimer); }
    })();
    return () => {
      disposed = true;
      window.clearTimeout(idleTimer);
      controller.abort();
      resultBlob.current = null;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [afterSrc, attempt, cachedBlob]);
  useEffect(() => {
    if (imageState !== 'retrying') return;
    const timer = setTimeout(() => {
      setAttempt(value => value + 1);
      setImageState('loading');
    }, automaticRetries.current * 1000);
    return () => clearTimeout(timer);
  }, [imageState]);
  // Retry only the existing private result GET, never the billable edit request.
  const loaded = imageState === 'loaded';
  return (
    <div className={className}>
      <div data-result-frame className={cn("relative isolate h-80 overflow-hidden rounded-2xl bg-muted has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-ring/70 sm:h-[420px]", frameClassName)} aria-busy={imageState === 'loading' || imageState === 'retrying'}>
        {imageUrl && <img
          key={attempt}
          src={imageUrl}
          data-result-source={afterSrc}
          alt={afterAlt}
          className={`h-full w-full object-contain ${loaded ? '' : 'opacity-0'}`}
          onLoad={event => {
            setImageState('loaded');
            if (fileInfo.current) onMetadataChange?.({ ...fileInfo.current, width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight });
            if (resultBlob.current) onBlobReady?.(resultBlob.current);
          }}
          onError={() => { onMetadataChange?.(null); failImage(); }}
        />}
        {!loaded && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center text-sm text-muted-foreground">
            {imageState === 'failed' ? (
              <>
                <p role="alert">{loadErrorLabel}</p>
                <Button type="button" variant="outline" className="rounded-full" onClick={() => {
                  automaticRetries.current = 0;
                  setAttempt(value => value + 1);
                  setImageState('loading');
                }}>{reloadLabel}</Button>
              </>
            ) : (
              <>
                <LoaderCircle className="size-6 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                <p role="status">{loadingLabel}</p>
              </>
            )}
          </div>
        )}
        {beforeSrc && loaded && (
          <>
            <div
              className="absolute inset-0"
              style={{ clipPath: `inset(0 ${100 - position}% 0 0)` }}
              data-result-before
            >
              <img
                src={beforeSrc}
                alt={beforeAlt}
                className="h-full w-full object-contain"
              />
            </div>
            <div
              className="pointer-events-none absolute inset-y-0 w-0.5 bg-white"
              style={{ left: `${position}%` }}
              aria-hidden="true"
            >
              <span className="absolute left-1/2 top-1/2 flex size-10 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white text-[#292336] shadow">
                <ChevronsLeftRight className="size-5" />
              </span>
            </div>
            <div
              className="pointer-events-none absolute inset-x-0 top-3 flex justify-between gap-2 px-3 text-xs font-semibold"
              aria-hidden="true"
            >
              <span
                className="rounded-full bg-white px-3 py-1.5 text-[#292336]"
                style={{ visibility: position === 0 ? "hidden" : undefined }}
              >
                {beforeLabel}
              </span>
              <span
                className="rounded-full bg-white px-3 py-1.5 text-[#292336]"
                style={{ visibility: position === 100 ? "hidden" : undefined }}
              >
                {afterLabel}
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={position}
              onChange={(event) => setPosition(Number(event.target.value))}
              aria-label={controlLabel}
              aria-describedby={hintId}
              aria-valuetext={`${position}% ${beforeLabel}`}
              className="absolute inset-0 h-full w-full cursor-ew-resize opacity-0"
            />
          </>
        )}
      </div>
      {beforeSrc && loaded && (
        <p
          id={hintId}
          className="mt-2 text-center text-xs text-muted-foreground"
        >
          {hint}
        </p>
      )}
    </div>
  );
}
