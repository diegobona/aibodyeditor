import { describe, expect, test, vi } from 'vitest';
import { createBodyEditRepository } from '../../../libs/credits/body-edit-repository';
import { createBodyGuestRepository } from '../../../libs/credits/body-guest-repository';

const now = new Date('2026-11-28T12:00:00Z');
const account = { id: 'owner', banned: false, credit_balance: '20' };
const job = {
  id: 'job', user_id: 'owner', guest_id: 'guest:owner', request_id: 'request', input_hash: 'hash',
  mode: 'slim', intensity: '70', model: 'unit', status: 'succeeded', cost_credits: '10',
  result_key: 'private-result', result_mime_type: 'image/png', error_code: null, refunded: false,
  created_at: now, updated_at: now, deadline_at: new Date(now.getTime() + 180_000),
};
const expired = { ...job, status: 'processing', deadline_at: new Date(now.getTime() - 1) };
const failed = { ...expired, status: 'failed', error_code: 'TIMEOUT', refunded: true };
const joined = (row = job, credit_balance = '20') => ({ ...row, account_id: account.id, banned: false, credit_balance });

// Only mocked clients: these tests never open a PostgreSQL connection.
function fixture(responses: Record<string, unknown>[][]) {
  const remaining = [...responses];
  const query = vi.fn(async (_sql: string, _values?: unknown[]) => {
    const rows = remaining.shift();
    if (!rows) throw new Error('Unexpected database query');
    return { rows };
  });
  const release = vi.fn();
  const pool = { connect: vi.fn(async () => ({ query, release })) };
  const withFresh = vi.fn(async <T>(fn: () => Promise<T>): Promise<T> => fn());
  const options = { dialect: 'pg' as const, pool, withFresh };
  return { paid: createBodyEditRepository(options), guest: createBodyGuestRepository(options), query, release, pool, withFresh };
}

function expectReadOnly(f: ReturnType<typeof fixture>, count = 1) {
  expect(f.query).toHaveBeenCalledTimes(count);
  expect(f.release).toHaveBeenCalledTimes(count);
  expect(f.withFresh).not.toHaveBeenCalled();
  for (const [sql] of f.query.mock.calls) {
    expect(sql).toMatch(/^SELECT /);
    expect(sql).not.toMatch(/FOR UPDATE|BEGIN|COMMIT|pg_advisory/i);
  }
}

