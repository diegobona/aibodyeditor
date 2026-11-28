import { useEffect, useRef, useState } from 'react'
import { useRouter } from '@tanstack/react-router'
import { Button } from '@libs/react-shared/ui/button'
import { useTranslation } from '@/hooks/use-translation'
import { getCreditPacks, formatPrice, CREDITS_PER_EDIT } from '@/lib/public-offer'
import { localizedPath } from '@/lib/i18n-path'

export function CreditPackPurchase({ planId }: { planId: string }) {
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
        const returnTo = `${localizedPath('/', locale)}?buy=${encodeURIComponent(planId)}#pricing`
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
    <Button ref={button} type="button" className="w-full" data-testid={`buy-${planId}`} disabled={pending} onClick={purchase}>
      {pending ? t.payment.checkout.opening : t.payment.checkout.buy}
    </Button>
    {error && <p role="alert" className="mt-2 text-sm text-destructive">{error}</p>}
  </div>
}

export function CreditPackOptions() {
  const { t } = useTranslation()
  return <div className="grid gap-3">{getCreditPacks().filter(pack => pack.planId && pack.price !== null).map(pack =>
    <div key={pack.key} className="rounded-xl border p-4">
      <p className="font-semibold">{t.home.pricing.packs[pack.key as 'starter' | 'pro']} · {formatPrice(pack.price!, pack.currency)}</p>
      <p className="mt-1 text-sm text-muted-foreground">{t.payment.checkout.edits.replace('{edits}', String(pack.credits! / CREDITS_PER_EDIT!))}</p>
      <CreditPackPurchase planId={pack.planId!} />
    </div>
  )}</div>
}
