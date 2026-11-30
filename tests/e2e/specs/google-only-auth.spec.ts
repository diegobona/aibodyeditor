import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

test.use({ channel: 'msedge', serviceWorkers: 'block', video: 'off', extraHTTPHeaders: { 'X-Forwarded-Proto': 'https' } });
test.beforeEach(async ({ page, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  await page.route('**/*', route => new URL(route.request().url()).origin === origin ? route.fallback() : route.abort());
  await page.route('**/api/auth/**', route => route.fulfill({ json: null }));
  await page.route('**/api/body-edit', route => route.fulfill({ json: { available: true, costCredits: 10, freeTrialEdits: 1, guestTrialEdits: 0 } }));
  await page.route('**/body-preview/worker.js', route => route.fulfill({ contentType: 'application/javascript', body: "self.onmessage=()=>self.postMessage({type:'error',code:'NO_PERSON'});" }));
});

for (const path of ['/signin', '/signup']) test(`${path} exposes only Google on desktop and mobile`, async ({ page }) => {
  await page.goto(path);
  await expect(page.getByRole('button', { name: /Google/ })).toHaveCount(1);
  await expect(page.locator('input[type=email], input[type=password], input[name=name]')).toHaveCount(0);
  await expect(page.locator('a[href*="forgot-password"]')).toHaveCount(0);
  await expect(page.getByText(/Google or your email|Or continue with/)).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole('button', { name: /Google/ })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({ path: `test-results/google-only-${path.slice(1)}.png` });
});

test('old password recovery pages return to Google sign-in', async ({ page }) => {
  for (const path of ['/forgot-password', '/reset-password?token=old-link']) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/signin$/);
    await expect(page.getByRole('button', { name: /Google/ })).toBeVisible();
    await expect(page.locator('input[type=password], input[type=email]')).toHaveCount(0);
  }
});

test('standalone Google entry preserves a safe returnTo', async ({ page, baseURL }) => {
  const bodies: any[] = [];
  await page.route('**/api/auth/sign-in/social', route => {
    bodies.push(route.request().postDataJSON());
    return route.fulfill({ json: { url: 'https://accounts.google.com/local-fixture', redirect: false } });
  });
  await page.goto('/signin?returnTo=%2Fmy-works%3Ffrom%3Dsignin');
  await page.getByRole('button', { name: /Google/ }).click();
  await expect.poll(() => bodies.length).toBe(1);
  expect(bodies[0]).toMatchObject({ provider: 'google', callbackURL: new URL('/my-works?from=signin', baseURL).href });
});

test('cancelling editor Google login keeps the selected photo and allows retry', async ({ page, context, baseURL }) => {
  await context.route('**/__google-hold', route => route.fulfill({ contentType: 'text/html', body: '<p>OAuth fixture</p>' }));
  await page.route('**/api/auth/sign-in/social', route => route.fulfill({ json: { url: new URL('/__google-hold', baseURL).href, redirect: false } }));
  await page.goto('/');
  await page.locator('[data-body-editor] input[type=file]').setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: readFileSync('apps/tanstack-app/public/favicon-32x32.png') });
  const opened = page.waitForEvent('popup');
  const primary = page.getByRole('button', { name: 'Sign in to try free now', exact: true });
  await primary.click();
  const popup = await opened;
  await popup.close();
  await expect(primary).toBeEnabled();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(context.pages()).toHaveLength(1);
  await page.screenshot({ path: 'test-results/google-only-editor.png' });
  await expect(page.getByRole('img', { name: 'Preview of the photo you selected', exact: true })).toBeVisible();
});

test('direct trial CTA is visible before upload on home and topic pages at desktop and phone widths', async ({ page }) => {
  for (const path of ['/', '/waist-slimmer']) {
    await page.goto(path);
    for (const width of [1280, 390, 320]) {
      await page.setViewportSize({ width, height: 900 });
      const primary = page.locator('[data-editor-primary-action]');
      await expect(primary).toHaveCount(1);
      await expect(primary).toHaveText('Sign in to try free now');
      await expect(primary).toBeEnabled();
      const fits = await primary.evaluate(el => {
        const button = el.getBoundingClientRect();
        const area = el.closest('[data-editor-settings]')!.getBoundingClientRect();
        return button.left >= area.left && button.right <= area.right && el.scrollWidth <= el.clientWidth;
      });
      expect(fits).toBe(true);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      await primary.scrollIntoViewIfNeeded();
      await page.screenshot({ path: `test-results/editor-trial-cta-${path === '/' ? 'home' : 'waist'}-${width}.png` });
    }
  }
});

test('local Worker rejects direct email, recovery and phone requests before auth initialization', async ({ baseURL }) => {
  for (const path of ['sign-in/email', 'sign-up/email', 'request-password-reset', 'reset-password', 'set-password', 'change-password', 'send-verification-email', 'phone-number/send-otp', 'sign-in/phone-number']) {
    const send = () => fetch(new URL('/api/auth/' + path, baseURL), {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'local-test@example.invalid', password: 'not-a-real-password' }),
    });
    let r = await send();
    let body = await r.text();
    // Local Wrangler can reset a POST connection after an early response. Retry
    // only its explicit proxy error once; application errors must still fail.
    if (r.status === 503 && body.startsWith('Your worker restarted mid-request.')) {
      await new Promise(resolve => setTimeout(resolve, 100));
      r = await send();
      body = await r.text();
    }
    expect(r.status, `${path}: ${body}`).toBe(404);
    expect(JSON.parse(body)).toEqual({ code: 'AUTH_METHOD_DISABLED' });
    expect(r.headers.get('set-cookie')).toBeNull();
  }
});
