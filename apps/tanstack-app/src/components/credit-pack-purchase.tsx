import { useEffect, useRef, useState } from 'react'
import { useRouter } from '@tanstack/react-router'
import { ArrowRight } from 'lucide-react'
import { Button } from '@libs/react-shared/ui/button'
import { useTranslation } from '@/hooks/use-translation'
import { getCreditPacks, formatPrice, formatEditPrice } from '@/lib/public-offer'
import { localizedPath } from '@/lib/i18n-path'
import { authClientReact } from '@libs/auth/authClient'
import { cn } from '@libs/ui/utils/cn'

export function CreditPackPurchase({ planId, recommended = false, appearance = 'card', compact = false }: { planId: string; recommended?: boolean; appearance?: 'card' | 'banner'; compact?: boolean }) {
  const { t, locale } = useTranslation()
  const router = useRouter()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const session = authClientReact.useSession()
  const ownerId = session.data?.user?.id
  const [usedBy, setUsedBy] = useState<string | null>(null)
  const [checkingOffer, setCheckingOffer] = useState(false)
  const used = Boolean(ownerId && usedBy === ownerId)
  const button = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (planId !== 'bodyMini' || !ownerId) { setCheckingOffer(false); return }
    const controller = new AbortController()
    setCheckingOffer(true)
    fetch('/api/payment/initiate', { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]), cache: 'no-store' })
      .then(async response => {
        if (!response.ok) return
        const data = await response.json()
        if (!controller.signal.aborted) setUsedBy(data.miniPurchased ? ownerId : null)
      })
      .catch(() => undefined)
      .finally(() => { if (!controller.signal.aborted) setCheckingOffer(false) })
    return () => controller.abort()
  }, [planId, ownerId])
  useEffect(() => {
    if (!checkingOffer && !used && new URLSearchParams(window.location.search).get('buy') === planId) button.current?.focus()
  }, [planId, checkingOffer, used])
  async function purchase() {
    if (pending || used || checkingOffer) return
    setPending(true)
    setError('')
    try {
      const response = await fetch('/api/payment/initiate', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ planId, provider: 'stripe' }),
      })
      if (response.status === 401) {
        const returnTo = `${localizedPath('/pricing', locale)}?buy=${encodeURIComponent(planId)}`
        await router.navigate({ href: `${localizedPath('/signin', locale)}?returnTo=${encodeURIComponent(returnTo)}` })
        return
      }
      const result = await response.json()
      if (response.status === 409 && result.error === 'OFFER_ALREADY_USED') {
        setUsedBy(ownerId ?? null)
        setError(t.payment.checkout.offerUsed)
        setPending(false)
        return
      }
      if (response.status === 409 && result.error === 'CHECKOUT_PROCESSING') {
        setError(t.payment.checkout.processing)
        setPending(false)
        return
      }
      if (!response.ok) throw new Error('Checkout unavailable')
      const checkout = new URL(result.paymentUrl)
      if (checkout.protocol !== 'https:' || checkout.hostname !== 'checkout.stripe.com') throw new Error('Invalid checkout URL')
      window.location.assign(checkout.href)
    } catch {
      setError(t.payment.checkout.unavailable)
      setPending(false)
    }
  }
  return <div className={cn(appearance === 'banner' ? 'w-full sm:w-auto sm:min-w-40' : 'mt-4', compact && (appearance === 'banner' ? 'w-auto sm:min-w-0' : 'mt-auto pt-3'))}>
    {used ? <p role="status" className={cn('py-3 text-sm font-semibold', compact && 'max-w-32 py-1 text-xs')} data-testid="mini-offer-used">{compact ? t.home.editing.offerUsedCompact : t.payment.checkout.offerUsed}</p> : <Button ref={button} type="button" variant={recommended ? 'default' : 'outline'} className={cn(appearance === 'banner' ? 'h-12 w-full border-white bg-white px-6 font-semibold text-rose-700 hover:bg-white/90 hover:text-rose-800' : 'w-full', compact && 'h-9 rounded-xl px-3 text-sm')} data-testid={`buy-${planId}`} disabled={pending || checkingOffer} onClick={purchase}>
      {pending ? t.payment.checkout.opening : checkingOffer ? t.payment.checkout.checkingOffer : t.payment.checkout.buy}
      {appearance === 'banner' && <ArrowRight className="size-4" aria-hidden="true" />}
    </Button>}
    {error && !used && <p role="alert" className={appearance === 'banner' ? 'mt-2 max-w-xs text-sm text-white' : 'mt-2 text-sm text-destructive'}>{error}</p>}
  </div>
}

