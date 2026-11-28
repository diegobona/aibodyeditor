import { test, expect } from '@playwright/test';
import sharp from 'sharp';

const origin = 'https://aibodyeditor.net';
const paths = ['/', '/skinny-filter', '/breast-expansion', '/ai-muscle-generator', '/leg-lengthener', '/waist-slimmer', '/privacy', '/terms', '/deletion'];
const imagePath = '/ai-body-editor-og.jpg';
test.use({ javaScriptEnabled: false, extraHTTPHeaders: { 'X-Forwarded-Proto': 'https' } });

test('OG image is a publicly served 1200 by 630 JPEG', async ({ request }) => {
  const response = await request.get(imagePath);
  expect(response.status()).toBe(200);
  expect(response.headers()['content-type']).toContain('image/jpeg');
  const metadata = await sharp(await response.body()).metadata();
  expect(metadata).toMatchObject({ width: 1200, height: 630, format: 'jpeg' });
});

test('public pages emit absolute canonical URLs and the new OG image in SSR', async ({ request, page }) => {
  // Auth route loaders need PostgreSQL; this local crawl covers public content.
  for (const path of paths) {
    const response = await request.get(path + '?utm_source=seo-audit');
    expect(response.status(), path).toBe(200);
    await page.setContent(await response.text());
    const canonical = origin + (path === '/' ? '' : path);
    await expect(page.locator('link[rel="canonical"]')).toHaveCount(1);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', canonical);
    await expect(page.locator('meta[property="og:url"]')).toHaveAttribute('content', canonical);
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', origin + imagePath);
    await expect(page.locator('meta[name="twitter:image"]')).toHaveAttribute('content', origin + imagePath);
    await expect(page.locator('meta[property="og:image:width"]')).toHaveAttribute('content', '1200');
    await expect(page.locator('meta[property="og:image:height"]')).toHaveAttribute('content', '630');
    await expect(page.locator('meta[property="og:image:alt"]')).toHaveAttribute('content', /before and after.*green T-shirt/);
  }
});

test('sitemap whitelist and robots agree, without fabricated lastmod dates', async ({ request }) => {
  const sitemap = await request.get('/sitemap.xml');
  expect(sitemap.status()).toBe(200);
  const xml = await sitemap.text();
  expect([...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1])).toEqual(paths.map(path => origin + (path === '/' ? '' : path)));
  expect(xml).not.toContain('<lastmod>');
  const response = await request.get('/robots.txt');
  expect(response.status()).toBe(200);
  const robots = await response.text();
  expect(robots).toContain('Sitemap: ' + origin + '/sitemap.xml');
  const blocked = [...robots.matchAll(/^Disallow:\s*(\S+)/gm)].map(match => match[1]);
  expect(blocked).toEqual(['/dashboard', '/admin', '/api', '/signin', '/signup', '/my-works']);
  for (const path of [...paths, '/body-editor', imagePath]) {
    expect(blocked.some(prefix => path.startsWith(prefix)), path).toBe(false);
  }
});
