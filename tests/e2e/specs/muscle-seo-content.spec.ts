import { test, expect } from '@playwright/test';

const title = 'AI Muscle Generator – Add Muscle to Your Photo Free Online';
const questions = [
  'Is the AI muscle generator free? Do I need to sign up?',
  'How much muscle can I add to my photo?',
  'Which body types and photos can I use?',
  'Are my uploaded photos and generated images saved?',
];
test.use({ extraHTTPHeaders: { 'X-Forwarded-Proto': 'https' } });

test('muscle content, steps, descriptive image alt and FAQ are server-rendered', async ({ browser, request }) => {
  const response = await request.get('/ai-muscle-generator');
  expect(response.status()).toBe(200);
  const html = await response.text();
  expect(html).toContain(`<title>${title}</title>`);
  const page = await browser.newPage({ javaScriptEnabled: false });
  await page.setContent(html);
  await expect(page.locator('h1')).toHaveCount(1);
  await expect(page.locator('h1')).toHaveText('AI Muscle Generator');
  const introduction = await page.locator('h1 + p').innerText();
  expect(introduction.split(/\s+/).length).toBeGreaterThanOrEqual(60);
  expect(introduction.split(/\s+/).length).toBeLessThanOrEqual(100);
  for (const phrase of ['AI muscle generator', 'free', 'no sign up', 'shoulders', 'arms', 'chest']) expect(introduction).toContain(phrase);
  await expect(page.locator('#how-to ol li h3')).toHaveText(['Upload a clear portrait', 'Choose the muscle areas', 'Generate and download']);
  const example = page.locator('#muscle-before-after');
  await expect(example.locator('figure')).toHaveCount(2);
  await expect(example.locator('img').nth(0)).toHaveAttribute('alt', 'Before AI muscle generator edit: adult man in a green T-shirt and gray shorts standing on a running track');
  await expect(example.locator('img').nth(1)).toHaveAttribute('alt', 'After AI muscle generator edit: the same man with broader shoulders, fuller arms and chest under his green T-shirt');
  const asset = await request.get(await example.locator('img').first().getAttribute('src') as string);
  expect(asset.status()).toBe(200);
  expect(asset.headers()['content-type']).toContain('image/webp');
  await expect(page.locator('#faq h3')).toHaveText(questions);
  const answers = await page.locator('#faq h3 + p').allTextContents();
  expect(answers[0]).toContain('one free edit per browser');
  expect(answers[1]).toContain('1 to 100');
  expect(answers[2]).toContain('clothed adult portraits');
  expect(answers[3]).toContain('Generated images are stored privately');
  const schemas = (await page.locator('script[type="application/ld+json"]').allTextContents()).map(text => JSON.parse(text));
  const faq = schemas.find(schema => schema['@type'] === 'FAQPage');
  expect(faq.mainEntity.map((item: { name: string; acceptedAnswer: { text: string } }) => [item.name, item.acceptedAnswer.text])).toEqual(questions.map((question, index) => [question, answers[index]]));
  await page.close();
});

test('muscle defaults and interactive examples remain unchanged', async ({ page }) => {
  await page.route('**/api/auth/**', route => route.fulfill({ json: null }));
  await page.route('**/api/body-edit**', route => route.fulfill({ json: { available: true, remaining: 1, ownerId: 'guest:muscle-seo', costCredits: 10, freeTrialEdits: 1 } }));
  await page.goto('/ai-muscle-generator', { waitUntil: 'domcontentloaded' });
  await expect(page).toHaveTitle(title);
  await expect(page.locator('h1 + p')).toBeVisible();
  const editor = page.locator('[data-body-editor]');
  await expect(editor.locator('input[type="radio"][value="muscle"]')).toBeChecked();
  await expect(editor.getByRole('slider', { name: 'Intensity', exact: true })).toHaveValue('60');
  await expect(page.locator('[data-real-result]')).toHaveCount(3);
  for (const key of ['muscle', 'shoulders', 'customCombination']) await expect(page.locator(`[data-real-result="${key}"]`)).toHaveCount(1);
  for (const path of ['/waist-slimmer', '/leg-lengthener', '/breast-expansion']) {
    await page.goto(path, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#muscle-before-after')).toHaveCount(0);
    await expect(page.locator('#how-to ol li')).toHaveCount(4);
  }
});
