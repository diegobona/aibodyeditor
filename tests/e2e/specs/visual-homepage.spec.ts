import { test, expect, type Locator, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { TIMEOUTS } from '../helpers/constants';

/** Public fixture coverage. E2E_SKIP_CLEANUP=true; all generation requests are intercepted. */
const SITE_URL = 'https://aibodyeditor.net';
const AVAILABILITY = 'Choose a mode and intensity. Your first guest edit is free without signing in.';
const PREVIEW_ALT = 'Preview of the photo you selected';
const PREVIEW_PNG = readFileSync(resolve(__dirname, '../../../apps/tanstack-app/public/favicon-32x32.png'));
const RECIPES = JSON.parse(readFileSync(resolve(__dirname,
  '../../../apps/tanstack-app/public/examples/results-2026-10-16/provenance.json'), 'utf8')) as {
  case: string; mode: string; intensity: number; instructions: string; subject: string; sourceSha256: string;
}[];
const FILES: Record<string, string> = {
  naturalSlim: 'natural-slim', muscle: 'muscle', proportions: 'proportions', breast: 'breast',
  breastSubtle: 'breast-subtle', legProportions: 'leg-proportions', shoulders: 'shoulders',
  waistOnly: 'waist-only', fullerFigure: 'fuller-figure-unique', customCombination: 'custom-combination-unique',
};
const source = (key: string) => `/examples/results-2026-10-16/${FILES[key]}.webp`;
const recipe = (key: string) => RECIPES.find(item => item.case === key)!;
const mutations = new WeakMap<Page, string[]>();

async function publicFixtures(page: Page) {
  const requests: string[] = [];
  mutations.set(page, requests);
  await page.route('**/*', async route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path.startsWith('/api/auth/')) return route.fulfill({ json: null });
    if (path === '/api/body-edit/account') return route.fulfill({ json: { ownerId: 'continuation-user', balance: 300, bonusGranted: false, welcomeCredits: 10 } });
    if (path === '/api/body-edit/guest-session') return route.fulfill({ json: { ownerId: 'guest:presets', remaining: 1 } });
    if (path === '/api/body-edit' && request.method() === 'GET') {
      return route.fulfill({ json: { available: true, costCredits: 10, guestTrialEdits: 1, freeTrialEdits: 0 } });
    }
    // Keep contour analysis local and deterministic; these tests exercise preset selection.
    if (path === '/body-preview/worker.js') {
      return route.fulfill({ contentType: 'application/javascript', body: "self.onmessage=()=>self.postMessage({type:'error',code:'NO_PERSON'});" });
    }
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method())) {
      if (path.startsWith('/api/')) requests.push(`${request.method()} ${request.url()}`);
      return route.abort('blockedbyclient');
    }
    return route.continue();
  });
}

async function visit(page: Page) {
  await page.goto('/', { timeout: TIMEOUTS.navigation });
  await expect(page.locator('header a[href="/signin"]')).toHaveCount(1);
  await expect(page.locator('#try').getByRole('button', { name: 'Edit Photo', exact: true })).toBeEnabled({ timeout: 15_000 });
}

