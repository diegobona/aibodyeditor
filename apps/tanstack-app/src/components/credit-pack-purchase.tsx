import { useEffect, useRef, useState } from 'react'
import { useRouter } from '@tanstack/react-router'
import { ArrowRight } from 'lucide-react'
import { Button } from '@libs/react-shared/ui/button'
import { useTranslation } from '@/hooks/use-translation'
import { getCreditPacks, formatPrice, formatEditPrice } from '@/lib/public-offer'
import { localizedPath } from '@/lib/i18n-path'
import { authClientReact } from '@libs/auth/authClient'

export function CreditPackPurchase({ planId, recommended = false, appearance = 'card' }: { planId: string; recommended?: boolean; appearance?: 'card' | 'banner' }) {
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
  return <div className={appearance === 'banner' ? 'w-full sm:w-auto sm:min-w-40' : 'mt-4'}>
    {used ? <p role="status" className="py-3 text-sm font-semibold" data-testid="mini-offer-used">{t.payment.checkout.offerUsed}</p> : <Button ref={button} type="button" variant={recommended ? 'default' : 'outline'} className={appearance === 'banner' ? 'h-12 w-full border-white bg-white px-6 font-semibold text-rose-700 hover:bg-white/90 hover:text-rose-800' : 'w-full'} data-testid={`buy-${planId}`} disabled={pending || checkingOffer} onClick={purchase}>
      {pending ? t.payment.checkout.opening : checkingOffer ? t.payment.checkout.checkingOffer : t.payment.checkout.buy}
      {appearance === 'banner' && <ArrowRight className="size-4" aria-hidden="true" />}
    </Button>}
    {error && !used && <p role="alert" className={appearance === 'banner' ? 'mt-2 max-w-xs text-sm text-white' : 'mt-2 text-sm text-destructive'}>{error}</p>}
  </div>
}

export function CreditPackOptions() {
  const { t } = useTranslation()
  return <div className="grid gap-3">{getCreditPacks().filter(pack => pack.planId && pack.price !== null).map(pack =>
    <div key={pack.key} data-credit-pack={pack.key} data-recommended={pack.recommended}
      className={`rounded-xl border p-4 ${pack.recommended ? 'border-primary bg-primary/5 ring-1 ring-primary/20' : 'border-border'}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-semibold">{t.home.pricing.packs[pack.key as keyof typeof t.home.pricing.packs]}</p>
        {pack.recommended && <span className="rounded-full bg-primary px-2.5 py-1 text-xs font-semibold text-primary-foreground">{t.home.pricing.recommended}</span>}
        {pack.key === 'ultimate' && <span className="rounded-full bg-primary/10 px-2.5 py-1 text-xs font-semibold text-primary">{t.home.pricing.bestValue}</span>}
        {pack.key === 'mini' && <span className="rounded-full bg-rose-600 px-2.5 py-1 text-xs font-semibold text-white">{t.pricingPage.miniPack.badge}</span>}
      </div>
      <p className="mt-2 text-xl font-semibold">{t.payment.checkout.edits.replace('{edits}', String(pack.edits))}</p>
      <p className="mt-1 text-sm font-semibold">{t.home.pricing.quality}</p>
      <p className="mt-1 text-sm">{formatPrice(pack.price!, pack.currency)} · {t.home.pricing.oneTime}</p>
      {pack.unitPrice !== null && <p className="mt-1 text-xs text-muted-foreground">{t.home.pricing.perEdit.replace('{price}', formatEditPrice(pack.unitPrice, pack.currency))}</p>}
      <p className="mt-1 text-xs text-muted-foreground">{t.home.pricing.credits.replace('{credits}', String(pack.credits))}</p>
      <CreditPackPurchase planId={pack.planId!} recommended={pack.recommended} />
    </div>
  )}</div>
}
