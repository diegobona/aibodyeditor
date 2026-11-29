import { expect, test } from '@playwright/test'

test.use({ channel: 'msedge', serviceWorkers: 'block', video: 'off' })

test.describe('public credit-pack display only', () => {
  test.use({ javaScriptEnabled: false, serviceWorkers: 'block' })

  test('displays revised nonexpiring packs with Pro recommended without starting checkout', async ({ page }) => {
    const writes: string[] = []
    page.on('request', request => { if (!['GET', 'HEAD'].includes(request.method())) writes.push(request.url()) })
    await page.goto('/pricing', { waitUntil: 'domcontentloaded' })
    const pricing = page.locator('#pricing')
    const main = page.getByTestId('main-credit-packs')
    await expect(main.locator('[data-credit-pack]')).toHaveCount(3)
    for (const [key, name, price, edits, credits] of [
      ['starter', 'Starter', '$3.99', '10 photo edits', '100 credits'],
      ['pro', 'Pro', '$8.99', '50 photo edits', '500 credits'],
      ['ultimate', 'Ultimate', '$18.99', '200 photo edits', '2,000 credits'],
    ]) {
      const pack = pricing.locator(`[data-credit-pack="${key}"]`)
      await expect(pack.getByRole('heading', { name, exact: true })).toBeVisible()
      await expect(pack.getByText(price, { exact: true })).toBeVisible()
      await expect(pack.getByText(edits, { exact: true })).toBeVisible()
      await expect(pack.getByText(credits, { exact: true })).toBeVisible()
      await expect(pack.getByText('4K high-resolution edits', { exact: true })).toBeVisible()
    }
    await expect(pricing.locator('[data-recommended="true"]')).toHaveCount(1)
    await expect(pricing.locator('[data-credit-pack="pro"]')).toHaveAttribute('data-recommended', 'true')
    await expect(pricing.locator('[data-credit-pack="pro"]').getByText('Popular', { exact: true })).toBeVisible()
    await expect(pricing.locator('[data-credit-pack="ultimate"]').getByText('Best Value', { exact: true })).toBeVisible()
    await expect(pricing.getByText('One-time payment', { exact: true })).toBeVisible()
    await expect(pricing.getByText('Credits never expire', { exact: true }).first()).toBeVisible()
    const mini = page.getByTestId('mini-credit-pack')
    await expect(mini).toHaveAttribute('data-credit-pack', 'mini')
    await expect(mini.getByRole('heading', { name: 'Just a few photos?', exact: true })).toBeVisible()
    await expect(mini).toContainText('$0.99')
    await expect(mini).toContainText('5 photo edits')
    await expect(mini.getByText('First-time only', { exact: true })).toBeVisible()
    await expect(mini).toContainText('Credits never expire')
    await expect(mini.getByTestId('buy-bodyMini')).toBeVisible()
    const mainBox = (await main.boundingBox())!, miniBox = (await mini.boundingBox())!
    expect(miniBox.y).toBeGreaterThanOrEqual(mainBox.y + mainBox.height)
    const schemas = (await page.locator('script[type="application/ld+json"]').allTextContents()).map(value => JSON.parse(value)).flat()
    const application = schemas.find(value => value['@type'] === 'SoftwareApplication')
    expect(application.offers).toEqual(expect.arrayContaining([
      expect.objectContaining({ price: '3.99', priceCurrency: 'USD', description: '100 credits' }),
      expect.objectContaining({ price: '8.99', priceCurrency: 'USD', description: '500 credits' }),
      expect.objectContaining({ price: '18.99', priceCurrency: 'USD', description: '2000 credits' }),
      expect.objectContaining({ price: '0.99', priceCurrency: 'USD', description: '50 credits' }),
    ]))
    await page.screenshot({ path: 'test-results/mini-pack-desktop.png', fullPage: true })
    expect(writes).toEqual([])
  })

  test('mini banner stays below the three packs without mobile overflow', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.route('**/*', route => ['GET', 'HEAD'].includes(route.request().method()) ? route.continue() : route.abort())
    await page.goto('/pricing', { waitUntil: 'domcontentloaded' })
    const main = page.getByTestId('main-credit-packs'), mini = page.getByTestId('mini-credit-pack')
    await expect(main.locator('[data-credit-pack]')).toHaveCount(3)
    const mainBox = (await main.boundingBox())!, miniBox = (await mini.boundingBox())!
    await expect(main.getByText('4K high-resolution edits', { exact: true })).toHaveCount(3)
    await expect(main.getByText('Popular', { exact: true })).toBeVisible()
    await expect(main.getByText('Best Value', { exact: true })).toBeVisible()
    expect(miniBox.y).toBeGreaterThanOrEqual(mainBox.y + mainBox.height)
    expect(miniBox.x).toBeGreaterThanOrEqual(0)
    expect(miniBox.x + miniBox.width).toBeLessThanOrEqual(390)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
    await mini.scrollIntoViewIfNeeded()
    await expect(mini.getByText('$0.99', { exact: true })).toBeInViewport()
    await expect(mini.getByTestId('buy-bodyMini')).toBeInViewport()
    await page.screenshot({ path: 'test-results/mini-pack-mobile.png' })
  })
})

