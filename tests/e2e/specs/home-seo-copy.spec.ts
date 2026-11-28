import { test, expect } from '@playwright/test';

const title = 'AI Body Editor – Free Online Body Retouch, No Sign Up';
const description = 'Free AI body editor online — slim your waist, add muscle, change body proportions in one photo. No app, no sign up.';
const question = 'Is this AI body editor free? Do I need to sign up?';
const answer = 'Try one free edit per browser without signing up. Sign up and get 10 free credits, once per account.';

// The production bundle enforces HTTPS; simulate the edge header in local preview.
test.use({ extraHTTPHeaders: { 'X-Forwarded-Proto': 'https' } });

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
  for (const term of ['waist', 'muscles', 'proportions', 'First edit free', 'no sign-up', '10 free credits']) expect(intro).toContain(term);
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
  await page.route('**/api/body-edit**', route => route.fulfill({ json: { available: true, remaining: 1, ownerId: 'guest:seo-test', costCredits: 10, freeTrialEdits: 1 } }));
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
