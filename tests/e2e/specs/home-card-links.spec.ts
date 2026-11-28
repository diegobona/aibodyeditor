import { test, expect } from '@playwright/test';

const guides = [
  { mode: 'slim', path: '/waist-slimmer', heading: 'Waist Slimmer' },
  { mode: 'muscle', path: '/ai-muscle-generator', heading: 'AI Muscle Generator' },
  { mode: 'proportions', path: '/leg-lengthener', heading: 'Leg Lengthener' },
  { mode: 'breast', path: '/breast-expansion', heading: 'AI Breast Expansion' },
] as const;

test.use({ extraHTTPHeaders: { 'X-Forwarded-Proto': 'https' } });

test.describe('server-rendered editing guide links', () => {
  test.use({ javaScriptEnabled: false });
  for (const guide of guides) {
    test(`${guide.mode} has a crawlable link that works without JavaScript`, async ({ page }) => {
      const home = await page.goto('/', { waitUntil: 'domcontentloaded' });
      expect(home?.status()).toBe(200);
      const html = await home!.text();
      const guidesHtml = html.match(/<section[^>]*id="tools"[\s\S]*?<\/section>/)?.[0];
      expect(guidesHtml).toMatch(new RegExp(`<a[^>]*href="${guide.path}"[^>]*>\\s*${guide.heading}\\s*</a>`));
      const guidesSection = page.locator('#tools');
      await expect(guidesSection.getByRole('link', { name: 'Upload a photo', exact: true })).toHaveAttribute('href', '#try');
      const link = guidesSection.getByRole('link', { name: guide.heading, exact: true });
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

test('the upload-first editor switches all four modes directly', async ({ page }) => {
  await page.route('**/api/auth/**', route => route.fulfill({ json: null }));
  await page.route('**/api/body-edit**', route => route.fulfill({ json: { available: true, remaining: 1, ownerId: 'guest:seo-test', costCredits: 10, freeTrialEdits: 1 } }));
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const editor = page.locator('[data-body-editor]');
  await expect(editor.getByRole('radio')).toHaveCount(4);
  await expect(editor.getByRole('button', { name: 'Upload a photo', exact: true })).toBeVisible();
  expect(await editor.evaluate(element => {
    const samples = document.querySelector('#samples');
    return !!samples && !!(element.compareDocumentPosition(samples) & Node.DOCUMENT_POSITION_FOLLOWING);
  })).toBe(true);
  for (const { mode } of guides) {
    await editor.locator(`label:has(input[type="radio"][value="${mode}"])`).click();
    await expect(editor.locator(`input[type="radio"][value="${mode}"]`)).toBeChecked();
    await expect(editor.locator('input[type="radio"]:checked')).toHaveCount(1);
  }
});
