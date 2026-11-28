import { test, expect } from '@playwright/test';

const guides = [
  { mode: 'slim', path: '/waist-slimmer', anchor: 'waist slimmer', heading: 'Waist Slimmer' },
  { mode: 'muscle', path: '/ai-muscle-generator', anchor: 'AI muscle generator', heading: 'AI Muscle Generator' },
  { mode: 'proportions', path: '/leg-lengthener', anchor: 'leg lengthener', heading: 'Leg Lengthener' },
  { mode: 'breast', path: '/breast-expansion', anchor: 'breast expansion', heading: 'AI Breast Expansion' },
] as const;

test.use({ extraHTTPHeaders: { 'X-Forwarded-Proto': 'https' } });

test.describe('server-rendered mode card links', () => {
  test.use({ javaScriptEnabled: false });
  for (const guide of guides) {
    test(`${guide.mode} has a crawlable link that works without JavaScript`, async ({ page }) => {
      const home = await page.goto('/', { waitUntil: 'domcontentloaded' });
      expect(home?.status()).toBe(200);
      const html = await home!.text();
      const cardHtml = html.match(new RegExp(`<article[^>]*data-showcase-mode="${guide.mode}"[\\s\\S]*?</article>`))?.[0];
      expect(cardHtml).toMatch(new RegExp(`<a[^>]*href="${guide.path}"[^>]*>${guide.anchor}</a>`));
      const card = page.locator(`[data-showcase-mode="${guide.mode}"]`);
      await expect(card.locator('a[href="#try"]')).toHaveCount(1);
      const link = card.getByRole('link', { name: guide.anchor, exact: true });
      await expect(link).toHaveAttribute('href', guide.path);
      const [destination] = await Promise.all([
        page.waitForNavigation({ waitUntil: 'domcontentloaded' }), link.click(),
      ]);
      expect(destination?.status()).toBe(200);
      expect(new URL(page.url()).pathname).toBe(guide.path);
      await expect(page.locator('h1')).toHaveText(guide.heading);
    });
  }
});

test('existing card actions still switch all four editor modes', async ({ page }) => {
  await page.route('**/api/auth/**', route => route.fulfill({ json: null }));
  await page.route('**/api/body-edit**', route => route.fulfill({ json: { available: true, remaining: 1, ownerId: 'guest:seo-test', costCredits: 10, freeTrialEdits: 1 } }));
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  for (const { mode } of guides) {
    await page.locator(`[data-showcase-mode="${mode}"] a[href="#try"]`).click();
    await expect(page.locator(`[data-body-editor] input[type="radio"][value="${mode}"]`)).toBeChecked();
    expect(new URL(page.url()).hash).toBe('#try');
  }
});
