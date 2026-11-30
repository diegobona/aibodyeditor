import { test, expect, type Page, type Locator } from '@playwright/test';
import { readFileSync } from 'node:fs';

test.use({ channel: 'msedge', serviceWorkers: 'block', video: 'off', extraHTTPHeaders: { 'X-Forwarded-Proto': 'https' } });

async function fixture(page: Page, baseURL: string, miniPurchased = false) {
  const origin = new URL(baseURL).origin;
  const purchases: unknown[] = [];
  await page.route('**/*', route => new URL(route.request().url()).origin === origin ? route.fallback() : route.abort());
  // Keep every business request local; no account, payment or AI provider is contacted.
  await page.route('**/api/**', route => route.fulfill({ json: {} }));
  await page.route('**/body-preview/worker.js', route => route.fulfill({ contentType: 'application/javascript', body: "self.onmessage=()=>self.postMessage({type:'error',code:'NO_PERSON'});" }));
  await page.route('**/api/auth/**', route => route.fulfill({ json: {
    session: { id: 'session', userId: 'fixture', expiresAt: '2099-01-01T00:00:00Z' },
    user: { id: 'fixture', name: 'Fixture', email: 'fixture@example.invalid' },
  } }));
  await page.route('**/api/body-edit/account', route => route.fulfill({ json: { ownerId: 'fixture', balance: 5, welcomeCredits: 15, bonusGranted: false } }));
  await page.route('**/api/body-edit', route => route.fulfill({ json: { available: true, costCredits: 10, freeTrialEdits: 1, guestTrialEdits: 0 } }));
  await page.route('**/api/payment/initiate', async route => {
    if (route.request().method() === 'GET') return route.fulfill({ json: { miniPurchased } });
    purchases.push(route.request().postDataJSON());
    await route.fulfill({ status: 503, json: { error: 'fixture_checkout_unavailable' } });
  });
  return purchases;
}

async function openDialog(page: Page) {
  await page.locator('[data-editor-primary-action]').filter({ hasText: 'Buy credits' }).click();
  const dialog = page.getByRole('dialog', { name: 'Get credits to keep editing' });
  await expect(dialog).toBeVisible();
  // Measure the settled layout, not different frames of the opening animation.
  await dialog.evaluate(async el => {
    await document.fonts.ready;
    await Promise.all(el.getAnimations({ subtree: true }).map(animation => animation.finished));
  });
  return dialog;
}

