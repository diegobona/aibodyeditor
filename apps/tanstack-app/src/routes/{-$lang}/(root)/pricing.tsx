import { createFileRoute } from '@tanstack/react-router'
import { Check, Gift } from 'lucide-react'
import { CreditPackPurchase } from '@/components/credit-pack-purchase'
import { Section } from '@/components/page-section'
import { useTranslation } from '@/hooks/use-translation'
import { CREDITS_PER_EDIT, formatEditPrice, formatPrice, getCreditPacks } from '@/lib/public-offer'
import { routeHead } from '@/lib/seo'

export const Route = createFileRoute('/{-$lang}/(root)/pricing')({
  validateSearch: (search: Record<string, unknown>): { buy?: string } => (
    typeof search.buy === 'string' && getCreditPacks().some(pack => pack.planId === search.buy)
      ? { buy: search.buy }
      : {}
  ),
  head: routeHead('pricing'),
  component: PricingPage,
})

function PricingPage() {
  const { t, locale } = useTranslation()
  const copy = t.pricingPage
  const pricing = t.home.pricing
  const packs = getCreditPacks().filter(pack => pack.planId && pack.price !== null)
  const mainPacks = packs.filter(pack => pack.key !== 'mini')
  const miniPack = packs.find(pack => pack.key === 'mini')
  const number = (value: number) => new Intl.NumberFormat(locale).format(value)

  return (
    <div className="bg-background">
      <Section id="pricing" className="py-10 md:py-14">
        <div className="mx-auto max-w-3xl text-center">
          <h1 className="font-display text-4xl font-semibold leading-tight tracking-tight text-foreground sm:text-5xl">
            {copy.title}
          </h1>
          <p data-testid="pricing-promotional-claim" className="mt-4 text-xl font-semibold leading-snug text-primary sm:text-2xl">
            {copy.promotionalClaim}
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-sm text-muted-foreground">
            {[pricing.oneTime, pricing.neverExpire, copy.allModes].map((label: string) => (
              <span key={label} className="inline-flex items-center gap-1.5">
                <Check className="size-4 text-primary" aria-hidden="true" />{label}
              </span>
            ))}
          </div>
        </div>

        <div data-testid="main-credit-packs" className="mt-8 grid items-stretch gap-5 md:mt-10 md:grid-cols-3">
          {mainPacks.map(pack => (
            <article key={pack.key} data-credit-pack={pack.key} data-recommended={pack.recommended}
              className={`relative flex min-w-0 flex-col overflow-hidden rounded-[28px] border bg-card p-6 md:p-7 ${pack.recommended ? 'border-primary shadow-[0_12px_48px_-20px_var(--primary)] ring-1 ring-primary/20' : 'border-border'}`}>
              {pack.recommended && <div aria-hidden="true" className="absolute inset-x-0 top-0 h-1.5 bg-primary" />}
              <div className="flex min-h-8 flex-wrap items-center justify-between gap-2">
                <h2 className="text-xl font-semibold">{pricing.packs[pack.key]}</h2>
                {pack.recommended && <span className="rounded-full bg-primary px-3 py-1 text-xs font-semibold text-primary-foreground">{pricing.recommended}</span>}
                {pack.key === 'ultimate' && <span className="rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">{pricing.bestValue}</span>}
              </div>
              <div className="mt-6 flex flex-wrap items-baseline gap-2">
                <p className="font-display text-5xl font-semibold tabular-nums tracking-tight">{formatPrice(pack.price!, pack.currency)}</p>
                <span className="text-xs font-medium text-muted-foreground">{pack.currency}</span>
              </div>
              {pack.edits !== null && <p className="mt-5 font-display text-2xl font-semibold">{t.payment.checkout.edits.replace('{edits}', number(pack.edits))}</p>}
              <p className="mt-2 flex items-center gap-1.5 text-sm font-semibold"><Check className="size-4 shrink-0 text-primary" aria-hidden="true" />{pricing.quality}</p>
              {pack.unitPrice !== null && <p className="mt-2 text-sm font-medium text-primary">{pricing.perEdit.replace('{price}', formatEditPrice(pack.unitPrice, pack.currency))}</p>}
              {pack.credits !== null && <p className="mt-1 text-sm text-muted-foreground">{pricing.credits.replace('{credits}', number(pack.credits))}</p>}
              <div className="mt-auto pt-5"><CreditPackPurchase planId={pack.planId!} recommended={pack.recommended} /></div>
            </article>
          ))}
        </div>

        {miniPack && (
          <article data-credit-pack={miniPack.key} data-testid="mini-credit-pack" aria-labelledby="mini-pack-title"
            className="mt-6 flex flex-col gap-5 rounded-[28px] bg-gradient-to-r from-orange-700 via-rose-600 to-fuchsia-700 p-6 text-white sm:flex-row sm:flex-wrap sm:items-center md:p-7">
            <div className="flex min-w-0 flex-1 items-center gap-4">
              <Gift className="hidden size-12 shrink-0 text-white/90 sm:block" aria-hidden="true" />
              <div>
                <span className="mb-2 inline-block rounded-full bg-white px-3 py-1 text-xs font-bold uppercase tracking-wide text-rose-700">{copy.miniPack.badge}</span>
                <h2 id="mini-pack-title" className="font-display text-xl font-semibold sm:text-2xl">{copy.miniPack.title}</h2>
                <p className="mt-1.5 text-sm text-white/95 sm:text-base">{t.payment.checkout.edits.replace('{edits}', number(miniPack.edits!))} · {pricing.neverExpire}</p>
              </div>
            </div>
            <div className="flex items-baseline gap-2 sm:ml-auto">
              <p className="font-display text-4xl font-semibold tabular-nums tracking-tight">{formatPrice(miniPack.price!, miniPack.currency)}</p>
              <span className="text-xs font-medium text-white/90">{miniPack.currency}</span>
            </div>
            <CreditPackPurchase planId={miniPack.planId!} appearance="banner" />
          </article>
        )}

        <p className="mt-5 text-center text-xs leading-relaxed text-muted-foreground sm:text-sm">
          {copy.creditNote.replace('{creditsPerEdit}', String(CREDITS_PER_EDIT))}
        </p>
      </Section>

      <Section className="border-y border-border bg-card py-10 md:py-12">
        <div className="mx-auto max-w-3xl">
          <h2 className="text-center font-display text-2xl font-semibold tracking-tight md:text-3xl">{copy.faq.title}</h2>
          <div className="mt-6 divide-y divide-border">
            {copy.faq.items.map((item: { question: string; answer: string }) => (
              <details key={item.question} className="group py-4">
                <summary className="flex min-h-10 cursor-pointer list-none items-center justify-between gap-5 text-base font-semibold">
                  <h3>{item.question}</h3>
                  <span aria-hidden="true" className="text-xl font-normal text-primary transition-transform group-open:rotate-45">+</span>
                </summary>
                <p className="pb-2 pt-3 text-sm leading-relaxed text-muted-foreground">{item.answer}</p>
              </details>
            ))}
          </div>
        </div>
      </Section>
    </div>
  )
}
