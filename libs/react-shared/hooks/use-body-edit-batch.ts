import { useEffect, useRef, useState } from 'react';
import {
  BODY_EDIT_BATCH_CONCURRENCY, BODY_EDIT_BATCH_MAX_FILES, bodyEditConfig, type BodyEditIntensity, type BodyEditMode,
} from '../../../config/body-editor';
import type { BodyEditView } from './use-body-edit';
import { refreshBodyEditAccounts } from './use-body-edit-account';
import { normalizeBodyEditFocus, type BodyEditFocus } from '../../../config/body-editor-focus';

export type BodyEditBatchSettings = { mode: BodyEditMode; intensity: BodyEditIntensity; instructions: string; focus?: BodyEditFocus };
export type BodyEditBatchItem = {
  requestId: string;
  name: string;
  status: 'queued' | 'processing' | 'checking' | 'succeeded' | 'failed' | 'uncertain' | 'skipped';
  pilot?: true;
  result?: BodyEditView;
  errorCode?: string;
  refunded?: boolean;
  submittedAt?: number;
  hidden?: boolean;
  focus?: BodyEditFocus;
};
type Batch = {
  owner: string;
  items: BodyEditBatchItem[];
  files: Map<string, File>;
  settings?: BodyEditBatchSettings;
  unitCost: number;
  running: boolean;
};
type Snapshot = Pick<Batch, 'owner' | 'items' | 'running'>;
type Outcome = Pick<BodyEditBatchItem, 'status' | 'result' | 'errorCode' | 'refunded'>;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const storageKey = (owner: string) => 'body-edit-batch:' + owner;
const timeoutMs = bodyEditConfig.timeoutMs + bodyEditConfig.resultTimeoutMs + 30_000;
const haltCodes = new Set(['UNAUTHORIZED', 'FORBIDDEN', 'INVALID_ORIGIN', 'PRICE_CHANGED', 'INSUFFICIENT_CREDITS', 'NOT_CONFIGURED', 'RATE_LIMITED', 'SESSION_UNAVAILABLE']);
const prechargeCodes = new Set([...haltCodes, 'INVALID_INPUT', 'INVALID_INSTRUCTIONS']);
const wait = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));
const needsRecovery = (item: BodyEditBatchItem) => item.status === 'processing' || item.status === 'checking' || item.status === 'uncertain';

function readBatch(owner: string): BodyEditBatchItem[] {
  try {
    const raw = sessionStorage.getItem(storageKey(owner));
    if (!raw) return [];
    const items = JSON.parse(raw) as BodyEditBatchItem[];
    if (!Array.isArray(items)) return [];
    const restored = items.map<BodyEditBatchItem>(item => {
      if (!uuid.test(item.requestId) || typeof item.name !== 'string') throw new Error('INVALID_BATCH');
      if (item.pilot && (item.status !== 'succeeded' || item.requestId !== item.result?.jobId)) throw new Error('INVALID_PILOT');
      if (item.status === 'succeeded') {
        const jobId = item.result?.jobId;
        if (!jobId || !uuid.test(jobId) || item.result?.result?.imageUrl !== '/api/body-edit/' + jobId + '/image'
          || item.result.result.downloadUrl !== item.result.result.imageUrl + '?download=1') throw new Error('INVALID_RESULT');
        return item;
      }
      if (item.status === 'failed' || item.status === 'skipped') return item;
      if (item.status === 'queued') return { ...item, status: 'skipped' };
      if (item.status === 'processing' || item.status === 'checking' || item.status === 'uncertain') return { ...item, status: 'uncertain' };
      throw new Error('INVALID_BATCH');
    });
    // Completed work belongs in My works. Only unresolved requests restore the editor.
    if (!restored.some(needsRecovery)) {
      sessionStorage.removeItem(storageKey(owner));
      return [];
    }
    return restored;
  } catch { return []; }
}

