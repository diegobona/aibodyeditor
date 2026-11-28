import { useId, useRef, useState, type PointerEvent } from "react";
import { GripVertical } from "lucide-react";
import { useTranslation } from "@/hooks/use-translation";
import { cn } from "@libs/ui/utils/cn";
import { BatchPhotoThumbnail, photoKey } from "./batch-photo-thumbnail";

type Props = {
  photos: File[];
  disabled: boolean;
  onMove: (photo: File, destination: File) => void;
  onRemove: (index: number) => void;
};

export function PreparedPhotoList({ photos, disabled, onMove, onRemove }: Props) {
  const { t } = useTranslation();
  const copy = t.home.batchEditing;
  const hintId = useId();
  const list = useRef<HTMLUListElement>(null);
  const [drag, setDrag] = useState<{ photo: File; target?: File; pointerId: number }>();
  const sortable = !disabled && photos.length > 1;

  function dropTarget(event: PointerEvent<HTMLButtonElement>) {
    const item = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>("[data-sort-position]");
    if (!item || item.parentElement !== list.current) return;
    const index = Number(item.dataset.sortPosition);
    return photos[index];
  }

  return <>
    <ul ref={list} className="flex flex-wrap gap-2">
      {photos.map((photo, index) => <li key={photoKey(photo)} data-sort-position={index}
        className={cn("rounded-lg", drag?.photo === photo && "opacity-60",
          drag?.target === photo && drag.photo !== photo && "ring-2 ring-primary ring-offset-2")}>
        <BatchPhotoThumbnail file={photo} name={photo.name} badge={index === 0 ? copy.previewPhoto : undefined}
          removeLabel={copy.remove.replace("{name}", () => photo.name)} removeDisabled={disabled} onRemove={() => onRemove(index)}>
          {sortable && <button type="button" aria-label={copy.reorder.replace("{name}", () => photo.name)}
            aria-describedby={hintId} aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown"
            className="absolute inset-0 touch-none cursor-grab select-none rounded-lg active:cursor-grabbing focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
            onPointerDown={event => {
              if (!event.isPrimary || event.button !== 0) return;
              event.currentTarget.setPointerCapture(event.pointerId);
              setDrag({ photo, pointerId: event.pointerId });
            }}
            onPointerMove={event => {
              if (drag?.pointerId !== event.pointerId) return;
              const target = dropTarget(event);
              if (target !== drag.target) setDrag({ ...drag, target });
            }}
            onPointerUp={event => {
              if (drag?.pointerId !== event.pointerId) return;
              const target = dropTarget(event);
              setDrag(undefined);
              if (target && target !== photo) onMove(photo, target);
            }}
            onLostPointerCapture={() => setDrag(undefined)}
            onKeyDown={event => {
              let to = index;
              if (event.key === "ArrowLeft" || event.key === "ArrowUp") to--;
              else if (event.key === "ArrowRight" || event.key === "ArrowDown") to++;
              else return;
              event.preventDefault();
              if (to < 0 || to >= photos.length) return;
              const handle = event.currentTarget;
              onMove(photo, photos[to]);
              requestAnimationFrame(() => handle.focus({ preventScroll: true }));
            }}>
            <GripVertical aria-hidden="true" className="pointer-events-none absolute left-1 top-1 size-5 rounded bg-background/90 p-0.5 text-muted-foreground" />
          </button>}
        </BatchPhotoThumbnail>
      </li>)}
    </ul>
    {sortable && <p id={hintId} className="text-xs text-muted-foreground">{copy.reorderHint}<span className="sr-only"> {copy.reorderKeys}</span></p>}
  </>;
}
