import { useEffect, useRef, useState } from 'react'
import { useRouter } from '@tanstack/react-router'
import { Button } from '@libs/react-shared/ui/button'
import { useTranslation } from '@/hooks/use-translation'
import { getCreditPacks, formatPrice, formatEditPrice } from '@/lib/public-offer'
import { localizedPath } from '@/lib/i18n-path'

export function CreditPackPurchase({ planId, recommended = false }: { planId: string; recommended?: boolean }) {
  const { t, locale } = useTranslation()
  const router = useRouter()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const button = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('buy') === planId) button.current?.focus()
  }, [planId])
  async function purchase() {
    if (pending) return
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
      if (!response.ok) throw new Error('Checkout unavailable')
      const result = await response.json()
      const checkout = new URL(result.paymentUrl)
      if (checkout.protocol !== 'https:' || checkout.hostname !== 'checkout.stripe.com') throw new Error('Invalid checkout URL')
      window.location.assign(checkout.href)
    } catch {
      setError(t.payment.checkout.unavailable)
      setPending(false)
    }
  }
  return <div className="mt-4">
    <Button ref={button} type="button" variant={recommended ? 'default' : 'outline'} className="w-full" data-testid={`buy-${planId}`} disabled={pending} onClick={purchase}>
      {pending ? t.payment.checkout.opening : t.payment.checkout.buy}
    </Button>
    {error && <p role="alert" className="mt-2 text-sm text-destructive">{error}</p>}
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
      </div>
      <p className="mt-2 text-xl font-semibold">{t.payment.checkout.edits.replace('{edits}', String(pack.edits))}</p>
      <p className="mt-1 text-sm">{formatPrice(pack.price!, pack.currency)} · {t.home.pricing.oneTime}</p>
      {pack.unitPrice !== null && <p className="mt-1 text-xs text-muted-foreground">{t.home.pricing.perEdit.replace('{price}', formatEditPrice(pack.unitPrice, pack.currency))}</p>}
      <p className="mt-1 text-xs text-muted-foreground">{t.home.pricing.credits.replace('{credits}', String(pack.credits))}</p>
      <CreditPackPurchase planId={pack.planId!} recommended={pack.recommended} />
    </div>
  )}</div>
}
