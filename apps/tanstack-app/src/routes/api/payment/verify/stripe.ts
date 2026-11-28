import { createFileRoute } from '@tanstack/react-router'
import { withCfDb } from '@/lib/with-request-db'

export const Route = createFileRoute('/api/payment/verify/stripe')({
  server: { handlers: { GET: withCfDb(async ({ request }) => {
    const { auth } = await import('@libs/auth')
    const session = await auth.api.getSession({ headers: new Headers(request.headers) })
    if (!session?.user?.id) return Response.json({ error: 'UNAUTHORIZED' }, { status: 401 })
    const { verifyStripeCheckout, CheckoutError } = await import('@libs/payment/checkout-service')
    try {
      const result = await verifyStripeCheckout(session.user.id, new URL(request.url).searchParams.get('session_id'))
      return Response.json(result, { headers: { 'Cache-Control': 'no-store' } })
    } catch (error) {
      if (error instanceof CheckoutError) return Response.json({ error: error.code }, { status: error.status })
      console.error('[Stripe] Verification failed', error instanceof Error ? error.name : 'UnknownError')
      return Response.json({ error: 'VERIFICATION_UNAVAILABLE' }, { status: 503 })
    }
  }) } },
})
