import { createFileRoute } from '@tanstack/react-router'
import { routeHead } from '@/lib/seo'
import { useTranslation } from '@/hooks/use-translation'
import { Button } from '@libs/react-shared/ui/button'
import { CheckCircle2, Loader2, CircleAlert } from 'lucide-react'
import { useEffect, useState } from 'react'
import { localizedPath } from '@/lib/i18n-path'
import { PLANS_PATH } from '@/lib/paths'
import { refreshBodyEditAccounts } from '@libs/react-shared/hooks/use-body-edit-account'

export const Route = createFileRoute('/{-$lang}/(root)/payment-success')({
  head: routeHead('paymentSuccess'), component: PaymentSuccessPage,
})

function PaymentSuccessPage() {
  const { t, locale } = useTranslation()
  const copy = t.payment.checkout
  const [state, setState] = useState<'processing' | 'fulfilled' | 'failed' | 'error'>('processing')
  const [attempt, setAttempt] = useState(0)
  const [polling, setPolling] = useState(true)
  useEffect(() => {
    let canceled = false
    let timer: ReturnType<typeof setTimeout> | undefined
    let requests = 0
    setPolling(true)
    setState('processing')
    const sessionId = new URLSearchParams(window.location.search).get('session_id')
    async function check() {
      try {
        if (!sessionId) throw new Error('Missing session')
        const response = await fetch(`/api/payment/verify/stripe?session_id=${encodeURIComponent(sessionId)}`)
        if (canceled) return
        if (response.status === 401) {
          window.location.replace(`${localizedPath('/signin', locale)}?returnTo=${encodeURIComponent(window.location.pathname + window.location.search)}`)
          return
        }
        if (!response.ok) throw new Error('Verification unavailable')
        const result = await response.json()
        if (canceled) return
        if (result.success && result.status === 'fulfilled') { refreshBodyEditAccounts(); setState('fulfilled'); setPolling(false); return }
        if (result.status === 'failed' || result.status === 'refunded') { setState('failed'); setPolling(false); return }
        setState('processing')
      } catch {
        if (canceled) return
        setState('error')
      }
      requests += 1
      if (requests < 12 && sessionId) timer = setTimeout(check, 2000)
      else setPolling(false)
    }
    void check()
    return () => { canceled = true; if (timer) clearTimeout(timer) }
  }, [locale, attempt])
  const success = state === 'fulfilled'
  const failed = state === 'failed'
  const error = state === 'error'
  return <div className="container max-w-2xl py-20">
    <div className="flex flex-col items-center space-y-6 text-center" aria-live="polite">
      {success ? <CheckCircle2 className="h-12 w-12 text-green-600" /> : polling ? <Loader2 className="text-primary h-12 w-12 animate-spin" /> : <CircleAlert className="h-12 w-12 text-muted-foreground" />}
      <h1 className="text-3xl font-bold">{success ? t.payment.result.success.title : failed ? copy.failedTitle : error ? copy.errorTitle : copy.processingTitle}</h1>
      <p className="text-muted-foreground">{success ? copy.confirmed : failed ? copy.failedDescription : error ? copy.errorDescription : copy.processingDescription}</p>
      <div className="flex flex-wrap justify-center gap-4 pt-6">
        {!success && !failed && <Button disabled={polling} onClick={() => setAttempt(value => value + 1)}>{copy.retry}</Button>}
        <Button asChild><a href={localizedPath('/dashboard', locale)}>{copy.viewCredits}</a></Button>
        <Button variant="outline" asChild><a href={localizedPath(failed ? PLANS_PATH : '/', locale)}>{failed ? t.common.viewPlans : t.payment.result.success.actions.backToHome}</a></Button>
      </div>
    </div>
  </div>
}
