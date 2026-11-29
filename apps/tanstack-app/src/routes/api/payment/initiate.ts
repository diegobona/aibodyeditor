import { createFileRoute } from '@tanstack/react-router'
import { withCfDb } from '@/lib/with-request-db'
import { config } from '@config'

export const Route = createFileRoute('/api/payment/initiate')({
  server: { handlers: {
  GET: withCfDb(async ({ request }) => {
    const { auth } = await import('@libs/auth')
    const session = await auth.api.getSession({ headers: new Headers(request.headers) })
    if (!session?.user?.id) return Response.json({ error: 'UNAUTHORIZED' }, { status: 401 })
    const { getMiniPurchaseStatus } = await import('@libs/payment/checkout-service')
    return Response.json(await getMiniPurchaseStatus(session.user.id), { headers: { 'Cache-Control': 'no-store' } })
  }),
  POST: withCfDb(async ({ request }) => {
    const { auth } = await import('@libs/auth')
    const session = await auth.api.getSession({ headers: new Headers(request.headers) })
    if (!session?.user?.id) return Response.json({ error: 'UNAUTHORIZED' }, { status: 401 })
    const origin = request.headers.get('origin')
    if (origin && origin !== new URL(config.app.baseUrl).origin) return Response.json({ error: 'INVALID_ORIGIN' }, { status: 403 })
    const { initiateStripeCheckout, CheckoutError } = await import('@libs/payment/checkout-service')
    try {
      const body = await request.json()
      const result = await initiateStripeCheckout(session.user.id, body?.planId, body?.provider)
      return Response.json(result, { headers: { 'Cache-Control': 'no-store' } })
    } catch (error) {
      if (error instanceof CheckoutError) return Response.json({ error: error.code }, { status: error.status })
      if (error instanceof SyntaxError) return Response.json({ error: 'INVALID_INPUT' }, { status: 400 })
      console.error('[Stripe] Checkout creation failed', error instanceof Error ? error.name : 'UnknownError')
      return Response.json({ error: 'PAYMENTS_UNAVAILABLE' }, { status: 503 })
    }
  }) } },
})
