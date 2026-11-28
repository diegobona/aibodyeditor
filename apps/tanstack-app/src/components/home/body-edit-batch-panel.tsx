import { useEffect, useRef, useState } from "react";
import { Download, Expand, Image as ImageIcon, LoaderCircle, X } from "lucide-react";
import { BodyEditComparison } from "@libs/react-shared/components/body-edit-comparison";
import type { BodyEditBatchItem, useBodyEditBatch } from "@libs/react-shared/hooks/use-body-edit-batch";
import { Button } from "@libs/react-shared/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@libs/react-shared/ui/dialog";
import { useTranslation } from "@/hooks/use-translation";
import { downloadBatchZip } from "@/lib/download-batch-zip";

type Batch = ReturnType<typeof useBodyEditBatch>;
type SavedPhoto = BodyEditBatchItem & { result: NonNullable<BodyEditBatchItem["result"]> };

function isSaved(item: BodyEditBatchItem): item is SavedPhoto {
  return item.status === "succeeded" && !!item.result;
}

function withName(template: string, name: string) {
  return template.replace("{name}", () => name);
}

function BatchZipDownload({ photos, partial, cachedBlobs }: {
  photos: { name: string; downloadUrl: string }[];
  partial: boolean;
  cachedBlobs: ReadonlyMap<string, Blob>;
}) {
  const { t } = useTranslation();
  const copy = t.home.batchEditing;
  const request = useRef<AbortController | null>(null);
  const [status, setStatus] = useState<"idle" | "preparing" | "error">("idle");
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  useEffect(() => () => request.current?.abort(), []);

  async function download() {
    if (request.current || !photos.length) return;
    const controller = new AbortController();
    request.current = controller;
    setProgress({ done: 0, total: photos.length });
    setStatus("preparing");
    try {
      await downloadBatchZip(photos.map(photo => ({ ...photo, blob: cachedBlobs.get(photo.downloadUrl) })), controller.signal,
        next => { if (!controller.signal.aborted) setProgress(next); });
      if (!controller.signal.aborted) setStatus("idle");
    } catch {
      if (!controller.signal.aborted) setStatus("error");
    } finally {
      request.current = null;
    }
  }

  const label = partial ? copy.downloadReady.replace("{count}", String(photos.length)) : copy.downloadAll;
  const preparingLabel = progress.done < progress.total
    ? copy.downloadingPhotos.replace("{done}", String(progress.done)).replace("{total}", String(progress.total))
    : copy.preparingZip;
  return <div className="max-w-full sm:max-w-60">
    <Button type="button" size="sm" variant="outline" disabled={status === "preparing"}
      aria-busy={status === "preparing"} onClick={download}>
      {status === "preparing" ? <LoaderCircle aria-hidden="true" className="animate-spin motion-reduce:animate-none" /> : <Download aria-hidden="true" />}
      {status === "preparing" ? preparingLabel : label}
    </Button>
    {status === "error" && <p role="alert" className="mt-1 text-xs text-destructive">{copy.zipError}</p>}
  </div>;
}

function ResultPreview({ item, beforeSrc, expanded, onLoaded, onBlobReady, cachedBlob }: {
  item: SavedPhoto;
  beforeSrc?: string;
  expanded?: boolean;
  onLoaded?: (loaded: boolean) => void;
  onBlobReady?: (blob: Blob) => void;
  cachedBlob?: Blob;
}) {
  const { t } = useTranslation();
  const copy = t.home.batchEditing;
  const edit = t.home.editing;
  return <BodyEditComparison beforeSrc={beforeSrc ?? null} afterSrc={item.result.result.imageUrl}
    beforeAlt={withName(copy.originalAlt, item.name)} afterAlt={withName(copy.resultAlt, item.name)}
    beforeLabel={edit.before} afterLabel={edit.after} controlLabel={edit.compareLabel} hint={edit.compareHint}
    loadingLabel={edit.loadingResult} loadErrorLabel={edit.resultLoadError} reloadLabel={edit.reloadResult}
    onMetadataChange={onLoaded ? metadata => onLoaded(!!metadata) : undefined}
    onBlobReady={onBlobReady}
    cachedBlob={cachedBlob}
    frameClassName={expanded ? "h-[55dvh] sm:h-[65dvh]" : "aspect-[4/3] h-auto rounded-none sm:h-auto"} />;
}

