import { expect, test, type Locator, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { unzipSync } from 'fflate';

const image = readFileSync('apps/tanstack-app/public/favicon-32x32.png');
const photo = (name: string) => ({ name, mimeType: 'image/png', buffer: image });
test.use({ channel: 'msedge', serviceWorkers: 'block', video: 'off' });

type MockOptions = {
  loseResponseAt?: number;
  failAt?: number;
  guest?: boolean;
  holdResponses?: ReadonlyMap<number, Promise<void>>;
  lookupUnavailable?: () => boolean;
  denyAt?: number;
  denialCode?: string;
};

async function mockEditor(page: Page, baseURL: string, startingBalance: number, options: MockOptions = {}) {
  const posts: FormData[] = [];
  const jobs = new Map<string, object>();
  const lookups: string[] = [];
  let balance = startingBalance;
  const ownerId = 'batch-fixture';
  const origin = new URL(baseURL).origin;
  await page.route('**/*', async route => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    if (url.origin !== origin) return route.abort();
    if (path.startsWith('/api/auth/')) {
      if (options.guest) return route.fulfill({ contentType: 'application/json', body: 'null' });
      return route.fulfill({ json: {
        session: { id: 'batch-session', userId: ownerId, expiresAt: '2099-01-01T00:00:00Z' },
        user: { id: ownerId, name: 'Batch fixture', email: 'batch@example.invalid', emailVerified: true },
      } });
    }
    if (path === '/api/body-edit/account') {
      return route.fulfill({ json: { ownerId, balance, welcomeCredits: 10, bonusGranted: false } });
    }
    if (path === '/api/body-edit/guest-session') {
      return route.fulfill({ json: { ownerId: 'guest:batch-fixture', remaining: 1 } });
    }
    if (path === '/api/body-edit' && request.method() === 'GET' && !url.search) {
      return route.fulfill({ json: { available: true, costCredits: 10, freeTrialEdits: 1, guestTrialEdits: 1 } });
    }
    if (path === '/api/body-edit' && request.method() === 'GET' && url.searchParams.has('requestId')) {
      const id = url.searchParams.get('requestId')!;
      lookups.push(id);
      if (options.lookupUnavailable?.()) return route.fulfill({ status: 503, json: { error: { code: 'NETWORK' } } });
      const job = jobs.get(id);
      return job ? route.fulfill({ json: job }) : route.fulfill({ status: 404, json: { error: { code: 'NOT_FOUND' } } });
    }
    if (path === '/api/body-edit' && request.method() === 'POST') {
      const form = await new Request(url, {
        method: 'POST', headers: request.headers(), body: request.postDataBuffer()!,
      }).formData();
      posts.push(form);
      const number = posts.length;
      const jobId = String(form.get('requestId'));
      if (number === options.denyAt) {
        return route.fulfill({ status: 429, json: { error: { code: options.denialCode ?? 'RATE_LIMITED' } } });
      }
      if (number === options.failAt) {
        return route.fulfill({ status: 502, json: { jobId, error: { code: 'PROVIDER_ERROR', refunded: true } } });
      }
      const imageUrl = '/api/body-edit/' + jobId + '/image';
      balance -= 10;
      const job = {
        jobId, status: 'succeeded',
        result: { imageUrl, downloadUrl: imageUrl + '?download=1', mode: form.get('mode'), intensity: Number(form.get('intensity')) },
        credits: { charged: 10, balance }, reused: false,
      };
      jobs.set(jobId, job);
      await options.holdResponses?.get(number);
      // Lose one response after the job completed; recovery must not submit it again.
      return number === options.loseResponseAt ? route.abort('failed') : route.fulfill({ json: job });
    }
    if (path.startsWith('/api/body-edit/') && path.endsWith('/image')) {
      return route.fulfill({ body: image, contentType: 'image/png' });
    }
    if (path === '/body-preview/worker.js') {
      return route.fulfill({ contentType: 'application/javascript', body: "self.onmessage=()=>self.postMessage({type:'error',code:'NO_PERSON'});" });
    }
    if (path.startsWith('/api/') || !['GET', 'HEAD'].includes(request.method())) return route.abort();
    return route.continue();
  });
  await Promise.all([
    page.waitForResponse(response => new URL(response.url()).pathname === (options.guest ? '/api/body-edit/guest-session' : '/api/body-edit/account')),
    page.goto('/', { waitUntil: 'domcontentloaded' }),
  ]);
  return { posts, lookups };
}