async function expectDecoded(image: Locator) {
  await expect(image).toBeVisible();
  await expect.poll(() => image.evaluate(node => (node as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  await image.evaluate(node => (node as HTMLImageElement).decode());
}

async function expectRecipe(page: Page, key: string) {
  const expected = recipe(key);
  const editor = page.locator('[data-body-editor]');
  await expect(page.locator(`#samples [data-example="${key}"]`)).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#samples [aria-pressed="true"]')).toHaveCount(1);
  await expect(editor.locator(`input[type="radio"][value="${expected.mode}"]`)).toBeChecked();
  await expect(editor.getByRole('slider', { name: 'Intensity', exact: true })).toHaveValue(String(expected.intensity));
  await expect(editor.locator('textarea')).toHaveValue(expected.instructions);
  await expect(editor.getByRole('button', { name: 'Extra instructions (optional)', exact: true }))
    .toHaveAttribute('aria-expanded', String(Boolean(expected.instructions)));
}
const choose = (page: Page, key: string) => page.locator(`#samples [data-example="${key}"]`).click();
const preview = (page: Page) => page.getByRole('img', { name: PREVIEW_ALT, exact: true });
const toggle = (page: Page) => page.locator('#samples').getByRole('switch', { name: 'Only apply settings', exact: true });

test.describe('Editor workbench and explicit example selection', () => {
  test.beforeEach(async ({ page }) => publicFixtures(page));
  test.afterEach(async ({ page }) => {
    expect(mutations.get(page), 'Preset browsing must not generate images').toEqual([]);
  });

  test('new brand mark and smaller SSR H1 keep the complete desktop editor in the first viewport', async ({ page, request }) => {
    const html = await (await request.get('/')).text();
    expect((html.match(/<h1(?:\s|>)/g) ?? [])).toHaveLength(1);
    expect(html).toContain('/body-editor-mark.svg');
    const mark = await request.get('/body-editor-mark.svg');
    expect(mark.status()).toBe(200); expect(await mark.text()).toContain('viewBox="0 0 48 48"');
    await visit(page);
    await expectDecoded(page.locator('header [data-brand-logo]'));
    expect(await page.locator('#try h1').evaluate(node => parseFloat(getComputedStyle(node).fontSize))).toBeLessThanOrEqual(24);
    for (const [width, height] of [[1024, 600], [1280, 720], [1366, 768], [1440, 900]]) {
      await page.setViewportSize({ width, height });
      const box = (await page.locator('[data-body-editor]').boundingBox())!;
      expect(box.y + box.height, `${width}×${height}: editor bottom`).toBeLessThanOrEqual(height - 8);
      const uploader = (await page.locator('[data-body-editor] label').filter({ hasText: 'Drop a photo here or click to upload' }).boundingBox())!;
      expect(uploader.y + uploader.height).toBeLessThanOrEqual(box.y + box.height);
      await expect(page.getByRole('button', { name: 'Edit Photo', exact: true })).toBeInViewport();
    }
    await choose(page, 'naturalSlim'); await expectRecipe(page, 'naturalSlim');
    for (const [width, height] of [[1024, 600], [1280, 720], [1366, 768], [1440, 900]]) {
      await page.setViewportSize({ width, height });
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
      const box = (await page.locator('[data-body-editor]').boundingBox())!;
      expect(box.y + box.height, `${width}×${height}: sample editor bottom`).toBeLessThanOrEqual(height - 8);
      await expect(page.getByRole('button', { name: 'Edit Photo', exact: true })).toBeInViewport();
      await expect(page.locator('[data-photo-panel="original"]')).toBeInViewport();
      await expect(page.locator('[data-photo-panel="result"]')).toBeInViewport();
      if (width === 1366) await page.screenshot({ path: 'test-results/brand-first-viewport.png' });
    }
  });

  test('example strip arrows scroll in both directions and automatic motion resumes', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    const rail = page.locator('[data-example-rail]');
    const position = () => rail.evaluate(element => element.scrollLeft);
    await expect(rail).toHaveCSS('scrollbar-width', 'none');
    await rail.scrollIntoViewIfNeeded();
    await page.mouse.move(0, 0);
    await expect.poll(position).toBeGreaterThan(8);
    const next = page.getByRole('button', { name: 'More examples' });
    await next.hover();
    const start = await position();
    await next.click();
    await expect.poll(position).toBeGreaterThan(start + 140);
    await page.getByRole('button', { name: 'Previous examples' }).click();
    await expect.poll(position).toBeLessThan(start + 3);
    await page.mouse.move(0, 0);
    const afterClick = await position();
    await expect.poll(async () => Math.abs(await position() - afterClick), { timeout: 10_000 }).toBeGreaterThan(15);
    await rail.locator('[data-view-example="breastSubtle"]').click();
    await expect(page.getByRole('dialog')).toHaveAccessibleName('Breast · Subtle');
    await expect(page.getByRole('dialog').getByRole('button', { name: 'Use example', exact: true })).toBeVisible();
  });

  test.describe('phone example strip', () => {
    test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, contextOptions: { reducedMotion: 'reduce' } });

    test('example strip arrows support touch and wrap at both ends', async ({ page }) => {
      const hydrated = page.waitForResponse(response => new URL(response.url()).pathname === '/api/body-edit');
      await page.goto('/', { waitUntil: 'domcontentloaded' });
      await hydrated;
      const rail = page.locator('[data-example-rail]');
      const position = () => rail.evaluate(element => element.scrollLeft);
      const end = await rail.evaluate(element => element.scrollWidth - element.clientWidth);
      await page.getByRole('button', { name: 'Previous examples' }).tap();
      await expect.poll(position).toBeGreaterThan(end - 2);
      await page.getByRole('button', { name: 'More examples' }).tap();
      await expect.poll(position).toBeLessThan(2);
      await page.getByRole('button', { name: 'More examples' }).tap();
      await expect.poll(position).toBeGreaterThan(140);
    });
  });

  test('Clear photo resets a sample and allows the same uploaded file to be chosen again', async ({ page }) => {
    await visit(page); await choose(page, 'breast'); await expectRecipe(page, 'breast');
    const clear = page.getByRole('button', { name: 'Clear photo', exact: true });
    await expect(clear).toBeVisible();
    await expect(page.getByRole('button', { name: 'Choose another photo', exact: true })).toBeVisible();
    await clear.click();
    const editor = page.locator('[data-body-editor]');
    await expect(editor).toHaveAttribute('data-photo-source', 'empty');
    await expect(preview(page)).toHaveCount(0);
    await expect(page.locator('#samples [aria-pressed=true]')).toHaveCount(0);
    await expect(page.locator('#hero-showcase')).toHaveCount(0);
    for (let i = 0; i < 2; i++) {
      await page.getByLabel('Upload a photo to edit', { exact: true }).setInputFiles({ name: 'same-photo.png', mimeType: 'image/png', buffer: PREVIEW_PNG });
      await expect(editor).toHaveAttribute('data-photo-source', 'local');
      await expectDecoded(preview(page));
      await clear.click();
      await expect(editor).toHaveAttribute('data-photo-source', 'empty');
      await expect(editor.locator('input[type=file]')).toHaveValue('');
    }
  });

  test('disabled top settings-only option explains the upload prerequisite on hover and keyboard focus', async ({ page }) => {
    await page.goto('/');
    const hint = page.getByRole('tooltip');
    const text = 'Upload a photo to use “Only apply settings”.';
    const topHintTrigger = page.locator('#samples [data-settings-only-hint]');
    await expect(toggle(page)).toBeDisabled();
    await topHintTrigger.hover();
    await expect(hint).toHaveText(text);
    await page.screenshot({ path: 'test-results/settings-only-upload-hint.png' });
    await page.mouse.move(0, 0); await expect(hint).toBeHidden();
    await page.keyboard.press('Tab');
    await topHintTrigger.focus();
    await expect(hint).toHaveText(text);
    await topHintTrigger.press('Tab'); await expect(hint).toBeHidden();
    await expect(page.locator('#real-results').getByRole('switch')).toHaveCount(0);
  });

  test('SSR and hydrated initial state are empty with ten distinct examples and the existing SEO links', async ({ page, request }) => {
    const response = await request.get('/?campaign=preview', { headers: { 'Accept-Language': 'zh-CN' } });
    expect(response.status()).toBe(200);
    const rendered = await page.evaluate(html => {
      const document = new DOMParser().parseFromString(html, 'text/html');
      return {
        h1: Array.from(document.querySelectorAll('h1'), n => n.textContent),
        canonical: document.querySelector('link[rel=canonical]')?.getAttribute('href'),
        keywords: document.querySelectorAll('meta[name=keywords]').length,
        examples: Array.from(document.querySelectorAll('[data-example]'), n => ({
          key: n.getAttribute('data-example'), subject: n.getAttribute('data-subject'), selected: n.getAttribute('aria-pressed'),
          src: n.querySelector('img')?.getAttribute('src'), alt: n.querySelector('img')?.getAttribute('alt'),
        })),
        links: Array.from(document.querySelectorAll('#tools a'), n => n.getAttribute('href')),
        gallery: Array.from(document.querySelectorAll('[data-real-result]'), n => ({
          key: n.getAttribute('data-real-result'), href: n.querySelector('[data-try-example]')?.getAttribute('href'),
          alts: Array.from(n.querySelectorAll('img'), image => image.getAttribute('alt')),
          slider: n.querySelector('input[type=range]')?.getAttribute('aria-label'),
        })),
        resultAnchors: document.querySelectorAll('#real-results').length,
        text: document.querySelector('#try')?.textContent,
        source: document.querySelector('[data-body-editor]')?.getAttribute('data-photo-source'),
        editorImages: document.querySelectorAll('[data-body-editor] img').length,
      };
    }, await response.text());
    expect(rendered.h1).toEqual(['AI Body Editor']);
    expect(rendered.canonical).toBe(SITE_URL);
    expect(rendered.keywords).toBe(0);
    expect(rendered.source).toBe('empty');
    expect(rendered.editorImages).toBe(0);
    expect(rendered.text).toContain(AVAILABILITY);
    expect(rendered.examples).toHaveLength(10);
    expect(new Set(rendered.examples.map(x => x.subject)).size).toBe(10);
    expect(rendered.examples.map(x => x.subject)).toContain('city-woman');
    expect(rendered.examples.map(x => x.key).sort()).toEqual(RECIPES.map(x => x.case).sort());
    expect(rendered.resultAnchors).toBe(1);
    expect(rendered.gallery).toHaveLength(10);
    expect(rendered.gallery.map(x => x.key)).toEqual(rendered.examples.map(x => x.key));
    for (const card of rendered.gallery) {
      expect(card.href).toBe('#try'); expect(card.alts).toHaveLength(2);
      for (const alt of card.alts) expect(alt!.length).toBeGreaterThan(70);
      expect(card.slider).toBe('Compare the original sample and actual editor result');
    }
    expect(rendered.links).toEqual(expect.arrayContaining(['/', '/skinny-filter', '/breast-expansion']));
    for (const item of rendered.examples) {
      expect(item.selected).toBe('false'); expect(item.src).toBe(source(item.key!)); expect(item.alt!.length).toBeGreaterThan(70);
    }
    for (const description of [/Black man/, /East Asian woman/, /white man/]) {
      expect(rendered.examples.some(x => description.test(x.alt ?? ''))).toBe(true);
    }
    const provenance = await (await request.get('/examples/results-2026-10-16/provenance.json')).json();
    expect(new Set(provenance.map((x: {sourceSha256: string}) => x.sourceSha256)).size).toBe(10);
    await visit(page);
    await expect(page.getByRole('switch', { name: 'Only apply settings', exact: true })).toHaveCount(1);
    await expect(page.locator('#real-results').getByRole('switch')).toHaveCount(0);
    await expect(page.locator('[data-real-result]').getByRole('switch')).toHaveCount(0);
    for (const control of await page.getByRole('switch').all()) {
      await expect(control).not.toBeChecked(); await expect(control).toBeDisabled();
    }
    await expect(page.getByRole('radio', { name: 'Slim', exact: true })).toBeChecked();
    await expect(page.getByRole('slider', { name: 'Intensity', exact: true })).toHaveValue('70');
    await expect(page.locator('[data-body-editor] textarea')).toHaveValue('');
    await expect(page.locator('#samples [aria-pressed="true"]')).toHaveCount(0);
    await expect(page.locator('[data-photo-panel]')).toHaveCount(0);
    await expect(page.locator('[data-body-editor] [data-comparison-before], #features img, #details img')).toHaveCount(0);
    await expect(page.locator('[data-real-result]')).toHaveCount(10);
    await expect(page.locator('#samples [data-example=breast]')).toContainText('Breast · Fuller');
    await expect(page.locator('#samples [data-example=breastSubtle]')).toContainText('Breast · Subtle');
  });

  test('every case loads its exact recipe and original with a direct edited image and no duplicated settings', async ({ page }) => {
    await visit(page);
    for (const row of RECIPES) {
      await choose(page, row.case); await expectRecipe(page, row.case);
      await expect(page.locator('[data-body-editor]')).toHaveAttribute('data-photo-source', 'sample');
      await expect(page.locator('[data-body-editor]')).toHaveAttribute('aria-busy', 'false');
      await expectDecoded(preview(page));
      expect(await preview(page).evaluate(n => ({ w: (n as HTMLImageElement).naturalWidth, h: (n as HTMLImageElement).naturalHeight }))).toEqual({ w: 768, h: 1024 });
      await expect(page.locator('#hero-showcase')).toHaveAttribute('data-result-example', row.case);
      await expect(page.locator('#hero-showcase image')).toHaveAttribute('href', source(row.case));
      await expect(page.locator('#hero-showcase image')).toHaveAttribute('x', '-768');
      await expect(page.locator('#hero-showcase svg')).toHaveAttribute('viewBox', '0 0 768 1024');
      await expect(page.locator('[data-photo-panel="result"] input, [data-example-settings], [data-example-instructions]')).toHaveCount(0);
    }
    await expect(page.getByRole('button', { name: 'Use this sample photo', exact: true })).toHaveCount(0);
    await expect(page.locator('[data-body-editor]').getByRole('slider')).toHaveCount(1);
  });

  test('the default replaces a device photo; settings-only retains its current photo and corresponding result', async ({ page }) => {
    await visit(page);
    const input = page.getByLabel('Upload a photo to edit', { exact: true });
    const editor = page.locator('[data-body-editor]');
    await input.setInputFiles({ name: 'own.png', mimeType: 'image/png', buffer: PREVIEW_PNG });
    await expect(editor).toHaveAttribute('data-photo-source', 'local');
    const own = await preview(page).getAttribute('src');
    await choose(page, 'shoulders'); await expectRecipe(page, 'shoulders');
    await expect(editor).toHaveAttribute('data-photo-source', 'sample');
    await expect(preview(page)).not.toHaveAttribute('src', own!);
    const original = await preview(page).getAttribute('src');
    await toggle(page).check();
    await expect(preview(page)).toHaveAttribute('src', original!);
    await choose(page, 'breast'); await expectRecipe(page, 'breast');
    await expect(preview(page)).toHaveAttribute('src', original!);
    await expect(page.locator('#hero-showcase image')).toHaveCount(0);
    await expect(page.locator('#hero-showcase')).toContainText('Settings changed. Select Edit Photo to generate a new result.');
    await input.setInputFiles({ name: 'another.png', mimeType: 'image/png', buffer: PREVIEW_PNG });
    await expect(editor).toHaveAttribute('data-photo-source', 'local');
    await expect(page.locator('#hero-showcase image')).toHaveCount(0);
    await expect(page.locator('#hero-showcase')).toContainText('Your edited photo will appear here');
    const another = await preview(page).getAttribute('src');
    await choose(page, 'customCombination'); await expectRecipe(page, 'customCombination');
    await expect(preview(page)).toHaveAttribute('src', another!);
    await expect(page.locator('#hero-showcase image')).toHaveCount(0);
    await toggle(page).uncheck();
    await expect(preview(page)).toHaveAttribute('src', another!);
    await choose(page, 'fullerFigure'); await expectRecipe(page, 'fullerFigure');
    await expect(editor).toHaveAttribute('data-photo-source', 'sample');
    await expect(page.locator('#hero-showcase')).toHaveAttribute('data-result-example', 'fullerFigure');
    await page.getByRole('slider', { name: 'Intensity', exact: true }).fill('33');
    await page.getByRole('textbox', { name: 'Extra body-edit instructions', exact: true }).fill('Only change my waist.');
    await expect(page.locator('#hero-showcase image')).toHaveCount(0);
  });

  test('changing any case parameter clears only its saved result and never generates automatically', async ({ page }) => {
    await visit(page);
    const hint = 'Settings changed. Select Edit Photo to generate a new result.';
    for (const field of ['mode', 'intensity', 'instructions']) {
      await choose(page, 'breast'); await expectRecipe(page, 'breast');
      await expect(page.locator('#hero-showcase image')).toHaveCount(1);
      const original = await preview(page).getAttribute('src');
      if (field === 'mode') await page.locator('[data-body-editor] fieldset').getByText('Slim', { exact: true }).click();
      if (field === 'intensity') await page.getByRole('slider', { name: 'Intensity', exact: true }).fill('71');
      if (field === 'instructions') {
        await page.getByRole('button', { name: 'Extra instructions (optional)', exact: true }).click();
        await page.getByRole('textbox', { name: 'Extra body-edit instructions', exact: true }).fill('Keep my waist unchanged.');
      }
      await expect(page.locator('#hero-showcase image, #hero-showcase img')).toHaveCount(0);
      await expect(page.locator('#hero-showcase')).toContainText(hint);
      await expect(preview(page)).toHaveAttribute('src', original!);
      await expect(page.getByRole('link', { name: 'Download photo', exact: true })).toHaveCount(0);
      if (field === 'intensity') {
        await page.getByRole('slider', { name: 'Intensity', exact: true }).fill('70');
        await expect(page.locator('#hero-showcase image')).toHaveCount(0);
      }
    }
  });

  test('desktop panels align and mobile tabs and the case strip fit 320–1440px without page overflow', async ({ page }) => {
    await visit(page); await choose(page, 'naturalSlim');
    await expect(page.locator('[data-body-editor]')).toHaveAttribute('data-photo-source', 'sample');
    for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 1100 });
      const group = page.locator('#samples [role=group]');
      expect(await group.evaluate(n => n.scrollWidth > n.clientWidth)).toBe(true);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
      const columns = await page.locator('[data-results-grid]').evaluate(node => getComputedStyle(node).gridTemplateColumns.split(' ').length);
      expect(columns).toBe(width >= 1024 ? 4 : width >= 768 ? 2 : 1);
      if (width >= 1024) {
        const a = (await page.locator('[data-photo-panel="original"]').boundingBox())!;
        const b = (await page.locator('[data-photo-panel="result"]').boundingBox())!;
        const c = (await page.locator('[data-editor-settings]').boundingBox())!;
        expect(a.y).toBe(b.y); expect(b.y).toBe(c.y); expect(a.height).toBe(b.height); expect(b.height).toBe(c.height);
        expect(a.x + a.width).toBeLessThanOrEqual(b.x + 1); expect(b.x + b.width).toBeLessThanOrEqual(c.x + 1);
        expect(a.width).toBeCloseTo(b.width, 0);
      } else {
        const original = page.getByRole('tab', { name: 'Original', exact: true });
        const result = page.getByRole('tab', { name: 'Result', exact: true });
        await result.click(); await expect(page.locator('[data-photo-panel="result"]')).toBeVisible();
        await expect(page.locator('[data-photo-panel="original"]')).toBeHidden();
        await expect(result).toHaveAttribute('aria-selected', 'true');
        await original.click(); await expect(page.locator('[data-photo-panel="original"]')).toBeVisible();
        await expect(page.locator('[data-photo-panel="result"]')).toBeHidden();
      }
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
      await page.screenshot({ path: `test-results/workbench/home-${width}.png` });
    }
    const group = page.locator('#samples [role=group]');
    await group.evaluate(n => { n.scrollLeft = 0; });
    await page.getByRole('button', { name: 'More examples', exact: true }).click();
    await expect.poll(() => group.evaluate(n => n.scrollLeft)).toBeGreaterThan(100);
  });

  test('gallery cards have only Try and always load their own photo despite the top-strip preference', async ({ page }) => {
    await visit(page);
    await choose(page, 'shoulders');
    await expect(page.locator('#hero-showcase')).toHaveAttribute('data-result-example', 'shoulders');
    const first = await preview(page).getAttribute('src');
    await toggle(page).check();
    await expect(page.locator('#real-results').getByRole('switch')).toHaveCount(0);
    await expect(page.getByRole('switch')).toHaveCount(1);
    await expect(preview(page)).toHaveAttribute('src', first!);
    await page.locator('[data-try-example=waistOnly]').click(); await expectRecipe(page, 'waistOnly');
    await expect(page.locator('#hero-showcase')).toHaveAttribute('data-result-example', 'waistOnly');
    await expect(preview(page)).not.toHaveAttribute('src', first!);
    const waistPhoto = await preview(page).getAttribute('src');
    await expect(toggle(page)).toBeChecked();
    await page.locator('[data-try-example=breast]').click(); await expectRecipe(page, 'breast');
    await expect(page.locator('#hero-showcase')).toHaveAttribute('data-result-example', 'breast');
    await expect(preview(page)).not.toHaveAttribute('src', waistPhoto!);
    await expect(toggle(page)).toBeChecked();
    const breastPhoto = await preview(page).getAttribute('src');
    await page.locator('[data-try-example=breastSubtle]').click(); await expectRecipe(page, 'breastSubtle');
    await expect(preview(page)).not.toHaveAttribute('src', breastPhoto!);
    await expect(page.locator('#hero-showcase')).toHaveAttribute('data-result-example', 'breastSubtle');
    const original = await preview(page).getAttribute('src');
    await page.locator('[data-body-editor]').getByRole('button', { name: 'Clear result', exact: true }).click();
    await expect(page.locator('#hero-showcase [role="img"]')).toHaveCount(0);
    await expect(page.locator('#hero-showcase')).not.toHaveAttribute('data-result-example');
    await expect(preview(page)).toHaveAttribute('src', original!);
    await expectRecipe(page, 'breastSubtle');
    await expect(page.locator('[data-body-editor]').getByRole('button', { name: 'Clear result', exact: true })).toHaveCount(0);
  });

  test('all ten gallery Try links load the photo and exact recipe and return to the editor without generating', async ({ page }) => {
    await visit(page);
    for (const row of RECIPES) {
      const card = page.locator(`[data-real-result="${row.case}"]`);
      await expect(card).toContainText(`Intensity ${row.intensity}/100`);
      if (row.instructions) await expect(card).toContainText(row.instructions);
      await card.locator('[data-try-example]').click();
      await expect(page).toHaveURL(/#try$/);
      await expectRecipe(page, row.case);
      await expect(page.locator('[data-body-editor]')).toHaveAttribute('data-photo-source', 'sample');
      await expect(page.locator('#hero-showcase')).toHaveAttribute('data-result-example', row.case);
      await expect(page.locator('#try h1')).toBeInViewport();
      await expect(page.locator(`[data-example="${row.case}"]`)).toBeInViewport();
    }
  });

  test('gallery comparisons support keyboard endpoints and a phone touch gesture without changing editor settings', async ({ browser, baseURL }) => {
    const context = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const touchPage = await context.newPage();
    try {
      await publicFixtures(touchPage); await visit(touchPage);
      const card = touchPage.locator('[data-real-result=breastSubtle]');
      const range = card.getByRole('slider');
      await range.scrollIntoViewIfNeeded(); await range.focus();
      await range.press('Home'); await expect(range).toHaveValue('0');
      await expect(card.locator('[data-comparison-before]')).toHaveCSS('clip-path', 'inset(0px 100% 0px 0px)');
      await range.press('End'); await expect(range).toHaveValue('100');
      await range.fill('50');
      const box = (await range.boundingBox())!;
      const cdp = await context.newCDPSession(touchPage);
      const point = (fraction: number) => ({ x: box.x + box.width * fraction, y: box.y + box.height / 2 });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point(0.5)] });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [point(0.8)] });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await expect.poll(async () => Number(await range.inputValue())).toBeGreaterThan(65);
      await expect(touchPage.locator('[data-body-editor]')).toHaveAttribute('data-photo-source', 'empty');
      await expect(touchPage.locator('[data-body-editor]').getByRole('slider')).toHaveValue('70');
      expect(await touchPage.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
      expect(mutations.get(touchPage)).toEqual([]); await cdp.detach();
    } finally { await context.close(); }
  });

  test('a slow sample response cannot overwrite a newer case', async ({ page }) => {
    await visit(page);
    let release!: () => void; const held = new Promise<void>(resolve => { release = resolve; });
    let started!: () => void; const fetched = new Promise<void>(resolve => { started = resolve; });
    await page.route(`**${source('waistOnly')}`, async route => {
      if (route.request().resourceType() !== 'fetch') return route.fallback();
      started(); await held; return route.fallback();
    });
    await choose(page, 'waistOnly'); await fetched;
    await expect(page.locator('[data-body-editor]')).toHaveAttribute('aria-busy', 'true');
    await choose(page, 'muscle'); await expectRecipe(page, 'muscle');
    await expect(page.locator('[data-body-editor]')).toHaveAttribute('data-photo-source', 'sample');
    const latest = await preview(page).getAttribute('src');
    const returned = page.waitForResponse(r => new URL(r.url()).pathname === source('waistOnly') && r.request().resourceType() === 'fetch');
    release(); await (await returned).finished();
    await expect(preview(page)).toHaveAttribute('src', latest!);
    await expect(page.locator('#hero-showcase')).toHaveAttribute('data-result-example', 'muscle');
  });

  test('only Edit Photo submits the cropped original and recipe; pending locks all changes until a mocked refund', async ({ page }) => {
    await visit(page); await choose(page, 'customCombination'); await expectRecipe(page, 'customCombination');
    await expect(page.locator('[data-body-editor]')).toHaveAttribute('data-photo-source', 'sample');
    let release!: () => void; const held = new Promise<void>(resolve => { release = resolve; });
    let posted!: (form: FormData) => void; const submitted = new Promise<FormData>(resolve => { posted = resolve; });
    let count = 0;
    await page.route('**/api/body-edit', async route => {
      if (route.request().method() !== 'POST') return route.fallback();
      count++; const request = route.request();
      posted(await new Response(new Uint8Array(request.postDataBuffer()!), { headers: { 'content-type': request.headers()['content-type'] } }).formData());
      await held;
      return route.fulfill({ status: 502, json: { jobId: '11111111-1111-4111-8111-111111111111', status: 'failed', error: { code: 'PROVIDER_ERROR', refunded: true } } });
    });
    expect(count).toBe(0);
    await page.getByRole('button', { name: 'Edit Photo', exact: true }).click();
    const form = await submitted; const expected = recipe('customCombination');
    expect(form.get('mode')).toBe(expected.mode); expect(form.get('intensity')).toBe(String(expected.intensity));
    expect(form.get('instructions')).toBe(expected.instructions);
    const image = form.get('image') as File;
    expect(image.name).toBe('customCombination-original.png'); expect(image.type).toBe('image/png');
    const png = Buffer.from(await image.arrayBuffer()); expect(png.readUInt32BE(16)).toBe(768); expect(png.readUInt32BE(20)).toBe(1024);
    for (const button of await page.locator('#samples [data-example]').all()) await expect(button).toBeDisabled();
    for (const link of await page.locator('[data-try-example]').all()) await expect(link).toHaveAttribute('aria-disabled', 'true');
    await page.locator('[data-try-example=breast]').click({ force: true });
    await expectRecipe(page, 'customCombination');
    for (const control of await page.getByRole('switch').all()) await expect(control).toBeDisabled();
    await expect(page.locator('input[type=file]')).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Clear photo', exact: true })).toBeDisabled();
    await expect(page.getByRole('slider', { name: 'Intensity', exact: true })).toBeDisabled();
    await expect(page.getByRole('textbox', { name: 'Extra body-edit instructions', exact: true })).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Edit Photo', exact: true })).toBeDisabled();
    release();
    await expect(page.getByRole('button', { name: 'Edit Photo', exact: true })).toBeEnabled();
    await expect(page.getByRole('alert')).toContainText('Your free edit is still available. You can try again within the retry limits.');
    await expectRecipe(page, 'customCombination'); expect(count).toBe(1);
  });

  test('changing a Proportions sample to Breast 100 submits live settings and never shows the sample after an interrupted request', async ({ page }) => {
    const submissions: FormData[] = [];
    await page.route('**/mock-live-result.png', route => route.fulfill({ contentType: 'image/png', body: PREVIEW_PNG }));
    await page.route('**/api/body-edit', async route => {
      if (route.request().method() !== 'POST') return route.fallback();
      const request = route.request();
      submissions.push(await new Response(new Uint8Array(request.postDataBuffer()!), {
        headers: { 'content-type': request.headers()['content-type'] },
      }).formData());
      if (submissions.length === 1) return route.abort('connectionfailed');
      return route.fulfill({ json: { jobId: '11111111-1111-4111-8111-111111111111', status: 'succeeded',
        result: { imageUrl: '/mock-live-result.png', downloadUrl: '/mock-live-result.png', mode: 'breast', intensity: 100 },
        credits: { charged: 0, balance: 0 }, reused: true } });
    });
    await visit(page); await choose(page, 'fullerFigure'); await expectRecipe(page, 'fullerFigure');
    await expect(page.locator('#hero-showcase')).toHaveAttribute('data-result-example', 'fullerFigure');
    const sourcePhoto = await preview(page).getAttribute('src');
    await page.locator('[data-body-editor] fieldset').getByText('Breast', { exact: true }).click();
    await page.getByRole('slider', { name: 'Intensity', exact: true }).fill('100');
    await expect(page.locator('[data-body-editor] textarea')).toHaveValue('');
    await page.getByRole('button', { name: 'Edit Photo', exact: true }).click();
    const recover = page.getByRole('button', { name: 'Check edit status', exact: true });
    await expect(recover).toBeVisible();
    expect(submissions).toHaveLength(1);
    expect(submissions[0].get('mode')).toBe('breast');
    expect(submissions[0].get('intensity')).toBe('100');
    expect(submissions[0].get('instructions')).toBeNull();
    expect((submissions[0].get('image') as File).name).toBe('fullerFigure-original.png');
    await expect(preview(page)).toHaveAttribute('src', sourcePhoto!);
    await expect(page.locator('#hero-showcase image, #hero-showcase img')).toHaveCount(0);
    await expect(page.locator('#hero-showcase')).toContainText('No new result yet');
    await expect(page.locator('#hero-showcase')).toContainText('Connection lost. Check the edit status before trying again.');
    await expect(page.locator('[data-result-settings]')).toHaveText('Breast · Intensity 100/100');
    await expect(page.locator('[data-result-settings]').locator('..').getByText('Check edit status', { exact: true })).toBeVisible();
    await expect(page.getByRole('slider', { name: 'Intensity', exact: true })).toBeDisabled();
    await page.screenshot({ path: 'test-results/live-editor-settings/interrupted.png' });
    await recover.click();
    await expectDecoded(page.locator('#hero-showcase img'));
    expect(submissions).toHaveLength(2);
    for (const field of ['requestId', 'mode', 'intensity', 'instructions']) {
      expect(submissions[1].get(field)).toBe(submissions[0].get(field));
    }
    await expect(page.locator('#hero-showcase img')).toHaveAttribute('data-result-source', '/mock-live-result.png');
    await expect(page.locator('[data-result-settings]')).toHaveText('Breast · Intensity 100/100');
    await expect(page.locator('[data-photo-panel="result"]')).toContainText('Your edited photo');
    await expect(page.locator('[data-photo-panel="result"]')).not.toContainText('Saved example result');
  });

  test('user-written instructions survive a mode change and submit with the current Breast strength', async ({ page }) => {
    let form: FormData | undefined;
    await page.route('**/mock-manual-result.png', route => route.fulfill({ contentType: 'image/png', body: PREVIEW_PNG }));
    await page.route('**/api/body-edit', async route => {
      if (route.request().method() !== 'POST') return route.fallback();
      const request = route.request();
      form = await new Response(new Uint8Array(request.postDataBuffer()!), {
        headers: { 'content-type': request.headers()['content-type'] },
      }).formData();
      return route.fulfill({ json: { jobId: '11111111-1111-4111-8111-111111111111', status: 'succeeded',
        result: { imageUrl: '/mock-manual-result.png', downloadUrl: '/mock-manual-result.png', mode: 'breast', intensity: 100 },
        credits: { charged: 0, balance: 0 }, reused: false } });
    });
    await visit(page); await choose(page, 'fullerFigure'); await expectRecipe(page, 'fullerFigure');
    const instructions = 'Make my clothed bust fuller. Keep my waist and legs unchanged.';
    await page.getByRole('textbox', { name: 'Extra body-edit instructions', exact: true }).fill(instructions);
    await page.locator('[data-body-editor] fieldset').getByText('Breast', { exact: true }).click();
    await page.getByRole('slider', { name: 'Intensity', exact: true }).fill('100');
    await expect(page.locator('[data-body-editor] textarea')).toHaveValue(instructions);
    await page.getByRole('button', { name: 'Edit Photo', exact: true }).click();
    await expectDecoded(page.locator('#hero-showcase img'));
    expect(form?.get('mode')).toBe('breast'); expect(form?.get('intensity')).toBe('100');
    expect(form?.get('instructions')).toBe(instructions);
    await expect(page.locator('[data-result-settings]')).toHaveText('Breast · Intensity 100/100');
  });

  test('session database unavailability preserves the same request for explicit recovery without automatic generation retries', async ({ page }) => {
    const submissions: FormData[] = [];
    await page.route('**/mock-session-result.png', route => route.fulfill({ contentType: 'image/png', body: PREVIEW_PNG }));
    await page.route('**/api/body-edit', async route => {
      if (route.request().method() !== 'POST') return route.fallback();
      const request = route.request();
      submissions.push(await new Response(new Uint8Array(request.postDataBuffer()!), {
        headers: { 'content-type': request.headers()['content-type'] },
      }).formData());
      if (submissions.length === 1) return route.fulfill({ status: 503, json: { error: { code: 'SESSION_UNAVAILABLE' } } });
      return route.fulfill({ json: { jobId: '11111111-1111-4111-8111-111111111111', status: 'succeeded',
        result: { imageUrl: '/mock-session-result.png', downloadUrl: '/mock-session-result.png', mode: 'breast', intensity: 70 },
        credits: { charged: 0, balance: 0 }, reused: true } });
    });
    await visit(page); await choose(page, 'breast'); await expectRecipe(page, 'breast');
    await page.getByRole('button', { name: 'Edit Photo', exact: true }).click();
    await expect(page.getByRole('alert')).toContainText("We couldn't connect to the account database.");
    const recover = page.getByRole('button', { name: 'Check edit status', exact: true });
    await expect(recover).toBeVisible();
    await expect(page.locator('#hero-showcase img')).toHaveCount(0);
    await expect(page.getByRole('slider', { name: 'Intensity', exact: true })).toBeDisabled();
    expect(submissions).toHaveLength(1);
    await recover.click();
    await expectDecoded(page.locator('#hero-showcase img'));
    expect(submissions).toHaveLength(2);
    for (const field of ['requestId', 'mode', 'intensity', 'instructions']) expect(submissions[1].get(field)).toBe(submissions[0].get(field));
  });

  test('workbench fetches private saved images instead of issuing direct image requests, without another generation', async ({ page }) => {
    const imageUrl = '/api/body-edit/11111111-1111-4111-8111-111111111111/image';
    let posts = 0;
    const resourceTypes: string[] = [];
    await page.route(`**${imageUrl}`, async route => {
      resourceTypes.push(route.request().resourceType());
      if (route.request().resourceType() === 'image') return route.fulfill({ status: 404, contentType: 'text/html', body: 'Not found' });
      return route.fulfill({ contentType: 'image/png', body: PREVIEW_PNG, headers: { 'Cache-Control': 'private, no-store' } });
    });
    await page.route('**/api/body-edit', async route => {
      if (route.request().method() !== 'POST') return route.fallback();
      posts++;
      return route.fulfill({ json: { jobId: '11111111-1111-4111-8111-111111111111', status: 'succeeded',
        result: { imageUrl, downloadUrl: imageUrl + '?download=1', mode: 'breast', intensity: 70 },
        credits: { charged: 0, balance: 0 }, reused: false } });
    });
    await visit(page); await choose(page, 'breast'); await expectRecipe(page, 'breast');
    await page.getByRole('button', { name: 'Edit Photo', exact: true }).click();
    const image = page.locator('#hero-showcase img');
    await expect(image).toHaveAttribute('src', /^blob:/);
    await expectDecoded(image);
    expect(resourceTypes).toEqual(['fetch']);
    expect(posts).toBe(1);
    await expect(page.locator('#hero-showcase input[type=range]')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Reload image', exact: true })).toHaveCount(0);
    await page.screenshot({ path: 'test-results/result-preview-recovery/workbench-fetch.png' });
  });

  test('workbench preview retries and manual reload only read the existing private result', async ({ page }) => {
    const imageUrl = '/api/body-edit/11111111-1111-4111-8111-111111111111/image';
    let posts = 0, imageGets = 0, recover = false;
    await page.route(`**${imageUrl}`, async route => {
      imageGets++;
      expect(route.request().resourceType()).toBe('fetch');
      if (!recover) return route.fulfill({ status: 503, json: { error: { code: 'SESSION_UNAVAILABLE' } } });
      return route.fulfill({ contentType: 'image/png', body: PREVIEW_PNG });
    });
    await page.route('**/api/body-edit', async route => {
      if (route.request().method() !== 'POST') return route.fallback();
      posts++;
      return route.fulfill({ json: { jobId: '11111111-1111-4111-8111-111111111111', status: 'succeeded',
        result: { imageUrl, downloadUrl: imageUrl + '?download=1', mode: 'breast', intensity: 70 },
        credits: { charged: 0, balance: 0 }, reused: false } });
    });
    await visit(page); await choose(page, 'breast'); await expectRecipe(page, 'breast');
    await page.getByRole('button', { name: 'Edit Photo', exact: true }).click();
    const reload = page.getByRole('button', { name: 'Reload image', exact: true });
    await expect(reload).toBeVisible({ timeout: 8000 });
    expect(imageGets).toBe(3); expect(posts).toBe(1);
    const frameHeight = await page.locator('#hero-showcase [data-result-frame]').evaluate(frame => frame.getBoundingClientRect().height);
    expect(frameHeight).toBeGreaterThan(300);
    recover = true;
    await reload.click();
    await expectDecoded(page.locator('#hero-showcase img'));
    expect(imageGets).toBe(4); expect(posts).toBe(1);
    await expect(reload).toHaveCount(0);
  });

  test('a successful generated result stays paired through settings-only changes and clears on upload', async ({ page }) => {
    await page.route('**/mock-workbench-result.png*', route => route.fulfill({ contentType: 'image/png', body: PREVIEW_PNG }));
    await page.route('**/api/body-edit', async route => {
      if (route.request().method() !== 'POST') return route.fallback();
      return route.fulfill({ json: { jobId: '11111111-1111-4111-8111-111111111111', status: 'succeeded',
        result: { imageUrl: '/mock-workbench-result.png', downloadUrl: '/mock-workbench-result.png', mode: 'muscle', intensity: 80 },
        credits: { charged: 0, balance: 0 }, reused: false } });
    });
    await visit(page); await choose(page, 'shoulders');
    await expect(page.locator('[data-body-editor]')).toHaveAttribute('data-photo-source', 'sample');
    await page.getByRole('button', { name: 'Edit Photo', exact: true }).click();
    const generated = page.locator('#hero-showcase img'); await expectDecoded(generated);
    await expect(generated).toHaveAttribute('data-result-source', '/mock-workbench-result.png');
    const specifications = page.locator('[data-photo-panel="result"] [data-image-details]');
    await expect(specifications).toContainText('32 × 32 px · PNG');
    await expect(specifications).toHaveAttribute('data-byte-length', String(PREVIEW_PNG.length));
    const download = page.getByRole('link', { name: 'Download photo', exact: true });
    await expect(download).toBeVisible();
    const downloaded = page.waitForEvent('download'); await download.click();
    const output = await downloaded;
    expect(output.suggestedFilename()).toBe('ai-body-edit-11111111-1111-4111-8111-111111111111.png');
    expect(readFileSync((await output.path())!)).toEqual(PREVIEW_PNG);
    const current = await preview(page).getAttribute('src');
    await toggle(page).check(); await choose(page, 'waistOnly'); await expectRecipe(page, 'waistOnly');
    await expect(generated).toHaveAttribute('data-result-source', '/mock-workbench-result.png');
    await expect(preview(page)).toHaveAttribute('src', current!);
    await expect(page.locator('[data-photo-panel="result"]').getByRole('status')).toContainText('Settings changed.');
    await page.getByLabel('Upload a photo to edit', { exact: true }).setInputFiles({ name: 'new.png', mimeType: 'image/png', buffer: PREVIEW_PNG });
    await expect(generated).toHaveCount(0); await expect(download).toHaveCount(0);
    await expect(specifications).toHaveCount(0);
    await expect(page.locator('#hero-showcase')).toContainText('Your edited photo will appear here');
  });

  test('Continue editing reuses exact result bytes and only a later Edit Photo submits fresh settings', async ({ page }) => {
    await page.route('**/api/auth/get-session**', route => route.fulfill({ json: {
      session: { id: 'continuation-session', userId: 'continuation-user', expiresAt: new Date(Date.now() + 86_400_000).toISOString() },
      user: { id: 'continuation-user', email: 'continuation@example.com', name: 'Continuation fixture', emailVerified: true },
    } }));
    const imageUrl = '/mock-continuation-result.png';
    const submissions: { requestId: string; mode: string; intensity: string; instructions: string; bytes: Buffer; name: string }[] = [];
    await page.route('**' + imageUrl + '*', route => route.fulfill({ contentType: 'image/png', body: PREVIEW_PNG }));
    await page.route('**/api/body-edit', async route => {
      if (route.request().method() !== 'POST') return route.fallback();
      const request = route.request();
      const form = await new Request(request.url(), { method: 'POST', headers: request.headers(), body: request.postDataBuffer()! }).formData();
      const image = form.get('image') as File;
      submissions.push({ requestId: String(form.get('requestId')), mode: String(form.get('mode')), intensity: String(form.get('intensity')), instructions: String(form.get('instructions') ?? ''), bytes: Buffer.from(await image.arrayBuffer()), name: image.name });
      return route.fulfill({ json: { jobId: submissions.length === 1 ? '11111111-1111-4111-8111-111111111111' : '22222222-2222-4222-8222-222222222222', status: 'succeeded',
        result: { imageUrl, downloadUrl: imageUrl, mode: form.get('mode'), intensity: Number(form.get('intensity')) }, credits: { charged: 10, balance: 300 - submissions.length * 10 }, reused: false } });
    });
    await page.goto('/');
    await expect(page.locator('header').getByRole('link', { name: 'My works', exact: true })).toBeVisible();
    await choose(page, 'shoulders'); await expectRecipe(page, 'shoulders');
    const proceed = page.getByRole('button', { name: 'Continue editing', exact: true });
    await expect(proceed).toHaveCount(0);
    await page.getByRole('button', { name: 'Edit Photo', exact: true }).click();
    await expectDecoded(page.locator('#hero-showcase img'));
    await proceed.click();
    await expect(page.locator('[data-body-editor]')).toHaveAttribute('data-photo-source', 'generated');
    await expect(page.locator('#hero-showcase img')).toHaveCount(0);
    await expect(page.locator('[data-photo-panel="result"] [data-image-details]')).toHaveCount(0);
    await expect(page.locator('#hero-showcase')).toContainText('Ready for your next edit');
    await expect(page.locator('#samples [aria-pressed="true"]')).toHaveCount(0);
    await expect(page.locator('input[type="radio"][value="muscle"]')).toBeChecked();
    await expect(page.getByRole('slider', { name: 'Intensity', exact: true })).toHaveValue('80');
    await expect(page.locator('[data-body-editor] textarea')).toHaveValue(recipe('shoulders').instructions);
    await expectDecoded(preview(page)); expect(submissions).toHaveLength(1);
    await page.locator('[data-editor-settings]').getByText('Breast', { exact: true }).click();
    await page.getByRole('slider', { name: 'Intensity', exact: true }).press('End');
    await page.locator('[data-body-editor] textarea').fill('Keep my waist and shoulders unchanged.');
    expect(submissions).toHaveLength(1);
    await page.getByRole('button', { name: 'Edit Photo', exact: true }).click();
    await expectDecoded(page.locator('#hero-showcase img'));
    expect(submissions).toHaveLength(2);
    expect(submissions[1]).toMatchObject({ mode: 'breast', intensity: '100', instructions: 'Keep my waist and shoulders unchanged.', name: 'ai-body-edit-11111111-1111-4111-8111-111111111111.png' });
    expect(submissions[1].bytes).toEqual(PREVIEW_PNG);
    expect(submissions[1].requestId).not.toBe(submissions[0].requestId);
  });

  test('Continue editing requires guest login and preserves both images', async ({ page }) => {
    const imageUrl = '/mock-guest-continuation.png'; let posts = 0, continuationGets = 0;
    await page.route('**' + imageUrl + '*', route => {
      if (new URL(route.request().url()).searchParams.has('continue')) continuationGets++;
      return route.fulfill({ contentType: 'image/png', body: PREVIEW_PNG });
    });
    await page.route('**/api/body-edit', async route => {
      if (route.request().method() !== 'POST') return route.fallback(); posts++;
      return route.fulfill({ json: { jobId: '11111111-1111-4111-8111-111111111111', status: 'succeeded', result: { imageUrl, downloadUrl: imageUrl, mode: 'muscle', intensity: 80 }, credits: { charged: 0, balance: 0 }, reused: false } });
    });
    await visit(page); await choose(page, 'shoulders');
    await page.getByRole('button', { name: 'Edit Photo', exact: true }).click();
    await expectDecoded(page.locator('#hero-showcase img'));
    const original = await preview(page).getAttribute('src');
    const result = await page.locator('#hero-showcase img').getAttribute('src');
    const proceed = page.getByRole('button', { name: 'Continue editing', exact: true });
    await proceed.click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(preview(page)).toHaveAttribute('src', original!);
    await expect(page.locator('#hero-showcase img')).toHaveAttribute('src', result!);
    expect(posts).toBe(1); expect(continuationGets).toBe(0);
  });

  test('Continue editing checks the current balance, preserves failures and accepts exactly 10', async ({ page }) => {
    await page.route('**/api/auth/get-session**', route => route.fulfill({ json: {
      session: { id: 'continuation-session', userId: 'continuation-user', expiresAt: new Date(Date.now() + 86_400_000).toISOString() },
      user: { id: 'continuation-user', email: 'continuation@example.com', name: 'Continuation fixture', emailVerified: true },
    } }));
    const imageUrl = '/mock-balance-continuation.png'; let balance = 9, fail = false, posts = 0;
    await page.route('**' + imageUrl + '*', route => {
      if (new URL(route.request().url()).searchParams.get('continue') === '1') {
        if (balance < 10) return route.fulfill({ status: 402, json: { error: { code: 'INSUFFICIENT_CREDITS' } } });
        if (fail) return route.fulfill({ status: 502, json: { error: { code: 'RESULT_UNAVAILABLE' } } });
      }
      return route.fulfill({ contentType: 'image/png', body: PREVIEW_PNG });
    });
    await page.route('**/api/body-edit', async route => {
      if (route.request().method() !== 'POST') return route.fallback(); posts++;
      return route.fulfill({ json: { jobId: '11111111-1111-4111-8111-111111111111', status: 'succeeded', result: { imageUrl, downloadUrl: imageUrl, mode: 'muscle', intensity: 80 }, credits: { charged: 10, balance: 300 }, reused: false } });
    });
    await page.goto('/');
    await expect(page.locator('header').getByRole('link', { name: 'My works', exact: true })).toBeVisible();
    await choose(page, 'shoulders');
    await page.getByRole('button', { name: 'Edit Photo', exact: true }).click();
    await expectDecoded(page.locator('#hero-showcase img'));
    const original = await preview(page).getAttribute('src');
    const result = await page.locator('#hero-showcase img').getAttribute('src');
    const proceed = page.getByRole('button', { name: 'Continue editing', exact: true });
    await proceed.click();
    await expect(page.getByRole('dialog')).toContainText('Credit packs aren’t available yet.');
    await page.getByRole('button', { name: 'Back to editor', exact: true }).click();
    await expect(preview(page)).toHaveAttribute('src', original!);
    await expect(page.locator('#hero-showcase img')).toHaveAttribute('src', result!);
    balance = 10; fail = true; await proceed.click();
    await expect(page.getByRole('alert')).toContainText('This result couldn’t be loaded for editing. Please try again.');
    await expect(page.locator('#hero-showcase img')).toHaveAttribute('src', result!);
    fail = false; await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole('tab', { name: 'Result', exact: true }).click();
    await proceed.click();
    await expect(page.locator('[data-body-editor]')).toHaveAttribute('data-photo-source', 'generated');
    await expect(page.getByRole('tab', { name: 'Original', exact: true })).toHaveAttribute('aria-selected', 'true');
    await expectDecoded(preview(page));
    await expect(page.getByRole('button', { name: 'Edit Photo', exact: true })).toBeEnabled();
    expect(posts).toBe(1);
  });

  test('Continue editing also restores controls in the compact tool editor', async ({ page }) => {
    await page.route('**/api/auth/get-session**', route => route.fulfill({ json: {
      session: { id: 'continuation-session', userId: 'continuation-user', expiresAt: new Date(Date.now() + 86_400_000).toISOString() },
      user: { id: 'continuation-user', email: 'continuation@example.com', name: 'Continuation fixture', emailVerified: true },
    } }));
    const imageUrl = '/mock-compact-continuation.png'; let posts = 0;
    await page.route('**' + imageUrl + '*', route => route.fulfill({ contentType: 'image/png', body: PREVIEW_PNG }));
    await page.route('**/api/body-edit', async route => {
      if (route.request().method() !== 'POST') return route.fallback(); posts++;
      return route.fulfill({ json: { jobId: '11111111-1111-4111-8111-111111111111', status: 'succeeded', result: { imageUrl, downloadUrl: imageUrl, mode: 'slim', intensity: 70 }, credits: { charged: 10, balance: 290 }, reused: false } });
    });
    await page.goto('/body-editor');
    await expect(page.getByRole('button', { name: 'Edit Photo', exact: true })).toBeEnabled();
    await page.getByLabel('Upload a photo to edit', { exact: true }).setInputFiles({ name: 'original.png', mimeType: 'image/png', buffer: PREVIEW_PNG });
    await page.getByRole('button', { name: 'Edit Photo', exact: true }).click();
    await expectDecoded(page.locator('[data-result-source]'));
    await page.getByRole('button', { name: 'Continue editing', exact: true }).click();
    await expect(page.locator('[data-body-editor]')).toHaveAttribute('data-photo-source', 'generated');
    await expect(page.locator('[data-result-source]')).toHaveCount(0);
    await expect(page.locator('input[type="radio"][value="slim"]')).toBeChecked();
    await expect(page.getByRole('slider', { name: 'Intensity', exact: true })).toHaveValue('70');
    await expectDecoded(preview(page)); expect(posts).toBe(1);
    await expect(page.getByRole('button', { name: 'Edit Photo', exact: true })).toBeEnabled();
  });
});
