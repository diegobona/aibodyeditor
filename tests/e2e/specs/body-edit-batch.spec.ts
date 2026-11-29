import { expect, test, type Locator, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { unzipSync } from 'fflate';

const image = readFileSync('apps/tanstack-app/public/favicon-32x32.png');
const photo = (name: string) => ({ name, mimeType: 'image/png', buffer: image });
test.use({ channel: 'msedge', serviceWorkers: 'block', video: 'off' });

type MockOptions = {
  path?: string;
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
        result: { imageUrl, downloadUrl: imageUrl + '?download=1', mode: form.get('mode'), intensity: Number(form.get('intensity')), ...(form.get('focus') && { focus: form.get('focus') }) },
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
    page.goto(options.path ?? '/', { waitUntil: 'domcontentloaded' }),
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

test('a large 4K result continues editing with a small reference and an unchanged original download', async ({ page, baseURL }) => {
  const { posts } = await mockEditor(page, baseURL!, 50);
  const png = Buffer.from(await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 4096; canvas.height = 2048;
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#7864d4'; context.fillRect(0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/png').split(',')[1];
  }), 'base64');
  // Padding models a large valid provider output without a paid image-generation call.
  const output = Buffer.alloc(11 * 1024 * 1024);
  png.copy(output);
  await page.route('**/api/body-edit/*/image*', route => route.fulfill({
    body: output, contentType: 'image/png', headers: { 'Content-Length': String(output.length) },
  }));
  await pickPhotos(page, ['portrait.png']);
  await primary(page).click();
  const editor = page.locator('[data-body-editor]');
  const result = editor.locator('img[data-result-source]');
  await expect(result).toBeVisible();
  await expect.poll(() => result.evaluate(image => (image as HTMLImageElement).naturalWidth)).toBe(4096);
  expect(posts).toHaveLength(1);
  const downloadPromise = page.waitForEvent('download');
  await editor.getByRole('link', { name: 'Download photo', exact: true }).click();
  expect(await readFile((await (await downloadPromise).path())!)).toEqual(output);
  await editor.getByRole('button', { name: 'Continue editing', exact: true }).click();
  await expect(editor).toHaveAttribute('data-photo-source', 'generated');
  const selected = editor.getByRole('img', { name: 'Preview of the photo you selected', exact: true });
  await expect.poll(() => selected.evaluate(image => [(image as HTMLImageElement).naturalWidth, (image as HTMLImageElement).naturalHeight])).toEqual([4096, 2048]);
  expect(posts).toHaveLength(1);
  await primary(page).click();
  await expect.poll(() => posts.length).toBe(2);
  const reference = posts[1].get('image') as File;
  expect(reference.type).toBe('image/webp');
  expect(reference.size).toBeGreaterThan(0);
  expect(reference.size).toBeLessThanOrEqual(10 * 1024 * 1024);
  const dimensions = await page.evaluate(async bytes => {
    const bitmap = await createImageBitmap(new Blob([new Uint8Array(bytes)], { type: 'image/webp' }));
    try { return [bitmap.width, bitmap.height]; } finally { bitmap.close(); }
  }, Array.from(new Uint8Array(await reference.arrayBuffer())));
  expect(dimensions).toEqual([4096, 2048]);
});

test('homepage public upload hint shows the Ctrl keycap without the ZIP caption', async ({ page, baseURL }) => {
  const { posts } = await mockEditor(page, baseURL!, 0, { guest: true });
  const intro = page.locator('[data-batch-intro]');
  await expect(intro.locator('kbd')).toHaveText('Ctrl');
  await expect(intro.locator('kbd')).toBeInViewport({ ratio: 1 });
  await expect(intro.getByText(/One-click ZIP download/i)).toHaveCount(0);
  expect(posts).toHaveLength(0);
  await page.screenshot({ path: 'test-results/ctrl-hint-production.png' });
});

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
      await expect(intro.getByText(/One-click ZIP download/i)).toHaveCount(0);
      expect(await page.evaluate(() => window.scrollY)).toBe(0);
      const names = ['one.png', 'two.png', 'three.png'];
      const keycap = intro.locator('kbd');
      const hint = intro.locator('p').filter({ has: page.locator('kbd') });
      if (screen.mobile) {
        await expect(keycap).toHaveCount(0);
        await expect(intro.getByText(/Select multiple photos to start a batch/)).toBeInViewport({ ratio: 1 });
      } else {
        await expect(hint).toHaveText(`Hold ${screen.device === 'Mac' ? '⌘' : 'Ctrl'} to select multiple photos for batch editing.`);
        await expect(keycap).toHaveText(screen.device === 'Mac' ? '⌘' : 'Ctrl');
        await expect(keycap).toBeInViewport({ ratio: 1 });
      }
      if (screen.device === 'desktop') await page.screenshot({ path: 'test-results/ctrl-hint-desktop.png' });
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

