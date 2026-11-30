import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import Database from 'better-sqlite3';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createBodyEditorService } from '../../../libs/ai/body-editor-service';
import { createBodyEditRepository } from '../../../libs/credits/body-edit-repository';
import { createBodyGuestRepository } from '../../../libs/credits/body-guest-repository';
import { editBodyImage, materializeBodyImageResult } from '../../../libs/ai/body-edit';
import { createBodyEditHandlers } from '../../../apps/tanstack-app/src/lib/body-edit-api';

const PNG = new Uint8Array(readFileSync(resolve('apps/tanstack-app/public/favicon-32x32.png')));
const requestId = '12345678-1234-4234-8234-123456789012';
let sqlite: Database.Database;

beforeEach(() => {
  sqlite = new Database(':memory:');
  sqlite.pragma('foreign_keys = ON');
  sqlite.exec(`CREATE TABLE user (id TEXT PRIMARY KEY, banned INTEGER DEFAULT 0, credit_balance TEXT DEFAULT '0', updated_at INTEGER);
    CREATE TABLE credit_transaction (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES user(id), type TEXT NOT NULL,
      amount TEXT NOT NULL, balance TEXT NOT NULL, order_id TEXT, description TEXT, metadata TEXT, created_at INTEGER NOT NULL);
    INSERT INTO user (id, credit_balance) VALUES ('u1', '45');`);
  sqlite.exec(readFileSync(resolve('libs/database/drizzle-sqlite/0006_body_image_edit.sql'), 'utf8'));
  sqlite.exec(readFileSync(resolve('libs/database/drizzle-sqlite/0007_body_guest_edit.sql'), 'utf8'));
});
afterEach(() => sqlite?.close());

