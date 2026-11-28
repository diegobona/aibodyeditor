/// <reference types="vite/client" />
import { useEffect, type ReactNode } from 'react'
import {
  Outlet,
  createRootRoute,
  HeadContent,
  Scripts,
  useLoaderData,
  useRouterState,
} from '@tanstack/react-router'
import { config } from '@config'
import { getPublicFeatureFlags } from '@/lib/feature-flags'
import { localeFromPath } from '@/lib/i18n-path'
import { plausibleHeadScript, startAnalytics } from '@/lib/analytics'
import { useTranslation } from '@/hooks/use-translation'
import { toast } from 'sonner'
import { NotFound } from '@/components/not-found'
import { ThemeProvider } from '@libs/react-shared/hooks/use-theme'
import { ThemeScript } from '@libs/react-shared/components/theme-script'
import { Toaster } from '@libs/react-shared/ui/sonner'
import '../styles.css'

// Page-level title/description/canonical/OG/JSON-LD come from `seo()` in each route.
export const Route = createRootRoute({
  loader: () => getPublicFeatureFlags(),
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
    ],
    links: [
      { rel: 'icon', href: '/favicon.ico?v=20261018' },
      { rel: 'icon', type: 'image/png', sizes: '32x32', href: '/favicon-32x32.png?v=20261018' },
      { rel: 'apple-touch-icon', href: '/apple-touch-icon.png?v=20261018' },
      { rel: 'manifest', href: '/site.webmanifest' },
    ],
  }),
  notFoundComponent: NotFound,
  component: RootComponent,
})

export function useAffiliateEnabled() {
  return useLoaderData({
    from: '__root__',
    select: (data) => data.affiliateEnabled,
  })
}

function useReferralCapture() {
  useEffect(() => {
    const url = new URL(window.location.href)
    const ref = url.searchParams.get('ref')
    if (!ref) return
    const referralCookieName = config.affiliate.cookie.name
    const existing = document.cookie.split(';').some(c => c.trim().startsWith(`${referralCookieName}=`))
    if (!existing) {
      const expires = new Date(
        Date.now() + config.affiliate.cookie.expiryDays * 24 * 60 * 60 * 1000,
      ).toUTCString()
      document.cookie = `${referralCookieName}=${encodeURIComponent(ref)}; path=/; expires=${expires}; samesite=lax`
    }
    url.searchParams.delete('ref')
    window.history.replaceState({}, '', url.pathname + url.search + url.hash)
  }, [])
}

function RootComponent() {
  const { t } = useTranslation()
  useReferralCapture()
  useEffect(() => {
    const preference = startAnalytics()
    if (preference) toast(preference.excluded ? t.analytics.excluded : t.analytics.enabled, {
      id: 'analytics-preference', duration: Infinity, closeButton: true,
      description: preference.persistent ? undefined : t.analytics.storageUnavailable,
    })
  }, [t.analytics])
  return (
    <RootDocument>
      <Outlet />
    </RootDocument>
  )
}

/** `<html lang>` from the URL path only: `/` -> "en", `/de/...` -> "de". */
function useHtmlLang(): string {
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  return localeFromPath(pathname)
}

function RootDocument({ children }: Readonly<{ children: ReactNode }>) {
  const lang = useHtmlLang()
  return (
    <html lang={lang} suppressHydrationWarning>
      <head>
        <HeadContent />
        <ThemeScript />
        {plausibleHeadScript && <script id="plausible-init" dangerouslySetInnerHTML={{ __html: plausibleHeadScript }} />}
      </head>
      <body className="antialiased">
        <ThemeProvider>
          {children}
          <Toaster />
        </ThemeProvider>
        <Scripts />
      </body>
    </html>
  )
}