function BatchResultCard({ item, index, original, onRemove, onBlobReady }: {
  item: BodyEditBatchItem;
  index: number;
  original?: File;
  onRemove: () => void;
  onBlobReady: (blob: Blob) => void;
}) {
  const { t } = useTranslation();
  const copy = t.home.batchEditing;
  const edit = t.home.editing;
  const [originalUrl, setOriginalUrl] = useState<string>();
  const [loaded, setLoaded] = useState(false);
  const [resultBlob, setResultBlob] = useState<Blob>();
  useEffect(() => {
    if (!original) return;
    const url = URL.createObjectURL(original);
    setOriginalUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [original]);
  const saved = isSaved(item);
  return <li data-batch-row={item.name} data-batch-status={item.status}
    className="min-w-0 overflow-hidden rounded-xl border bg-card">
    <div className="relative bg-muted">
      {saved ? <ResultPreview item={item} beforeSrc={originalUrl} onLoaded={setLoaded}
        onBlobReady={blob => { setResultBlob(blob); onBlobReady(blob); }} /> : <div className="relative grid aspect-[4/3] place-items-center">
        {originalUrl ? <img src={originalUrl} alt={withName(copy.originalAlt, item.name)}
          className="absolute inset-0 h-full w-full object-contain opacity-65" /> : <ImageIcon aria-hidden="true" className="size-6 text-muted-foreground" />}
        <span className="relative flex items-center gap-1.5 rounded-full bg-card/95 px-2.5 py-1 text-xs font-medium shadow-sm">
          {item.status === "processing" && <LoaderCircle aria-hidden="true" className="size-3.5 animate-spin motion-reduce:animate-none" />}
          {copy.status[item.status]}
        </span>
        {item.status === "queued" && <button type="button" onClick={onRemove}
          aria-label={withName(copy.remove, item.name)} className="absolute right-2 top-2 grid size-7 place-items-center rounded-full bg-card/95 shadow-sm hover:text-destructive">
          <X aria-hidden="true" className="size-3.5" />
        </button>}
      </div>}
    </div>
    <div className="flex min-w-0 items-center gap-2 px-3 py-2">
      <p title={item.name} className="flex min-w-0 flex-1 gap-1.5 text-sm">
        <span className="tabular-nums text-muted-foreground">{index + 1}.</span>
        <span className="truncate">{item.name}</span>
      </p>
      {saved && loaded && <Dialog>
        <DialogTrigger asChild>
          <Button type="button" size="icon" variant="ghost" aria-label={withName(copy.preview, item.name)}
            className="size-9 shrink-0 cursor-zoom-in">
            <Expand aria-hidden="true" className="size-4" />
          </Button>
        </DialogTrigger>
        <DialogContent aria-describedby={undefined} className="max-h-[92dvh] min-w-0 overflow-auto p-4 sm:max-w-3xl">
          <DialogTitle className="truncate pr-8">{item.name}</DialogTitle>
          <ResultPreview item={item} beforeSrc={originalUrl} cachedBlob={resultBlob} expanded />
          <Button asChild size="sm" variant="outline" className="justify-self-end">
            <a href={item.result.result.downloadUrl} download><Download aria-hidden="true" />{edit.download}</a>
          </Button>
        </DialogContent>
      </Dialog>}
    </div>
    {item.status === "failed" && <p className="px-3 pb-2 text-xs text-destructive">
      {edit.errors[item.errorCode as keyof typeof edit.errors] ?? edit.errors.UNKNOWN}
      {item.refunded && <span className="ml-1">{copy.refunded}</span>}
    </p>}
  </li>;
}

export function BodyEditBatchPanel({ batch, onChoosePhotos }: { batch: Batch; onChoosePhotos: () => void }) {
  const { t } = useTranslation();
  const copy = t.home.batchEditing;
  // Reuse the exact displayed image bytes without retaining files beyond this batch.
  const cachedBlobs = useRef(new Map<string, Blob>());
  useEffect(() => {
    const urls = new Set(batch.items.filter(isSaved).map(item => item.result.result.downloadUrl));
    for (const url of cachedBlobs.current.keys()) if (!urls.has(url)) cachedBlobs.current.delete(url);
  }, [batch.items]);
  if (!batch.items.length) return null;
  const items = batch.items.filter(item => !item.hidden);
  const ready = items.filter(isSaved);
  const active = batch.items.filter(item => item.status === "processing").length;
  const checking = batch.items.some(item => item.status === "checking");
  const uncertain = batch.items.some(item => item.status === "uncertain");
  const finished = items.filter(item => ["succeeded", "failed", "skipped"].includes(item.status)).length;
  const progress = active > 0 ? copy.processingPhotos.replace("{done}", String(finished)).replace("{count}", String(items.length)).replace("{active}", String(active))
    : checking ? t.home.editing.checkingPrevious
    : items.length ? copy.progress.replace("{done}", String(finished)).replace("{count}", String(items.length))
    : uncertain ? copy.hiddenActiveHint : undefined;
  return <section data-batch-results tabIndex={-1} aria-label={copy.resultsTitle} className="min-w-0 p-4 outline-none sm:p-6">
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 className="text-xl font-semibold">{copy.resultsTitle}</h2>
        {progress && <p data-batch-progress role="status" aria-atomic="true" className="mt-1 text-sm text-muted-foreground tabular-nums">{progress}</p>}
        {active > 0 && <p className="mt-1 text-xs text-muted-foreground">{copy.stay}</p>}
      </div>
      <div className="flex flex-wrap items-start gap-2">
        {ready.length > 0 && <BatchZipDownload partial={ready.length < items.length} cachedBlobs={cachedBlobs.current}
          photos={ready.map(item => ({ name: item.name, downloadUrl: item.result.result.downloadUrl }))} />}
        {uncertain && !batch.running && <Button type="button" size="sm" onClick={batch.checkStatus}>{copy.check}</Button>}
        {!batch.running && !uncertain && <Button type="button" size="sm" variant="outline" onClick={onChoosePhotos}>{copy.choose}</Button>}
      </div>
    </div>
    <ol className="grid grid-cols-1 items-start gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {items.map((item, index) => <BatchResultCard key={item.requestId} item={item} index={index} original={batch.originalFile(item.requestId)}
        onBlobReady={blob => { if (isSaved(item)) cachedBlobs.current.set(item.result.result.downloadUrl, blob); }}
        onRemove={() => batch.removeQueued(item.requestId)} />)}
    </ol>
  </section>;
}