async function expectThumbnails(area: Locator, names: string[]) {
  await expect(area.locator('[data-batch-thumbnail]')).toHaveCount(names.length);
  for (const name of names) {
    const thumbnail = area.getByRole('img', { name, exact: true });
    await expect(thumbnail).toBeVisible();
    await expect.poll(() => thumbnail.evaluate(node => (node as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  }
}

const uploadEntry = (page: Page) => page.getByRole('button', { name: 'Choose photos', exact: true });

async function pickPhotos(page: Page, names: string[], trigger = uploadEntry(page)) {
  const [picker] = await Promise.all([page.waitForEvent('filechooser'), trigger.click()]);
  expect(picker.isMultiple()).toBe(true);
  expect(await picker.element().getAttribute('webkitdirectory')).toBeNull();
  expect(await picker.element().getAttribute('accept')).toContain('image/');
  await picker.setFiles(names.map(photo));
  await expect(page.getByRole('dialog', { name: 'Select photos' })).toHaveCount(0);
}

const primary = (page: Page) => page.locator('[data-editor-primary-action]');
const results = (page: Page) => page.locator('[data-batch-results]');
const rows = (page: Page) => results(page).locator('[data-batch-row]');
const namesOf = (posts: FormData[]) => posts.map(form => (form.get('image') as File).name);
function holdRequest() {
  let release!: () => void;
  const until = new Promise<void>(resolve => { release = resolve; });
  return { until, release };
}

test('a slow first batch preview finishes from one image request without re-editing', async ({ page, baseURL }) => {
  const second = holdRequest(), third = holdRequest();
  const { posts } = await mockEditor(page, baseURL!, 60, { holdResponses: new Map([[2, second.until], [3, third.until]]) });
  await pickPhotos(page, ['first.png', 'second.png', 'third.png']);
  let imageGets = 0;
  page.on('request', request => {
    if (request.method() === 'GET' && new URL(request.url()).pathname.endsWith('/image')) imageGets++;
  });
  await page.clock.install();
  await page.evaluate(() => {
    const fetchImage = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const response = await fetchImage(input, init);
      if (!new URL(response.url).pathname.endsWith('/image')) return response;
      // Deliver the intercepted PNG in four chunks. Playwright's route.fulfill buffers the whole body.
      const bytes = new Uint8Array(await response.arrayBuffer());
      const size = Math.ceil(bytes.length / 4);
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          const timers = [0, 1, 2, 3].map(i => window.setTimeout(() => {
            controller.enqueue(bytes.subarray(i * size, (i + 1) * size));
            if (i === 3) controller.close();
          }, i * 12_000));
          const signal = init?.signal ?? (input instanceof Request ? input.signal : undefined);
          signal?.addEventListener('abort', () => {
            timers.forEach(clearTimeout);
            controller.error(signal.reason);
          }, { once: true });
          document.documentElement.dataset.slowPreview = 'started';
        },
      });
      return new Response(stream, { headers: response.headers });
    };
  });
  await primary(page).click();
  try {
    await expect(page.locator('html')).toHaveAttribute('data-slow-preview', 'started');
    for (let chunk = 1; chunk <= 3; chunk++) await page.clock.fastForward(12_000);
    const preview = rows(page).first().locator('img[data-result-source]');
    await expect(preview).toBeVisible();
    await expect.poll(() => preview.evaluate(img => (img as HTMLImageElement).naturalWidth)).toBe(32);
    expect(imageGets).toBe(1);
    expect(namesOf(posts)).toEqual(['first.png', 'second.png', 'third.png']);
  } finally { second.release(); third.release(); }
  await expect(rows(page).last()).toHaveAttribute('data-batch-status', 'succeeded');
  expect(namesOf(posts)).toEqual(['first.png', 'second.png', 'third.png']);
});

test.describe('server-rendered upload', () => {
  test.use({ javaScriptEnabled: false });
  test('opens one native picker for single and multiple photos before client JavaScript loads', async ({ page, baseURL }) => {
    const origin = new URL(baseURL!).origin;
    await page.route('**/*', route => {
      const request = route.request();
      return new URL(request.url()).origin === origin && request.method() === 'GET' ? route.continue() : route.abort();
    });
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    const entry = uploadEntry(page);
    await expect(page.locator('[data-body-editor] input[type=file]')).toHaveCount(1);
    await expect(page.getByRole('button', { name: 'Batch edit', exact: true })).toHaveCount(0);
    await expect(page.locator('[data-editor-settings] [data-editor-primary-action]')).toHaveCount(0);
    const [picker] = await Promise.all([page.waitForEvent('filechooser'), entry.click()]);
    expect(await picker.element().getAttribute('webkitdirectory')).toBeNull();
    expect(picker.isMultiple()).toBe(true);
  });
});