export function CreditPackOptions() {
  const { t } = useTranslation()
  const packs = getCreditPacks().filter(pack => pack.planId && pack.price !== null)
  const mainPacks = packs.filter(pack => pack.key !== 'mini')
  const mini = packs.find(pack => pack.key === 'mini')
  const [selected, setSelected] = useState('pro')
  return <div className="grid min-w-0 gap-3" data-credit-options>
    <div role="group" aria-label={t.home.editing.chooseCreditPack} className="grid grid-cols-3 gap-1 rounded-xl bg-muted p-1 sm:hidden">
      {mainPacks.map(pack => <button key={pack.key} type="button" aria-pressed={selected === pack.key} onClick={() => setSelected(pack.key)}
        className={cn('min-h-8 rounded-lg px-2 text-sm font-medium', selected === pack.key ? 'bg-primary text-primary-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground')}>
        {t.home.pricing.packs[pack.key as keyof typeof t.home.pricing.packs]}
      </button>)}
    </div>
    <div className="grid min-w-0 gap-3 sm:grid-cols-3" data-main-credit-packs>
      {mainPacks.map(pack => <div key={pack.key} data-credit-pack={pack.key} data-recommended={pack.recommended}
        className={cn('min-w-0 flex-col rounded-2xl border bg-card p-3 sm:flex sm:p-4', selected === pack.key ? 'flex' : 'hidden', pack.recommended ? 'border-primary shadow-md ring-1 ring-primary/20' : 'border-border')}>
        <div className="flex min-h-6 flex-wrap items-center justify-between gap-1.5">
          <p className="text-sm font-semibold sm:text-base">{t.home.pricing.packs[pack.key as keyof typeof t.home.pricing.packs]}</p>
          {pack.recommended && <span className="rounded-full bg-primary px-2 py-1 text-[10px] font-semibold leading-none text-primary-foreground">{t.home.pricing.recommended}</span>}
          {pack.key === 'ultimate' && <span className="rounded-full bg-primary/10 px-2 py-1 text-[10px] font-semibold leading-none text-primary">{t.home.pricing.bestValue}</span>}
        </div>
        <div className="mt-2 flex items-baseline justify-between gap-2 sm:mt-4 sm:block">
          <p className="font-serif text-3xl font-semibold tracking-tight sm:text-4xl">{formatPrice(pack.price!, pack.currency)}</p>
          <p className="text-sm font-semibold sm:mt-3 sm:text-lg">{t.payment.checkout.edits.replace('{edits}', String(pack.edits))}</p>
        </div>
        {pack.unitPrice !== null && <p className="mt-2 text-xs text-primary">{t.home.pricing.perEdit.replace('{price}', formatEditPrice(pack.unitPrice, pack.currency))}</p>}
        <p className="mt-1 text-xs text-muted-foreground">{t.home.pricing.credits.replace('{credits}', Number(pack.credits).toLocaleString('en-US'))}</p>
        <CreditPackPurchase planId={pack.planId!} recommended={pack.recommended} compact />
      </div>)}
    </div>
    {mini && <div data-credit-pack="mini" className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-2xl bg-gradient-to-r from-orange-700 via-rose-600 to-fuchsia-700 p-3 text-white sm:flex sm:gap-4 sm:px-4">
      <div className="min-w-0 flex-1">
        <span className="inline-block rounded-full bg-white px-2 py-1 text-[10px] font-bold uppercase leading-none text-rose-700">{t.pricingPage.miniPack.badge}</span>
        <p className="mt-1 hidden text-base font-semibold sm:block">{t.pricingPage.miniPack.title}</p>
        <p className="mt-1 text-xs">{t.payment.checkout.edits.replace('{edits}', String(mini.edits))}</p>
      </div>
      <p className="font-serif text-3xl font-semibold">{formatPrice(mini.price!, mini.currency)}</p>
      <div className="col-span-2 sm:shrink-0"><CreditPackPurchase planId={mini.planId!} appearance="banner" compact /></div>
    </div>}
  </div>
}
