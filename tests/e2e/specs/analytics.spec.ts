import { expect, test, type BrowserContext } from '@playwright/test'
import { gunzipSync } from 'node:zlib'

const origin = 'https://aibodyeditor.net'
const internalKey = 'aibodyeditor:analytics:internal'
type Captured = { event: string; properties: Record<string, unknown> }

function decodeEvents(buffer: Buffer): Captured[] {
  let text = (buffer[0] === 31 && buffer[1] === 139 ? gunzipSync(buffer) : buffer).toString('utf8')
  if (!/^[\[{]/.test(text)) {
    const data = new URLSearchParams(text).get('data')
    if (data) text = Buffer.from(data, 'base64').toString('utf8')
  }
  const json = JSON.parse(text)
  return Array.isArray(json) ? json : Array.isArray(json.batch) ? json.batch : [json]
}

async function mockApp(context: BrowserContext) {
  await context.route('**/api/auth/**', route => route.fulfill({ json: null }))
  await context.route('**/api/body-edit**', route => {
    if (route.request().url().endsWith('/guest-session')) return route.fulfill({ json: { ownerId: 'analytics-guest', remaining: 1 } })
    expect(route.request().method()).toBe('GET')
    return route.fulfill({ json: { available: true, costCredits: 10, freeTrialEdits: 1, guestTrialEdits: 1 } })
  })
}

async function interceptedSite(context: BrowserContext, baseURL: string | undefined, human = true, host = origin) {
  const events: Captured[] = [], unexpected: string[] = []
  await context.route('https://www.pvuv.ai/f.js', route => route.abort('blockedbyclient'))
  await context.route('https://plausible.io/**', route => route.abort())
  if (human) {
    // Only these fully intercepted tests simulate a visitor. Never do this in live smoke checks.
    await context.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }))
  }
  await context.route(`${host}/**`, async route => {
    const url = new URL(route.request().url())
    const response = await route.fetch({
      url: `${baseURL}${url.pathname}${url.search}`,
      headers: { ...route.request().headers(), 'x-forwarded-proto': 'https' },
    })
    await route.fulfill({ response })
  })
  await context.route(/^https:\/\/[^/]*\.posthog\.com\//, async route => {
    const request = route.request(), url = new URL(request.url())
    if (request.method() === 'POST' && /\/(?:e|batch)\//.test(url.pathname)) {
      expect(url.origin).toBe('https://us.i.posthog.com')
      events.push(...decodeEvents(request.postDataBuffer()!))
    } else unexpected.push(url.pathname)
    await route.fulfill({ json: { status: 1 } })
  })
  await mockApp(context)
  return { events, unexpected }
}

test('PVUV loads once with strict mode and blocked tracking permits navigation', async ({ page, context, baseURL }) => {
  await interceptedSite(context, baseURL)
  let requests = 0
  let documents = 0
  page.on('request', request => {
    if (request.url() === 'https://www.pvuv.ai/f.js') requests++
    if (request.isNavigationRequest() && request.frame() === page.mainFrame()) documents++
  })
  await page.goto(origin)
  const script = page.locator('head script[src="https://www.pvuv.ai/f.js"]')
  await expect(script).toHaveCount(1)
  await expect(script).toHaveAttribute('data-site', 'DBh8b4QP')
  await expect(script).toHaveAttribute('data-api', 'https://in.pvuv.ai')
  await expect(script).toHaveAttribute('data-adguard', 'strict')
  await expect(script).toHaveJSProperty('defer', true)
  await page.locator('footer').getByRole('link', { name: 'Privacy Policy', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'PVUV Analytics' })).toBeVisible()
  await expect(script).toHaveCount(1)
  expect(requests).toBe(documents)
})

test('PVUV respects browser exclusion, restoration and the preview host', async ({ page, context, baseURL }) => {
  await interceptedSite(context, baseURL)
  const script = page.locator('script[src="https://www.pvuv.ai/f.js"]')
  await page.goto(`${origin}/?analytics=off`)
  await expect(page.getByText('This browser is excluded from site analytics.', { exact: true })).toBeVisible()
  await expect(script).toHaveCount(0)
  await page.reload({ waitUntil: 'networkidle' })
  await expect(script).toHaveCount(0)
  await page.goto(`${origin}/?analytics=on`)
  await expect(script).toHaveCount(1)
  const preview = 'https://pvuv-preview.example'
  await interceptedSite(context, baseURL, true, preview)
  await page.goto(preview, { waitUntil: 'networkidle' })
  await expect(page.getByRole('heading', { name: 'AI Body Editor', exact: true })).toBeVisible()
  await expect(script).toHaveCount(0)
})

