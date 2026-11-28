import { analyticsConfig } from '../../config/analytics'

/** Runs in the document head before the tracker or React hydration. */
function bootstrap(origin: string, internalKey: string, scriptId: string, scriptUrl: string) {
  // Match the vendor's automation guard, including its official verifier flag.
  if (window.location.origin !== origin || (navigator.webdriver && !('__plausible' in window)) || document.getElementById(scriptId)) return
  const isExcluded = () => {
    const choice = new URL(window.location.href).searchParams.get('analytics')
    if (choice === 'on') return false
    if (choice === 'off') return true
    try { return localStorage.getItem(internalKey) === '1' } catch { return false }
  }
  if (isExcluded()) return

  // The vendor's engagement beacons bypass transformRequest. Filter only its
  // collector here so a later opt-out also suppresses those existing listeners.
  const originalFetch = window.fetch
  window.fetch = (input, init) => {
    const endpoint = input instanceof Request ? input.url : String(input)
    if (endpoint === 'https://plausible.io/api/event' && isExcluded()) {
      return Promise.resolve(new Response(null, { status: 202 }))
    }
    return originalFetch.call(window, input, init)
  }

  type Payload = { u: string; r?: string | null; p?: Record<string, unknown>; [key: string]: unknown }
  type Plausible = { (...args: unknown[]): void; q?: unknown[]; o?: unknown; init?: (options: unknown) => void }
  const scope = window as unknown as { plausible: Plausible }
  const plausible = scope.plausible = scope.plausible || function (...args: unknown[]) {
    (plausible.q = plausible.q || []).push(args)
  }
  plausible.init = plausible.init || function (options: unknown) { plausible.o = options || {} }
  const sanitizeUrl = (value: string, attribution: boolean) => {
    try {
      const url = new URL(value)
      for (const key of [...url.searchParams.keys()]) {
        if (!attribution || !['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'ref', 'source'].includes(key)) url.searchParams.delete(key)
      }
      url.hash = ''
      return url.href
    } catch { return '' }
  }
  plausible.init({
    transformRequest: (payload: Payload) => {
      if (isExcluded()) return null
      payload.u = sanitizeUrl(payload.u, true)
      if (payload.r) { try { payload.r = new URL(payload.r).origin } catch { payload.r = '' } }
      // Enhanced measurements may include link/download/form URLs; never forward
      // signed private result links, form values or arbitrary custom properties.
      if (payload.p) {
        const props: Record<string, string> = {}
        for (const key of ['url', 'path']) {
          const value = payload.p[key]
          if (typeof value === 'string' && /^https?:\/\//.test(value)) {
            const url = new URL(value)
            if (url.origin === origin && /^\/api\//.test(url.pathname)) return null
            props[key] = sanitizeUrl(value, false)
          }
        }
        payload.p = props
      }
      return payload
    },
  })
  const script = document.createElement('script')
  script.id = scriptId
  script.async = true
  script.src = scriptUrl
  document.head.appendChild(script)
}

/** Only accept an official site-specific public tracker URL. No API credentials. */
export function plausibleBootstrap(scriptUrl: string): string | undefined {
  if (!/^https:\/\/plausible\.io\/js\/pa-[\w-]+\.js$/.test(scriptUrl)) return
  return `(${bootstrap.toString()})(${[
    analyticsConfig.productionOrigin, analyticsConfig.internalBrowserKey,
    analyticsConfig.plausibleScriptId, scriptUrl,
  ].map(value => JSON.stringify(value)).join(',')});`
}