async function requestItem(batch: Batch, item: BodyEditBatchItem, submit: boolean): Promise<Outcome> {
  const headers = new Headers({ 'X-Body-Edit-Account': batch.owner });
  let form: FormData | undefined;
  if (submit) {
    const file = batch.files.get(item.requestId);
    if (!batch.settings || !file) return { status: 'skipped' };
    form = new FormData();
    form.set('requestId', item.requestId);
    form.set('image', file, file.name);
    form.set('mode', batch.settings.mode);
    form.set('intensity', String(batch.settings.intensity));
    if (batch.settings.instructions) form.set('instructions', batch.settings.instructions);
    if (item.focus) form.set('focus', item.focus);
    headers.set('X-Body-Edit-Cost', String(batch.unitCost));
  }
  try {
    const response = await fetch(submit ? '/api/body-edit' : '/api/body-edit?requestId=' + item.requestId, {
      method: submit ? 'POST' : 'GET', credentials: 'same-origin', cache: 'no-store', headers, body: form,
      signal: AbortSignal.timeout(submit ? timeoutMs : 30_000),
    });
    const body = await response.json();
    if (response.ok && body.status === 'succeeded' && uuid.test(body.jobId) && body.result?.imageUrl && body.result?.downloadUrl) {
      let focus: BodyEditFocus | undefined;
      try { focus = normalizeBodyEditFocus(body.result.focus ?? item.focus, body.result.mode); }
      catch { /* Optional scope hints must not block reconciliation. */ }
      return { status: 'succeeded', result: { ...body, result: { ...body.result, ...(focus ? { focus } : {}) } } };
    }
    if (response.status === 202 && body.status === 'processing') return { status: 'processing' };
    const code = typeof body.error?.code === 'string' ? body.error.code : 'NETWORK';
    if (body.error?.refunded === true && uuid.test(body.jobId)) return { status: 'failed', errorCode: code, refunded: true };
    if (submit && !body.jobId && prechargeCodes.has(code)) return { status: 'failed', errorCode: code };
    return { status: 'uncertain', errorCode: code };
  } catch { return { status: 'uncertain', errorCode: 'NETWORK' }; }
}