test('mini purchase preserves sign-in returnTo and submits only the mocked bodyMini plan', async ({ page, baseURL }) => {
  let signedIn = true
  const payloads: unknown[] = []
  const blocked: string[] = []
  const origin = new URL(baseURL!).origin
  await page.route('**/*', route => {
    const request = route.request(), url = new URL(request.url()), path = url.pathname
    if (url.origin !== origin) return route.abort()
    // The sign-in destination is outside this pricing contract and must not query a real database.
    if (path === '/signin') return route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Sign-in mock boundary</title>' })
    if (path.startsWith('/api/auth/')) return route.fulfill({ json: signedIn ? {
      session: { id: 'mini-session', userId: 'mini-fixture', expiresAt: '2099-01-01T00:00:00Z' },
      user: { id: 'mini-fixture', name: 'Mini fixture', email: 'mini@example.invalid', emailVerified: true },
    } : null })
    if (path === '/api/body-edit/account') return route.fulfill({ json: { ownerId: 'mini-fixture', balance: 30, welcomeCredits: 20, bonusGranted: false } })
    if (path === '/api/payment/initiate') {
      if (request.method() === 'GET') return route.fulfill({ json: { miniPurchased: false } })
      payloads.push(request.postDataJSON())
      return signedIn ? route.fulfill({ status: 503, json: { error: 'PAYMENTS_UNAVAILABLE' } }) : route.fulfill({ status: 401, json: { error: 'UNAUTHENTICATED' } })
    }
    if (path.startsWith('/api/') || !['GET', 'HEAD'].includes(request.method())) { blocked.push(`${request.method()} ${path}`); return route.abort() }
    return route.continue()
  })
  await Promise.all([
    page.waitForResponse(response => new URL(response.url()).pathname.startsWith('/api/auth/')),
    page.goto('/pricing?buy=bodyMini', { waitUntil: 'domcontentloaded' }),
  ])
  const button = page.getByTestId('buy-bodyMini')
  await expect(button).toBeFocused()
  expect(payloads).toHaveLength(0)
  await page.screenshot({ path: 'test-results/mini-pack-desktop.png', fullPage: true })
  await button.click()
  await expect(page.getByRole('alert')).toContainText('Checkout is temporarily unavailable')
  await expect(button).toBeEnabled()
  await expect(page).toHaveURL(/\/pricing\?buy=bodyMini$/)
  signedIn = false
  await button.click()
  await expect(page).toHaveURL(/\/signin\?returnTo=/)
  expect(new URL(page.url()).searchParams.get('returnTo')).toBe('/pricing?buy=bodyMini')
  expect(payloads).toEqual([{ planId: 'bodyMini', provider: 'stripe' }, { planId: 'bodyMini', provider: 'stripe' }])
  expect(blocked).toEqual([])
})

test('mini purchased accounts see the used offer while main packs remain available', async ({ page, baseURL }) => {
  let state = false
  let posts = 0
  const origin = new URL(baseURL!).origin
  await page.route('**/*', route => {
    const request = route.request(), url = new URL(request.url()), path = url.pathname
    if (url.origin !== origin) return route.abort()
    if (path.startsWith('/api/auth/')) return route.fulfill({ json: {
      session: { id: 'used-mini-session', userId: 'used-mini', expiresAt: '2099-01-01T00:00:00Z' },
      user: { id: 'used-mini', name: 'Mini fixture', email: 'mini@example.invalid', emailVerified: true },
    } })
    if (path === '/api/body-edit/account') return route.fulfill({ json: { ownerId: 'used-mini', balance: 50, welcomeCredits: 20, bonusGranted: false } })
    if (path === '/api/payment/initiate') {
      if (request.method() === 'GET') return route.fulfill({ json: { miniPurchased: state } })
      posts++; state = true
      return route.fulfill({ status: 409, json: { error: 'OFFER_ALREADY_USED' } })
    }
    if (path.startsWith('/api/') || !['GET', 'HEAD'].includes(request.method())) return route.abort()
    return route.continue()
  })
  await page.goto('/pricing')
  await expect(page.getByTestId('mini-credit-pack')).toContainText('First-time only')
  await page.getByTestId('buy-bodyMini').click()
  await expect(page.getByTestId('mini-offer-used')).toBeVisible()
  await expect(page.getByTestId('buy-bodyMini')).toHaveCount(0)
  await page.reload()
  await expect(page.getByTestId('mini-offer-used')).toBeVisible()
  await expect(page.getByTestId('buy-bodyMini')).toHaveCount(0)
  await expect(page.getByTestId('buy-bodyPro')).toBeEnabled()
  expect(posts).toBe(1)
})

