import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { DiptychPhoto, PhotoComparison } from "@libs/react-shared/components/photo-comparison";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@libs/react-shared/ui/dialog";
import { Button } from "@libs/react-shared/ui/button";
import { cn } from "@libs/ui/utils/cn";
import { useTranslation } from "@/hooks/use-translation";
import type { BodyEditMode, BodyEditIntensity } from "../../../../../config/body-editor";
import type { BodyEditFocus } from "../../../../../config/body-editor-focus";
import { UploadDropzone } from "./upload-dropzone";
import { RealResultsGallery } from "./real-results-gallery";
import { REAL_RESULT_CASES, REAL_RESULT_IMAGES, type EditorPhotoSource, type EditorSample } from "./showcase-data";

type ExampleKey = (typeof REAL_RESULT_CASES)[number]["key"];

export function ExamplePlayground({ selectedMode, onModeChange, pending, onPendingChange, title, introduction, breadcrumb, caseKeys, galleryTitle, galleryDescription, defaultIntensity, focus, uploadFirst = false, compactGallery = false }: {
  selectedMode: BodyEditMode;
  onModeChange: (mode: BodyEditMode) => void;
  pending: boolean;
  onPendingChange: (pending: boolean) => void;
  title?: string;
  introduction?: string;
  breadcrumb?: ReactNode;
  caseKeys?: readonly ExampleKey[];
  galleryTitle?: string;
  galleryDescription?: string;
  defaultIntensity?: BodyEditIntensity;
  focus?: BodyEditFocus;
  uploadFirst?: boolean;
  compactGallery?: boolean;
}) {
  const { t } = useTranslation();
  const copy = t.home.examples;
  const [selected, setSelected] = useState<ExampleKey>();
  const [sample, setSample] = useState<EditorSample>();
  const [photoSource, setPhotoSource] = useState<EditorPhotoSource>(null);
  const [viewing, setViewing] = useState<ExampleKey>();
  const photoInput = useRef<HTMLInputElement>(null);
  const appliedFromPreview = useRef(false);
  const previewOpener = useRef<HTMLElement | null>(null);
  const rail = useRef<HTMLDivElement>(null);
  const autoDirection = useRef(1);
  const manualScroll = useRef({ target: 0, resumeAt: 0 });
  const [canScroll, setCanScroll] = useState(false);
  const cases = caseKeys ? REAL_RESULT_CASES.filter(item => caseKeys.includes(item.key)) : REAL_RESULT_CASES;

  useEffect(() => {
    const element = rail.current;
    if (!element) return;
    const measure = () => setCanScroll(element.scrollWidth > element.clientWidth + 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [cases.length]);

  useEffect(() => {
    const element = rail.current;
    if (!element || !canScroll || pending || viewing || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const hover = window.matchMedia("(hover: hover)");
    let frame = 0, last = 0, position = element.scrollLeft;
    const move = (now: number) => {
      const elapsed = last ? Math.min(now - last, 50) : 0;
      last = now;
      const limit = element.scrollWidth - element.clientWidth;
      if (now < manualScroll.current.resumeAt || document.hidden || element.matches(":focus-within, :active") ||
        (hover.matches && element.parentElement?.matches(":hover")) || limit <= 0) {
        position = element.scrollLeft;
      } else {
        // Keep fractional pixels so slow movement also works with integer scrollLeft.
        if (Math.abs(element.scrollLeft - position) > 2) position = element.scrollLeft;
        position += autoDirection.current * elapsed * 0.018;
        if (position >= limit) { position = limit; autoDirection.current = -1; }
        if (position <= 0) { position = 0; autoDirection.current = 1; }
        element.scrollLeft = position;
      }
      frame = requestAnimationFrame(move);
    };
    frame = requestAnimationFrame(move);
    return () => cancelAnimationFrame(frame);
  }, [canScroll, pending, viewing]);

  function scrollExamples(direction: 1 | -1) {
    const element = rail.current;
    if (!element) return;
    const limit = element.scrollWidth - element.clientWidth;
    if (limit <= 1) return;
    const [first, second] = element.children;
    const step = second ? second.getBoundingClientRect().left - first.getBoundingClientRect().left : element.clientWidth;
    const now = performance.now();
    // Rapid clicks should advance from the last destination, even mid-animation.
    const from = now < manualScroll.current.resumeAt ? manualScroll.current.target : element.scrollLeft;
    const wrap = direction === 1 ? from >= limit - 1 : from <= 1;
    const target = wrap ? (direction === 1 ? 0 : limit) : Math.max(0, Math.min(limit, from + direction * step));
    manualScroll.current = { target, resumeAt: now + 1500 };
    autoDirection.current = direction;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    element.scrollTo({ left: target, behavior: wrap || reducedMotion ? "instant" : "smooth" });
  }

  const viewExample = (key: ExampleKey) => {
    if (pending) return;
    previewOpener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    appliedFromPreview.current = false;
    setViewing(key);
  };
  const focusEditor = () => photoInput.current?.closest("[data-body-editor]")
    ?.querySelector<HTMLButtonElement>("[data-editor-primary-action]")?.focus({ preventScroll: true });
  const exampleFocus = (key: ExampleKey) => {
    if (!focus || focus === "muscle") {
      if (key === "shoulders") return "shoulders";
      if (key === "muscle") return "muscle";
    }
    return focus;
  };

  const selectExample = (key: ExampleKey, loadPhoto: boolean) => {
    if (pending) return;
    const chosen = REAL_RESULT_CASES.find((value) => value.key === key)!;
    const details = t.home.realResults[key];
    appliedFromPreview.current = Boolean(viewing);
    setViewing(undefined);
    setSelected(key);
    setSample({ id: key, src: REAL_RESULT_IMAGES[key], alt: details.beforeAlt, afterAlt: details.afterAlt,
      mode: chosen.mode, intensity: chosen.intensity, instructions: details.instructions,
      loadPhoto, focus: exampleFocus(key) });
    document.getElementById("try")?.scrollIntoView({ block: "start" });
    if (!viewing) focusEditor();
    // Keep the picker in the click gesture; choosing an effect never starts a generation.
    if (!loadPhoto && (!photoSource || photoSource === "sample")) photoInput.current?.click();
  };
  const applyEffect = (key: ExampleKey) => selectExample(key, false);
  const useExamplePhoto = (key: ExampleKey) => selectExample(key, true);
  const viewedCase = viewing ? REAL_RESULT_CASES.find(item => item.key === viewing) : undefined;
  const viewedCopy = viewing ? t.home.realResults[viewing] : undefined;

  const samplePicker = (
    <section id="samples" aria-labelledby="sample-heading" className={cn("min-w-0", uploadFirst ? "mt-3" : "mb-2")}>
      <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
        <h2 id="sample-heading" className="text-xs font-semibold">{copy.title}</h2>
      </div>
      <div className="flex min-w-0 items-center gap-2">
        <button type="button" aria-label={copy.previousExamples} disabled={!canScroll} onClick={() => scrollExamples(-1)}
          className="flex size-9 shrink-0 items-center justify-center rounded-full border bg-card text-muted-foreground hover:text-primary disabled:opacity-40 sm:size-10"><ChevronLeft className="size-4" /></button>
        <div ref={rail} data-example-rail role="group" aria-label={copy.selectorLabel} className="flex min-w-0 flex-1 gap-2 overflow-x-auto overscroll-x-contain py-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {cases.map((value) => (
            <div key={value.key} data-example={value.key} data-subject={value.subject}
              className={cn("flex w-64 max-w-full shrink-0 items-center gap-2 overflow-hidden rounded-xl border p-1.5 text-left", selected === value.key ? "border-primary bg-accent ring-1 ring-primary/30" : "border-border bg-card")}>
              <button type="button" data-preview-example-thumbnail={value.key} disabled={pending} onClick={() => viewExample(value.key)}
                aria-label={copy.viewExampleLabel.replace("{name}", copy.labels[value.key])}
                className="w-9 shrink-0 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50">
                <DiptychPhoto src={REAL_RESULT_IMAGES[value.key]} alt={t.home.realResults[value.key].beforeAlt} className="w-full rounded-lg" />
              </button>
              <div className="min-w-0 flex-1">
                <span className="block truncate text-xs font-semibold leading-snug">{copy.labels[value.key]}</span>
                <div className="mt-0.5 flex items-center gap-2">
                  <button type="button" data-view-example={value.key} disabled={pending} onClick={() => viewExample(value.key)}
                    aria-label={copy.viewExampleLabel.replace("{name}", copy.labels[value.key])}
                    className="min-h-7 shrink-0 rounded-sm text-[11px] font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50">{copy.viewExample}</button>
                  <button type="button" data-apply-example={value.key} disabled={pending} onClick={() => applyEffect(value.key)}
                    aria-label={copy.applyEffectLabel.replace("{name}", copy.labels[value.key])} aria-pressed={selected === value.key}
                    className="min-h-7 shrink-0 rounded-md bg-primary/10 px-1.5 text-[11px] font-semibold text-primary hover:bg-primary/20 focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50">{copy.applyEffect}</button>
                </div>
              </div>
            </div>
          ))}
        </div>
        <button type="button" aria-label={copy.nextExamples} disabled={!canScroll} onClick={() => scrollExamples(1)}
          className="flex size-9 shrink-0 items-center justify-center rounded-full border bg-card text-muted-foreground hover:text-primary disabled:opacity-40 sm:size-10"><ChevronRight className="size-4" /></button>
      </div>
    </section>
  );

  return (
    <>
    <section id="home-hero" className="pb-8 pt-2 md:pb-10">
      <div id="try" className="mx-auto w-full max-w-[1600px] scroll-mt-16 px-3 sm:px-6">
        <div className={breadcrumb ? 'flex flex-wrap items-center justify-between gap-x-4' : 'contents'}>
          <h1 className="mb-2 font-sans text-xl font-semibold tracking-tight text-foreground sm:text-2xl">{title ?? t.home.hero.title}</h1>
          {introduction && <p className={cn("mb-2 text-sm leading-relaxed text-muted-foreground", breadcrumb && "order-last w-full")}>{introduction}</p>}
          {breadcrumb}
        </div>
        {!uploadFirst && samplePicker}
        <UploadDropzone layout="workbench" compactWorkbench={uploadFirst} selectedMode={selectedMode} onModeChange={onModeChange} defaultIntensity={defaultIntensity} focus={focus}
          onPendingChange={onPendingChange} onPhotoChange={setPhotoSource} photoInputRef={photoInput} preserveSettingsOnPhotoChange
          sample={sample} onSampleClear={() => { setSample(undefined); setSelected(undefined); }} />
        {uploadFirst && samplePicker}
      </div>
    </section>
    <RealResultsGallery compact={compactGallery} pending={pending} caseKeys={caseKeys} title={galleryTitle} description={galleryDescription}
      onUseExample={useExamplePhoto} onApply={applyEffect} focusLabel={focus ? key => t.home.focusedEditing[exampleFocus(key)!].name : undefined} />
    <Dialog open={Boolean(viewing)} onOpenChange={(open) => { if (!open) setViewing(undefined); }}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto p-4 sm:max-w-[480px]" onCloseAutoFocus={(event) => {
        event.preventDefault();
        if (appliedFromPreview.current) focusEditor();
        else previewOpener.current?.focus({ preventScroll: true });
      }}>
        {viewing && viewedCase && viewedCopy && <>
          <DialogHeader className="pr-6">
            <DialogTitle>{copy.labels[viewing]}</DialogTitle>
            <DialogDescription className="sr-only">{viewedCopy.description}</DialogDescription>
          </DialogHeader>
          <PhotoComparison key={viewing} src={REAL_RESULT_IMAGES[viewing]} beforeAlt={viewedCopy.beforeAlt} afterAlt={viewedCopy.afterAlt}
            beforeLabel={t.home.realResults.before} afterLabel={t.home.realResults.after} controlLabel={t.home.realResults.compareLabel}
            hint={t.home.showcase.compareHint} eager className="mx-auto w-full max-w-[min(400px,calc((100dvh-15rem)*0.75))]" />
          <p className="text-center text-xs text-muted-foreground">{focus ? t.home.focusedEditing[exampleFocus(viewing)!].name : t.home.upload.modes[viewedCase.mode]} · {t.home.realResults.intensity.replace("{value}", String(viewedCase.intensity))}</p>
          <div className="grid grid-cols-2 gap-2">
            <Button type="button" variant="outline" className="min-w-0 px-2 text-xs sm:text-sm" data-load-example={viewing} disabled={pending} onClick={() => useExamplePhoto(viewing)}>{copy.usePhoto}</Button>
            <Button type="button" className="min-w-0 px-2 text-xs sm:text-sm" data-apply-example={viewing} disabled={pending} onClick={() => applyEffect(viewing)}>{copy.applyEffect}</Button>
          </div>
        </>}
      </DialogContent>
    </Dialog>
    </>
  );
}