for (const screen of [
  { device: 'desktop', touch: false, mobile: false, width: 1366, height: 768 },
  { device: 'Windows touchscreen', touch: true, mobile: false, width: 1366, height: 768 },
  { device: 'Mac', touch: false, mobile: false, width: 1366, height: 768 },
  { device: 'phone', touch: true, mobile: true, width: 390, height: 844 },
]) {
  test.describe(screen.device, () => {
    test.use({
      viewport: { width: screen.width, height: screen.height }, hasTouch: screen.touch,
      ...(screen.device === 'Mac' && { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36 Edg/130.0.0.0' }),
      ...(screen.mobile && { isMobile: true, userAgent: 'Mozilla/5.0 (Linux; Android 14; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36 EdgA/130.0.0.0' }),
    });
    test('opens the multi-photo picker from the first screen', async ({ page, baseURL }) => {
      if (screen.device === 'Mac') {
        await page.addInitScript(() => {
          Object.defineProperty(navigator, 'platform', { get: () => 'MacIntel' });
          Object.defineProperty(navigator, 'maxTouchPoints', { get: () => 0 });
        });
      }
      const { posts } = await mockEditor(page, baseURL!, 0, { guest: true });
      const entry = uploadEntry(page);
      await expect(entry).toBeInViewport({ ratio: 1 });
      const intro = page.locator('[data-batch-intro]');
      await expect(intro.getByText(/One-click ZIP download/i)).toBeInViewport({ ratio: 1 });
      expect(await page.evaluate(() => window.scrollY)).toBe(0);
      const names = ['one.png', 'two.png', 'three.png'];
      const hint = intro.getByText(/Ctrl|⌘/);
      if (screen.mobile) {
        await expect(hint).not.toBeVisible();
        await expect(intro.getByText(/Select multiple photos to start a batch/)).toBeInViewport({ ratio: 1 });
      } else {
        await expect(hint).toHaveText(`Hold ${screen.device === 'Mac' ? '⌘' : 'Ctrl'} to select multiple photos for batch editing.`);
      }
      await pickPhotos(page, names, entry);
      const queue = page.locator('[data-prepared-queue]');
      await expectThumbnails(queue, names);
      await expect(primary(page)).toHaveText(/Sign in to batch edit/i);
      await expect(page.locator('[data-batch-balance]')).toHaveCount(0);
      if (screen.device === 'desktop') {
        await page.evaluate(() => {
          window.open = url => { document.documentElement.dataset.signInTarget = String(url); return null; };
        });
        await primary(page).click();
        await expect(page.locator('html')).toHaveAttribute('data-sign-in-target', '/signin');
        await expectThumbnails(queue, names);
      }
      await queue.getByRole('button', { name: 'Clear queue' }).click();
      await expect(queue).toHaveCount(0);
      expect(posts).toHaveLength(0);
    });
  });
}

test('dropping one photo opens the editor and dropping multiple photos prepares a batch', async ({ page, baseURL }) => {
  const { posts } = await mockEditor(page, baseURL!, 40);
  const editor = page.locator('[data-body-editor]');
  const queue = editor.locator('[data-prepared-queue]');
  async function dropPhotos(names: string[]) {
    const transfer = await page.evaluateHandle(({ names, bytes }) => {
      const data = new DataTransfer();
      for (const name of names) data.items.add(new File([new Uint8Array(bytes)], name, { type: 'image/png' }));
      return data;
    }, { names, bytes: [...image] });
    try {
      await uploadEntry(page).dispatchEvent('drop', { dataTransfer: transfer });
    } finally {
      await transfer.dispose();
    }
  }
  await dropPhotos(['solo.png']);
  await expect(editor.getByRole('img', { name: 'Preview of the photo you selected' })).toBeVisible();
  await expect(editor.locator('[data-editor-primary-action]')).toHaveText('Edit Photo');
  await expect(queue).toHaveCount(0);
  await editor.getByRole('button', { name: 'Clear photo' }).click();
  const names = ['first.png', 'second.png'];
  await dropPhotos(names);
  await expectThumbnails(queue, names);
  await expect(editor.locator('[data-editor-primary-action]')).toHaveText('Edit 2 photos · 20 credits');
  expect(posts).toHaveLength(0);
});

test('queues selected photos immediately and keeps the queue when adding photos is cancelled', async ({ page, baseURL }) => {
  const { posts } = await mockEditor(page, baseURL!, 60);
  let chooserCount = 0;
  page.on('filechooser', () => { chooserCount++; });
  await pickPhotos(page, ['one.png', 'three.png']);
  const queue = page.locator('[data-prepared-queue]');
  await expectThumbnails(queue, ['one.png', 'three.png']);
  const add = queue.getByRole('button', { name: 'Add photos' });
  await pickPhotos(page, [], add);
  await expectThumbnails(queue, ['one.png', 'three.png']);
  await pickPhotos(page, ['extra-a.png', 'extra-b.png'], add);
  await expectThumbnails(queue, ['one.png', 'three.png', 'extra-a.png', 'extra-b.png']);
  await expect(queue.locator('[data-batch-thumbnail]').first()).toContainText('one.png');
  expect(chooserCount).toBe(3);
  await expect(primary(page)).toHaveText('Edit 4 photos · 40 credits');
  expect(posts).toHaveLength(0);
});

test('selected photos wait for an explicit edit while the free local outline loads', async ({ page, baseURL }) => {
  const { posts } = await mockEditor(page, baseURL!, 60);
  await page.route('**/body-preview/worker.js', route => route.fulfill({
    contentType: 'application/javascript', body: 'self.onmessage = () => {};',
  }));
  const pickerOpened = page.waitForEvent('filechooser');
  await uploadEntry(page).focus();
  await page.keyboard.down('Space');
  const picker = await pickerOpened;
  await picker.setFiles(['one.png', 'two.png', 'three.png'].map(photo));
  await page.keyboard.up('Space');
  const draft = page.locator('[data-prepared-queue]');
  await expect(draft.getByRole('heading')).toHaveText('3 photos ready to edit');
  const outline = page.locator('[data-contour-status]');
  await expect(outline.getByRole('status')).toHaveText('Local outline preview · Free');
  await expect(outline.locator('.animate-spin')).toHaveCount(0);
  const balance = page.locator('[data-batch-balance]');
  await expect(balance).toContainText('Your balance is 60 credits.');
  await draft.getByRole('button', { name: 'Reorder three.png', exact: true }).press('ArrowLeft');
  await page.getByRole('slider', { name: 'Intensity', exact: true }).press('ArrowRight');
  await page.clock.install();
  await page.clock.fastForward(60_000);
  await expect(primary(page)).toBeEnabled();
  await expect(primary(page)).toHaveText('Edit 3 photos · 30 credits');
  await expect(results(page)).toHaveCount(0);
  await expect(balance).toContainText('Your balance is 60 credits.');
  expect(posts).toHaveLength(0);
});

test('restoring an unfinished batch checks the old edit without starting another photo', async ({ page, baseURL }) => {
  const { posts } = await mockEditor(page, baseURL!, 60);
  const { id, queuedId } = await page.evaluate(() => {
    const id = crypto.randomUUID(), queuedId = crypto.randomUUID();
    sessionStorage.setItem('body-edit-batch:batch-fixture', JSON.stringify([
      { requestId: id, name: 'previous.png', status: 'processing', submittedAt: Date.now() },
      { requestId: queuedId, name: 'unsent.png', status: 'queued' },
    ]));
    return { id, queuedId };
  });
  const checking = holdRequest();
  const lookups: string[] = [];
  await page.route('**/api/body-edit?requestId=*', async route => {
    expect(route.request().method()).toBe('GET');
    lookups.push(new URL(route.request().url()).searchParams.get('requestId')!);
    await checking.until;
    const imageUrl = '/api/body-edit/' + id + '/image';
    await route.fulfill({ json: { jobId: id, status: 'succeeded',
      result: { imageUrl, downloadUrl: imageUrl + '?download=1', mode: 'slim', intensity: 70 },
      credits: { charged: 10, balance: 60 }, reused: true } });
  });
  try {
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect.poll(() => lookups).toEqual([id]);
    await expect(results(page).locator('[data-batch-progress]')).toHaveText('Checking previous edit…');
    await expect(rows(page).first()).toContainText('Checking…');
    await expect(rows(page).last()).toHaveAttribute('data-batch-status', 'skipped');
  } finally { checking.release(); }
  await expect(rows(page).first()).toHaveAttribute('data-batch-status', 'succeeded');
  expect(lookups).not.toContain(queuedId);
  expect(posts).toHaveLength(0);
});

test('shows the total and updates the credit estimate when photos are removed or reordered', async ({ page, baseURL }) => {
  const { posts } = await mockEditor(page, baseURL!, 200);
  const queue = page.locator('[data-prepared-queue]');
  const balance = page.locator('[data-batch-balance]');
  await pickPhotos(page, ['a.png', 'b.png', 'c.png', 'd.png']);
  await expect(primary(page)).toHaveText('Edit 4 photos · 40 credits');
  await expect(balance).toContainText(/200\b.*160\b/s);
  await queue.getByRole('button', { name: 'Remove a.png', exact: true }).click();
  await expectThumbnails(queue, ['b.png', 'c.png', 'd.png']);
  const order = () => queue.locator('[data-batch-thumbnail]').evaluateAll(items => items.map(item => item.getAttribute('data-batch-thumbnail')));
  const handle = (name: string) => queue.getByRole('button', { name: 'Reorder ' + name, exact: true });
  await handle('d.png').dragTo(queue.locator('[data-batch-thumbnail="b.png"]'));
  await expect.poll(order).toEqual(['d.png', 'b.png', 'c.png']);
  await handle('c.png').press('ArrowLeft');
  await expect.poll(order).toEqual(['d.png', 'c.png', 'b.png']);
  await expect(primary(page)).toHaveText('Edit 3 photos · 30 credits');
  await expect(balance).toContainText(/200\b.*170\b/s);
  expect(posts).toHaveLength(0);
  await primary(page).click();
  await expect.poll(() => namesOf(posts)).toEqual(['d.png', 'c.png', 'b.png']);
  await expect(rows(page).last()).toHaveAttribute('data-batch-status', 'succeeded');
});

test('opens the credit packs once when the balance covers only part of the batch', async ({ page, baseURL }) => {
  const { posts } = await mockEditor(page, baseURL!, 20);
  await pickPhotos(page, ['first.png', 'next.png', 'last.png']);
  const editor = page.locator('[data-body-editor]');
  const balance = editor.locator('[data-batch-balance]');
  await expect(balance).toContainText('Your balance is 20 credits.');
  await expect(balance).toContainText('You need 10 more credits for these photos.');
  const buy = editor.getByRole('button', { name: 'Buy credits', exact: true });
  await expect(buy).toHaveCount(1);
  await buy.click();
  const packs = page.getByRole('dialog', { name: 'Get credits to keep editing' });
  await expect(packs.locator('[data-credit-pack]').first()).toBeVisible();
  await packs.getByRole('button', { name: 'Back to editor' }).click();
  const queue = page.locator('[data-prepared-queue]');
  await expectThumbnails(queue, ['first.png', 'next.png', 'last.png']);
  await queue.getByRole('button', { name: 'Remove last.png', exact: true }).click();
  await expect(balance).toContainText('Estimated balance after batch: 0 credits');
  await expect(primary(page)).toHaveText('Edit 2 photos · 20 credits');
  expect(posts).toHaveLength(0);
});

test('one start runs three photos concurrently and shows each finished result in its original position', async ({ page, baseURL }) => {
  const held = Array.from({ length: 5 }, holdRequest);
  const { posts, lookups } = await mockEditor(page, baseURL!, 60, {
    holdResponses: new Map(held.map((hold, index) => [index + 1, hold.until])), loseResponseAt: 2,
  });
  const names = ['first.png', 'second.png', 'third.png', 'fourth.png', 'fifth.png'];
  await pickPhotos(page, names);
  const editor = page.locator('[data-body-editor]');
  await editor.getByRole('button', { name: 'Extra instructions (optional)' }).click();
  await editor.getByLabel('Extra body-edit instructions').fill('Keep my shoulders unchanged.');
  await editor.getByRole('slider', { name: 'Intensity', exact: true }).press('End');
  await expect(primary(page)).toHaveText('Edit 5 photos · 50 credits');
  expect(posts).toHaveLength(0);
  // Repeated activation must reserve each photo once.
  await primary(page).evaluate(button => { (button as HTMLElement).click(); (button as HTMLElement).click(); });
  const statuses = () => rows(page).evaluateAll(elements => elements.map(element => element.getAttribute('data-batch-status')));
  const progress = results(page).locator('[data-batch-progress]');
  try {
    await expect.poll(() => namesOf(posts)).toEqual(names.slice(0, 3));
    await expect.poll(statuses).toEqual(['processing', 'processing', 'processing', 'queued', 'queued']);
    await expect(progress).toHaveText('0 of 5 finished · 3 editing');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    held[1].release();
    await expect(rows(page).nth(1).locator('img[data-result-source]')).toBeVisible();
    await expect.poll(() => namesOf(posts)).toEqual(names.slice(0, 4));
    await expect.poll(statuses).toEqual(['processing', 'succeeded', 'processing', 'processing', 'queued']);
    await expect(progress).toHaveText('1 of 5 finished · 3 editing');
    held[2].release();
    await expect.poll(() => namesOf(posts)).toEqual(names);
    await expect.poll(statuses).toEqual(['processing', 'succeeded', 'succeeded', 'processing', 'processing']);
    await expect(progress).toHaveText('2 of 5 finished · 3 editing');
  } finally { held.forEach(hold => hold.release()); }
  await expect.poll(statuses).toEqual(names.map(() => 'succeeded'));
  expect(namesOf(posts)).toEqual(names);
  expect(lookups).toEqual([posts[1].get('requestId')]);
  expect(new Set(posts.map(form => form.get('requestId'))).size).toBe(names.length);
  for (const [i, form] of posts.entries()) {
    expect(form.get('intensity')).toBe('100');
    expect(form.get('mode')).toBe(posts[0].get('mode'));
    expect(form.get('instructions')).toBe('Keep my shoulders unchanged.');
    await expect(rows(page).nth(i)).toHaveAttribute('data-batch-row', names[i]);
    await expect(rows(page).nth(i).locator('img[data-result-source]')).toHaveAttribute('data-result-source', '/api/body-edit/' + form.get('requestId') + '/image');
  }
  await expect(results(page).getByRole('button', { name: /Download all/i })).toHaveCount(1);
  await results(page).getByRole('button', { name: 'Preview second.png', exact: true }).click();
  await expect(page.getByRole('dialog').getByAltText('Edited photo: second.png')).toBeVisible();
  await page.keyboard.press('Escape');
  expect(posts).toHaveLength(5);
});

test('compares batch photos directly in independent result cards and still opens an enlarged view', async ({ page, baseURL }, testInfo) => {
  const { posts } = await mockEditor(page, baseURL!, 40);
  const imageGets: string[] = [];
  page.on('request', request => {
    const url = new URL(request.url());
    if (request.method() === 'GET' && /^\/api\/body-edit\/[^/]+\/image$/.test(url.pathname)) imageGets.push(url.pathname);
  });
  const names = ['first.png', 'second.png', 'third.png'];
  await pickPhotos(page, names);
  await primary(page).click();
  const compare = (index: number) => rows(page).nth(index).getByRole('slider', { name: 'Compare your original and edited photo', exact: true });
  for (const [index, name] of names.entries()) {
    const card = rows(page).nth(index);
    await expect(card).toHaveAttribute('data-batch-status', 'succeeded');
    await expect(card.getByAltText('Original photo: ' + name, { exact: true })).toBeVisible();
    await expect(card.getByAltText('Edited photo: ' + name, { exact: true })).toBeVisible();
    await expect(card.getByText('Original', { exact: true })).toBeVisible();
    await expect(card.getByText('Edited', { exact: true })).toBeVisible();
    await expect(compare(index)).toHaveValue('50');
  }
  expect([...imageGets].sort()).toEqual(posts.map(form => '/api/body-edit/' + form.get('requestId') + '/image').sort());
  const loadedImageGets = [...imageGets];
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await compare(0).scrollIntoViewIfNeeded();
  const box = (await compare(0).boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.75, box.y + box.height * 0.5, { steps: 6 });
  await page.mouse.up();
  await expect.poll(async () => Number(await compare(0).inputValue())).toBeGreaterThan(65);
  const draggedPosition = await compare(0).inputValue();
  await expect(compare(0)).toHaveAttribute('aria-valuetext', draggedPosition + '% Original');
  await expect(compare(1)).toHaveValue('50');
  await expect(compare(2)).toHaveValue('50');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await compare(1).press('ArrowRight');
  await expect(compare(1)).toHaveValue('51');
  await compare(1).press('Home');
  await expect(compare(1)).toHaveValue('0');
  await expect(rows(page).nth(1).getByText('Original', { exact: true })).toBeHidden();
  await expect(compare(0)).toHaveValue(draggedPosition);
  await expect(compare(2)).toHaveValue('50');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await rows(page).first().getByRole('button', { name: 'Preview first.png', exact: true }).click();
  const enlarged = page.getByRole('dialog');
  await expect(enlarged.getByAltText('Original photo: first.png', { exact: true })).toBeVisible();
  await expect(enlarged.getByAltText('Edited photo: first.png', { exact: true })).toBeVisible();
  await expect(enlarged.getByRole('slider', { name: 'Compare your original and edited photo', exact: true })).toHaveValue('50');
  await expect(enlarged.getByRole('link', { name: 'Download photo', exact: true })).toHaveAttribute('href', '/api/body-edit/' + posts[0].get('requestId') + '/image?download=1');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(compare(0)).toHaveValue(draggedPosition);
  await expect(compare(1)).toHaveValue('0');
  expect(imageGets).toEqual(loadedImageGets);
  expect(namesOf(posts)).toEqual(names);
  await results(page).screenshot({ path: testInfo.outputPath('inline-comparison.png') });
});

test('an uncertain edit pauses new submissions until its result is checked while other active photos settle', async ({ page, baseURL }) => {
  const held = Array.from({ length: 3 }, holdRequest);
  let unavailable = true;
  const { posts, lookups } = await mockEditor(page, baseURL!, 60, {
    holdResponses: new Map(held.map((hold, index) => [index + 1, hold.until])),
    loseResponseAt: 2, lookupUnavailable: () => unavailable,
  });
  const names = ['one.png', 'uncertain.png', 'three.png', 'four.png', 'five.png', 'six.png'];
  await pickPhotos(page, names);
  await primary(page).click();
  try {
    await expect.poll(() => posts.length).toBe(3);
    held[1].release();
    await expect(rows(page).nth(1)).toHaveAttribute('data-batch-status', 'uncertain');
    held[0].release();
    held[2].release();
    await expect(rows(page).first()).toHaveAttribute('data-batch-status', 'succeeded');
    await expect(rows(page).nth(2)).toHaveAttribute('data-batch-status', 'succeeded');
    await expect(results(page).getByRole('button', { name: 'Check status', exact: true })).toBeVisible();
    expect(posts).toHaveLength(3);
    expect(lookups).toEqual([posts[1].get('requestId')]);
    unavailable = false;
    await results(page).getByRole('button', { name: 'Check status', exact: true }).click();
    await expect(rows(page).last()).toHaveAttribute('data-batch-status', 'succeeded');
    expect(namesOf(posts)).toEqual(names);
    expect(lookups).toEqual([posts[1].get('requestId'), posts[1].get('requestId')]);
  } finally { held.forEach(hold => hold.release()); }
});

test('an account-level rejection stops waiting photos while active edits finish', async ({ page, baseURL }) => {
  const first = holdRequest(), second = holdRequest();
  const { posts } = await mockEditor(page, baseURL!, 60, {
    holdResponses: new Map([[1, first.until], [2, second.until]]), denyAt: 3,
  });
  await pickPhotos(page, ['one.png', 'two.png', 'blocked.png', 'unsent-1.png', 'unsent-2.png']);
  await primary(page).click();
  try {
    await expect(rows(page).nth(2)).toHaveAttribute('data-batch-status', 'failed');
    await expect(rows(page).nth(3)).toHaveAttribute('data-batch-status', 'skipped');
    await expect(rows(page).nth(4)).toHaveAttribute('data-batch-status', 'skipped');
    expect(posts).toHaveLength(3);
  } finally { first.release(); second.release(); }
  await expect(rows(page).first()).toHaveAttribute('data-batch-status', 'succeeded');
  await expect(rows(page).nth(1)).toHaveAttribute('data-batch-status', 'succeeded');
  expect(posts).toHaveLength(3);
});

async function expectArchive(page: Page, button: Locator, expected: Array<[string, Buffer]>) {
  const [archive] = await Promise.all([page.waitForEvent('download'), button.click()]);
  expect(archive.suggestedFilename()).toBe('ai-body-editor-photos.zip');
  const entries = unzipSync(await readFile((await archive.path())!));
  expect(Object.keys(entries)).toEqual(expected.map(([filename]) => filename));
  for (const [name, content] of expected) expect(Buffer.from(entries[name]).equals(content), name).toBe(true);
}

test('reuses ready previews for ZIP and retries a missing photo without re-editing', async ({ page, baseURL }) => {
  const diagnoseNetwork = process.env.ZIP_NETWORK_DIAGNOSTIC === '1';
  const startedAt = Date.now();
  let phase = 'initial';
  const zipScriptRequests: string[] = [];
  page.on('request', request => {
    if (phase.endsWith('-zip') && request.resourceType() === 'script' && new URL(request.url()).pathname.startsWith('/assets/')) {
      zipScriptRequests.push(new URL(request.url()).pathname);
    }
  });
  const logNetwork = (event: string, path?: string, status?: number) => {
    if (diagnoseNetwork) console.log('[zip-timing]', JSON.stringify({ ms: Date.now() - startedAt, phase, event, path, status }));
  };
  if (diagnoseNetwork) {
    test.setTimeout(90_000);
    const tracked = (url: string) => /\/assets\/(download-batch-zip|browser-)/.test(url) || /\/api\/body-edit\/[^/]+\/image\?download=1/.test(url);
    page.on('request', request => { if (tracked(request.url())) logNetwork('request', new URL(request.url()).pathname + new URL(request.url()).search); });
    page.on('response', response => { if (tracked(response.url())) logNetwork('response', new URL(response.url()).pathname + new URL(response.url()).search, response.status()); });
    page.on('requestfinished', request => { if (tracked(request.url())) logNetwork('finished', new URL(request.url()).pathname + new URL(request.url()).search); });
    page.on('requestfailed', request => { if (tracked(request.url())) logNetwork('failed', new URL(request.url()).pathname + new URL(request.url()).search); });
  }
  const lastRequest = holdRequest();
  const { posts } = await mockEditor(page, baseURL!, 100, { failAt: 3, holdResponses: new Map([[4, lastRequest.until]]) });
  const first = readFileSync('apps/tanstack-app/public/favicon-16x16.png');
  const second = readFileSync('apps/tanstack-app/public/ai-body-editor-og.jpg');
  const last = readFileSync('apps/tanstack-app/public/apple-touch-icon.png');
  let failDownload = false;
  let failPreview = false;
  let downloadCount = 0;
  const transfers: number[] = [];
  page.on('download', () => { downloadCount++; });
  await page.route('**/api/body-edit/*/image**', async route => {
    const url = new URL(route.request().url());
    const id = url.pathname.split('/')[3];
    const index = posts.findIndex(form => form.get('requestId') === id);
    const downloading = url.searchParams.has('download');
    if (downloading) transfers.push(index);
    if (index === 3 && (downloading ? failDownload : failPreview)) {
      if (downloading) failDownload = false;
      return route.fulfill({ status: 503, body: 'Temporarily unavailable' });
    }
    const content = [first, second, undefined, last][index];
    if (!content) return route.fulfill({ status: 404 });
    return route.fulfill({ contentType: index === 1 ? 'image/jpeg' : 'image/png', body: content });
  });
  const photos = ['首张.png', 'beach.png', 'failed.png', 'last.png'];
  const firstTwo: Array<[string, Buffer]> = [['01-首张.png', first], ['02-beach.jpg', second]];
  await pickPhotos(page, photos);
  await primary(page).click();
  try {
    await expect(rows(page).nth(2)).toHaveAttribute('data-batch-status', 'failed');
    await expect(rows(page).last()).toHaveAttribute('data-batch-status', 'processing');
    await expect(rows(page).first().getByRole('slider')).toBeVisible();
    await expect(rows(page).nth(1).getByRole('slider')).toBeVisible();
    phase = 'cached-zip';
    logNetwork('click');
    await expectArchive(page, results(page).getByRole('button', { name: /Download ready photos/i }), firstTwo);
    logNetwork('archive-saved');
    expect(transfers).toEqual([]);
    expect(zipScriptRequests).toEqual([]);
  } finally { failPreview = true; lastRequest.release(); }
  await expect(rows(page).last()).toHaveAttribute('data-batch-status', 'succeeded');
  // Keep the completed batch on this page; the last image has no preview blob to reuse.
  await expect(rows(page).first().getByRole('button', { name: 'Preview 首张.png', exact: true })).toBeVisible();
  const zip = results(page).getByRole('button', { name: /Download (all|ready photos)/i });
  failDownload = true;
  phase = 'missing-zip';
  logNetwork('click');
  await zip.click();
  await expect(results(page).getByText('Couldn’t download every photo. Try again.', { exact: true })).toBeVisible({ timeout: diagnoseNetwork ? 20_000 : 5_000 });
  logNetwork('error-visible');
  expect(downloadCount).toBe(1);
  expect(transfers).toEqual([3]);
  expect(zipScriptRequests).toEqual([]);
  phase = 'retry-zip';
  logNetwork('click');
  await expectArchive(page, zip, [...firstTwo, ['03-last.png', last]]);
  logNetwork('archive-saved');
  expect(downloadCount).toBe(2);
  expect(transfers).toEqual([3, 3]);
  expect(zipScriptRequests).toEqual([]);
  expect(namesOf(posts)).toEqual(photos);
});

test('downloads at most three missing ZIP photos concurrently and archives them in selection order', async ({ page, baseURL }) => {
  const { posts } = await mockEditor(page, baseURL!, 60);
  const held = Array.from({ length: 5 }, holdRequest);
  const transfers: number[] = [];
  let active = 0, peak = 0;
  const names = ['one.png', 'two.png', 'three.png', 'four.png', 'five.png'];
  const buffers = [image, readFileSync('apps/tanstack-app/public/favicon-16x16.png'),
    readFileSync('apps/tanstack-app/public/apple-touch-icon.png'), readFileSync('apps/tanstack-app/public/ai-body-editor-og.jpg'),
    readFileSync('apps/tanstack-app/public/examples/results-2026-10-16/muscle.webp')];
  const types = ['image/png', 'image/png', 'image/png', 'image/jpeg', 'image/webp'];
  await page.route('**/api/body-edit/*/image**', async route => {
    const url = new URL(route.request().url());
    if (!url.searchParams.has('download')) return route.fulfill({ status: 503 });
    const index = posts.findIndex(form => form.get('requestId') === url.pathname.split('/')[3]);
    transfers.push(index);
    active++;
    peak = Math.max(peak, active);
    try {
      await held[index].until;
      return await route.fulfill({ contentType: types[index], body: buffers[index] });
    } finally { active--; }
  });
  await pickPhotos(page, names);
  await primary(page).click();
  await expect.poll(() => rows(page).evaluateAll(cards => cards.map(card => card.getAttribute('data-batch-status')))).toEqual(names.map(() => 'succeeded'));
  const completed = page.waitForEvent('download');
  await results(page).getByRole('button', { name: /Download all/i }).click();
  try {
    await expect.poll(() => transfers).toEqual([0, 1, 2]);
    await expect(results(page).getByRole('button', { name: 'Downloading photos · 0/5', exact: true })).toBeDisabled();
    held[2].release();
    await expect.poll(() => transfers).toEqual([0, 1, 2, 3]);
    await expect(results(page).getByRole('button', { name: 'Downloading photos · 1/5', exact: true })).toBeDisabled();
    held[1].release();
    await expect.poll(() => transfers).toEqual([0, 1, 2, 3, 4]);
    await expect(results(page).getByRole('button', { name: 'Downloading photos · 2/5', exact: true })).toBeDisabled();
  } finally { held.forEach(hold => hold.release()); }
  const archive = await completed;
  const entries = unzipSync(await readFile((await archive.path())!));
  expect(Object.keys(entries)).toEqual(['01-one.png', '02-two.png', '03-three.png', '04-four.jpg', '05-five.webp']);
  for (const [index, content] of Object.values(entries).entries()) expect(Buffer.from(content).equals(buffers[index])).toBe(true);
  expect(peak).toBe(3);
  expect(namesOf(posts)).toEqual(names);
});

test('a stalled ZIP download times out and can retry without generating again', async ({ page, baseURL }) => {
  const { posts } = await mockEditor(page, baseURL!, 30);
  let downloads = 0;
  page.on('download', () => downloads++);
  await page.route('**/api/body-edit/*/image**', route => new URL(route.request().url()).searchParams.has('download')
    ? route.fulfill({ contentType: 'image/png', body: image }) : route.fulfill({ status: 503 }));
  await pickPhotos(page, ['one.png', 'two.png']);
  await primary(page).click();
  await expect(rows(page).last()).toHaveAttribute('data-batch-status', 'succeeded');
  await page.clock.install();
  await page.evaluate(() => {
    const realFetch = window.fetch.bind(window);
    let stalled = false;
    window.fetch = async (input, init) => {
      const response = await realFetch(input, init);
      const url = new URL(response.url);
      if (!url.searchParams.has('download') || stalled) return response;
      stalled = true;
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          const signal = init?.signal ?? (input instanceof Request ? input.signal : undefined);
          signal?.addEventListener('abort', () => {
            document.documentElement.dataset.stalledZip = 'aborted';
            controller.error(signal.reason);
          }, { once: true });
          document.documentElement.dataset.stalledZip = 'started';
        },
      });
      return new Response(stream, { headers: response.headers });
    };
  });
  const zip = results(page).getByRole('button', { name: /Download all/i });
  await zip.click();
  await expect(page.locator('html')).toHaveAttribute('data-stalled-zip', 'started');
  await page.clock.fastForward(30_001);
  await expect(page.locator('html')).toHaveAttribute('data-stalled-zip', 'aborted');
  await expect(results(page).getByText('Couldn’t download every photo. Try again.', { exact: true })).toBeVisible();
  await expect(zip).toBeEnabled();
  expect(downloads).toBe(0);
  await expectArchive(page, zip, [['01-one.png', image], ['02-two.png', image]]);
  expect(downloads).toBe(1);
  expect(namesOf(posts)).toEqual(['one.png', 'two.png']);
});

