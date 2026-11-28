/** Public defaults; provider ingestion settings are supplied at build time. */
export const analyticsConfig = {
  productionOrigin: 'https://aibodyeditor.net',
  apiHost: 'https://us.i.posthog.com',
  internalBrowserKey: 'aibodyeditor:analytics:internal',
  plausibleScriptId: 'plausible-script',
  pvuv: {
    scriptUrl: 'https://www.pvuv.ai/f.js',
    siteId: 'DBh8b4QP',
    apiUrl: 'https://in.pvuv.ai',
    adguard: 'strict',
  },
} as const
