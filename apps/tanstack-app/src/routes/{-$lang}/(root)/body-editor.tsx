import { createFileRoute, redirect } from '@tanstack/react-router'
import { localizedPath } from '@/lib/i18n-path'

/**
 * Legacy client-navigation fallback. HTTP GET/HEAD redirects are handled by
 * url-policy.ts through start.ts before any page HTML is rendered.
 */
export const Route = createFileRoute('/{-$lang}/(root)/body-editor')({
  beforeLoad: ({ params, location }) => {
    // Do not turn unmatched descendants into soft redirects.
    if (location.pathname.replace(/\/+$/, '') === localizedPath('/body-editor', params.lang)) {
      throw redirect({ href: localizedPath('/', params.lang) + location.searchStr + location.hash, statusCode: 301 })
    }
  },
})