/** Photos stay in memory. Recovery only looks up jobs the user already confirmed. */
export function useBodyEditBatch(accountId?: string) {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const current = useRef<Batch | null>(null);
  const owner = useRef(accountId);
  owner.current = accountId;
  const isCurrent = (batch: Batch) => current.current === batch && owner.current === batch.owner;

  function publish(batch: Batch) {
    if (!isCurrent(batch)) return;
    setSnapshot({ owner: batch.owner, items: [...batch.items], running: batch.running });
    try {
      if (batch.items.some(needsRecovery)) sessionStorage.setItem(storageKey(batch.owner), JSON.stringify(batch.items));
      else sessionStorage.removeItem(storageKey(batch.owner));
    } catch { /* Memory still tracks the confirmed requests when storage is unavailable. */ }
  }

  async function run(batch: Batch) {
    if (!isCurrent(batch) || batch.running) return;
    batch.running = true;
    publish(batch);
    let halted = false;

    async function processItem(item: BodyEditBatchItem) {
      const submit = item.status === 'queued';
      const submittedAt = item.submittedAt ?? Date.now();
      const activeItem: BodyEditBatchItem = { ...item, status: submit ? 'processing' : 'checking', submittedAt, errorCode: undefined };
      batch.items = batch.items.map(row => row.requestId === item.requestId ? activeItem : row);
      publish(batch); // Claim and persist each request before another worker can select it.
      const started = Date.now();
      let outcome: Outcome;
      try {
        outcome = await requestItem(batch, activeItem, submit);
        if (!isCurrent(batch)) return;
        // A lost POST response can mean a charge already happened. Only GETs
        // are used from this point forward, including after refresh or reconnect.
        if (submit && outcome.status === 'uncertain') outcome = await requestItem(batch, activeItem, false);
        while (isCurrent(batch) && Date.now() - started < timeoutMs
          && (outcome.status === 'processing' || (outcome.errorCode === 'NOT_FOUND' && Date.now() - started < 12_000))) {
          await wait(3_000);
          if (!isCurrent(batch)) return;
          outcome = await requestItem(batch, activeItem, false);
        }
        if (!isCurrent(batch)) return;
        if (outcome.status === 'processing') outcome = { status: 'uncertain' };
        if (outcome.errorCode === 'NOT_FOUND' && Date.now() - submittedAt > timeoutMs) {
          outcome = { status: 'skipped', errorCode: 'NOT_FOUND' };
        }
      } catch {
        outcome = { status: 'uncertain', errorCode: 'NETWORK' };
      }
      if (!isCurrent(batch)) return;
      // Other requests can finish or queued photos can be removed while this one waits.
      batch.items = batch.items.map(row => row.requestId === item.requestId ? { ...row, ...outcome } : row);
      if (outcome.status === 'uncertain') halted = true;
      if (outcome.status === 'failed' && outcome.errorCode && haltCodes.has(outcome.errorCode)) {
        halted = true;
        batch.items = batch.items.map(other => other.status === 'queued' ? { ...other, status: 'skipped' } : other);
      }
      publish(batch);
      refreshBodyEditAccounts();
    }

    async function submitQueued() {
      while (isCurrent(batch) && !halted) {
        const item = batch.items.find(row => row.status === 'queued');
        if (!item) return;
        await processItem(item);
      }
    }

    // Query every previously sent request once in this run. A request that stays
    // uncertain must never be selected again by another worker in the same run.
    const recovering = batch.items.filter(item => item.status === 'uncertain');
    let recoveryIndex = 0;
    async function checkPrevious() {
      while (isCurrent(batch) && recoveryIndex < recovering.length) {
        const item = recovering[recoveryIndex++];
        await processItem(item);
      }
    }

    try {
      await Promise.all(Array.from({ length: BODY_EDIT_BATCH_CONCURRENCY }, checkPrevious));
      if (isCurrent(batch) && !halted) {
        await Promise.all(Array.from({ length: BODY_EDIT_BATCH_CONCURRENCY }, submitQueued));
      }
    } finally {
      batch.running = false;
      publish(batch);
    }
  }

  useEffect(() => {
    if (!accountId) { current.current = null; setSnapshot(null); return; }
    const batch: Batch = { owner: accountId, items: readBatch(accountId), files: new Map(), unitCost: 0, running: false };
    current.current = batch;
    publish(batch);
    if (batch.items.some(item => item.status === 'uncertain')) void run(batch);
    return () => { current.current = null; };
  }, [accountId]);

  function start(files: readonly File[], settings: BodyEditBatchSettings, unitCost: number, balance: number,
    saved?: { file?: File; name: string; result: BodyEditView }) {
    const batch = current.current;
    if (!batch || !isCurrent(batch) || batch.running || batch.items.some(item => item.status === 'uncertain') || !files.length
      || !Number.isSafeInteger(unitCost) || unitCost <= 0 || !Number.isFinite(balance) || balance < files.length * unitCost) return false;
    if (files.length + (saved ? 1 : 0) > BODY_EDIT_BATCH_MAX_FILES) return false;
    try { normalizeBodyEditFocus(settings.focus, settings.mode); } catch { return false; }
    if (files.some(file => !file.size || file.size > bodyEditConfig.maxInputBytes || !(bodyEditConfig.allowedMimeTypes as readonly string[]).includes(file.type))) return false;
    batch.items = [];
    batch.files.clear();
    if (saved) {
      const requestId = saved.result.jobId;
      batch.items.push({ requestId, name: saved.name, status: 'succeeded', pilot: true, result: saved.result });
      if (saved.file) batch.files.set(requestId, saved.file);
    }
    batch.unitCost = unitCost;
    batch.settings = { ...settings };
    const additions = files.map(file => {
      const requestId = crypto.randomUUID();
      batch.files.set(requestId, file);
      return { requestId, name: file.name, status: 'queued' as const, ...(settings.focus ? { focus: settings.focus } : {}) };
    });
    batch.items = [...batch.items, ...additions];
    void run(batch);
    return true;
  }

  function checkStatus() {
    const batch = current.current;
    if (batch && batch.items.some(item => item.status === 'uncertain')) void run(batch);
  }

  function reset() {
    const batch = current.current;
    if (!batch || !isCurrent(batch) || batch.running || batch.items.some(item => item.status === 'uncertain')) return false;
    batch.items = [];
    batch.files.clear();
    batch.settings = undefined;
    publish(batch);
    return true;
  }

  function removeQueued(requestId: string) {
    const batch = current.current;
    if (!batch || !isCurrent(batch) || !batch.items.some(row => row.requestId === requestId && row.status === 'queued')) return;
    batch.items = batch.items.filter(row => row.requestId !== requestId);
    batch.files.delete(requestId);
    publish(batch);
  }

  const visible = snapshot && accountId === snapshot.owner ? snapshot : null;
  const batch = current.current;
  function originalFile(requestId: string) {
    if (batch && isCurrent(batch)) return batch.files.get(requestId);
  }
  return { items: visible?.items ?? [], running: visible?.running ?? false, start, reset, checkStatus, removeQueued, originalFile };
}
