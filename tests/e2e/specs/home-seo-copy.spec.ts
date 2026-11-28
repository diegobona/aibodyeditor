import { test, expect } from '@playwright/test';

const title = 'AI Body Editor – Free Online Body Retouch, No Sign Up';
const description = 'Free AI body editor online — slim your waist, add muscle, change body proportions in one photo. No app, no sign up.';
const question = 'Is this AI body editor free? Do I need to sign up?';
const answer = 'Yes, your first guest edit is free, with one free edit per browser and no sign up required. It works online with no app to install, and you can download your photo directly after generation. Further edits require an account and credits.';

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
  expect(intro.trim().split(/\s+/).length).toBeGreaterThanOrEqual(40);
  expect(intro.trim().split(/\s+/).length).toBeLessThanOrEqual(80);
  for (const term of ['free', 'online', 'no sign up', 'no app']) expect(intro).toContain(term);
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
  await expect(page.getByText('Edit your photos online with AI Body Editor', { exact: false })).toHaveCount(0);
});
