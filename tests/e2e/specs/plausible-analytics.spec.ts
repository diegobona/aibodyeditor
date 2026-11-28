import { expect, test, type BrowserContext } from '@playwright/test'
import { readFileSync } from 'node:fs'

const origin = 'https://aibodyeditor.net'
const internalKey = 'aibodyeditor:analytics:internal'
type Event = { n: string; d: string; u: string; r: string | null; p?: Record<string, string> }
// Fetch the public site script to this ignored path before running the suite.
// The actual vendor tracker executes; all event delivery is intercepted.
const tracker = readFileSync('test-results/plausible-tracker.js', 'utf8')

test.afterEach(async ({ context }) => {
  // Let forwarded lazy assets finish before Playwright closes their context.
  // Keep collector interception installed throughout teardown.
  await Promise.all(context.pages().map(page => page.waitForLoadState('networkidle')))
})

async function setup(context: BrowserContext, baseURL: string | undefined, human = true, host = origin) {
  const events: Event[] = []
  await context.route('https://www.pvuv.ai/f.js', route => route.abort('blockedbyclient'))
  if (human) await context.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }))
  await context.route(`${host}/**`, async route => {
    const url = new URL(route.request().url())
    await route.fulfill({ response: await route.fetch({ url: `${baseURL}${url.pathname}${url.search}` }) })
  })
  await context.route('https://plausible.io/**', async route => {
    if (route.request().url().includes('/js/')) return route.fulfill({ body: tracker, contentType: 'application/javascript' })
    events.push(JSON.parse(route.request().postData()!))
    return route.fulfill({ status: 202, body: '{}' })
  })
  await context.route(/^https:\/\/[^/]*\.posthog\.com\//, route => route.fulfill({ json: { status: 1 } }))
  await context.route('**/api/auth/**', route => route.fulfill({ json: null }))
  await context.route('**/api/body-edit**', route => route.fulfill({ json: route.request().url().endsWith('/guest-session')
    ? { ownerId: 'plausible-test-guest', remaining: 1 }
    : { available: true, costCredits: 10, freeTrialEdits: 1, guestTrialEdits: 1 } }))
  return events
}

test('real tracker counts initial and SPA pages once and sanitizes attribution', async ({ page, context, baseURL }) => {
  const events = await setup(context, baseURL)
  const errors: string[] = []
  page.on('pageerror', e => errors.push(e.message))
  await page.goto(`${origin}/?utm_source=chatgpt&utm_medium=ai&private=hidden#secret`, { referer: 'https://chatgpt.com/c/private-conversation' })
  await expect(page.getByRole('heading', { name: 'AI Body Editor', exact: true })).toBeVisible()
  await expect.poll(() => events.filter(e => e.n === 'pageview').length).toBe(1)
  expect(events[0]).toMatchObject({ d: 'aibodyeditor.net', u: `${origin}/?utm_source=chatgpt&utm_medium=ai`, r: 'https://chatgpt.com' })
  await page.getByRole('link', { name: 'Privacy Policy', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Plausible Analytics', exact: true })).toBeVisible()
  await expect.poll(() => events.filter(e => e.n === 'pageview').length).toBe(2)
  await expect(page.locator('script#plausible-script')).toHaveCount(1)
  await expect(page.locator('script#plausible-init')).toHaveCount(1)
  expect(JSON.stringify(events)).not.toMatch(/hidden|secret|private-conversation|plausible-test-guest/)
  expect(errors).toEqual([])
})

test('owner exclusion persists through reload and can be restored', async ({ page, context, baseURL }) => {
  const events = await setup(context, baseURL)
  await page.goto(`${origin}/?analytics=off`)
  await expect(page.getByText('This browser is excluded from site analytics.', { exact: true })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('heading', { name: 'AI Body Editor', exact: true })).toBeVisible()
  await expect(page.locator('#plausible-script')).toHaveCount(0)
  expect(events).toHaveLength(0)
  await page.goto(`${origin}/?analytics=on`)
  await expect.poll(() => events.filter(e => e.n === 'pageview').length).toBe(1)
  expect(await page.evaluate(key => localStorage.getItem(key), internalKey)).toBeNull()
  const second = await context.newPage()
  await second.goto(`${origin}/?analytics=off`)
  await expect(second.getByText('This browser is excluded from site analytics.', { exact: true })).toBeVisible()
  const count = events.length
  await page.evaluate(() => history.pushState({}, '', '/privacy'))
  await page.waitForTimeout(300)
  expect(events).toHaveLength(count)
})

test('WebDriver, localhost and preview domains never load the tracker', async ({ page, context, baseURL }) => {
  const events = await setup(context, baseURL, false)
  await page.goto(origin)
  await expect(page.getByRole('heading', { name: 'AI Body Editor', exact: true })).toBeVisible()
  await expect(page.locator('#plausible-script')).toHaveCount(0)
  await page.goto(baseURL!)
  await expect(page.getByRole('heading', { name: 'AI Body Editor', exact: true })).toBeVisible()
  await expect(page.locator('#plausible-script')).toHaveCount(0)
  expect(events).toHaveLength(0)
})

test('preview host is excluded even for a human browser', async ({ page, context, baseURL }) => {
  const preview = 'https://aibodyeditor.example.workers.dev'
  const events = await setup(context, baseURL, true, preview)
  await page.goto(preview)
  await expect(page.getByRole('heading', { name: 'AI Body Editor', exact: true })).toBeVisible()
  await expect(page.locator('#plausible-script')).toHaveCount(0)
  expect(events).toHaveLength(0)
})

test('enhanced event properties cannot expose form data or private result URLs', async ({ page, context, baseURL }) => {
  const events = await setup(context, baseURL)
  await page.goto(origin)
  await expect.poll(() => events.filter(e => e.n === 'pageview').length).toBe(1)
  await page.evaluate(() => {
    const send = (window as any).plausible
    send('Outbound Link: Click', { props: { url: 'https://example.com/docs?token=secret#private', email: 'secret@example.com' } })
    send('File Download', { props: { url: `${location.origin}/api/body-edit/result/private.png?signature=secret` } })
    send('Form: Submission', { props: { email: 'secret@example.com', prompt: 'private-editor-prompt' } })
  })
  await expect.poll(() => events.filter(e => e.n === 'Form: Submission').length).toBe(1)
  expect(events.find(e => e.n === 'Outbound Link: Click')?.p).toEqual({ url: 'https://example.com/docs' })
  expect(events.some(e => e.n === 'File Download')).toBe(false)
  expect(JSON.stringify(events)).not.toMatch(/secret|private|signature|email|prompt/)
})

test('privacy disclosure and existing SSR SEO remain present', async ({ request, baseURL }) => {
  const home = await request.get(baseURL!), privacy = await request.get(`${baseURL}/privacy`)
  expect(home.status()).toBe(200)
  expect(privacy.status()).toBe(200)
  const html = await home.text()
  expect(html).toContain('<h1')
  expect(html.match(/rel="canonical"/g)).toHaveLength(1)
  expect(html).toContain('id="plausible-init"')
  expect(await privacy.text()).toContain('Plausible Analytics, hosted in the EU')
})