test('removes an unstarted photo while an earlier result is processing', async ({ page, baseURL }) => {
  const held = Array.from({ length: 3 }, holdRequest);
  const { posts } = await mockEditor(page, baseURL!, 60, {
    holdResponses: new Map(held.map((hold, index) => [index + 1, hold.until])),
  });
  await pickPhotos(page, ['first.png', 'second.png', 'third.png', 'cancel.png']);
  await primary(page).click();
  try {
    await expect(rows(page).nth(1)).toHaveAttribute('data-batch-status', 'processing');
    await rows(page).last().getByRole('button', { name: 'Remove cancel.png' }).click();
    await expect(rows(page)).toHaveCount(3);
    expect(namesOf(posts)).toEqual(['first.png', 'second.png', 'third.png']);
  } finally { held.forEach(hold => hold.release()); }
  await expect(rows(page).last()).toHaveAttribute('data-batch-status', 'succeeded');
  expect(namesOf(posts)).toEqual(['first.png', 'second.png', 'third.png']);
});

test('quotes only new photos when reusing the settings of a completed single edit', async ({ page, baseURL }) => {
  const { posts } = await mockEditor(page, baseURL!, 40);
  await pickPhotos(page, ['original.png']);
  const editor = page.locator('[data-body-editor]');
  await editor.getByRole('button', { name: 'Extra instructions (optional)' }).click();
  const notes = editor.getByLabel('Extra body-edit instructions');
  await notes.fill('Keep my shoulders unchanged.');
  await primary(page).click();
  const apply = editor.getByRole('button', { name: /Apply .*settings to (other|more) photos/i });
  await expect(apply).toBeVisible();
  const original = posts[0];
  await notes.fill('A different instruction.');
  await editor.getByRole('slider', { name: 'Intensity', exact: true }).press('End');
  await pickPhotos(page, ['second.png', 'third.png', 'fourth.png'], apply);
  const queue = page.locator('[data-prepared-queue]');
  const fourth = queue.getByRole('button', { name: 'Reorder fourth.png', exact: true });
  await fourth.press('ArrowLeft'); // Reorder only the later photos first, then change the first pending photo.
  await fourth.press('ArrowLeft');
  const files = ['original.png', 'fourth.png', 'second.png', 'third.png'];
  await expect.poll(() => queue.locator('[data-batch-thumbnail]').evaluateAll(items =>
    items.map(item => item.getAttribute('data-batch-thumbnail')))).toEqual(files.slice(1));
  await expect(primary(page)).toHaveText('Edit 3 photos · 30 credits');
  expect(posts).toHaveLength(1);
  await primary(page).click();
  await expect(rows(page).last()).toHaveAttribute('data-batch-status', 'succeeded');
  await expect(rows(page)).toHaveCount(4);
  expect(namesOf(posts)).toEqual(files);
  for (const [i, form] of posts.entries()) {
    for (const key of ['mode', 'intensity', 'instructions']) expect(form.get(key)).toBe(original.get(key));
    await expect(rows(page).nth(i)).toHaveAttribute('data-batch-row', files[i]);
  }
});

