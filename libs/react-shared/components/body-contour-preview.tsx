import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { Eye, EyeOff, Move, RotateCcw } from 'lucide-react';
import type { BodyEditMode } from '../../../config/body-editor';
import type { BodyEditFocus } from '../../../config/body-editor-focus';
import { buildBodyContourPreview } from '../../body-preview/geometry';
import type { BodyPhotoAnalysis, PreviewRegion } from '../../body-preview/types';
import { cn } from '../../ui/utils/cn';

export interface BodyContourPreviewCopy {
  loading: string;
  noPerson: string;
  unavailable: string;
  retry: string;
  chestUnclear: string;
  coreArea?: string;
  coreNote?: string;
  area: string;
  original: string;
  target: string;
  note: string;
  show: string;
  hide: string;
  adjust: string;
  adjustShort: string;
  done: string;
  doneShort: string;
  reset: string;
  alignmentHint: string;
  alignmentHandle: string;
}

type AnalysisState = { file: Blob; analysis?: BodyPhotoAnalysis; error?: 'NO_PERSON' | 'UNAVAILABLE' };
const clamp = (value: number) => Math.max(0, Math.min(1, value));

/** Local, non-destructive guide. Photo changes and explicit retries run inference. */
export function BodyContourPreview({ file, previewUrl, mode, intensity, focus, disabled, alt, copy, className, frameClassName }: {
  file: Blob;
  previewUrl: string;
  mode: BodyEditMode;
  intensity: number;
  focus?: BodyEditFocus;
  disabled: boolean;
  alt: string;
  copy: BodyContourPreviewCopy;
  className?: string;
  frameClassName?: string;
}) {
  const [state, setState] = useState<AnalysisState>();
  const [attempt, setAttempt] = useState(0);
  const [visible, setVisible] = useState(true);
  const [adjusting, setAdjusting] = useState(false);
  const [adjustment, setAdjustment] = useState<{ file: Blob; mode: BodyEditMode; focus?: BodyEditFocus; region: PreviewRegion }>();
  const svgRef = useRef<SVGSVGElement>(null);
  const dragRef = useRef<{ pointerId: number; x: number; y: number; region: PreviewRegion } | undefined>(undefined);

  useEffect(() => {
    const controller = new AbortController();
    setState({ file });
    setAdjustment(undefined);
    setAdjusting(false);
    setVisible(true);
    void import('../../body-preview/analyze')
      .then(({ analyzeBodyPhoto }) => analyzeBodyPhoto(file, controller.signal))
      .then(analysis => { if (!controller.signal.aborted) setState({ file, analysis }); })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setState({ file, error: error instanceof Error && 'code' in error && error.code === 'NO_PERSON' ? 'NO_PERSON' : 'UNAVAILABLE' });
      });
    return () => controller.abort();
  }, [file, attempt]);

  useEffect(() => { setAdjusting(false); dragRef.current = undefined; }, [mode, focus]);
  const analysis = state?.file === file ? state.analysis : undefined;
  const analysisError = state?.file === file ? state.error : undefined;
  const region = adjustment?.file === file && adjustment.mode === mode && adjustment.focus === focus ? adjustment.region : undefined;
  const contour = useMemo(() => analysis ? buildBodyContourPreview(analysis, mode, intensity, region, focus) : undefined,
    [analysis, mode, intensity, region, focus]);
  const targetAvailable = contour?.targetAvailable !== false;
  const showChestArea = mode === 'breast';
  const showCoreArea = mode === 'muscle' && focus === 'abs';
  const showArea = showChestArea || showCoreArea;
  const areaLabel = showCoreArea ? copy.coreArea ?? copy.alignmentHandle : copy.area;
  const setRegion = (next: PreviewRegion) => setAdjustment({ file, mode, focus, region: next });

  const photoPoint = (clientX: number, clientY: number) => {
    const box = svgRef.current?.getBoundingClientRect();
    if (!box || !analysis) return undefined;
    const scale = Math.min(box.width / analysis.width, box.height / analysis.height);
    const width = analysis.width * scale, height = analysis.height * scale;
    return { x: (clientX - box.left - (box.width - width) / 2) / width, y: (clientY - box.top - (box.height - height) / 2) / height };
  };
  const startDrag = (event: PointerEvent<SVGGElement>) => {
    if (disabled || !contour || !adjusting) return;
    const point = photoPoint(event.clientX, event.clientY);
    if (!point) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    event.currentTarget.focus();
    dragRef.current = { pointerId: event.pointerId, ...point, region: contour.region };
  };
  const moveDrag = (event: PointerEvent<SVGGElement>) => {
    const drag = dragRef.current;
    if (!drag || disabled || drag.pointerId !== event.pointerId) return;
    const point = photoPoint(event.clientX, event.clientY);
    if (point) setRegion({ ...drag.region, x: clamp(drag.region.x + point.x - drag.x), y: clamp(drag.region.y + point.y - drag.y) });
  };
  const nudge = (event: KeyboardEvent<SVGGElement>) => {
    if (disabled || !contour || !adjusting) return;
    const steps: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const step = steps[event.key];
    if (!step) return;
    event.preventDefault();
    const amount = event.shiftKey ? 0.03 : 0.01;
    setRegion({ ...contour.region, x: clamp(contour.region.x + step[0] * amount), y: clamp(contour.region.y + step[1] * amount) });
  };

  return (
    <div data-body-contour-preview className={cn("overflow-hidden rounded-[20px] border border-border bg-background", className)}>
      <div className={cn("relative h-80 w-full sm:h-[420px]", frameClassName)} data-contour-frame>
        <img src={previewUrl} alt={alt} className="absolute inset-0 h-full w-full object-contain" />
        {analysis && contour && visible && (
          <svg ref={svgRef} viewBox={`0 0 ${analysis.width} ${analysis.height}`} preserveAspectRatio="xMidYMid meet"
            className="absolute inset-0 h-full w-full" aria-label={showArea ? areaLabel : copy.target} data-contour-overlay>
            <g fill="none" strokeLinecap="round" strokeLinejoin="round" pointerEvents="none" aria-hidden="true">
              <path d={contour.originalPath} stroke="white" strokeWidth="4" vectorEffect="non-scaling-stroke" opacity="0.8" />
              <path d={contour.originalPath} stroke="#64748b" strokeWidth="1.5" strokeDasharray="5 5" vectorEffect="non-scaling-stroke" data-contour-original />
              {targetAvailable && <>
                <path d={contour.targetPath} stroke="white" strokeWidth="4.5" vectorEffect="non-scaling-stroke" opacity="0.9" />
                <path d={contour.targetPath} stroke="#7047eb" strokeWidth="2.5" vectorEffect="non-scaling-stroke" data-contour-target />
              </>}
            </g>
            {(adjusting || showArea) && (
              <g role={adjusting ? 'button' : undefined} tabIndex={adjusting ? disabled ? -1 : 0 : undefined}
                aria-label={adjusting ? copy.alignmentHandle : undefined} aria-disabled={adjusting ? disabled : undefined}
                className={cn('rounded-full focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring', adjusting ? 'cursor-move touch-none' : 'pointer-events-none')}
                data-contour-alignment={adjusting ? '' : undefined}
                onPointerDown={startDrag} onPointerMove={moveDrag} onPointerUp={() => { dragRef.current = undefined; }}
                onPointerCancel={() => { dragRef.current = undefined; }} onLostPointerCapture={() => { dragRef.current = undefined; }} onKeyDown={nudge}>
                <ellipse cx={contour.region.x * analysis.width} cy={contour.region.y * analysis.height}
                  rx={contour.guideRegion.radiusX * analysis.width} ry={contour.guideRegion.radiusY * analysis.height}
                  fill="#7047eb" fillOpacity="0.09" stroke="#7047eb" strokeWidth="2" strokeDasharray="4 4" vectorEffect="non-scaling-stroke"
                  data-contour-area={showArea ? '' : undefined} />
                {adjusting && <circle cx={contour.region.x * analysis.width} cy={contour.region.y * analysis.height}
                  r={Math.min(analysis.width, analysis.height) * 0.024} fill="white" stroke="#7047eb" strokeWidth="2" vectorEffect="non-scaling-stroke" />}
              </g>
            )}
          </svg>
        )}
      </div>
      {!analysis && (
        <div className="flex min-h-20 items-center gap-2 border-t border-border bg-card px-3 py-2 text-xs text-muted-foreground" data-contour-status>
          <p className="min-w-0 flex-1 leading-relaxed" role="status">
            {analysisError === 'NO_PERSON' ? copy.noPerson : analysisError ? copy.unavailable : copy.loading}
          </p>
          {analysisError && <button type="button" disabled={disabled} onClick={() => { setState({ file }); setAttempt(value => value + 1); }}
            className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-lg px-1 font-medium text-primary focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50">
            <RotateCcw className="size-3.5" aria-hidden="true" />{copy.retry}
          </button>}
        </div>
      )}
      {analysis && contour && (
        <div className="border-t border-border bg-card px-3 py-1.5">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground" aria-hidden="true">
                <span className="inline-flex items-center gap-1.5"><span className="w-4 border-t-2 border-dashed border-slate-500" />{copy.original}</span>
                {targetAvailable && <span className="inline-flex items-center gap-1.5 text-primary"><span className="w-4 border-t-2 border-primary" />{copy.target}</span>}
                {showArea && <span className="inline-flex items-center gap-1.5 text-primary"><span className="w-4 border-t-2 border-dashed border-primary" />{areaLabel}</span>}
              </div>
              <button type="button" disabled={disabled} onClick={() => { setVisible(!visible); setAdjusting(false); }}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-1 text-xs font-medium text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50">
                {visible ? <EyeOff className="size-3.5" aria-hidden="true" /> : <Eye className="size-3.5" aria-hidden="true" />}{visible ? copy.hide : copy.show}
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              {visible && <>
                <button type="button" disabled={disabled} aria-pressed={adjusting} aria-label={adjusting ? copy.done : copy.adjust}
                  title={adjusting ? copy.done : copy.adjust} onClick={() => setAdjusting(!adjusting)}
                  className={cn('inline-flex min-h-9 items-center gap-1.5 rounded-lg px-1 text-xs font-medium focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50', adjusting ? 'text-primary' : 'text-muted-foreground')}>
                  <Move className="size-3.5" aria-hidden="true" />{adjusting ? copy.doneShort : copy.adjustShort}
                </button>
                {region && <button type="button" disabled={disabled} onClick={() => setAdjustment(undefined)}
                  className="inline-flex min-h-9 items-center gap-1 rounded-lg px-1 text-xs text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50">
                  <RotateCcw className="size-3" aria-hidden="true" />{copy.reset}
                </button>}
              </>}
              <p className="min-w-0 flex-1 text-xs leading-relaxed text-muted-foreground" role={!targetAvailable ? 'status' : undefined}>
                {adjusting && visible ? copy.alignmentHint : showCoreArea ? copy.coreNote ?? copy.alignmentHint : !targetAvailable && showChestArea ? copy.chestUnclear : copy.note}
              </p>
            </div>
        </div>
      )}
    </div>
  );
}