test('anonymous pageviews and pagehide timing retain attribution and protect editor data', async ({ page, context, baseURL }) => {
  const { events, unexpected } = await interceptedSite(context, baseURL)
  await page.goto(`${origin}/?utm_source=chatgpt&utm_medium=ai&private_test=do-not-send#private-fragment`, {
    referer: 'https://chatgpt.com/c/private-conversation?private-referrer=hidden',
  })
  await expect(page.getByRole('heading', { name: 'AI Body Editor', exact: true })).toBeVisible()
  await expect.poll(() => events.length).toBe(1)
  expect(events[0].event).toBe('$pageview')
  expect(events[0].properties.$host).toBe('aibodyeditor.net')
  expect(events[0].properties.$referring_domain).toBe('chatgpt.com')
  expect(events[0].properties.utm_source).toBe('chatgpt')
  expect(events[0].properties.utm_medium).toBe('ai')
  const visitorId = events[0].properties.distinct_id
  expect(visitorId).toEqual(expect.any(String))
  await page.getByRole('button', { name: 'Extra instructions (optional)', exact: true }).click()
  await page.getByRole('textbox', { name: 'Extra body-edit instructions', exact: true }).fill('private-editor-prompt')
  await page.evaluate(() => window.history.pushState({}, '', '/?private_test=still-private#fragment'))
  await page.waitForTimeout(1200)
  expect(events).toHaveLength(1)
  await page.evaluate(() => window.history.pushState({}, '', '/privacy?private_test=hidden#private-fragment'))
  await expect.poll(() => events.length).toBe(2)
  expect(events[1].event).toBe('$pageview')
  expect(events[1].properties.$prev_pageview_duration).toBeGreaterThan(1)
  expect(events[1].properties.$prev_pageview_id).toBe(events[0].properties.$pageview_id)
  await page.waitForTimeout(1100)
  // Exercise the SDK's real lifecycle listener while this document is alive.
  // Chromium can cancel routed sendBeacon requests during document destruction;
  // interception cannot assert guaranteed delivery after an actual departure.
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: false })))
  await expect.poll(() => events.length).toBe(3)
  expect(events[2].event).toBe('$pageleave')
  expect(events[2].properties.$prev_pageview_duration).toBeGreaterThan(1)
  expect(events[2].properties.$prev_pageview_pathname).toBe('/privacy')
  expect(events.every(event => event.properties.distinct_id === visitorId)).toBe(true)
  expect(events.map(event => event.event)).toEqual(['$pageview', '$pageview', '$pageleave'])
  expect(unexpected).toEqual([])
  for (const value of ['private_test', 'do-not-send', 'private-fragment', 'private-conversation', 'private-referrer', 'private-editor-prompt', 'analytics-guest']) {
    expect(JSON.stringify(events)).not.toContain(value)
  }
})

test('ChatGPT referrer is retained without any UTM parameters', async ({ page, context, baseURL }) => {
  const { events } = await interceptedSite(context, baseURL)
  await page.goto(origin, { referer: 'https://chatgpt.com/c/private-conversation' })
  await expect.poll(() => events.length).toBe(1)
  expect(events[0].event).toBe('$pageview')
  expect(events[0].properties.$referring_domain).toBe('chatgpt.com')
  expect(events[0].properties.$referrer).toBe('https://chatgpt.com')
  expect(events[0].properties.utm_source).toBeUndefined()
  expect(JSON.stringify(events)).not.toContain('private-conversation')
})

test('ChatGPT campaign attribution is retained when the browser supplies no referrer', async ({ page, context, baseURL }) => {
  const { events } = await interceptedSite(context, baseURL)
  await page.goto(`${origin}/?utm_source=chatgpt.com&utm_medium=ai-assistant`)
  await expect.poll(() => events.length).toBe(1)
  expect(events[0].event).toBe('$pageview')
  expect(events[0].properties.utm_source).toBe('chatgpt.com')
  expect(events[0].properties.utm_medium).toBe('ai-assistant')
  expect(events[0].properties.$current_url).toContain('utm_source=chatgpt.com')
  expect(events[0].properties.$referring_domain).not.toBe('chatgpt.com')
})

