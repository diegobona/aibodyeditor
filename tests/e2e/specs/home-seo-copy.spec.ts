import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

const title = 'AI Body Editor – Free Online Body Retouch, No Sign Up';
const description = 'Free AI body editor online — slim your waist, add muscle, change body proportions in one photo. No app, no sign up.';
const question = 'Is this AI body editor free? Do I need to sign up?';
const answer = 'Try one free edit per browser without signing up. Sign up and get 20 free credits, once per account.';

// The production bundle enforces HTTPS; simulate the edge header in local preview.
test.use({ channel: 'msedge', serviceWorkers: 'block', video: 'off', extraHTTPHeaders: { 'X-Forwarded-Proto': 'https' } });

test('homepage SEO copy is present in server HTML without JavaScript', async ({ browser, request }) => {
  const response = await request.get('/');
  expect(response.status()).toBe(200);
  const html = await response.text();
  expect(html).toContain(`<title>${title}</title>`);
  expect(html).toContain(description);
  expect(title.length).toBeLessThanOrEqual(60);
  expect(description.length).toBeLessThanOrEqual(155);

  const page = await browser.newPage({ javaScriptEnabled: false });
  await page.setContent(html);
  await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', description);
  await expect(page.locator('h1')).toHaveCount(1);
  await expect(page.locator('h1')).toHaveText('AI Body Editor');
  const intro = await page.locator('h1 + p').innerText();
  expect(intro.trim().split(/\s+/).length).toBeGreaterThan(0);
  expect(intro.trim().split(/\s+/).length).toBeLessThanOrEqual(25);
  for (const term of ['waist', 'muscles', 'proportions', 'First edit free', 'no sign-up', '20 free credits']) expect(intro).toContain(term);
  await expect(page.locator('#about-the-editor p')).toContainText('Compare your edit');
  const figures = page.locator('#editing-guide figure');
  await expect(figures).toHaveCount(3);
  for (const figure of await figures.all()) {
    await expect(figure.locator('img')).toHaveAttribute('alt', /\S/);
    await expect(figure.locator('figcaption p')).toHaveText(/\S/);
  }
  await expect(page.locator('#faq details')).toHaveCount(5);
  const faq = page.locator('#faq details').filter({ hasText: question });
  await expect(faq.locator('p')).toHaveText(answer);
  const schemas = await page.locator('script[type="application/ld+json"]').allTextContents();
  expect(schemas.map(s => JSON.parse(s)).flat()).toContainEqual(expect.objectContaining({
    '@type': 'FAQPage',
    mainEntity: expect.arrayContaining([expect.objectContaining({ name: question, acceptedAnswer: expect.objectContaining({ text: answer }) })]),
  }));
  await page.close();
});

test('homepage introduction and FAQ remain visible after hydration', async ({ page }) => {
  // Public copy does not depend on auth; local preview has no PostgreSQL service.
  await page.route('**/api/auth/get-session*', route => route.fulfill({ json: null }));
  await page.route('**/api/body-edit**', route => route.fulfill({ json: { available: true, remaining: 1, ownerId: 'guest:seo-test', costCredits: 10, freeTrialEdits: 2, guestTrialEdits: 1 } }));
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expect(page).toHaveTitle(title);
  await expect(page.locator('h1 + p')).toBeVisible();
  const faq = page.locator('#faq details').filter({ hasText: question });
  await faq.locator('summary').click();
  await expect(faq.locator('p')).toBeVisible();
  await expect(faq.locator('p')).toHaveText(answer);
  await page.goto('/skinny-filter', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('h1')).toBeVisible();
  await expect(page.getByText('Slim your waist, define muscles, and adjust proportions.', { exact: false })).toHaveCount(0);
});

