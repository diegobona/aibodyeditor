import { PhotoComparison } from "@libs/react-shared/components/photo-comparison";
import { useTranslation } from "@/hooks/use-translation";
import { Section } from "@/components/page-section";
import { REAL_RESULT_CASES, REAL_RESULT_IMAGES } from "./showcase-data";

type ExampleKey = (typeof REAL_RESULT_CASES)[number]["key"];

/** Inline comparisons with direct sample loading and application to the user's photo. */
export function RealResultsGallery({ onUseExample, onApply, pending, caseKeys, title, description, focusLabel, compact = false }: {
  onUseExample: (key: ExampleKey) => void;
  onApply: (key: ExampleKey) => void;
  pending: boolean;
  caseKeys?: readonly ExampleKey[];
  title?: string;
  description?: string;
  focusLabel?: (key: ExampleKey) => string;
  compact?: boolean;
}) {
  const { t } = useTranslation();
  const copy = t.home.realResults;
  const examples = t.home.examples;
  const cases = caseKeys ? REAL_RESULT_CASES.filter(item => caseKeys.includes(item.key)) : REAL_RESULT_CASES;

  return (
    <Section id="real-results" className="bg-card py-12 md:py-16">
      <div className="mb-8 md:mb-10">
        <h2 className="font-display text-4xl font-semibold tracking-tight text-foreground md:text-5xl">{title ?? copy.title}</h2>
        <p className="mt-3 text-lg leading-relaxed text-muted-foreground">{description ?? copy.description}</p>
      </div>
      <div data-results-grid className="grid gap-x-5 gap-y-10 md:grid-cols-2 lg:grid-cols-4">
        {cases.map(({ key, mode, intensity, subject }) => {
          const item = copy[key];
          return (
            <article key={key} data-real-result={key} data-result-subject={subject} className="flex min-w-0 flex-col">
              <PhotoComparison src={REAL_RESULT_IMAGES[key]} beforeAlt={item.beforeAlt} afterAlt={item.afterAlt}
                beforeLabel={copy.before} afterLabel={copy.after} controlLabel={copy.compareLabel}
                hint={t.home.showcase.compareHint} />
              <div className="mt-4 flex flex-wrap gap-2 text-xs font-medium text-primary">
                <span className="rounded-full bg-accent px-3 py-1.5">{focusLabel?.(key) ?? t.home.upload.modes[mode]}</span>
                <span className="rounded-full bg-background px-3 py-1.5">{copy.intensity.replace("{value}", String(intensity))}</span>
              </div>
              <h3 className="mt-3 font-display text-xl font-semibold">{item.title}</h3>
              {!compact && <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{item.description}</p>}
              {item.instructions && (compact ? (
                <details className="mt-2 text-xs leading-relaxed text-muted-foreground">
                  <summary className="w-fit cursor-pointer rounded-sm py-2 font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">{copy.requestDetails}</summary>
                  <p className="border-l-2 border-primary/25 pl-3">{item.instructions}</p>
                </details>
              ) : (
                <p className="mt-3 border-l-2 border-primary/25 pl-3 text-xs leading-relaxed text-muted-foreground">
                  <span className="font-semibold">{copy.requestLabel} </span>{item.instructions}
                </p>
              ))}
              <div className="mt-auto flex items-center gap-1.5 pt-4">
                <button type="button" data-load-example={key} aria-label={examples.usePhotoLabel.replace("{name}", examples.labels[key])}
                  disabled={pending} onClick={() => onUseExample(key)}
                  className="inline-flex min-h-9 shrink-0 items-center whitespace-nowrap rounded-full border border-border px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50">
                  {examples.usePhoto}
                </button>
                <button type="button" data-apply-example={key} aria-label={examples.applyEffectLabel.replace("{name}", examples.labels[key])}
                  disabled={pending} onClick={() => onApply(key)}
                  className="inline-flex min-h-9 shrink-0 items-center whitespace-nowrap rounded-full bg-primary px-2.5 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50">
                  {examples.applyEffect}
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </Section>
  );
}
