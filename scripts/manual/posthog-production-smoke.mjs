// Read-only production verification. All analytics requests are intercepted.
import { chromium, request } from '@playwright/test'
import { mkdir, writeFile } from 'node:fs/promises'

const origin = 'https://aibodyeditor.net'
const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY } : undefined
const api = await request.newContext({ proxy })
await mkdir('test-results', { recursive: true })
const homepage = await api.get(origin), privacy = await api.get(`${origin}/privacy`)
const html = await homepage.text(), privacyHtml = await privacy.text()
const browser = await chromium.launch({ channel: 'msedge', headless: true, proxy })
try {
  const context = await browser.newContext()
  await context.route('https://plausible.io/**', route => route.abort())
  const analyticsRequests = []
  await context.route(/^https:\/\/[^/]*\.posthog\.com\//, async route => {
    analyticsRequests.push(route.request().url())
    await route.fulfill({ json: { status: 1 } })
  })
  await context.route('**/api/auth/**', route => route.fulfill({ json: null }))
  await context.route('**/api/body-edit**', route => route.fulfill({
    json: route.request().url().endsWith('/guest-session')
      ? { ownerId: 'analytics-smoke', remaining: 1 }
      : { available: true, costCredits: 10, freeTrialEdits: 1, guestTrialEdits: 1 },
  }))
  const page = await context.newPage(), errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto(`${origin}/?analytics=off`, { waitUntil: 'domcontentloaded' })
  await page.getByText('This browser is excluded from site analytics.', { exact: true }).waitFor()
  const exclusionSaved = await page.evaluate(() => localStorage.getItem('aibodyeditor:analytics:internal') === '1')
  await page.screenshot({ path: 'test-results/posthog-production-homepage.png' })
  await page.reload()
  await page.getByRole('heading', { name: 'AI Body Editor', exact: true }).waitFor()
  await page.waitForTimeout(1500)
  const report = {
    checkedAt: new Date().toISOString(), origin, projectId: 666244,
    homepageStatus: homepage.status(), privacyStatus: privacy.status(),
    ssrH1: html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1].replace(/<[^>]*>/g, ''),
    privacyMentionsPostHog: privacyHtml.includes('We use PostHog for basic visit and referral-source statistics'),
    exclusionSaved, controlParameterRemoved: !page.url().includes('analytics='),
    analyticsRequests, pageErrors: errors, providerJobs: 0, liveAnalyticsEvents: 0,
    verification: 'Default WebDriver filtering retained; all PostHog requests intercepted as a safety net.',
  }
  await writeFile('test-results/posthog-production-smoke.json', JSON.stringify(report, null, 2) + '\n')
  console.log(JSON.stringify(report, null, 2))
  if (!report.exclusionSaved || !report.controlParameterRemoved || report.homepageStatus !== 200 || report.privacyStatus !== 200 || report.ssrH1 !== 'AI Body Editor' || !report.privacyMentionsPostHog || errors.length || analyticsRequests.length) process.exitCode = 1
} finally {
  await browser.close()
  await api.dispose()
}
