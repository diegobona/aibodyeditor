import { afterEach, describe, expect, test, vi } from 'vitest';
import { queueSavedBodyEdit, readSavedBodyEdit, clearSavedBodyEdit } from '../../../libs/react-shared/utils/body-edit-history-handoff';
import { loadSavedBodyEdit } from '../../../libs/react-shared/utils/body-edit-result-file';

const id = '71000000-0000-4000-8000-000000000001';
afterEach(() => vi.unstubAllGlobals());
function storage() {
  const values = new Map<string, string>();
  return { values, getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); }, removeItem: (key: string) => { values.delete(key); } };
}
describe('saved-work continuation reference', () => {
  test.each([['waist', 'slim'], ['legs', 'proportions'], ['slim', 'slim'], ['muscle', 'muscle'], ['arms', 'muscle'], ['shoulders', 'muscle'], ['abs', 'muscle'], ['breast', 'breast'], [undefined, 'slim']] as const)(
    'restores saved %s scope with the protected original result bytes', async (focus, mode) => {
      const close = vi.fn();
      vi.stubGlobal('createImageBitmap', vi.fn(async () => ({ width: 32, height: 32, close })));
      const bytes = new Uint8Array([1, 2, 3]);
      const fetchMock = vi.fn()
        .mockResolvedValueOnce(Response.json({ jobId: id, status: 'succeeded', result: {
          mode, intensity: 60, ...(focus ? { focus } : {}), imageUrl: `/api/body-edit/${id}/image`,
        } }))
        .mockResolvedValueOnce(new Response(bytes, { headers: { 'Content-Type': 'image/png' } }));
      vi.stubGlobal('fetch', fetchMock);
      const result = await loadSavedBodyEdit({ jobId: id, origin: 'https://aibodyeditor.net', signal: new AbortController().signal });
      expect(result).toMatchObject({ mode, intensity: 60 });
      if (focus) expect(result.focus).toBe(focus);
      else expect(result).not.toHaveProperty('focus');
      expect(new Uint8Array(await result.file.arrayBuffer())).toEqual(bytes);
      expect(close).toHaveBeenCalledOnce();
      expect(fetchMock.mock.calls[1][0].href).toBe(`https://aibodyeditor.net/api/body-edit/${id}/image?continue=1`);
    });

  test('rejects a saved focus that conflicts with its mode before loading image bytes', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(Response.json({ jobId: id, status: 'succeeded', result: {
      mode: 'slim', intensity: 60, focus: 'legs', imageUrl: `/api/body-edit/${id}/image`,
    } }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(loadSavedBodyEdit({ jobId: id, origin: 'https://aibodyeditor.net', signal: new AbortController().signal })).rejects.toThrow(/focus/i);
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  test('stores only an owner-bound job reference and prevents previous result recovery', () => {
    const tab = storage(); tab.setItem('body-editor-job', 'old result');
    queueSavedBodyEdit(id, 'owner', tab, 1000);
    expect(readSavedBodyEdit('owner', tab, 1001)).toBe(id);
    expect(tab.getItem('body-editor-job')).toBeNull();
    expect([...tab.values.values()].map(value => JSON.parse(value))).toEqual([{ ownerId: 'owner', jobId: id, createdAt: 1000 }]);
    clearSavedBodyEdit(tab); expect(readSavedBodyEdit('owner', tab, 1001)).toBeNull();
  });
  test.each(['other', 'guest'])('rejects and clears a reference after account change to %s', owner => {
    const tab = storage(); queueSavedBodyEdit(id, 'owner', tab, 1000);
    expect(readSavedBodyEdit(owner, tab, 1001)).toBeNull(); expect(tab.values.size).toBe(0);
  });
  test.each([999, 301000])('rejects future or expired references at %s', now => {
    const tab = storage(); queueSavedBodyEdit(id, 'owner', tab, 1000);
    expect(readSavedBodyEdit('owner', tab, now)).toBeNull();
  });
  test('ignores malformed optional storage and rejects invalid queue inputs', () => {
    const tab = storage(); tab.setItem('body-editor-continue-work', '{');
    expect(readSavedBodyEdit('owner', tab)).toBeNull();
    expect(() => queueSavedBodyEdit('../foreign', 'owner', tab)).toThrow();
    expect(() => queueSavedBodyEdit(id, 'guest', tab)).toThrow();
    const unavailable = { getItem: vi.fn(() => { throw new Error('denied'); }), setItem: vi.fn(() => { throw new Error('denied'); }), removeItem: vi.fn(() => { throw new Error('denied'); }) };
    expect(readSavedBodyEdit('owner', unavailable)).toBeNull();
    expect(() => queueSavedBodyEdit(id, 'owner', unavailable)).toThrow();
  });
});
