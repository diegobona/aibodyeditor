import type { PostHog, PostHogConfig } from 'posthog-js'
import { analyticsConfig } from '../../config/analytics'

const attributionParameters = new Set(['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'ref', 'source'])

let internalBrowser = false

function isInternalBrowser(): boolean {
  try { internalBrowser = window.localStorage.getItem(analyticsConfig.internalBrowserKey) === '1' } catch { /* Use the page-local choice if storage is unavailable. */ }
  return internalBrowser
}

/** Apply an explicit browser preference before loading the SDK or sending a visit. */
export function configureAnalyticsPreference(): { excluded: boolean; persistent: boolean } | undefined {
  if (typeof window === 'undefined' || window.location.origin !== analyticsConfig.productionOrigin) return
  const url = new URL(window.location.href)
  const choice = url.searchParams.get('analytics')
  if (choice !== 'off' && choice !== 'on') return
  internalBrowser = choice === 'off'
  let persistent = true
  try {
    if (internalBrowser) window.localStorage.setItem(analyticsConfig.internalBrowserKey, '1')
    else window.localStorage.removeItem(analyticsConfig.internalBrowserKey)
  } catch { persistent = false }
  url.searchParams.delete('analytics')
  window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash)
  return { excluded: internalBrowser, persistent }
}

/** Load PVUV once per document after applying the browser's reporting preference. */
export function initializePvuv() {
  if (typeof window === 'undefined' || window.location.origin !== analyticsConfig.productionOrigin || isInternalBrowser()) return
  const { scriptUrl, siteId, apiUrl, adguard } = analyticsConfig.pvuv
  if (document.querySelector(`script[src="${scriptUrl}"]`)) return
  const script = document.createElement('script')
  script.defer = true
  script.src = scriptUrl
  script.dataset.site = siteId
  script.dataset.api = apiUrl
  script.dataset.adguard = adguard
  document.head.appendChild(script)
}

/** Preserve campaign attribution, removing private query values and fragments. */
function pageUrl(value: string): string {
  try {
    const url = new URL(value)
    for (const key of [...url.searchParams.keys()]) {
      if (!attributionParameters.has(key)) url.searchParams.delete(key)
    }
    url.hash = ''
    return url.href
  } catch { return '' }
}

export const analyticsOptions: Partial<PostHogConfig> = {
  defaults: '2026-05-30',
  capture_pageview: 'history_change',
  capture_pageleave: true,
  opt_out_useragent_filter: false,
  autocapture: false,
  person_profiles: 'never',
  persistence: 'localStorage',
  disable_session_recording: true,
  disable_surveys: true,
  advanced_disable_flags: true,
  capture_performance: false,
  capture_exceptions: false,
  capture_dead_clicks: false,
  before_send: event => {
    if (!event || isInternalBrowser() || !['$pageview', '$pageleave'].includes(event.event)) return null
    for (const key of ['$current_url', '$initial_current_url', '$session_entry_url', '$prev_pageview_url']) {
      if (typeof event.properties[key] === 'string') event.properties[key] = pageUrl(event.properties[key])
    }
    for (const key of ['$referrer', '$initial_referrer', '$session_entry_referrer']) {
      const value = event.properties[key]
      if (typeof value === 'string' && /^https?:\/\//.test(value)) {
        try { event.properties[key] = new URL(value).origin } catch { delete event.properties[key] }
      }
    }
    return event
  },
}

let client: Promise<PostHog | undefined> | undefined

/** Client-only and idempotent; local development and preview hosts never ingest. */
export function initializeAnalytics(projectToken: string, apiHost: string = analyticsConfig.apiHost): Promise<PostHog | undefined> {
  if (typeof window === 'undefined' || window.location.origin !== analyticsConfig.productionOrigin || !projectToken || navigator.webdriver || isInternalBrowser()) {
    return Promise.resolve(undefined)
  }
  client ??= import('posthog-js/no-external').then(({ default: posthog }) => {
    if (isInternalBrowser()) return undefined
    posthog.init(projectToken, { ...analyticsOptions, api_host: apiHost })
    return posthog
  }).catch(() => undefined)
  return client
}