for (const selection of [['next.png'], ['next-1.png', 'next-2.png']]) {
  test(`Choose photos after a completed batch preserves cancellation and prepares ${selection.length} photo(s) without editing`, async ({ page, baseURL }) => {
    const { posts } = await mockEditor(page, baseURL!, 50);
    const completedNames = ['done-1.png', 'done-2.png'];
    await pickPhotos(page, completedNames);
    await primary(page).click();
    await expect.poll(() => rows(page).evaluateAll(cards => cards.map(card => card.getAttribute('data-batch-status')))).toEqual(['succeeded', 'succeeded']);
    const choose = results(page).getByRole('button', { name: 'Choose photos', exact: true });
    await expect(choose).toHaveCount(1);
    await pickPhotos(page, [], choose);
    await expect(rows(page)).toHaveCount(2);
    await expect(rows(page).first()).toHaveAttribute('data-batch-row', completedNames[0]);
    await expect(rows(page).last()).toHaveAttribute('data-batch-row', completedNames[1]);
    await expect(results(page).getByRole('button', { name: /Download all/i })).toBeVisible();
    expect(namesOf(posts)).toEqual(completedNames);
    await pickPhotos(page, selection, choose);
    await expect(results(page)).toHaveCount(0);
    const queue = page.locator('[data-prepared-queue]');
    if (selection.length === 1) {
      await expect(queue).toHaveCount(0);
      await expect(page.locator('[data-body-editor]').getByRole('img', { name: 'Preview of the photo you selected', exact: true })).toBeVisible();
      await expect(primary(page)).toHaveText('Edit Photo');
    } else {
      await expectThumbnails(queue, selection);
      await expect(primary(page)).toHaveText('Edit 2 photos · 20 credits');
    }
    await expect(primary(page)).toBeEnabled();
    expect(namesOf(posts)).toEqual(completedNames);
  });
}