async function expectFits(page: Page, dialog: Locator) {
  await expect.poll(() => dialog.evaluate(el => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);
  expect(await dialog.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  const box = (await dialog.boundingBox())!;
  const viewport = page.viewportSize()!;
  expect(box.x).toBeGreaterThanOrEqual(7);
  expect(box.y).toBeGreaterThanOrEqual(7);
  expect(box.x + box.width).toBeLessThanOrEqual(viewport.width - 7);
  expect(box.y + box.height).toBeLessThanOrEqual(viewport.height - 7);
  await expect(dialog.getByRole('button', { name: 'Back to editor' })).toBeInViewport({ ratio: 1 });
  await expect(dialog.getByRole('button', { name: 'Close', exact: true })).toBeInViewport({ ratio: 1 });
}

test('compact desktop credit dialog shows all four offers without scrolling', async ({ page, baseURL }) => {
  const purchases = await fixture(page, baseURL!);
  await page.goto('/');
  const dialog = await openDialog(page);
  for (const [width, height] of [[1440, 900], [1280, 720], [1024, 600], [768, 650]]) {
    await page.setViewportSize({ width, height });
    await expectFits(page, dialog);
    const cards = await dialog.locator('[data-main-credit-packs] > [data-credit-pack]').all();
    const boxes = await Promise.all(cards.map(async card => {
      await expect(card.getByRole('button', { name: 'Buy credits' })).toBeInViewport({ ratio: 1 });
      return (await card.boundingBox())!;
    }));
    expect(boxes[0].y).toBe(boxes[1].y);
    expect(boxes[1].y).toBe(boxes[2].y);
    expect(boxes[0].x + boxes[0].width).toBeLessThan(boxes[1].x);
    expect(boxes[1].x + boxes[1].width).toBeLessThan(boxes[2].x);
    const mini = dialog.locator('[data-credit-pack="mini"]');
    expect((await mini.boundingBox())!.y).toBeGreaterThan(boxes[0].y + boxes[0].height);
    await expect(mini.getByTestId('buy-bodyMini')).toBeEnabled();
    await expect(mini.getByTestId('buy-bodyMini')).toBeInViewport({ ratio: 1 });
  }
  await expect(dialog).toContainText('4K high-resolution edits');
  await expect(dialog).toContainText('Credits never expire');
  await expect(dialog.locator('[data-credit-pack="pro"]')).toContainText('Popular');
  await expect(dialog.locator('[data-credit-pack="ultimate"]')).toContainText('Best Value');
  expect(purchases).toEqual([]);
});

test('compact phone credit selector fits a small screen and never initiates checkout on selection', async ({ page, baseURL }) => {
  const purchases = await fixture(page, baseURL!);
  await page.goto('/');
  const dialog = await openDialog(page);
  for (const [width, height] of [[390, 844], [320, 568]]) {
    await page.setViewportSize({ width, height });
    const selector = dialog.getByRole('group', { name: 'Choose a credit pack' });
    for (const [key, name, price, edits] of [['starter', 'Starter', '$3.99', '10'], ['pro', 'Pro', '$8.99', '50'], ['ultimate', 'Ultimate', '$18.99', '200']]) {
      await selector.getByRole('button', { name, exact: true }).click();
      await expect(selector.getByRole('button', { name, exact: true })).toHaveAttribute('aria-pressed', 'true');
      const card = dialog.locator(`[data-credit-pack="${key}"]`);
      await expect(card).toBeVisible();
      await expect(card).toContainText(price);
      await expect(card).toContainText(`${edits} photo edits`);
      await expect(card.getByRole('button', { name: 'Buy credits' })).toBeInViewport({ ratio: 1 });
      await expect(dialog.locator('[data-main-credit-packs] > [data-credit-pack]:visible')).toHaveCount(1);
      await expectFits(page, dialog);
    }
  }
  expect(purchases).toEqual([]);
});

test('compact dialog keeps the selected photo and settings, with the correct explicit checkout request per pack', async ({ page, baseURL }) => {
  const purchases = await fixture(page, baseURL!);
  await page.goto('/');
  const editor = page.locator('[data-body-editor]');
  await editor.locator('input[type=file]').setInputFiles({ name: 'portrait.png', mimeType: 'image/png', buffer: readFileSync('apps/tanstack-app/public/favicon-32x32.png') });
  await expect(editor.getByRole('img', { name: 'Preview of the photo you selected', exact: true })).toBeVisible();
  await editor.locator('[data-edit-modes] label').filter({ hasText: /^Muscle$/ }).click();
  const dialog = await openDialog(page);
  expect(purchases).toEqual([]);
  for (const planId of ['bodyStarter', 'bodyPro', 'bodyUltimate', 'bodyMini']) {
    const button = dialog.getByTestId(`buy-${planId}`);
    await expect(button).toBeEnabled();
    await button.click();
    await expect.poll(() => purchases.length).toBe(['bodyStarter', 'bodyPro', 'bodyUltimate', 'bodyMini'].indexOf(planId) + 1);
    expect(purchases.at(-1)).toEqual({ planId, provider: 'stripe' });
    await expect(button).toBeEnabled();
  }
  await expect(dialog.getByRole('alert')).toHaveCount(4);
  await dialog.getByRole('button', { name: 'Back to editor' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(editor.getByRole('img', { name: 'Preview of the photo you selected', exact: true })).toBeVisible();
  await expect(editor.getByRole('radio', { name: 'Muscle', exact: true })).toBeChecked();
  await openDialog(page);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
});

test('compact dialog shows an already-used Mini offer without a second purchase button', async ({ page, baseURL }) => {
  const purchases = await fixture(page, baseURL!, true);
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/');
  const dialog = await openDialog(page);
  await expect(dialog.getByTestId('mini-offer-used')).toHaveText('Offer already used');
  await expect(dialog.getByTestId('buy-bodyMini')).toHaveCount(0);
  await expectFits(page, dialog);
  await dialog.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(purchases).toEqual([]);
});