test('public packs are SSR-visible and purchase preserves the selected plan through sign-in', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto('/pricing')
  const pricing = page.locator('#pricing')
  await expect(pricing.getByText('$3.99', { exact: true })).toBeVisible()
  await expect(pricing.getByText('$8.99', { exact: true })).toBeVisible()
  await expect(pricing.getByText('$18.99', { exact: true })).toBeVisible()
  await expect(pricing.getByText('10 photo edits', { exact: true })).toBeVisible()
  await expect(pricing.getByText('50 photo edits', { exact: true })).toBeVisible()
  await expect(pricing.getByText('200 photo edits', { exact: true })).toBeVisible()
  await page.getByTestId('buy-bodyStarter').click()
  await expect(page).toHaveURL(/\/signin\?returnTo=/, { timeout: 20000 })
  const returnTo = new URL(page.url()).searchParams.get('returnTo')
  expect(returnTo).toBe('/pricing?buy=bodyStarter')
  await expect(page.getByText('Welcome back', { exact: true })).toBeVisible()
  expect(errors).toEqual([])
})

test('switching between sign-in and sign-up preserves the selected pack', async ({ page }) => {
  const returnTo = '/pricing?buy=bodyPro'
  await page.goto(`/signin?returnTo=${encodeURIComponent(returnTo)}`)
  await page.getByRole('link', { name: 'Sign up', exact: true }).click()
  await expect(page).toHaveURL(/\/signup\?returnTo=/)
  expect(new URL(page.url()).searchParams.get('returnTo')).toBe(returnTo)
  await page.getByRole('link', { name: 'Sign in', exact: true }).click()
  await expect(page).toHaveURL(/\/signin\?returnTo=/)
  expect(new URL(page.url()).searchParams.get('returnTo')).toBe(returnTo)
})

test('a failed checkout shows a retryable error and does not redirect', async ({ page }) => {
  let payload: unknown
  await page.route('**/api/payment/initiate', async route => {
    payload = route.request().postDataJSON()
    await route.fulfill({ status: 503, json: { error: 'PAYMENTS_UNAVAILABLE' } })
  })
  await page.goto('/pricing')
  await page.getByTestId('buy-bodyPro').click()
  await expect(page.getByRole('alert')).toContainText('Checkout is temporarily unavailable')
  await expect(page.getByTestId('buy-bodyPro')).toBeEnabled()
  expect(payload).toEqual({ planId: 'bodyPro', provider: 'stripe' })
})

test('success page waits for the purchase ledger before showing success', async ({ page }) => {
  let verified = 0
  await page.route('**/api/payment/verify/stripe?*', route => {
    verified += 1
    return route.fulfill({ json: verified === 1 ? { success: false, status: 'processing' } : { success: true, status: 'fulfilled' } })
  })
  await page.goto('/payment-success?provider=stripe&session_id=cs_test_fixture')
  await expect(page.getByRole('heading', { name: 'Payment processing' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Payment Successful' })).toBeVisible({ timeout: 8000 })
  await expect(page.getByText('Your payment is confirmed and your credits are ready to use.')).toBeVisible()
  await expect(page.getByRole('link', { name: 'View my credits' })).toHaveAttribute('href', '/dashboard')
})

test('failed payment never shows successful fulfillment', async ({ page }) => {
  await page.route('**/api/payment/verify/stripe?*', route => route.fulfill({ json: { success: false, status: 'failed' } }))
  await page.goto('/payment-success?provider=stripe&session_id=cs_test_fixture')
  await expect(page.getByRole('heading', { name: 'Payment not completed' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Payment Successful' })).toHaveCount(0)
})

test('payment verification requires sign-in and retains the session return URL', async ({ page }) => {
  await page.goto('/payment-success?provider=stripe&session_id=cs_test_fixture')
  await expect(page).toHaveURL(/\/signin\?returnTo=/)
  expect(new URL(page.url()).searchParams.get('returnTo')).toBe('/payment-success?provider=stripe&session_id=cs_test_fixture')
})