test('internal browser exclusion applies before the first event, survives reload and can be reversed', async ({ page, context, baseURL }) => {
  const { events, unexpected } = await interceptedSite(context, baseURL)
  await page.goto(`${origin}/?analytics=off&utm_source=internal`)
  await expect(page.getByText('This browser is excluded from site analytics.', { exact: true })).toBeVisible()
  expect(page.url()).toBe(`${origin}/?utm_source=internal`)
  expect(await page.evaluate(key => localStorage.getItem(key), internalKey)).toBe('1')
  await page.screenshot({ path: 'test-results/analytics-excluded.png' })
  await page.reload()
  await expect(page.getByRole('heading', { name: 'AI Body Editor', exact: true })).toBeVisible()
  await page.waitForTimeout(1500)
  expect(events).toEqual([])
  expect(unexpected).toEqual([])
  await page.goto(`${origin}/?analytics=on`)
  await expect(page.getByText('Anonymous site analytics is enabled for this browser.', { exact: true })).toBeVisible()
  await expect.poll(() => events.length).toBe(1)
  expect(await page.evaluate(key => localStorage.getItem(key), internalKey)).toBeNull()
  expect(page.url()).toBe(`${origin}/`)
  expect(JSON.stringify(events)).not.toContain('analytics=')
})

test('an already-open tab honors another tab excluding the browser without changing identity', async ({ page, context, baseURL }) => {
  const { events } = await interceptedSite(context, baseURL)
  await page.goto(origin)
  await expect.poll(() => events.length).toBe(1)
  const visitorId = events[0].properties.distinct_id
  const settings = await context.newPage()
  await settings.goto(`${origin}/?analytics=off`)
  await expect(settings.getByText('This browser is excluded from site analytics.', { exact: true })).toBeVisible()
  await page.evaluate(() => window.history.pushState({}, '', '/privacy'))
  await page.goto('about:blank')
  await page.waitForTimeout(1500)
  expect(events).toHaveLength(1)
  await settings.goto(`${origin}/?analytics=on`)
  await expect.poll(() => events.length).toBe(2)
  expect(events[1].properties.distinct_id).toBe(visitorId)
})

test('WebDriver automation is excluded before the SDK initializes', async ({ page, context, baseURL }) => {
  const { events, unexpected } = await interceptedSite(context, baseURL, false)
  await page.goto(origin)
  await expect(page.getByRole('heading', { name: 'AI Body Editor', exact: true })).toBeVisible()
  expect(await page.evaluate(() => navigator.webdriver)).toBe(true)
  await page.waitForTimeout(1500)
  expect(events).toEqual([])
  expect(unexpected).toEqual([])
})

test('known crawler user agents retain the SDK bot filter', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ userAgent: 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)' })
  try {
    const { events } = await interceptedSite(context, baseURL)
    const page = await context.newPage()
    await page.goto(origin)
    await expect(page.getByRole('heading', { name: 'AI Body Editor', exact: true })).toBeVisible()
    await page.waitForTimeout(1500)
    expect(events).toEqual([])
  } finally { await context.close() }
})

test('local and preview origins are excluded; updated privacy disclosure is server rendered', async ({ page, context, baseURL, request }) => {
  const { events, unexpected } = await interceptedSite(context, baseURL)
  const response = await request.get('/privacy')
  expect(response.status()).toBe(200)
  const html = await response.text()
  expect(html).toContain('We use PostHog for basic visit and referral-source statistics')
  expect(html).toContain('Its US-hosted service')
  expect(html).toContain('country, region and city')
  expect(html).toContain('https://aibodyeditor.net/privacy')
  await page.goto('/')
  await page.locator('footer').getByRole('link', { name: 'Privacy Policy', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Privacy Policy', exact: true })).toBeVisible()
  await expect(page.locator('article')).toContainText('Session recordings and automatic click tracking are disabled')
  await page.screenshot({ path: 'test-results/posthog-privacy.png', fullPage: true })
  const previewOrigin = 'https://analytics-preview.workers.dev'
  await context.route(`${previewOrigin}/**`, async route => {
    const url = new URL(route.request().url())
    await route.fulfill({ response: await route.fetch({ url: `${baseURL}${url.pathname}${url.search}` }) })
  })
  await mockApp(context)
  await page.goto(previewOrigin)
  await expect(page.getByRole('button', { name: 'Extra instructions (optional)', exact: true })).toBeVisible()
  await page.waitForTimeout(1500)
  expect(events).toEqual([])
  expect(unexpected).toEqual([])
})
