import { test, expect } from '@playwright/test';

// Wrangler's local HTTPS certificate is self-signed.
test.use({ ignoreHTTPSErrors: true, javaScriptEnabled: false, extraHTTPHeaders: { 'X-Forwarded-Proto': 'https' } });

test('retired URL and aliases return a direct 301 for GET and HEAD', async ({ request, baseURL }) => {
  for (const path of ['/body-editor', '/body-editor/', '/en/body-editor', '/en/body-editor/', '/body-editor?utm_source=legacy']) {
    const target = new URL('/' + new URL(path, baseURL).search, baseURL).href;
    for (const method of ['GET', 'HEAD']) {
      const response = await request.fetch(path, { method, maxRedirects: 0 });
      expect(response.status(), `${method} ${path}`).toBe(301);
      expect(response.headers().location).toBe(target);
      expect(await response.text()).not.toMatch(/<title\b|<h1\b/i);
    }
  }
  for (const path of ['/body-editor/extra', '/de/body-editor', '/zh-CN/body-editor']) {
    expect((await request.get(path, { maxRedirects: 0 })).status(), path).toBe(404);
  }
});

test('sitemap and every listed page contain no links to the retired URL', async ({ request, page }) => {
  const response = await request.get('/sitemap.xml');
  expect(response.status()).toBe(200);
  const xml = await response.text();
  expect(xml).not.toContain('/body-editor');
  const locations = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1]);
  expect(locations.filter(url => url === 'https://aibodyeditor.net')).toHaveLength(1);
  for (const location of locations) {
    const path = new URL(location).pathname;
    const result = await request.get(path, { maxRedirects: 0 });
    expect(result.status(), path).toBe(200);
    await page.setContent(await result.text());
    const retiredLinks = await page.locator('a[href]').evaluateAll(links => links
      .map(link => link.getAttribute('href')!)
      .filter(href => new URL(href, 'https://aibodyeditor.net').pathname.replace(/\/$/, '') === '/body-editor'));
    expect(retiredLinks, path).toEqual([]);
  }
});

test('legacy navigation reaches the single homepage Title and H1', async ({ page }) => {
  const response = await page.goto('/body-editor', { waitUntil: 'domcontentloaded' });
  expect(response?.status()).toBe(200);
  expect(new URL(page.url()).pathname).toBe('/');
  await expect(page).toHaveTitle('AI Body Editor – Free Online Body Retouch, No Sign Up');
  await expect(page.locator('h1')).toHaveCount(1);
  await expect(page.locator('h1')).toHaveText('AI Body Editor');
  await expect(page.locator('#what')).toHaveCount(0);
  await expect(page.locator('header details a').filter({ hasText: /^Body Editor$/ })).toHaveAttribute('href', '/');
  await expect(page.locator('#how-it-works a').filter({ hasText: /^AI body editor$/ })).toHaveAttribute('href', '/');
});
