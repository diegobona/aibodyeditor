import { configureAnalyticsPreference, initializeAnalytics, initializePvuv } from '@libs/analytics'
import { plausibleBootstrap } from '@libs/analytics/plausible'

export const plausibleHeadScript = import.meta.env.PROD
  ? plausibleBootstrap(import.meta.env.VITE_PLAUSIBLE_SCRIPT_URL?.trim() || '')
  : undefined

/** Public ingestion token only. Never configure a personal PostHog API key here. */
export function startAnalytics() {
  const preference = configureAnalyticsPreference()
  if (import.meta.env.PROD) initializePvuv()
  void initializeAnalytics(
    import.meta.env.VITE_POSTHOG_PROJECT_TOKEN || '',
    import.meta.env.VITE_POSTHOG_HOST || undefined,
  )
  return preference
}