describe('PostgreSQL account and image read shortcuts', () => {
  for (const method of ['get', 'getByRequest'] as const) {
    test(`${method} restores optional scope from the existing unlocked metadata join`, async () => {
      for (const edit_metadata of [JSON.stringify({ focus: 'waist' }), { focus: 'waist' }]) {
        const f = fixture([[{ ...joined(), edit_metadata }]]);
        expect((await f.paid[method]('owner', 'lookup', now)).job.focus).toBe('waist');
        expectReadOnly(f);
        expect(f.query.mock.calls[0][0]).toContain("t.id = 'body_edit_debit:' || j.id AND t.user_id = j.user_id");
      }
      for (const edit_metadata of [undefined, '{', JSON.stringify({ focus: 'legs' }), JSON.stringify({ focus: '__proto__' })]) {
        const f = fixture([[{ ...joined(), edit_metadata }]]);
        expect((await f.paid[method]('owner', 'lookup', now)).job).not.toHaveProperty('focus');
        expectReadOnly(f);
      }
    });

    for (const status of ['succeeded', 'failed', 'processing']) {
      test(`${method} reads ${status} and its current balance in one unlocked query`, async () => {
        const f = fixture([[joined({ ...job, status })]]);
        expect(await f.paid[method]('owner', 'lookup', now)).toMatchObject({
          job: { id: 'job', status, userId: 'owner' }, balance: 20, reused: true,
        });
        expectReadOnly(f);
        expect(f.query.mock.calls[0]).toEqual([
          expect.stringContaining(`j.user_id = u.id AND j.${method === 'get' ? 'id' : 'request_id'} = $2`),
          ['owner', 'lookup'],
        ]);
        expect(f.query.mock.calls[0][0]).toContain('WHERE u.id = $1');
      });
    }

    test(`${method} distinguishes a missing account, a ban, and an unowned job`, async () => {
      for (const [rows, code] of [
        [[], 'UNAUTHORIZED'],
        [[{ account_id: 'owner', banned: true, id: null }], 'FORBIDDEN'],
        [[{ account_id: 'owner', banned: false, id: null }], 'NOT_FOUND'],
      ] as const) {
        const f = fixture([[...rows]]);
        await expect(f.paid[method]('owner', 'foreign', now)).rejects.toMatchObject({ code });
        expectReadOnly(f);
      }
    });

    test(`${method} rechecks overdue work under locks and refunds only once`, async () => {
      const f = fixture([
        [joined(expired)], [], [account], [expired], [], [{ ...account, credit_balance: '30' }], [],
        [failed], [{ ...account, credit_balance: '30' }], [], [joined(failed, '30')],
      ]);
      expect(await f.paid[method]('owner', 'lookup', now)).toMatchObject({ job: { status: 'failed', refunded: true }, balance: 30 });
      expect(await f.paid[method]('owner', 'lookup', now)).toMatchObject({ job: { status: 'failed', refunded: true }, balance: 30 });
      expect(f.withFresh).toHaveBeenCalledTimes(1);
      const sql = f.query.mock.calls.map(([text]) => text);
      expect(sql.filter(text => text.startsWith('UPDATE "user"'))).toHaveLength(1);
      expect(sql.filter(text => text.startsWith('INSERT INTO credit_transaction'))).toHaveLength(1);
      expect(sql).toContain('BEGIN');
      expect(sql).toContain('COMMIT');
      expect(sql.some(text => text.includes('FOR UPDATE'))).toBe(true);
      expect(f.release).toHaveBeenCalledTimes(3);
    });

    test(`${method} preserves a completion committed before the expiry lock`, async () => {
      const f = fixture([[joined(expired)], [], [account], [job], [account], []]);
      expect(await f.paid[method]('owner', 'lookup', now)).toMatchObject({ job: { status: 'succeeded', refunded: false }, balance: 20 });
      expect(f.withFresh).toHaveBeenCalledTimes(1);
      expect(f.query.mock.calls.some(([sql]) => /^(UPDATE|INSERT)/.test(sql))).toBe(false);
    });
  }

  test('a previously claimed bonus reads the latest balance without a lock or new connection context', async () => {
    const f = fixture([[{ ...account, welcome_claimed: true }], [{ ...account, credit_balance: '10', welcome_claimed: true }]]);
    expect(await f.paid.initializeAccount('owner', now)).toEqual({ balance: 20, bonusGranted: false, welcomeCredits: 15 });
    expect(await f.paid.initializeAccount('owner', now)).toEqual({ balance: 10, bonusGranted: false, welcomeCredits: 15 });
    expectReadOnly(f, 2);
    expect(f.query.mock.calls[0][1]).toEqual(['owner', 'body_edit_trial:owner']);
  });

  test('account reads still reject missing or banned owners before any grant', async () => {
    for (const [rows, code] of [
      [[], 'UNAUTHORIZED'],
      [[{ ...account, banned: true, welcome_claimed: true }], 'FORBIDDEN'],
    ] as const) {
      const f = fixture([[...rows]]);
      await expect(f.paid.initializeAccount('owner', now)).rejects.toMatchObject({ code });
      expectReadOnly(f);
    }
  });

  test('first welcome credits keep the atomic grant and ledger transaction', async () => {
    const before = { ...account, credit_balance: '0' };
    const after = { ...account, credit_balance: '15' };
    const f = fixture([[{ ...before, welcome_claimed: false }], [], [before], [], [], [after], [], [after], [], [{ ...after, welcome_claimed: true }]]);
    expect(await f.paid.initializeAccount('owner', now)).toEqual({ balance: 15, bonusGranted: true, welcomeCredits: 15 });
    expect(await f.paid.initializeAccount('owner', now)).toEqual({ balance: 15, bonusGranted: false, welcomeCredits: 15 });
    expect(f.withFresh).toHaveBeenCalledTimes(1);
    const sql = f.query.mock.calls.map(([text]) => text);
    expect(sql.filter(text => text.startsWith('UPDATE "user"'))).toHaveLength(1);
    expect(sql.filter(text => text.startsWith('INSERT INTO credit_transaction'))).toHaveLength(1);
    expect(sql.at(-2)).toBe('COMMIT');
    expect(f.query.mock.calls.find(([text]) => text.startsWith('UPDATE "user"'))?.[1]).toEqual([15, now, 'owner']);
    expect(f.query.mock.calls.find(([text]) => text.startsWith('INSERT INTO credit_transaction'))?.[1]).toEqual([
      'body_edit_trial:owner', 'owner', 'bonus', '15', '15', 'body_edit_trial', expect.any(String), now,
    ]);
  });

  test('a legacy ten-credit grant remains claimed without a retroactive top-up', async () => {
    const f = fixture([[{ ...account, credit_balance: '10', welcome_claimed: true }]]);
    expect(await f.paid.initializeAccount('owner', now)).toEqual({ balance: 10, bonusGranted: false, welcomeCredits: 15 });
    expectReadOnly(f);
    expect(f.query.mock.calls[0][0]).toContain('EXISTS (SELECT 1 FROM credit_transaction WHERE id = $2)');
    expect(f.query.mock.calls[0][1]).toEqual(['owner', 'body_edit_trial:owner']);
  });

  test('a competing welcome grant is rechecked after acquiring the user lock', async () => {
    const f = fixture([[{ ...account, welcome_claimed: false }], [], [account], [{ id: 'body_edit_trial:owner' }], [account], []]);
    expect(await f.paid.initializeAccount('owner', now)).toEqual({ balance: 20, bonusGranted: false, welcomeCredits: 15 });
    expect(f.withFresh).toHaveBeenCalledTimes(1);
    expect(f.query.mock.calls.some(([sql]) => /^(UPDATE|INSERT)/.test(sql))).toBe(false);
  });

  test('expiry fallback rechecks a newly banned account and rolls back', async () => {
    const f = fixture([[joined(expired)], [], [{ ...account, banned: true }], []]);
    await expect(f.paid.get('owner', 'job', now)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect(f.query.mock.calls.at(-1)?.[0]).toBe('ROLLBACK');
    expect(f.query.mock.calls.some(([sql]) => /^(UPDATE|INSERT)/.test(sql))).toBe(false);
  });
});

describe('PostgreSQL guest image read shortcuts', () => {
  for (const method of ['get', 'getByRequest'] as const) {
    for (const status of ['succeeded', 'failed', 'processing']) {
      test(`${method} reads ${status} without expiry writes or advisory locks`, async () => {
        const f = fixture([[{ ...job, status }]]);
        expect(await f.guest[method]('guest:owner', 'lookup', now)).toMatchObject({
          job: { status, userId: 'guest:owner', costCredits: 0 }, balance: 0, reused: true,
        });
        expectReadOnly(f);
        expect(f.query.mock.calls[0]).toEqual([
          `SELECT * FROM body_guest_edit WHERE guest_id=$1 AND ${method === 'get' ? 'id' : 'request_id'}=$2`,
          ['guest:owner', 'lookup'],
        ]);
      });
    }

    test(`${method} cannot read another guest's image`, async () => {
      const f = fixture([[]]);
      await expect(f.guest[method]('guest:other', 'lookup', now)).rejects.toMatchObject({ code: 'NOT_FOUND' });
      expectReadOnly(f);
    });

    test(`${method} retains locked expiry for a stale guest task`, async () => {
      const f = fixture([[expired], [], [], [], [failed], []]);
      expect(await f.guest[method]('guest:owner', 'lookup', now)).toMatchObject({ job: { status: 'failed', refunded: true }, balance: 0 });
      expect(f.withFresh).toHaveBeenCalledTimes(1);
      expect(f.query.mock.calls.some(([sql]) => sql.includes('pg_advisory_xact_lock'))).toBe(true);
      expect(f.query.mock.calls.some(([sql]) => sql.includes("status='processing' AND deadline_at<=$1"))).toBe(true);
      expect(f.query.mock.calls.at(-1)?.[0]).toBe('COMMIT');
      expect(f.release).toHaveBeenCalledTimes(2);
    });
  }
});