test.describe('welcome credits public copy', () => {
  test.use({ javaScriptEnabled: false });
  test('20-credit welcome copy is consistent in homepage and pricing HTML', async ({ page, baseURL }) => {
    const origin = new URL(baseURL!).origin;
    const writes: string[] = [];
    await page.route('**/*', route => {
      const req = route.request();
      if (!['GET', 'HEAD'].includes(req.method())) { writes.push(req.url()); return route.abort(); }
      return new URL(req.url()).origin === origin ? route.continue() : route.abort();
    });
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('h1 + p')).toContainText('Sign up and get 20 free credits.');
    await expect(page.locator('#about-the-editor').getByText('20 free credits at sign-up', { exact: true })).toBeVisible();
    const homeFaq = page.locator('#faq details').filter({ hasText: question });
    await expect(homeFaq.locator('p')).toHaveText(answer);
    const schemas = (await page.locator('script[type="application/ld+json"]').allTextContents()).map(value => JSON.parse(value)).flat();
    expect(schemas).toContainEqual(expect.objectContaining({ '@type': 'FAQPage', mainEntity: expect.arrayContaining([
      expect.objectContaining({ name: question, acceptedAnswer: expect.objectContaining({ text: answer }) }),
    ]) }));
    await page.goto('/pricing', { waitUntil: 'domcontentloaded' });
    const pricingFaq = page.locator('details').filter({ hasText: 'Can I try it for free?' });
    await expect(pricingFaq.locator('p')).toHaveText(`Yes. ${answer}`);
    await expect(page.getByText('10 credits per edit · Secure checkout with Stripe', { exact: true })).toBeVisible();
    await page.goto('/ai-muscle-generator', { waitUntil: 'domcontentloaded' });
    const topicFaq = page.locator('#faq h3').filter({ hasText: 'Is the AI muscle generator free? Do I need to sign up?' }).locator('..');
    await expect(topicFaq).toContainText('Register to receive 20 welcome credits.');
    expect(writes).toEqual([]);
  });
});

test('20-credit welcome signup prompt remains clear after the free guest edit', async ({ page, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  const blocked: string[] = [];
  await page.route('**/*', route => {
    const req = route.request(), url = new URL(req.url()), path = url.pathname;
    if (url.origin !== origin) return route.abort();
    if (path.startsWith('/api/auth/')) return route.fulfill({ json: null });
    if (path === '/api/body-edit/guest-session') return route.fulfill({ json: { ownerId: 'guest:welcome-copy', remaining: 0 } });
    if (path === '/api/body-edit' && req.method() === 'GET') return route.fulfill({ json: { available: true, costCredits: 10, guestTrialEdits: 1, freeTrialEdits: 2 } });
    if (path === '/body-preview/worker.js') return route.fulfill({ contentType: 'application/javascript', body: "self.onmessage=()=>self.postMessage({type:'error',code:'NO_PERSON'});" });
    if (path.startsWith('/api/') || !['GET', 'HEAD'].includes(req.method())) { blocked.push(`${req.method()} ${path}`); return route.abort(); }
    return route.continue();
  });
  await Promise.all([
    page.waitForResponse(response => new URL(response.url()).pathname === '/api/body-edit/guest-session'),
    page.goto('/', { waitUntil: 'domcontentloaded' }),
  ]);
  await page.locator('[data-body-editor] input[type=file]').setInputFiles({ name: 'welcome-preview.png', mimeType: 'image/png', buffer: readFileSync('apps/tanstack-app/public/favicon-32x32.png') });
  await expect(page.getByText('Your free guest edit has been used. Sign in for 20 free credits, once per account.', { exact: true })).toBeVisible();
  await page.locator('[data-editor-primary-action]').click();
  const dialog = page.getByRole('dialog');
  const note = 'Sign in or create an account to get 20 free credits, once per account. Your selected photo will stay here.';
  await expect(dialog.getByText(note, { exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: 'Sign up', exact: true }).click();
  await expect(dialog.getByRole('heading', { name: 'Sign up for AI Body Editor', exact: true })).toBeVisible();
  await expect(dialog.getByText(note, { exact: true })).toBeVisible();
  expect(blocked).toEqual([]);
});
