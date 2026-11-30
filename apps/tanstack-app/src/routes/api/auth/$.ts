import { createFileRoute } from '@tanstack/react-router'
import { withCfDb } from '@/lib/with-request-db'
import { rejectDisabledLogin } from '@libs/auth/login-policy'

export const Route = createFileRoute('/api/auth/$')({
  server: {
    handlers: {
      GET: (context) => rejectDisabledLogin(context.request) ?? withCfDb(async ({ request }) => {
        const { auth } = await import('@libs/auth')
        return await auth.handler(request)
      })(context),
      POST: (context) => rejectDisabledLogin(context.request) ?? withCfDb(async ({ request }) => {
        const { auth } = await import('@libs/auth')
        return await auth.handler(request)
      })(context),
    },
  },
})