for (const action of ['reload', 'logo'] as const) {
  test(`completed batch returns to upload after ${action} without deleting or resubmitting saved works`, async ({ page, baseURL }) => {
    const { posts, lookups } = await mockEditor(page, baseURL!, 50);
    const deletions: string[] = [];
    page.on('request', request => { if (request.method() === 'DELETE') deletions.push(request.url()); });
    const names = ['done-1.png', 'done-2.png'];
    await pickPhotos(page, names);
    await primary(page).click();
    await expect.poll(() => rows(page).evaluateAll(cards => cards.map(card => card.getAttribute('data-batch-status')))).toEqual(['succeeded', 'succeeded']);
    await expect.poll(() => page.evaluate(() => sessionStorage.getItem('body-edit-batch:batch-fixture'))).toBeNull();
    if (action === 'reload') {
      // Older versions persisted all-terminal batches; these records must also be discarded.
      await page.evaluate(() => {
        const id = crypto.randomUUID(), imageUrl = '/api/body-edit/' + id + '/image';
        sessionStorage.setItem('body-edit-batch:batch-fixture', JSON.stringify([
          { requestId: id, name: 'old-first.png', status: 'succeeded', pilot: true,
            result: { jobId: id, status: 'succeeded', result: { imageUrl, downloadUrl: imageUrl + '?download=1', mode: 'slim', intensity: 35 },
              credits: { charged: 10, balance: 30 }, reused: false } },
          { requestId: crypto.randomUUID(), name: 'old-failed.png', status: 'failed' },
        ]));
      });
      await page.reload({ waitUntil: 'domcontentloaded' });
    } else {
      await Promise.all([
        page.waitForEvent('domcontentloaded'),
        page.locator('header a').filter({ has: page.locator('[data-brand-logo]') }).click(),
      ]);
    }
    await expect(uploadEntry(page)).toBeVisible();
    await expect(results(page)).toHaveCount(0);
    await expect(page.locator('[data-prepared-queue]')).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => sessionStorage.getItem('body-edit-batch:batch-fixture'))).toBeNull();
    expect(lookups).toEqual([]);
    expect(namesOf(posts)).toEqual(names);
    expect(deletions).toEqual([]);
  });
}

test('completed single edit returns to upload after refresh without querying its saved result', async ({ page, baseURL }) => {
  const { posts, lookups } = await mockEditor(page, baseURL!, 30);
  await pickPhotos(page, ['solo.png']);
  await primary(page).click();
  await expect(page.locator('[data-body-editor] img[data-result-source]')).toBeVisible();
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem('body-editor-job'))).toBeNull();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(uploadEntry(page)).toBeVisible();
  await expect(page.locator('[data-body-editor] img[data-result-source]')).toHaveCount(0);
  expect(lookups).toEqual([]);
  expect(namesOf(posts)).toEqual(['solo.png']);
});