describe('normalized instructions with persistent idempotency and billing', () => {
  test.each(['paid', 'guest'] as const)('%s HTTP submissions fix supplier-confirmed model parameters and retain old-model recovery', async kind => {
    const cdn = 'https://apioss8.sydney-ai.com/ximg/4k-contract.png';
    const fetchMock = vi.fn<typeof fetch>(async (url, init) => {
      if (String(url) === cdn) return new Response(PNG, { headers: { 'Content-Type': 'image/png' } });
      expect(String(url)).toBe('https://api.tu-zi.com/v1beta/models/nano-banana-2:generateContent');
      const body = JSON.parse(init?.body as string);
      expect(body.generationConfig).toEqual({responseModalities:['TEXT','IMAGE'],imageConfig:{imageSize:'4K'}});
      expect(body.contents[0].parts[0].text).toContain('Fixed scope: arm muscles only.');
      expect(new Uint8Array(Buffer.from(body.contents[0].parts[1].inlineData.data,'base64'))).toEqual(PNG);
      return Response.json({ candidates: [{ content: { parts: [{ fileData: {mimeType: 'image/png', fileUri: cdn} }] }, finishReason: 'STOP' }] });
    });
    const storage = { put: vi.fn(async () => 'body-edits/4k-contract.png'), get: vi.fn(async () => null), delete: vi.fn(async () => {}) };
    const paidRepository = createBodyEditRepository({ dialect: 'sqlite', sqlite });
    const guestRepository = createBodyGuestRepository({ dialect: 'sqlite', sqlite, networkHash: 'network-4k-test' });
    const pipeline = { storage, checkAvailable: () => true,
      editImage: async (options: Parameters<typeof editBodyImage>[0]) => materializeBodyImageResult(
        await editBodyImage(options, { apiKey: 'sk-unit-4k-only', baseURL: 'https://api.tu-zi.com/v1', fetch: fetchMock }), { fetch: fetchMock }) };
    const handlers = createBodyEditHandlers({
      service: createBodyEditorService({ ...pipeline, repository: paidRepository }),
      getUser: async () => kind === 'paid' ? { id: 'u1' } : null,
      getConfig: async () => ({ available: true, costCredits: 10, freeTrialEdits: 0, guestTrialEdits: 1 }),
      guest: { service: createBodyEditorService({ ...pipeline, repository: guestRepository }),
        getIdentity: async () => ({ id: 'guest:4k-test' }), allowance: async () => 1 },
      readImage: async () => null,
    });
    const request = () => {
      const form = new FormData();
      form.set('image', new Blob([PNG], { type: 'image/png' }), 'photo.png');
      form.set('requestId', requestId); form.set('mode', 'muscle'); form.set('focus', 'arms'); form.set('intensity', '50');
      // Public fields must not weaken the server-owned model or quality.
      form.set('model', 'gpt-image-2.5-1k'); form.set('size', '1K'); form.set('quality', 'low');
      form.set('response_format', 'b64_json');
      return new Request('https://aibodyeditor.net/api/body-edit', { method: 'POST', headers: { Origin: 'https://aibodyeditor.net' }, body: form });
    };
    const first = await handlers.submit(request());
    if (kind === 'guest') {
      expect(first.status).toBe(401);
      expect(fetchMock).not.toHaveBeenCalled();
      expect(storage.put).not.toHaveBeenCalled();
      expect(sqlite.prepare('SELECT * FROM body_guest_edit').all()).toHaveLength(0);
      expect(sqlite.prepare('SELECT * FROM credit_transaction').all()).toHaveLength(0);
      return;
    }
    expect(first.status).toBe(200);
    expect(await first.json()).toMatchObject({ status: 'succeeded', credits: { charged: kind === 'paid' ? 10 : 0 } });
    expect(storage.put).toHaveBeenCalledWith(expect.any(String), PNG, 'image/png');
    const table = kind === 'paid' ? 'body_image_edit' : 'body_guest_edit';
    expect(sqlite.prepare(`SELECT model FROM ${table}`).get()).toEqual({ model: 'nano-banana-2' });
    // Existing jobs retain their old model and never trigger a second 4K call.
    sqlite.prepare(`UPDATE ${table} SET model = ?`).run('gpt-image-2.5-1k');
    expect((await handlers.submit(request())).status).toBe(200);
    sqlite.prepare(`UPDATE ${table} SET status = 'processing'`).run();
    expect((await handlers.submit(request())).status).toBe(202);
    expect(fetchMock).toHaveBeenCalledTimes(2); // one generation and one private result download
    expect(storage.put).toHaveBeenCalledTimes(1);
    const debits = sqlite.prepare("SELECT amount FROM credit_transaction WHERE type = 'consumption'").all();
    expect(debits).toEqual(kind === 'paid' ? [{ amount: '-10' }] : []);
  });

  test.each(['paid', 'guest'] as const)('%s focused requests are idempotent and cannot retry as general edits', async kind => {
    const fetchMock = vi.fn<typeof fetch>(async () => new Response(JSON.stringify({ data: [{ b64_json: Buffer.from(PNG).toString('base64') }] }),
      { headers: { 'Content-Type': 'application/json' } }));
    const storage = { put: vi.fn(async () => 'body-edits/edited.png'), get: vi.fn(async () => null), delete: vi.fn(async () => {}) };
    const repository = kind === 'paid' ? createBodyEditRepository({ dialect: 'sqlite', sqlite })
      : createBodyGuestRepository({ dialect: 'sqlite', sqlite, networkHash: 'network-focus-test' });
    const service = createBodyEditorService({ repository, storage,
      editImage: options => editBodyImage(options, { apiKey: 'sk-unit-focus-only', fetch: fetchMock }), checkAvailable: () => true });
    const input = { userId: kind === 'paid' ? 'u1' : 'guest:focus-test', requestId, mode: 'slim' as const, focus: 'waist' as const,
      intensity: 60, image: { bytes: PNG, mimeType: 'image/png' as const } };
    const first = await service.submit(input);
    expect(first.job).toMatchObject({ status: 'succeeded', focus: 'waist' });
    expect(await service.submit({ ...input, instructions: ' \r\n ' })).toMatchObject({ reused: true, job: { focus: 'waist' } });
    await expect(service.submit({ ...input, focus: undefined })).rejects.toMatchObject({ code: 'IDEMPOTENCY_CONFLICT' });
    await expect(service.submit({ ...input, mode: 'proportions', focus: 'legs' })).rejects.toMatchObject({ code: 'IDEMPOTENCY_CONFLICT' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const body = JSON.parse(fetchMock.mock.calls[0][1]?.body as string);
    expect(body.contents[0].parts[0].text).toContain('Fixed scope: waist only.');
    if (kind === 'paid') {
      expect((await service.getJob({ userId: input.userId, jobId: first.job.id })).job.focus).toBe('waist');
      expect((await service.getRequest({ userId: input.userId, requestId })).job.focus).toBe('waist');
      const debit = sqlite.prepare("SELECT metadata FROM credit_transaction WHERE type = 'consumption'").get() as { metadata: string };
      expect(JSON.parse(debit.metadata)).toMatchObject({ focus: 'waist' });
      expect(debit.metadata).not.toContain('instructions');
    }
  });

  test.each(['paid', 'guest'] as const)('%s reuses an equivalent request, conflicts on changed instructions, and executes only once', async (kind) => {
    const fetchMock = vi.fn<typeof fetch>(async () => new Response(JSON.stringify({ data: [{ b64_json: Buffer.from(PNG).toString('base64') }] }),
      { headers: { 'Content-Type': 'application/json' } }));
    const storage = { put: vi.fn(async () => 'body-edits/edited.png'), get: vi.fn(async () => null), delete: vi.fn(async () => {}) };
    const repository = kind === 'paid' ? createBodyEditRepository({ dialect: 'sqlite', sqlite })
      : createBodyGuestRepository({ dialect: 'sqlite', sqlite, networkHash: 'network-instructions-test' });
    const service = createBodyEditorService({ repository, storage,
      editImage: (options) => editBodyImage(options, { apiKey: 'sk-unit-instructions-only', fetch: fetchMock }), checkAvailable: () => true });
    const input = { userId: kind === 'paid' ? 'u1' : 'guest:instructions-test', requestId, mode: 'slim' as const, intensity: 73,
      image: { bytes: PNG, mimeType: 'image/png' as const }, instructions: ' \r\nOnly slim waist.\rKeep arms.\r\n ' };
    const first = await service.submit(input);
    expect(first).toMatchObject({ balance: kind === 'paid' ? 50 : 0, reused: false, job: { status: 'succeeded' } });
    expect(await service.submit({ ...input, instructions: 'Only slim waist.\nKeep arms.' }))
      .toMatchObject({ balance: kind === 'paid' ? 50 : 0, reused: true, job: { id: first.job.id } });
    await expect(service.submit({ ...input, instructions: 'Make hips fuller.' }))
      .rejects.toMatchObject({ code: 'IDEMPOTENCY_CONFLICT', status: 409, jobId: first.job.id });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(storage.put).toHaveBeenCalledTimes(1);
    const jobs = sqlite.prepare(kind === 'paid' ? 'SELECT * FROM body_image_edit' : 'SELECT * FROM body_guest_edit').all();
    expect(jobs).toHaveLength(1);
    const ledger = sqlite.prepare('SELECT * FROM credit_transaction').all();
    expect(ledger).toHaveLength(kind === 'paid' ? 2 : 0);
    if (kind === 'paid') expect(ledger).toEqual(expect.arrayContaining([
      expect.objectContaining({ type: 'consumption', amount: '-10', description: 'ai_body_edit' }),
      expect.objectContaining({ type: 'bonus', amount: '15', description: 'body_edit_trial' }),
    ]));
    const persisted = JSON.stringify({ jobs, ledger, outcome: first });
    expect(persisted).not.toContain('Only slim waist.');
    expect(persisted).not.toContain('"instructions"');
    const body = JSON.parse(fetchMock.mock.calls[0][1]?.body as string);
    expect(body.contents[0].parts[0].text).toContain(JSON.stringify('Only slim waist.\nKeep arms.'));
  });
});
