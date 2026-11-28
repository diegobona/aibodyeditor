import { expect, test } from '@playwright/test'

test('public packs are SSR-visible and purchase preserves the selected plan through sign-in', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto('/pricing')
  const pricing = page.locator('#pricing')
  await expect(pricing.getByText('$4.99', { exact: true })).toBeVisible()
  await expect(pricing.getByText('$9.99', { exact: true })).toBeVisible()
  await expect(pricing.getByText('$29.99', { exact: true })).toBeVisible()
  await expect(pricing.getByText('20 photo edits', { exact: true })).toBeVisible()
  await expect(pricing.getByText('100 photo edits', { exact: true })).toBeVisible()
  await expect(pricing.getByText('400 photo edits', { exact: true })).toBeVisible()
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