test.describe('example photo editing entry', () => {
  test.use({ reducedMotion: 'reduce' });
  const recipes = JSON.parse(readFileSync('apps/tanstack-app/public/examples/results-2026-10-16/provenance.json', 'utf8')) as {
    case: string; mode: string; intensity: number; instructions: string;
  }[];
  const preview = (page: Page) => page.getByRole('img', { name: 'Preview of the photo you selected', exact: true });
  async function expectSettings(page: Page, key: string) {
    const expected = recipes.find(item => item.case === key)!;
    const editor = page.locator('[data-body-editor]');
    await expect(editor.locator(`[data-edit-modes] input[type=radio][value="${expected.mode}"]`)).toBeChecked();
    const intensityLabel = key === 'muscle' || key === 'shoulders' ? 'Muscle definition' : 'Intensity';
    await expect(editor.getByRole('slider', { name: intensityLabel, exact: true })).toHaveValue(String(expected.intensity));
    await expect(editor.locator('textarea')).toHaveValue(expected.instructions);
  }
  async function expectLoadedExample(page: Page, key: string) {
    await expect(page.locator('[data-body-editor]')).toHaveAttribute('data-photo-source', 'sample');
    await expect(preview(page)).toHaveAttribute('src', /^blob:/);
    await expect.poll(() => preview(page).evaluate(node => (node as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    await expectSettings(page, key);
    await expect(page.locator('[data-photo-panel="result"]')).toContainText('Saved example result');
    await expect(primary(page)).toBeEnabled();
  }

  test('large cards load directly while the strip previews before explicitly using the original', async ({ page, baseURL }) => {
    const { posts } = await mockEditor(page, baseURL!, 60);
    for (const width of [1280, 1024, 390, 320]) {
      await page.setViewportSize({ width, height: 1000 });
      for (const item of await page.locator('#real-results [data-real-result]').all()) {
        const bounds = (await item.boundingBox())!;
        const sample = (await item.locator('[data-load-example]').boundingBox())!;
        const own = (await item.locator('[data-apply-example]').boundingBox())!;
        expect(Math.abs(sample.y - own.y)).toBeLessThan(1);
        expect(own.x + own.width).toBeLessThanOrEqual(bounds.x + bounds.width + 1);
        expect(sample.height).toBeLessThanOrEqual(36);
      }
    }
    await page.setViewportSize({ width: 1440, height: 1000 });
    const card = page.locator('[data-real-result="naturalSlim"]');
    await expect(page.locator('#real-results [data-view-example]')).toHaveCount(0);
    await expect(page.locator('#samples [data-load-example]')).toHaveCount(0);
    await card.getByRole('slider').focus();
    await page.keyboard.press('Home');
    await page.keyboard.press('ArrowRight');
    await expect(card.getByRole('slider')).toHaveValue('1');
    await card.locator('[data-load-example]').click();
    await expectLoadedExample(page, 'naturalSlim');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    // Compare decoded pixels to the original (left) half, never the saved edited half.
    const originalPixels = await preview(page).evaluate(async node => {
      const displayed = node as HTMLImageElement;
      const asset = new Image();
      asset.src = '/examples/results-2026-10-16/natural-slim.webp';
      await Promise.all([displayed.decode(), asset.decode()]);
      const width = Math.floor(asset.naturalWidth / 2), height = asset.naturalHeight;
      const pixels = (source: HTMLImageElement, x = 0) => {
        const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
        const ctx = canvas.getContext('2d')!; ctx.drawImage(source, x, 0, width, height, 0, 0, width, height);
        return ctx.getImageData(0, 0, width, height).data;
      };
      const actual = pixels(displayed), before = pixels(asset), after = pixels(asset, width);
      const difference = (reference: Uint8ClampedArray) => actual.reduce((total, value, index) => total + Math.abs(value - reference[index]), 0) / actual.length;
      return { dimensions: [displayed.naturalWidth, displayed.naturalHeight], expectedDimensions: [width, height], beforeDifference: difference(before), afterDifference: difference(after) };
    });
    expect(originalPixels.dimensions).toEqual(originalPixels.expectedDimensions);
    // Browser WebP-to-PNG colour conversion can introduce tiny channel differences.
    expect(originalPixels.beforeDifference, JSON.stringify(originalPixels)).toBeLessThan(2);
    expect(originalPixels.afterDifference, JSON.stringify(originalPixels)).toBeGreaterThan(originalPixels.beforeDifference + 2);
    const originalUrl = await preview(page).getAttribute('src');
    await page.setViewportSize({ width: 390, height: 844 });
    const opener = page.locator('#samples [data-view-example="waistOnly"]');
    await opener.click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toHaveAccessibleName('Waist only');
    await expect(dialog.getByRole('button', { name: 'Use example', exact: true })).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Use on my photo', exact: true })).toBeVisible();
    // The modal correctly hides the background from accessibility queries.
    await expect(page.locator('[data-body-editor] img[alt="Preview of the photo you selected"]')).toHaveAttribute('src', originalUrl!);
    const bounds = (await dialog.boundingBox())!;
    expect(bounds.x).toBeGreaterThanOrEqual(0);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(390);
    expect(bounds.y + bounds.height).toBeLessThanOrEqual(844);
    await dialog.getByRole('slider').focus();
    await page.keyboard.press('Home');
    await page.keyboard.press('ArrowRight');
    await expect(dialog.getByRole('slider')).toHaveValue('1');
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(opener).toBeFocused();
    await expect(preview(page)).toHaveAttribute('src', originalUrl!);
    await expectSettings(page, 'naturalSlim');
    await page.locator('#samples [data-preview-example-thumbnail="waistOnly"]').click();
    await dialog.getByRole('button', { name: 'Use example', exact: true }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expectLoadedExample(page, 'waistOnly');
    expect(posts).toHaveLength(0);
    await page.screenshot({ path: 'test-results/example-photo-loaded.png' });
  });

  test('example photo settings ask for my photo from a sample and preserve an existing local photo', async ({ page, baseURL }) => {
    const { posts } = await mockEditor(page, baseURL!, 60);
    await page.locator('#real-results [data-load-example="naturalSlim"]').click();
    await expectLoadedExample(page, 'naturalSlim');
    const sampleUrl = await preview(page).getAttribute('src');
    const apply = page.locator('#real-results [data-apply-example="muscle"]');
    const [cancelledPicker] = await Promise.all([page.waitForEvent('filechooser'), apply.click()]);
    await cancelledPicker.setFiles([]);
    await expect(preview(page)).toHaveAttribute('src', sampleUrl!);
    const [picker] = await Promise.all([page.waitForEvent('filechooser'), apply.click()]);
    await picker.setFiles([photo('my-own-photo.png')]);
    await expect(page.locator('[data-body-editor]')).toHaveAttribute('data-photo-source', 'local');
    await expectSettings(page, 'muscle');
    const ownUrl = await preview(page).getAttribute('src');
    let extraPickers = 0;
    page.on('filechooser', () => { extraPickers++; });
    await page.locator('#real-results [data-apply-example="waistOnly"]').click();
    await expectSettings(page, 'waistOnly');
    await expect(preview(page)).toHaveAttribute('src', ownUrl!);
    expect(extraPickers).toBe(0);
    expect(posts).toHaveLength(0);
  });

  test('preview use on my photo opens the picker or preserves my existing photo without generating', async ({ page, baseURL }) => {
    const { posts } = await mockEditor(page, baseURL!, 60);
    const dialog = page.getByRole('dialog');
    await page.locator('#samples [data-view-example="muscle"]').click();
    const [picker] = await Promise.all([
      page.waitForEvent('filechooser'),
      dialog.getByRole('button', { name: 'Use on my photo', exact: true }).click(),
    ]);
    await picker.setFiles([photo('from-preview.png')]);
    await expect(dialog).toHaveCount(0);
    await expect(page.locator('[data-body-editor]')).toHaveAttribute('data-photo-source', 'local');
    await expectSettings(page, 'muscle');
    const ownUrl = await preview(page).getAttribute('src');
    let extraPickers = 0;
    const countPicker = () => { extraPickers++; };
    page.on('filechooser', countPicker);
    await page.locator('#samples [data-view-example="waistOnly"]').click();
    await dialog.getByRole('button', { name: 'Use on my photo', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expectSettings(page, 'waistOnly');
    await expect(preview(page)).toHaveAttribute('src', ownUrl!);
    expect(extraPickers).toBe(0);
    page.off('filechooser', countPicker);
    await page.locator('#real-results [data-load-example="naturalSlim"]').click();
    await expectLoadedExample(page, 'naturalSlim');
    await page.locator('#samples [data-view-example="breast"]').click();
    const [replacementPicker] = await Promise.all([
      page.waitForEvent('filechooser'),
      dialog.getByRole('button', { name: 'Use on my photo', exact: true }).click(),
    ]);
    await replacementPicker.setFiles([photo('replace-sample.png')]);
    await expect(dialog).toHaveCount(0);
    await expect(page.locator('[data-body-editor]')).toHaveAttribute('data-photo-source', 'local');
    await expectSettings(page, 'breast');
    await expect(page.locator('#samples [data-apply-example="breast"]')).toBeVisible();
    expect(posts).toHaveLength(0);
  });

  test('example photo editing starts only on explicit edit and disables example switches while pending', async ({ page, baseURL }) => {
    const held = holdRequest();
    const { posts } = await mockEditor(page, baseURL!, 60, { holdResponses: new Map([[1, held.until]]) });
    await page.locator('#real-results [data-load-example="waistOnly"]').click();
    await expectLoadedExample(page, 'waistOnly');
    expect(posts).toHaveLength(0);
    await primary(page).click();
    try {
      await expect.poll(() => posts.length).toBe(1);
      const expected = recipes.find(item => item.case === 'waistOnly')!;
      expect(posts[0].get('mode')).toBe(expected.mode);
      expect(posts[0].get('intensity')).toBe(String(expected.intensity));
      expect(posts[0].get('instructions')).toBe(expected.instructions);
      const original = posts[0].get('image') as File;
      expect(original.name).toBe('waistOnly-original.png');
      expect(original.type).toBe('image/png');
      const switches = page.locator('[data-load-example], [data-apply-example], [data-view-example], [data-preview-example-thumbnail]');
      for (const button of await switches.all()) await expect(button).toBeDisabled();
      await expect(primary(page)).toBeDisabled();
      await expectSettings(page, 'waistOnly');
      expect(posts).toHaveLength(1);
    } finally { held.release(); }
    await expect(page.locator('[data-body-editor] img[data-result-source]')).toBeVisible();
    await expect(page.locator('#real-results [data-load-example="naturalSlim"]')).toBeEnabled();
    expect(posts).toHaveLength(1);
  });
});

test('focused tools public display loads each own example without generating', async ({ page, baseURL }) => {
  const { posts } = await mockEditor(page, baseURL!, 100, { path: '/waist-slimmer' });
  const topics = [
    { path: '/waist-slimmer', heading: 'Waist Slimmer', focus: 'waist', label: 'Waist slimming', action: 'Slim waist', example: 'waistOnly' },
    { path: '/leg-lengthener', heading: 'Leg Lengthener', focus: 'legs', label: 'Leg lengthening', action: 'Lengthen legs', example: 'legProportions' },
  ];
  for (const [index, topic] of topics.entries()) {
    if (index) await Promise.all([
      page.waitForResponse(response => new URL(response.url()).pathname === '/api/body-edit/account'),
      page.goto(topic.path, { waitUntil: 'domcontentloaded' }),
    ]);
    const editor = page.locator('[data-body-editor]');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(topic.heading);
    await expect(editor).toHaveAttribute('data-edit-focus', topic.focus);
    await expect(editor.getByRole('radio')).toHaveCount(0);
    await expect(editor.getByRole('slider', { name: topic.label, exact: true })).toBeVisible();
    await expect(page.locator('#real-results [data-load-example]')).toHaveCount(1);
    await page.locator(`#real-results [data-load-example="${topic.example}"]`).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(editor).toHaveAttribute('data-photo-source', 'sample');
    await expect(primary(page)).toHaveText(topic.action);
    await expect(primary(page)).toBeEnabled();
    await expect.poll(() => editor.getByRole('img', { name: 'Preview of the photo you selected', exact: true }).evaluate(node => (node as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    expect(posts).toHaveLength(0);
    await page.screenshot({ path: `test-results/focused-tool-${topic.focus}-production.png` });
  }
});

test.describe('focused waist and legs tools', () => {
  test.use({ reducedMotion: 'reduce' });
  const topics = [
    { path: '/waist-slimmer', heading: 'Waist Slimmer', focus: 'waist', mode: 'slim', label: 'Waist slimming', action: 'Slim waist', batchAction: 'Slim waists in 2 photos · 20 credits', example: 'waistOnly' },
    { path: '/leg-lengthener', heading: 'Leg Lengthener', focus: 'legs', mode: 'proportions', label: 'Leg lengthening', action: 'Lengthen legs', batchAction: 'Lengthen legs in 2 photos · 20 credits', example: 'legProportions' },
  ];
  for (const topic of topics) {
    test(`${topic.focus} stays focused for direct upload, continuation and its example`, async ({ page, baseURL }) => {
      const { posts } = await mockEditor(page, baseURL!, 100, { path: topic.path });
      const editor = page.locator('[data-body-editor]');
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(topic.heading);
      await expect(editor).toHaveAttribute('data-edit-focus', topic.focus);
      await expect(editor.getByRole('radio')).toHaveCount(0);
      await expect(editor.getByRole('slider', { name: topic.label, exact: true })).toHaveValue('60');
      await pickPhotos(page, [`${topic.focus}-direct.png`]);
      await expect(primary(page)).toHaveText(topic.action);
      expect(posts).toHaveLength(0);
      await primary(page).click();
      await expect(editor.locator('img[data-result-source]')).toBeVisible();
      expect(posts[0].get('instructions') ?? '').toBe('');
      await editor.getByRole('button', { name: 'Continue editing', exact: true }).click();
      await expect(editor).toHaveAttribute('data-photo-source', 'generated');
      await expect(editor).toHaveAttribute('data-edit-focus', topic.focus);
      await expect(primary(page)).toHaveText(topic.action);
      await primary(page).click();
      await expect.poll(() => posts.length).toBe(2);
      await expect(editor.locator('img[data-result-source]')).toBeVisible();
      await page.locator(`#real-results [data-load-example="${topic.example}"]`).click();
      await expect(editor).toHaveAttribute('data-photo-source', 'sample');
      await expect(editor).toHaveAttribute('data-edit-focus', topic.focus);
      await expect(primary(page)).toBeEnabled();
      await expect(editor.getByRole('radio')).toHaveCount(0);
      await expect(editor.getByRole('slider', { name: topic.label, exact: true })).toBeVisible();
      expect(posts).toHaveLength(2);
      await expect.poll(() => editor.getByRole('img', { name: 'Preview of the photo you selected', exact: true }).evaluate(node => (node as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
      await page.screenshot({ path: `test-results/focused-tool-${topic.focus}.png` });
      await primary(page).click();
      await expect.poll(() => posts.length).toBe(3);
      await expect(editor.locator('img[data-result-source]')).toBeVisible();
      expect((posts[2].get('image') as File).name).toBe(`${topic.example}-original.png`);
      for (const form of posts) {
        expect(form.get('focus')).toBe(topic.focus);
        expect(form.get('mode')).toBe(topic.mode);
      }
    });

    test(`${topic.focus} shows the batch action and sends the fixed focus for every photo`, async ({ page, baseURL }) => {
      const { posts } = await mockEditor(page, baseURL!, 100, { path: topic.path });
      await pickPhotos(page, ['first.png', 'second.png']);
      await expect(primary(page)).toHaveText(topic.batchAction);
      await expect(page.locator('[data-body-editor]')).toHaveAttribute('data-edit-focus', topic.focus);
      await expect(page.locator('[data-body-editor]').getByRole('radio')).toHaveCount(0);
      expect(posts).toHaveLength(0);
      await primary(page).click();
      await expect(rows(page)).toHaveCount(2);
      for (const row of await rows(page).all()) await expect(row).toHaveAttribute('data-batch-status', 'succeeded');
      expect(namesOf(posts)).toEqual(['first.png', 'second.png']);
      for (const form of posts) {
        expect(form.get('focus')).toBe(topic.focus);
        expect(form.get('mode')).toBe(topic.mode);
        expect(form.get('instructions') ?? '').toBe('');
      }
    });
  }

  test('homepage keeps general modes and focused tools retain SSR SEO and sitemap links', async ({ page, baseURL, request }) => {
    const { posts } = await mockEditor(page, baseURL!, 100);
    const editor = page.locator('[data-body-editor]');
    await expect(editor.getByRole('radio')).toHaveCount(4);
    for (const name of ['Slim', 'Muscle', 'Proportions', 'Breast']) await expect(editor.getByRole('radio', { name, exact: true })).toBeVisible();
    await pickPhotos(page, ['general.png']);
    await editor.locator('fieldset').getByText('Breast', { exact: true }).click();
    await primary(page).click();
    await expect(editor.locator('img[data-result-source]')).toBeVisible();
    expect(posts[0].get('mode')).toBe('breast');
    expect(posts[0].get('focus')).toBeNull();
    const titles = new Set<string>();
    for (const topic of topics) {
      const response = await request.get(topic.path);
      expect(response.status()).toBe(200);
      const source = await page.evaluate(html => {
        const doc = new DOMParser().parseFromString(html, 'text/html');
        return {
          lang: doc.documentElement.lang,
          headings: Array.from(doc.querySelectorAll('h1'), node => node.textContent?.trim()),
          title: doc.querySelector('title')?.textContent ?? '',
          description: doc.querySelector('meta[name=description]')?.getAttribute('content') ?? '',
          canonicals: Array.from(doc.querySelectorAll('link[rel=canonical]'), node => node.getAttribute('href')),
          ogUrl: doc.querySelector('meta[property="og:url"]')?.getAttribute('content'),
          keywords: doc.querySelectorAll('meta[name=keywords]').length,
          text: ['#what', '#how-to', '#tips', '#faq'].map(selector => doc.querySelector(selector)?.textContent ?? '').join(' '),
          images: Array.from(doc.querySelectorAll('#samples img, #real-results img'), node => node.getAttribute('alt')),
          homeLink: doc.querySelector('#what a[href="/"]')?.textContent,
          siblingLinks: doc.querySelectorAll('#related a[href^="/"]').length,
        };
      }, await response.text());
      expect(source.lang).toBe('en');
      expect(source.headings).toEqual([topic.heading]);
      expect(source.title).toMatch(new RegExp(`^${topic.heading}`, 'i'));
      titles.add(source.title);
      expect(source.description.length).toBeGreaterThan(50);
      const canonical = `https://aibodyeditor.net${topic.path}`;
      expect(source.canonicals).toEqual([canonical]);
      expect(source.ogUrl).toBe(canonical);
      expect(source.keywords).toBe(0);
      expect(source.text.split(/\s+/).length).toBeGreaterThan(400);
      expect(source.images.length).toBeGreaterThan(0);
      expect(source.images.every(alt => alt && alt.length > 10)).toBe(true);
      expect(source.homeLink).toMatch(/AI body editor/i);
      expect(source.siblingLinks).toBeGreaterThan(1);
    }
    expect(titles.size).toBe(2);
    const sitemap = await request.get('/sitemap.xml');
    expect(sitemap.status()).toBe(200);
    const xml = await sitemap.text();
    for (const topic of topics) expect(xml.split(`<loc>https://aibodyeditor.net${topic.path}</loc>`)).toHaveLength(2);
    expect(posts).toHaveLength(1);
  });
});

test.describe('focused slimming muscle and bust tools', () => {
  test.use({ reducedMotion: 'reduce' });
  const topics = [
    { path: '/skinny-filter', heading: 'Skinny Filter', focus: 'slim', mode: 'slim', label: 'Slimming strength', action: 'Slim body', batchAction: 'Slim 2 photos · 20 credits', intensity: 60, examples: ['naturalSlim'] },
    { path: '/ai-muscle-generator', heading: 'AI Muscle Generator', focus: 'muscle', mode: 'muscle', label: 'Muscle definition', action: 'Add muscle', batchAction: 'Add muscle to 2 photos · 20 credits', intensity: 60, examples: ['muscle', 'shoulders'] },
    { path: '/breast-expansion', heading: 'AI Breast Expansion', focus: 'breast', mode: 'breast', label: 'Bust fullness', action: 'Enhance bust', batchAction: 'Enhance bust in 2 photos · 20 credits', intensity: 40, examples: ['breast', 'breastSubtle'] },
  ];
  for (const topic of topics) {
    test(`${topic.focus} direct upload and continuation keep the page target with empty instructions`, async ({ page, baseURL, request }) => {
      const { posts } = await mockEditor(page, baseURL!, 100, { path: topic.path });
      const response = await request.get(topic.path);
      expect(response.status()).toBe(200);
      const ssr = await page.evaluate(html => {
        const doc = new DOMParser().parseFromString(html, 'text/html');
        return {
          headings: Array.from(doc.querySelectorAll('h1'), node => node.textContent?.trim()),
          editorText: doc.querySelector('[data-body-editor]')?.textContent ?? '',
          canonicals: Array.from(doc.querySelectorAll('link[rel=canonical]'), node => node.getAttribute('href')),
          ogUrl: doc.querySelector('meta[property="og:url"]')?.getAttribute('content'),
        };
      }, await response.text());
      expect(ssr.headings).toEqual([topic.heading]);
      expect(ssr.editorText).toContain(topic.label);
      expect(ssr.canonicals).toEqual([`https://aibodyeditor.net${topic.path}`]);
      expect(ssr.ogUrl).toBe(`https://aibodyeditor.net${topic.path}`);
      const editor = page.locator('[data-body-editor]');
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(topic.heading);
      await expect(editor).toHaveAttribute('data-edit-focus', topic.focus);
      await expect(editor.locator('input[name^="edit-mode-"]')).toHaveCount(0);
      await expect(editor.getByRole('slider', { name: topic.label, exact: true })).toHaveValue(String(topic.intensity));
      expect(await page.locator('#real-results [data-load-example]').evaluateAll(nodes => nodes.map(node => node.getAttribute('data-load-example')))).toEqual(topic.examples);
      if (topic.focus === 'muscle') await page.screenshot({ path: 'test-results/focused-tool-muscle-initial.png' });
      await pickPhotos(page, [`${topic.focus}-direct.png`]);
      await expect(primary(page)).toHaveText(topic.action);
      expect(posts).toHaveLength(0);
      await primary(page).click();
      await expect(editor.locator('img[data-result-source]')).toBeVisible();
      await editor.getByRole('button', { name: 'Continue editing', exact: true }).click();
      await expect(editor).toHaveAttribute('data-photo-source', 'generated');
      await expect(editor).toHaveAttribute('data-edit-focus', topic.focus);
      await expect(primary(page)).toHaveText(topic.action);
      expect(posts).toHaveLength(1);
      await primary(page).click();
      await expect.poll(() => posts.length).toBe(2);
      await expect(editor.locator('img[data-result-source]')).toBeVisible();
      for (const form of posts) {
        expect(form.get('focus')).toBe(topic.focus);
        expect(form.get('mode')).toBe(topic.mode);
        expect(form.get('instructions') ?? '').toBe('');
      }
      await page.locator(`#real-results [data-load-example="${topic.examples[0]}"]`).click();
      await expect(editor).toHaveAttribute('data-photo-source', 'sample');
      await expect(editor).toHaveAttribute('data-edit-focus', topic.focus);
      await expect(primary(page)).toHaveText(topic.action);
      await expect(primary(page)).toBeEnabled();
      await expect.poll(() => editor.getByRole('img', { name: 'Preview of the photo you selected', exact: true }).evaluate(node => (node as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
      expect(posts).toHaveLength(2);
      await page.screenshot({ path: `test-results/focused-tool-${topic.focus}-local.png` });
    });

    test(`${topic.focus} batch confirms the total and sends the page target for each photo`, async ({ page, baseURL }) => {
      const { posts } = await mockEditor(page, baseURL!, 100, { path: topic.path });
      await pickPhotos(page, ['first.png', 'second.png']);
      await expect(primary(page)).toHaveText(topic.batchAction);
      await expect(page.locator('[data-body-editor]')).toHaveAttribute('data-edit-focus', topic.focus);
      expect(posts).toHaveLength(0);
      await primary(page).click();
      await expect(rows(page)).toHaveCount(2);
      for (const row of await rows(page).all()) await expect(row).toHaveAttribute('data-batch-status', 'succeeded');
      expect(namesOf(posts)).toEqual(['first.png', 'second.png']);
      for (const form of posts) {
        expect(form.get('focus')).toBe(topic.focus);
        expect(form.get('mode')).toBe(topic.mode);
        expect(form.get('instructions') ?? '').toBe('');
      }
    });
  }

  test('muscle area choices, shoulder example and continuation preserve the chosen target', async ({ page, baseURL }) => {
    const { posts } = await mockEditor(page, baseURL!, 100, { path: '/ai-muscle-generator' });
    const editor = page.locator('[data-body-editor]');
    const targets = editor.locator('[data-muscle-targets]');
    await expect(targets.getByRole('radio')).toHaveCount(4);
    for (const name of ['Athletic build', 'Arms', 'Shoulders', 'Abs']) await expect(targets.getByRole('radio', { name, exact: true })).toHaveCount(1);
    await expect(targets.getByRole('radio', { name: 'Athletic build', exact: true })).toBeChecked();
    await expect(page.locator('[data-real-result="shoulders"]')).toContainText('Shoulder muscles');
    for (const region of [
      { key: 'arms', name: 'Arms', action: 'Build arms' },
      { key: 'abs', name: 'Abs', action: 'Define abs' },
    ]) {
      const count = posts.length;
      await page.locator('#real-results [data-load-example="shoulders"]').click();
      await expect(editor).toHaveAttribute('data-photo-source', 'sample');
      await expect(editor).toHaveAttribute('data-edit-focus', 'shoulders');
      await expect(primary(page)).toBeEnabled();
      await expect(editor.locator('textarea')).not.toHaveValue('');
      await targets.getByText(region.name, { exact: true }).click();
      await expect(targets.getByRole('radio', { name: region.name, exact: true })).toBeChecked();
      await expect(editor).toHaveAttribute('data-edit-focus', region.key);
      await expect(primary(page)).toHaveText(region.action);
      await expect(editor.locator('textarea')).toHaveValue('');
      expect(posts).toHaveLength(count);
      await primary(page).click();
      await expect.poll(() => posts.length).toBe(count + 1);
      await expect(editor.locator('img[data-result-source]')).toBeVisible();
      expect(posts[count].get('focus')).toBe(region.key);
      expect(posts[count].get('mode')).toBe('muscle');
      expect(posts[count].get('instructions') ?? '').toBe('');
    }
    await page.locator('#real-results [data-load-example="shoulders"]').click();
    await expect(editor).toHaveAttribute('data-photo-source', 'sample');
    await expect(editor).toHaveAttribute('data-edit-focus', 'shoulders');
    await expect(targets.getByRole('radio', { name: 'Shoulders', exact: true })).toBeChecked();
    await expect(primary(page)).toHaveText('Define shoulders');
    await expect(primary(page)).toBeEnabled();
    expect(posts).toHaveLength(2);
    await primary(page).click();
    await expect(editor.locator('img[data-result-source]')).toBeVisible();
    expect((posts[2].get('image') as File).name).toBe('shoulders-original.png');
    await editor.getByRole('button', { name: 'Continue editing', exact: true }).click();
    await expect(editor).toHaveAttribute('data-photo-source', 'generated');
    await expect(editor).toHaveAttribute('data-edit-focus', 'shoulders');
    await primary(page).click();
    await expect.poll(() => posts.length).toBe(4);
    await expect(editor.locator('img[data-result-source]')).toBeVisible();
    expect(posts.slice(2).map(form => form.get('focus'))).toEqual(['shoulders', 'shoulders']);
    await page.locator('#real-results [data-load-example="muscle"]').click();
    await expect(editor).toHaveAttribute('data-edit-focus', 'muscle');
    await expect(targets.getByRole('radio', { name: 'Athletic build', exact: true })).toBeChecked();
    await expect(primary(page)).toHaveText('Add muscle');
    expect(posts).toHaveLength(4);
  });
});

test.describe('homepage muscle area controls', () => {
  test.use({ reducedMotion: 'reduce' });
  const modePicker = (page: Page) => page.locator('[data-body-editor] [data-edit-modes]');
  const targetPicker = (page: Page) => page.locator('[data-body-editor] [data-muscle-targets]');

  test('all four muscle targets submit their focus and Breast restores generic editing', async ({ page, baseURL }) => {
    const { posts } = await mockEditor(page, baseURL!, 100);
    const editor = page.locator('[data-body-editor]');
    await pickPhotos(page, ['home-muscle.png']);
    await modePicker(page).getByText('Muscle', { exact: true }).click();
    await expect(targetPicker(page).getByRole('radio', { name: 'Athletic build', exact: true })).toBeChecked();
    await expect(targetPicker(page).getByRole('radio')).toHaveCount(4);
    const regions = [
      { focus: 'muscle', name: 'Athletic build', action: 'Add muscle' },
      { focus: 'arms', name: 'Arms', action: 'Build arms' },
      { focus: 'shoulders', name: 'Shoulders', action: 'Define shoulders' },
      { focus: 'abs', name: 'Abs', action: 'Define abs' },
    ];
    for (const [index, region] of regions.entries()) {
      await targetPicker(page).getByText(region.name, { exact: true }).click();
      await expect(editor).toHaveAttribute('data-edit-focus', region.focus);
      await expect(modePicker(page).getByRole('radio')).toHaveCount(4);
      await expect(primary(page)).toHaveText(region.action);
      expect(posts).toHaveLength(index);
      await primary(page).click();
      await expect.poll(() => posts.length).toBe(index + 1);
      await expect(editor.locator('img[data-result-source]')).toBeVisible();
      expect(posts[index].get('mode')).toBe('muscle');
      expect(posts[index].get('focus')).toBe(region.focus);
    }
    await modePicker(page).getByText('Breast', { exact: true }).click();
    await expect(modePicker(page).getByRole('radio')).toHaveCount(4);
    await expect(modePicker(page).getByRole('radio', { name: 'Breast', exact: true })).toBeChecked();
    await expect(targetPicker(page)).toHaveCount(0);
    await expect(editor).not.toHaveAttribute('data-edit-focus');
    await expect(primary(page)).toHaveText('Edit Photo');
    expect(posts).toHaveLength(4);
    await primary(page).click();
    await expect.poll(() => posts.length).toBe(5);
    await expect(editor.locator('img[data-result-source]')).toBeVisible();
    expect(posts[4].get('mode')).toBe('breast');
    expect(posts[4].get('focus')).toBeNull();

  });

  test('a homepage muscle batch keeps the chosen area and displays its total', async ({ page, baseURL }) => {
    const { posts } = await mockEditor(page, baseURL!, 100);
    await modePicker(page).getByText('Muscle', { exact: true }).click();
    await targetPicker(page).getByText('Abs', { exact: true }).click();
    await pickPhotos(page, ['first.png', 'second.png']);
    await expect(page.locator('[data-body-editor]')).toHaveAttribute('data-edit-focus', 'abs');
    await expect(modePicker(page).getByRole('radio')).toHaveCount(4);
    await expect(targetPicker(page).getByRole('radio', { name: 'Abs', exact: true })).toBeChecked();
    await expect(primary(page)).toHaveText('Define abs in 2 photos · 20 credits');
    expect(posts).toHaveLength(0);
    await primary(page).click();
    await expect(rows(page)).toHaveCount(2);
    for (const row of await rows(page).all()) await expect(row).toHaveAttribute('data-batch-status', 'succeeded');
    expect(namesOf(posts)).toEqual(['first.png', 'second.png']);
    expect(posts.map(form => form.get('focus'))).toEqual(['abs', 'abs']);
    expect(posts.map(form => form.get('mode'))).toEqual(['muscle', 'muscle']);

    await pickPhotos(page, ['new-muscle-photo.png'], results(page).getByRole('button', { name: 'Choose photos', exact: true }));
    const editor = page.locator('[data-body-editor]');
    await expect(modePicker(page).getByRole('radio', { name: 'Muscle', exact: true })).toBeChecked();
    await expect(targetPicker(page).getByRole('radio', { name: 'Athletic build', exact: true })).toBeChecked();
    const extra = editor.getByRole('button', { name: 'Extra instructions (optional)', exact: true });
    if (await extra.getAttribute('aria-expanded') !== 'true') await extra.click();
    const instructions = 'Keep the muscle definition subtle under the same shirt.';
    await editor.locator('textarea').fill(instructions);
    await expect(editor).toHaveAttribute('data-edit-focus', 'muscle');
    await expect(primary(page)).toHaveText('Add muscle');
    expect(posts).toHaveLength(2);
    await primary(page).click();
    await expect.poll(() => posts.length).toBe(3);
    await expect(editor.locator('img[data-result-source]')).toBeVisible();
    expect(posts[2].get('mode')).toBe('muscle');
    expect(posts[2].get('focus')).toBe('muscle');
    expect(posts[2].get('instructions')).toBe(instructions);
  });

  test('shoulder recipes clear on area changes while mixed examples and their continuation stay generic', async ({ page, baseURL }) => {
    const { posts } = await mockEditor(page, baseURL!, 100);
    const editor = page.locator('[data-body-editor]');
    await page.locator('#real-results [data-load-example="shoulders"]').click();
    await expect(editor).toHaveAttribute('data-photo-source', 'sample');
    await expect(editor).toHaveAttribute('data-edit-focus', 'shoulders');
    await expect(primary(page)).toBeEnabled();
    await expect(targetPicker(page).getByRole('radio', { name: 'Shoulders', exact: true })).toBeChecked();
    await expect(modePicker(page).getByRole('radio')).toHaveCount(4);
    await expect(editor.locator('textarea')).not.toHaveValue('');
    await targetPicker(page).getByText('Arms', { exact: true }).click();
    await expect(editor).toHaveAttribute('data-edit-focus', 'arms');
    await expect(editor.locator('textarea')).toHaveValue('');
    await expect(primary(page)).toHaveText('Build arms');
    expect(posts).toHaveLength(0);
    await page.screenshot({ path: 'test-results/homepage-muscle-targets.png' });
    await primary(page).click();
    await expect(editor.locator('img[data-result-source]')).toBeVisible();
    expect(posts[0].get('focus')).toBe('arms');
    expect(posts[0].get('instructions') ?? '').toBe('');

    await page.locator('#real-results [data-load-example="customCombination"]').click();
    await expect(editor).toHaveAttribute('data-photo-source', 'sample');
    await expect(primary(page)).toBeEnabled();
    await expect(editor).not.toHaveAttribute('data-edit-focus');
    await expect(modePicker(page).getByRole('radio', { name: 'Muscle', exact: true })).toBeChecked();
    await expect(targetPicker(page).getByRole('radio')).toHaveCount(4);
    await expect(targetPicker(page).locator('input:checked')).toHaveCount(0);
    const instructions = await editor.locator('textarea').inputValue();
    expect(instructions).toMatch(/shoulder/i);
    expect(instructions).toMatch(/waist/i);
    expect(posts).toHaveLength(1);
    await primary(page).click();
    await expect(editor.locator('img[data-result-source]')).toBeVisible();
    expect(posts[1].get('focus')).toBeNull();
    expect(posts[1].get('instructions')).toBe(instructions);
    await editor.getByRole('button', { name: 'Continue editing', exact: true }).click();
    await expect(editor).toHaveAttribute('data-photo-source', 'generated');
    await expect(editor).not.toHaveAttribute('data-edit-focus');
    await expect(editor.locator('textarea')).toHaveValue(instructions);
    await primary(page).click();
    await expect.poll(() => posts.length).toBe(3);
    await expect(editor.locator('img[data-result-source]')).toBeVisible();
    expect(posts[2].get('focus')).toBeNull();
    expect(posts[2].get('mode')).toBe('muscle');
    expect(posts[2].get('instructions')).toBe(instructions);
    await targetPicker(page).getByText('Athletic build', { exact: true }).click();
    await expect(editor).toHaveAttribute('data-edit-focus', 'muscle');
    await expect(editor.locator('textarea')).toHaveValue('');
    expect(posts).toHaveLength(3);
  });
});
