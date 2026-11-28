import { useEffect, useState, type ReactNode } from "react";
import { Image as ImageIcon, X } from "lucide-react";

export const photoKey = (file: File) => JSON.stringify([file.name, file.size, file.lastModified]);

type Props = {
  name: string;
  file?: File;
  src?: string;
  badge?: string;
  onPreview?: () => void;
  previewLabel?: string;
  selected?: boolean;
  onRemove?: () => void;
  removeLabel?: string;
  removeDisabled?: boolean;
  children?: ReactNode;
};

export function BatchPhotoThumbnail({ name, file, src, badge, onPreview, previewLabel, selected, onRemove, removeLabel, removeDisabled, children }: Props) {
  const [local, setLocal] = useState<{ file: File; url: string } | null>(null);
  const [failedUrl, setFailedUrl] = useState<string>();
  useEffect(() => {
    if (!file || src) { setLocal(null); return; }
    const url = URL.createObjectURL(file);
    setLocal({ file, url });
    return () => URL.revokeObjectURL(url);
  }, [file, src]);
  const url = src ?? (local?.file === file ? local?.url : undefined);

  return <figure data-batch-thumbnail={name} className="relative m-0 w-20 max-w-full shrink-0 sm:w-24">
    <div className="relative flex aspect-[4/3] items-center justify-center overflow-hidden rounded-lg border border-border bg-muted">
      {url && url !== failedUrl
        ? <img src={url} alt={name} loading="lazy" decoding="async" onError={() => setFailedUrl(url)}
            className="h-full w-full object-contain" />
        : <ImageIcon aria-hidden="true" className="size-5 text-muted-foreground" />}
      {badge && <span className="absolute bottom-0.5 left-0.5 max-w-[calc(100%-0.25rem)] truncate rounded bg-background/95 px-1.5 text-[10px] font-semibold leading-4 text-foreground">
        {badge}
      </span>}
      {onPreview && <button type="button" aria-label={previewLabel ?? name} aria-pressed={!!selected} onClick={onPreview}
        className="absolute inset-0 rounded-lg hover:ring-1 hover:ring-inset hover:ring-primary/70 aria-pressed:ring-2 aria-pressed:ring-inset aria-pressed:ring-primary focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-ring" />}
      {children}
    </div>
    <figcaption className="mt-1 truncate text-xs leading-4 text-foreground" title={name}>{name}</figcaption>
    {onRemove && removeLabel && <button type="button" onClick={onRemove} disabled={removeDisabled}
      className="absolute right-0.5 top-0.5 grid size-7 place-items-center rounded-full border bg-background/95 text-foreground shadow-sm hover:text-destructive focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50"
      aria-label={removeLabel} title={removeLabel}>
      <X aria-hidden="true" className="size-3.5" />
    </button>}
  </figure>;
}
