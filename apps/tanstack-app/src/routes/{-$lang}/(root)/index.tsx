import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowUpRight, Gift, Image, Images, Infinity as InfinityIcon, Smartphone, Sparkles } from "lucide-react";
import { Button } from "@libs/react-shared/ui/button";
import { useTranslation } from "@/hooks/use-translation";
import { routeHead } from "@/lib/seo";
import { toolRoute } from "@/lib/tools";
import { localizedPath } from "@/lib/i18n-path";
import { Section, SectionHeading } from "@/components/page-section";
import { ExamplePlayground } from "@/components/home/example-playground";
import type { BodyEditMode } from "../../../../../../config/body-editor";

/** Photo-led overview. Copy, meaningful image alt and keyword links remain SSR-visible. */
export const Route = createFileRoute("/{-$lang}/(root)/")({
  head: routeHead("home"),
  component: HomePage,
});

type Item = { title: string; description: string };

const guideScreenshots = ["intensity", "target", "reuse"] as const;
const editorBenefits = [
  // Anonymous trial benefit disabled; retain the entry for reference.
  // { key: "guestTrial", icon: Sparkles, style: "bg-violet-100 text-violet-950" },
  { key: "signupCredits", icon: Gift, style: "bg-amber-100 text-amber-950" },
  { key: "batch", icon: Images, style: "bg-indigo-100 text-indigo-950" },
  { key: "localPreview", icon: Image, style: "bg-teal-100 text-teal-950" },
  { key: "creditExpiry", icon: InfinityIcon, style: "bg-sky-100 text-sky-950" },
  { key: "mobile", icon: Smartphone, style: "bg-rose-100 text-rose-950" },
] as const;

function HomePage() {
  const { t, langParam } = useTranslation();
  const home = t.home;
  const copy = home.showcase;
  const [editMode, setEditMode] = useState<BodyEditMode>("slim");
  const [editingPending, setEditingPending] = useState(false);

  return (
    <div className="bg-background">
      <ExamplePlayground introduction={home.hero.seoIntro}
        selectedMode={editMode} onModeChange={setEditMode} pending={editingPending} onPendingChange={setEditingPending} uploadFirst compactGallery />

      <Section id="about-the-editor" className="border-y border-border py-8 md:py-12">
        <div className="grid max-w-5xl items-baseline gap-3 md:grid-cols-[2fr_3fr] md:gap-12">
          <h2 className="font-display text-3xl font-semibold tracking-tight text-foreground md:text-4xl">
            {home.productGuide.introTitle}
          </h2>
          <p className="max-w-prose text-base leading-relaxed text-muted-foreground md:text-lg">
            {home.productGuide.introText}
          </p>
        </div>
        <ul className="mt-5 flex flex-wrap gap-2 md:mt-7">
          {editorBenefits.map(({ key, icon: Icon, style }) => (
            <li key={key} className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-semibold ${style}`}>
              <Icon className="size-4 shrink-0" aria-hidden="true" />
              {home.productGuide.benefits[key]}
            </li>
          ))}
        </ul>
      </Section>

      <Section id="how-it-works" className="bg-card py-14 md:py-20">
        <SectionHeading title={home.howItWorks.title} />
        <ol className="grid gap-6 md:grid-cols-3">
          {home.howItWorks.steps.map((step: Item, index: number) => (
            <li key={step.title} className="border-t border-primary/20 pt-5">
              <span
                className="font-display text-3xl font-semibold text-primary"
                aria-hidden="true"
              >
                {String(index + 1).padStart(2, "0")}
              </span>
              <h3 className="mt-3 text-lg font-semibold text-foreground">
                {step.title}
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                {step.description}
              </p>
            </li>
          ))}
        </ol>
      </Section>

      <Section id="editing-guide" className="py-10 md:py-14">
        <SectionHeading title={home.productGuide.featuresTitle} />
        <div className="grid gap-8 lg:grid-cols-3 lg:gap-6">
          {guideScreenshots.map((key) => {
            const feature = home.productGuide[key];
            return (
              <figure key={key} className="grid min-w-0 items-center gap-4 sm:grid-cols-2 sm:gap-6 lg:block">
                <div className="flex aspect-[4/3] items-center justify-center rounded-2xl border border-border bg-card p-3 sm:p-4">
                  <img
                    src={`/guides/editor/${key}.webp`}
                    alt={feature.alt}
                    width={800}
                    height={600}
                    loading="lazy"
                    decoding="async"
                    className="h-full w-full object-contain"
                  />
                </div>
                <figcaption className="lg:mt-4">
                  <h3 className="text-xl font-semibold tracking-tight text-foreground">{feature.title}</h3>
                  <p className="mt-2 max-w-prose text-sm leading-relaxed text-muted-foreground">{feature.description}</p>
                </figcaption>
              </figure>
            );
          })}
        </div>
      </Section>

      <Section id="pricing" className="py-8 md:py-10">
        <div className="flex flex-col justify-between gap-4 border-y border-border py-6 sm:flex-row sm:items-center">
          <div className="max-w-xl">
            <h2 className="font-display text-2xl font-semibold text-foreground">
              {home.pricing.title}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              {copy.pricingNote}
            </p>
          </div>
          <Button asChild className="h-11 w-fit shrink-0 rounded-full px-6">
            <a href={localizedPath('/pricing', langParam)}>
              {t.pricingPage.viewAllPlans}
              <ArrowUpRight className="ml-2 size-4" aria-hidden="true" />
            </a>
          </Button>
        </div>
      </Section>

      <Section id="faq" className="bg-card py-14 md:py-20">
        <div className="mx-auto max-w-3xl">
          <SectionHeading title={home.faq.title} />
          <div className="divide-y divide-border">
            {home.faq.items.map(
              (item: { question: string; answer: string }) => (
                <details key={item.question} className="group py-5">
                  <summary className="flex min-h-10 cursor-pointer list-none items-center justify-between gap-5 text-base font-semibold text-foreground">
                    <h3>{item.question}</h3>
                    <span
                      aria-hidden="true"
                      className="text-xl text-primary group-open:rotate-45"
                    >
                      +
                    </span>
                  </summary>
                  <p className="mt-3 pr-6 text-sm leading-relaxed text-muted-foreground">
                    {item.answer}
                  </p>
                </details>
              ),
            )}
          </div>
        </div>
      </Section>

      <Section id="tools" className="py-14 md:py-20">
        <SectionHeading title={home.tools.title} />
        <div className="flex flex-wrap gap-x-6 gap-y-3">
          {home.tools.items.map((item: Item & { key: string }) => {
            const to = toolRoute(item.key);
            if (!to) return null;
            return (
              <article key={item.key}>
                <h3 className="text-sm font-semibold">
                  <Link
                    to={to}
                    params={{ lang: langParam }}
                    className="text-primary underline underline-offset-4 hover:text-foreground"
                  >
                    {item.title}
                  </Link>
                </h3>
              </article>
            );
          })}
        </div>
        <div className="mt-8">
          <Button asChild className="h-11 rounded-full px-6">
            <a href="#try">
              {home.upload.choosePhoto}
              <ArrowUpRight className="ml-2 size-4" aria-hidden="true" />
            </a>
          </Button>
        </div>
      </Section>
    </div>
  );
}
