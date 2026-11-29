import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

test.use({ channel: 'msedge', serviceWorkers: 'block', video: 'off' });

const image = readFileSync('apps/tanstack-app/public/favicon-32x32.png');
const primary = (page: Page) => page.locator('[data-editor-primary-action]');
const balance = (page: Page) => page.getByTestId('header-credit-balance').filter({ visible: true });

function holdRequest() {
  let release!: () => void;
  const until = new Promise<void>(resolve => { release = resolve; });
  return { until, release };
}

async function mockAccount(page: Page, baseURL: string, read: (number: number) => Promise<number>, options: { bonusGranted?: boolean } = {}) {
  const ownerId = 'account-refresh-fixture';
  const origin = new URL(baseURL).origin;
  let reads = 0;
  let edits = 0;
  await page.route('**/*', async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname.startsWith('/api/auth/')) return route.fulfill({ json: {
      session: { id: 'account-refresh-session', userId: ownerId, expiresAt: '2099-01-01T00:00:00Z' },
      user: { id: ownerId, name: 'Account fixture', email: 'account@example.invalid', emailVerified: true },
    } });
    if (url.pathname === '/api/body-edit/account') {
      const credits = await read(++reads);
      return route.fulfill({ json: { ownerId, balance: credits, welcomeCredits: 20, bonusGranted: options.bonusGranted ?? false } });
    }
    if (url.pathname === '/api/body-edit' && request.method() === 'GET') {
      return route.fulfill({ json: { available: true, costCredits: 10, freeTrialEdits: 2, guestTrialEdits: 1 } });
    }
    if (url.pathname === '/api/body-edit' && request.method() === 'POST') {
      edits++;
      return route.fulfill({ status: 502, json: {
        jobId: '11111111-1111-4111-8111-111111111111', error: { code: 'UPSTREAM_ERROR', refunded: true },
      } });
    }
    if (url.pathname === '/body-preview/worker.js') {
      return route.fulfill({ contentType: 'application/javascript', body: "self.onmessage=()=>self.postMessage({type:'error',code:'NO_PERSON'});" });
    }
    if (url.pathname.startsWith('/api/') || !['GET', 'HEAD'].includes(request.method())) return route.abort();
    return route.continue();
  });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  return { get reads() { return reads; }, get edits() { return edits; } };
}

async function choosePhoto(page: Page) {
  await page.locator('[data-body-editor] input[type=file]').setInputFiles({ name: 'portrait.png', mimeType: 'image/png', buffer: image });
  await expect(primary(page)).toBeVisible();
}

async function returnToTab(page: Page) {
  await page.evaluate(() => {
    window.dispatchEvent(new Event('focus'));
    document.dispatchEvent(new Event('visibilitychange'));
  });
}

test('the shared initial balance loads once and fresh focus events do not reload it', async ({ page, baseURL }) => {
  const first = holdRequest();
  const requests = await mockAccount(page, baseURL!, async () => { await first.until; return 200; });
  try {
    await expect.poll(() => requests.reads).toBe(1);
    await choosePhoto(page);
    await expect(primary(page)).toBeDisabled();
    await expect(page.getByText('Checking your credits…', { exact: true })).toBeVisible();
    first.release();
    await expect(balance(page)).toContainText('200');
    await expect(primary(page)).toBeEnabled();
    await returnToTab(page);
    await returnToTab(page);
    // Let both visibility and focus listeners finish their microtasks/network dispatch.
    await page.waitForTimeout(100);
    expect(requests.reads).toBe(1);
    expect(requests.edits).toBe(0);
  } finally { first.release(); }
});

test('an expired background balance read keeps the known credits and edit button available', async ({ page, baseURL }) => {
  const second = holdRequest();
  const requests = await mockAccount(page, baseURL!, async number => {
    if (number > 1) await second.until;
    return number === 1 ? 200 : 180;
  });
  try {
    await expect(balance(page)).toContainText('200');
    await choosePhoto(page);
    await page.clock.install();
    await page.clock.setSystemTime(new Date(Date.now() + 31_000));
    await returnToTab(page);
    await expect.poll(() => requests.reads).toBe(2);
    await expect(balance(page)).toContainText('200');
    await expect(primary(page)).toBeEnabled();
    await expect(page.getByText('Checking your credits…', { exact: true })).toHaveCount(0);
    second.release();
    await expect(balance(page)).toContainText('180');
    expect(requests.reads).toBe(2);
    expect(requests.edits).toBe(0);
  } finally { second.release(); }
});

test('a confirmed mocked refund refreshes credits immediately despite the freshness window', async ({ page, baseURL }) => {
  const requests = await mockAccount(page, baseURL!, async number => number === 1 ? 200 : 190);
  await expect(balance(page)).toContainText('200');
  await choosePhoto(page);
  await primary(page).click();
  await expect.poll(() => requests.reads).toBe(2);
  await expect(balance(page)).toContainText('190');
  expect(requests.edits).toBe(1);
});

test('20-credit welcome account displays its API balance and welcome note without editing', async ({ page, baseURL }) => {
  const requests = await mockAccount(page, baseURL!, async () => 20, { bonusGranted: true });
  await expect(balance(page)).toContainText('20');
  await choosePhoto(page);
  await expect(page.getByText('20 free credits added.', { exact: true })).toBeVisible();
  await expect(page.getByText('Balance: 20 credits · 10 credits per edit.', { exact: true })).toBeVisible();
  await expect(primary(page)).toBeEnabled();
  expect(requests.reads).toBe(1);
  expect(requests.edits).toBe(0);
});

for (const interrupted of ['database response', 'lost response'] as const) {
  test(`a ${interrupted} automatically reconciles the existing signed-in edit without resubmitting`, async ({ page, baseURL }) => {
    await mockAccount(page, baseURL!, async () => 80);
    let posts = 0, reads = 0;
    const jobId = '77777777-7777-4777-8777-777777777777';
    await page.route('**/api/body-edit', async route => {
      if (route.request().method() !== 'POST') return route.fallback();
      posts++;
      if (interrupted === 'lost response') return route.abort('connectionreset');
      return route.fulfill({ status: 500, json: { jobId, error: { code: 'INTERNAL_ERROR' } } });
    });
    await page.route(/\/api\/body-edit(?:\?requestId=|\/77777777-7777-4777-8777-777777777777$)/, async route => {
      reads++;
      if (reads === 1) return route.fulfill({ status: 503, json: { error: { code: 'SESSION_UNAVAILABLE' } } });
      return route.fulfill({ status: 502, json: { jobId, error: { code: 'UPSTREAM_ERROR', refunded: true } } });
    });
    await choosePhoto(page);
    await expect(primary(page)).toBeEnabled();
    await primary(page).click();
    await expect(primary(page)).toHaveText('Checking previous edit…');
    await expect(page.locator('[data-body-editor]').getByRole('alert')).toContainText('credits for this edit were returned', {timeout:15000});
    await expect(primary(page)).toHaveText('Edit Photo');
    await expect(primary(page)).toBeEnabled();
    expect(posts).toBe(1);
    expect(reads).toBe(2);
  });
}
