import { createFileRoute } from '@tanstack/react-router'
import { withCfDb } from '@/lib/with-request-db'

export const Route = createFileRoute('/api/payment/webhook/stripe')({
  server: {
    handlers: {
      POST: withCfDb(async ({ request }) => {
        const body = await request.text()
        const signature = request.headers.get('stripe-signature')
        if (!signature) return Response.json({ error: 'No signature' }, { status: 400 })

        try {
          const { StripeProvider } = await import('@libs/payment/providers/stripe')
          const stripeProvider = new StripeProvider()
          const verification = await stripeProvider.handleWebhook(body, signature)
          if (!verification.success) return Response.json({ error: 'Webhook verification failed' }, { status: 400 })
          return Response.json({ received: true })
        } catch (err) {
          console.error('[Stripe] Webhook processing failed', err instanceof Error ? err.name : 'UnknownError')
          return Response.json({ error: 'Webhook handler failed' }, { status: 500 })
        }
      }),
    },
  },
})
