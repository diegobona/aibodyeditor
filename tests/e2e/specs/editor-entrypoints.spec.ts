import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { TIMEOUTS } from '../helpers/constants';

/** Public, read-only coverage. Run with E2E_SKIP_CLEANUP=true. */
const SITE_URL = 'https://aibodyeditor.net';
const EDITOR_ID = `${SITE_URL}#editor`;
const TOOLS = [
  { path: '/skinny-filter', name: 'Skinny Filter' },
  { path: '/waist-slimmer', name: 'Waist Slimmer' },
  { path: '/ai-muscle-generator', name: 'AI Muscle Generator' },
  { path: '/breast-expansion', name: 'AI Breast Expansion' },
  { path: '/leg-lengthener', name: 'Leg Lengthener' },
] as const;
const INDEXABLE_PAGES = [{ path: '/', name: 'AI Body Editor' }, ...TOOLS];
const MORE_TOOLS = TOOLS.filter(tool => !['/waist-slimmer', '/ai-muscle-generator'].includes(tool.path));
const PRIMARY = [
  { path: '/', name: 'Home' },
  { path: '/ai-muscle-generator', name: 'AI Muscle Generator' },
  { path: '/waist-slimmer', name: 'Waist Slimmer' },
  { path: '/pricing', name: 'Pricing' },
];
const UPLOAD_PROMPT = 'Drop photos here';
const SHARED_EDITOR_INTRO = 'Every guide uses the same AI Body Editor with Slim, Muscle, Proportions and Breast modes, plus a continuous intensity slider.';
const PREVIEW_NOTICE = 'Sign in to continue with account credits. Your selected photo will stay here.';
const PREVIEW_PNG = readFileSync(resolve(__dirname, '../../../apps/tanstack-app/public/favicon-32x32.png'));

test.use({ channel: 'msedge', extraHTTPHeaders: { 'X-Forwarded-Proto': 'https' } });
test.beforeEach(async ({ page, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  await page.route('**/*', route => new URL(route.request().url()).origin === origin ? route.fallback() : route.abort());
  await page.route('**/api/auth/**', route => route.fulfill({ json: null }));
  await page.route('**/api/body-edit', route => route.fulfill({ json: { available: true, costCredits: 10, freeTrialEdits: 1, guestTrialEdits: 0 } }));
});

async function visit(page: Page, path: string) {
  // English URLs have no prefix; the older shared PAGES constants still use /en.
  await page.goto(path, { timeout: TIMEOUTS.navigation });
  // The anonymous auth control appears after hydration and session resolution.
  await expect(page.locator('header a[href="/signin"]')).toHaveCount(1);
}

test.describe('One editor, homepage and topic entry points', () => {
  for (const signedIn of [false, true]) test(`primary navigation fits ${signedIn ? 'signed-in' : 'signed-out'} desktop and mobile headers`, async ({ page }) => {
    if (signedIn) {
      await page.route('**/api/auth/**', route => route.fulfill({ json: { session: { id: 'nav-session', userId: 'nav-user', expiresAt: '2099-01-01T00:00:00Z' }, user: { id: 'nav-user', name: 'Navigation fixture', email: 'nav@example.invalid' } } }));
      await page.route('**/api/body-edit/account', route => route.fulfill({ json: { ownerId: 'nav-user', balance: 2000, welcomeCredits: 15, bonusGranted: false } }));
    }
    await page.goto('/');
    if (signedIn) await expect(page.getByTestId('header-credit-balance').filter({ visible: true })).toContainText('2,000');
    else await expect(page.locator('header a[href="/signin"]')).toHaveCount(1);
    for (const width of [1440, 1280, 1024, 390, 320]) {
      await page.setViewportSize({ width, height: 900 });
      const header = page.getByRole('banner');
      if (width >= 1280) {
        await expect(header.getByRole('navigation')).toBeVisible();
        const boxes = await header.locator('div.flex.h-14').evaluate(el => Array.from(el.children)
          .filter(child => (child as HTMLElement).offsetWidth > 0)
          .map(child => { const r = child.getBoundingClientRect(); return { left: r.left, right: r.right }; }));
        for (let i = 1; i < boxes.length; i++) expect(boxes[i].left).toBeGreaterThanOrEqual(boxes[i - 1].right);
      } else {
        const toggle = header.getByRole('button', { name: 'Open main menu' });
        await toggle.click();
        const nav = header.getByRole('navigation');
        await expect(nav.getByRole('link')).toHaveText(PRIMARY.map(item => item.name));
        await nav.locator('summary').click();
        await expect(nav.locator('details').getByRole('link')).toHaveText(MORE_TOOLS.map(item => item.name));
        if (width === 390) await page.screenshot({ path: `test-results/editor-entrypoints/primary-nav-mobile-${signedIn}.png` });
        await toggle.click();
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      if (width === 1280) await page.screenshot({ path: `test-results/editor-entrypoints/primary-nav-desktop-${signedIn}.png` });
    }
  });

  test('primary navigation links are present in server HTML', async ({ request, page }) => {
    const response = await request.get('/');
    expect(response.status()).toBe(200);
    const links = await page.evaluate(html => {
      const doc = new DOMParser().parseFromString(html, 'text/html');
      return Array.from(doc.querySelectorAll('header nav a'), a => ({ path: a.getAttribute('href'), name: a.textContent?.trim() }));
    }, await response.text());
    expect(links).toEqual([...PRIMARY.slice(0, 3), ...MORE_TOOLS, PRIMARY[3]]);
  });

  test('desktop primary navigation promotes muscle and waist with remaining More tools', async ({ page }) => {
    for (const width of [1440, 1280]) {
      await test.step(`${width}px desktop navigation`, async () => {
        await page.setViewportSize({ width, height: 900 });
        await visit(page, '/');
        const nav = page.getByRole('banner').getByRole('navigation');
        const details = nav.locator('details');
        const summary = details.locator('summary');
        await expect(summary).toHaveText('More tools');
        await expect(summary).toBeVisible();
        await expect(nav.locator(':scope > a, :scope > details > summary')).toHaveText(['Home', 'AI Muscle Generator', 'Waist Slimmer', 'More tools', 'Pricing']);
        await expect(page.getByRole('button', { name: 'Open main menu' })).toBeHidden();
        await expect(details).toHaveJSProperty('open', false);
        await expect(nav.getByRole('link')).toHaveText(PRIMARY.map(item => item.name));
        await expect(nav.getByRole('link', { name: 'How it works' })).toHaveCount(0);
        for (const item of PRIMARY) await expect(nav.getByRole('link', { name: item.name, exact: true })).toHaveAttribute('href', item.path);

        await summary.click();
        await expect(details).toHaveJSProperty('open', true);
        await expect(details.getByRole('link')).toHaveCount(MORE_TOOLS.length);
        for (const tool of MORE_TOOLS) {
          const link = details.getByRole('link', { name: tool.name, exact: true });
          await expect(link).toBeVisible();
          await expect(link).toHaveAttribute('href', tool.path);
        }
        if (width === 1280) {
          await page.screenshot({ path: 'test-results/editor-entrypoints/tools-desktop.png' });
        }

        // A blank edge of the hero is outside the overlapping dropdown panel.
        await page.locator('#home-hero').click({ position: { x: 16, y: 16 } });
        await expect(details).toHaveJSProperty('open', false);

        for (const tool of MORE_TOOLS) {
          await summary.click();
          await details.getByRole('link', { name: tool.name, exact: true }).click();
          await expect(page).toHaveURL(new RegExp(`${tool.path}$`));
          await expect(page.getByRole('heading', { level: 1 })).toHaveText(tool.name);
          await expect(details).toHaveJSProperty('open', false);
        }
        for (const item of PRIMARY) {
          await nav.getByRole('link', { name: item.name, exact: true }).click();
          await expect.poll(() => new URL(page.url()).pathname).toBe(item.path);
          await expect(nav.getByRole('link', { name: item.name, exact: true })).toHaveAttribute('aria-current', 'page');
        }
      });
    }
  });

  test('More tools can be opened, dismissed and followed with the keyboard', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await visit(page, '/');
    const details = page.getByRole('banner').getByRole('navigation').locator('details');
    const summary = details.locator('summary');
    const firstTool = details.getByRole('link', { name: TOOLS[0].name, exact: true });

    await summary.focus();
    await summary.press('Enter');
    await expect(details).toHaveJSProperty('open', true);
    await summary.press('Tab');
    await expect(firstTool).toBeFocused();
    await firstTool.press('Escape');
    await expect(details).toHaveJSProperty('open', false);
    await expect(summary).toBeFocused();

    await summary.press('Space');
    await expect(details).toHaveJSProperty('open', true);
    await summary.press('Tab');
    await expect(firstTool).toBeFocused();
    await firstTool.press('Enter');
    await expect(page).toHaveURL(/\/skinny-filter$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(TOOLS[0].name);
    await expect(details).toHaveJSProperty('open', false);
  });

  test('mobile groups the tool links and collapses after navigation', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await visit(page, '/');
    const header = page.locator('header');
    const toggle = header.getByRole('button', { name: /main menu/i });
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(header.getByRole('link', { name: 'Pricing', exact: true })).toBeVisible();
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    const navigation = header.getByRole('navigation');
    await expect(navigation.locator(':scope > a, :scope > details > summary')).toHaveText(['Home', 'AI Muscle Generator', 'Waist Slimmer', 'More tools', 'Pricing']);
    const details = navigation.locator('details');
    await expect(details).toHaveJSProperty('open', false);
    await expect(navigation.getByRole('link')).toHaveText(PRIMARY.map(item => item.name));
    await expect(details.locator('summary')).toHaveText('More tools');
    await details.locator('summary').click();
    for (const tool of TOOLS) {
      const link = navigation.getByRole('link', { name: tool.name, exact: true });
      await expect(link).toBeVisible();
      await expect(link).toHaveAttribute('href', tool.path);
    }
    await navigation.getByRole('link', { name: 'Waist Slimmer', exact: true }).click();
    await expect(page).toHaveURL(/\/waist-slimmer$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Waist Slimmer');
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(header.getByRole('navigation')).toHaveCount(0);
  });

  for (const path of ['/', '/body-editor']) {
    test(`${path} offers the same modes and local-only photo preview`, async ({ page }) => {
      const mutationRequests: string[] = [];
      // Block mutations so a regression cannot upload a fixture or write data.
      await page.route('**/*', async (route) => {
        const request = route.request();
        if (new URL(request.url()).pathname === '/api/body-edit/guest-session') {
          return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ ownerId: 'guest:entrypoint', remaining: 0 }) });
        }
        if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method())) {
          mutationRequests.push(`${request.method()} ${request.url()}`);
          await route.abort('blockedbyclient');
        } else {
          await route.continue();
        }
      });
      await visit(page, path);
      const editor = page.locator('#try');
      await expect(editor.getByText(UPLOAD_PROMPT, { exact: true })).toBeVisible();
      await expect(editor.getByRole('button', { name: 'Choose photos', exact: true })).toBeVisible();
      await expect(editor.getByRole('radio')).toHaveCount(4);
      for (const mode of ['Slim', 'Muscle', 'Proportions', 'Breast']) {
        await expect(editor.locator('fieldset').getByText(mode, { exact: true })).toBeVisible();
      }
      await expect(editor.locator('input[value="slim"]')).toBeChecked();
      await expect(editor.getByRole('slider', { name: 'Intensity', exact: true })).toHaveValue('70');

      const input = editor.locator('input[type="file"]');
      await input.setInputFiles({ name: 'local-preview.png', mimeType: 'image/png', buffer: PREVIEW_PNG });
      const preview = editor.getByRole('img', { name: 'Preview of the photo you selected', exact: true });
      await expect(preview).toBeVisible();
      await expect(preview).toHaveAttribute('src', /^blob:/);
      await expect.poll(() => preview.evaluate((image) => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
      await expect(editor.getByText('Choose another photo', { exact: true })).toBeVisible();
      const originalPreviewUrl = await preview.getAttribute('src');

      await editor.locator('fieldset').getByText('Muscle', { exact: true }).click();
      await expect(editor.locator('input[value="muscle"]')).toBeChecked();
      await expect(editor.locator('input[value="slim"]')).not.toBeChecked();
      await editor.locator('fieldset').getByText('Proportions', { exact: true }).click();
      await expect(editor.locator('input[value="proportions"]')).toBeChecked();
      await expect(editor.locator('input[value="muscle"]')).not.toBeChecked();

      await input.setInputFiles({ name: 'replacement-preview.png', mimeType: 'image/png', buffer: PREVIEW_PNG });
      await expect(preview).not.toHaveAttribute('src', originalPreviewUrl!);
      await expect(preview).toHaveAttribute('src', /^blob:/);
      await expect.poll(() => preview.evaluate((image) => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
      await editor.getByRole('button', { name: 'Sign in to continue', exact: true }).click();
      await expect(page.getByText(PREVIEW_NOTICE, { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Close', exact: true }).click();
      expect(mutationRequests, 'Preview selection, replacement and submission must not send mutations').toEqual([]);
    });
  }

  test('the retired Body Editor guide redirects to the homepage', async ({ page, request }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await visit(page, '/');
    await expect(page.locator('#real-results h2')).toHaveText('Before & after');
    await expect(page.locator('#tools a[href="/waist-slimmer"]')).toHaveText('Waist Slimmer');
    await expect(page.locator('#pricing h2')).toBeVisible();
    const homeTitle = await page.title();

    const response = await request.get('/body-editor', { maxRedirects: 0 });
    expect(response.status()).toBe(301);
    await visit(page, '/body-editor');
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('AI Body Editor');
    await expect(page).toHaveTitle(homeTitle);
    await expect(page.locator('#what')).toHaveCount(0);
  });

  test('published pages preserve SSR content, keyword links and one application identity', async ({ page, request }) => {
    const titles = new Set<string>();
    for (const entry of INDEXABLE_PAGES) {
      await test.step(`SSR ${entry.path}`, async () => {
        const response = await request.get(entry.path);
        expect(response.status()).toBe(200);
        // Parse the HTTP response, never the hydrated application document.
        const html = await response.text();
        const rendered = await page.evaluate((source) => {
          const document = new DOMParser().parseFromString(source, 'text/html');
          const text = (selector: string) => document.querySelector(selector)?.textContent?.trim() ?? '';
          return {
            title: text('head title'),
            headings: Array.from(document.querySelectorAll('h1'), (heading) => heading.textContent?.trim()),
            canonicals: Array.from(document.querySelectorAll('head link[rel="canonical"]'), (link) => link.getAttribute('href')),
            description: document.querySelector('head meta[name="description"]')?.getAttribute('content'),
            ogUrl: document.querySelector('head meta[property="og:url"]')?.getAttribute('content'),
            robots: document.querySelector('head meta[name="robots"]')?.getAttribute('content'),
            keywordsCount: document.querySelectorAll('head meta[name="keywords"]').length,
            toolsOpen: document.querySelector('header details')?.hasAttribute('open'),
            headerLinks: Array.from(document.querySelectorAll('header details a'), (link) => ({
              href: link.getAttribute('href'), text: link.textContent?.trim(),
            })),
            intro: text('#try'),
            guideText: ['#what', '#how-to', '#tips', '#faq'].map(text).join(' '),
            guideLinks: Array.from(document.querySelectorAll('#tools a'), (link) => ({
              href: link.getAttribute('href'), text: link.textContent?.trim(),
            })),
            hasPricing: !!document.querySelector('#pricing'),
            jsonLd: Array.from(document.querySelectorAll('script[type="application/ld+json"]'), (script) => JSON.parse(script.textContent ?? 'null')),
          };
        }, html);
        const canonical = entry.path === '/' ? SITE_URL : `${SITE_URL}${entry.path}`;
        expect(rendered.headings).toEqual([entry.name]);
        expect(rendered.title).toMatch(new RegExp(`^${entry.name}\\b`, 'i'));
        titles.add(rendered.title);
        expect(rendered.canonicals).toEqual([canonical]);
        expect(rendered.ogUrl).toBe(canonical);
        expect(rendered.description?.length).toBeGreaterThan(50);
        expect(rendered.robots).toMatch(/^index, follow/);
        expect(rendered.keywordsCount).toBe(0);
        expect(rendered.toolsOpen).toBe(false);
        expect(rendered.headerLinks).toEqual(MORE_TOOLS.map((tool) => ({ href: tool.path, text: tool.name })));
        expect(rendered.intro).toContain(UPLOAD_PROMPT);

        const applications = rendered.jsonLd.filter((item) => item['@type'] === 'SoftwareApplication');
        expect(applications).toHaveLength(1);
        expect(applications[0]).toMatchObject({ '@id': EDITOR_ID, name: 'AI Body Editor', url: SITE_URL });
        // Configured credit packs may have offers; the planned free edit must not.
        const offers = applications[0].offers ?? [];
        expect(offers.some((offer: { name?: string }) => offer.name === 'Planned free trial')).toBe(false);
        if (entry.path === '/') {
          expect(rendered.guideLinks).toEqual(expect.arrayContaining([
            { href: '/waist-slimmer', text: 'Waist Slimmer' },
            { href: '/ai-muscle-generator', text: 'AI Muscle Generator' },
            { href: '/leg-lengthener', text: 'Leg Lengthener' },
            { href: '/breast-expansion', text: 'AI Breast Expansion' },
          ]));
          expect(rendered.hasPricing).toBe(true);
        } else {
          expect(rendered.intro).toContain(SHARED_EDITOR_INTRO);
          const topic = rendered.jsonLd.find((item) => item['@type'] === 'WebPage');
          expect(topic).toMatchObject({ name: entry.name, url: canonical, about: { '@id': EDITOR_ID } });
        }
      });
    }
    expect(titles.size).toBe(INDEXABLE_PAGES.length);
  });

  test('the sitemap retains the homepage and all published topic pages', async ({ page, request }) => {
    const response = await request.get('/sitemap.xml');
    expect(response.status()).toBe(200);
    const locations = await page.evaluate((xml) => {
      const document = new DOMParser().parseFromString(xml, 'application/xml');
      if (document.querySelector('parsererror')) throw new Error('Invalid sitemap XML');
      return Array.from(document.querySelectorAll('url > loc'), (location) => location.textContent?.trim());
    }, await response.text());
    for (const entry of INDEXABLE_PAGES) {
      const canonical = entry.path === '/' ? SITE_URL : `${SITE_URL}${entry.path}`;
      expect(locations.filter((location) => location === canonical)).toHaveLength(1);
    }
  });
});
