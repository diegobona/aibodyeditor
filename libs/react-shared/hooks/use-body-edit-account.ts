import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react';

type Account = { ownerId: string; balance: number; bonusGranted: boolean; welcomeCredits: number };
type Snapshot = { account: Account | null; refreshing: boolean; error: boolean };
type Entry = {
  snapshot: Snapshot;
  listeners: Set<() => void>;
  revision: number;
  updatedAt: number;
  request?: Promise<Account | null>;
  refreshAgain: boolean;
};
const ACCOUNT_FRESH_MS = 30_000;
const empty: Snapshot = { account: null, refreshing: false, error: false };
const accounts = new Map<string, Entry>();
const serverSnapshot = () => empty;

function entryFor(id: string): Entry {
  let entry = accounts.get(id);
  if (!entry) {
    entry = { snapshot: empty, listeners: new Set(), revision: 0, updatedAt: 0, refreshAgain: false };
    accounts.set(id, entry);
  }
  return entry;
}

function publish(entry: Entry, patch: Partial<Snapshot>) {
  entry.snapshot = { ...entry.snapshot, ...patch };
  entry.listeners.forEach(listener => listener());
}

function loadAccount(id: string, entry: Entry, force = false): Promise<Account | null> {
  if (entry.request) {
    // A fulfillment/refund notification must get a read started after that event.
    if (force) entry.refreshAgain = true;
    return entry.request;
  }
  if (!force && entry.snapshot.account && !entry.snapshot.error && Date.now() - entry.updatedAt < ACCOUNT_FRESH_MS) {
    return Promise.resolve(entry.snapshot.account);
  }
  publish(entry, { refreshing: true, error: false });
  entry.request = Promise.resolve().then(async () => {
    let result: Account | null = null;
    do {
      entry.refreshAgain = false;
      const revision = entry.revision;
      try {
        const response = await fetch('/api/body-edit/account', {
          method: 'POST', credentials: 'same-origin', cache: 'no-store', signal: AbortSignal.timeout(30_000),
        });
        const body = await response.json();
        if (!response.ok || body.ownerId !== id || !Number.isFinite(body.balance) || typeof body.bonusGranted !== 'boolean') {
          throw new Error('ACCOUNT_UNAVAILABLE');
        }
        if (accounts.get(id) !== entry) return null;
        // An earlier HTTP read cannot undo a newer balance returned by an edit.
        if (entry.revision === revision) {
          entry.updatedAt = Date.now();
          publish(entry, { account: body as Account, error: false });
        }
        result = entry.snapshot.account;
      } catch {
        if (accounts.get(id) !== entry) return null;
        if (entry.revision === revision) {
          publish(entry, { error: true });
          result = null;
        } else result = entry.snapshot.account;
      }
    } while (entry.refreshAgain && entry.listeners.size > 0);
    return result;
  }).finally(() => {
    entry.request = undefined;
    if (accounts.get(id) === entry) publish(entry, { refreshing: false });
  });
  return entry.request;
}

/** Refresh mounted account displays after confirmed fulfillment; no payment is initiated. */
export function refreshBodyEditAccounts(): void {
  if (typeof window === 'undefined') return;
  accounts.forEach((entry, id) => {
    if (entry.listeners.size > 0) void loadAccount(id, entry, true);
  });
}

/** Account-scoped shared state keeps the header and editor on the same balance. */
export function useBodyEditAccount(accountId?: string, authPending = false) {
  const owner = useRef(accountId);
  owner.current = accountId;
  const subscribe = useCallback((listener: () => void) => {
    if (!accountId) return () => {};
    const entry = entryFor(accountId);
    entry.listeners.add(listener);
    return () => {
      entry.listeners.delete(listener);
      // Preserve Strict Mode's immediate re-subscription, but discard logout data.
      queueMicrotask(() => {
        if (!entry.listeners.size && accounts.get(accountId) === entry) accounts.delete(accountId);
      });
    };
  }, [accountId]);
  const getSnapshot = useCallback(() => accountId ? entryFor(accountId).snapshot : empty, [accountId]);
  const state = useSyncExternalStore(subscribe, getSnapshot, serverSnapshot);

  const refresh = useCallback(async () => {
    if (!accountId || owner.current !== accountId) return null;
    return loadAccount(accountId, entryFor(accountId), true);
  }, [accountId]);

  useEffect(() => {
    if (!accountId || authPending) return;
    const read = () => { void loadAccount(accountId, entryFor(accountId)); };
    const visible = () => { if (document.visibilityState === 'visible') read(); };
    read();
    window.addEventListener('focus', read);
    document.addEventListener('visibilitychange', visible);
    return () => {
      window.removeEventListener('focus', read);
      document.removeEventListener('visibilitychange', visible);
    };
  }, [accountId, authPending]);

  const setBalance = useCallback((balance: number) => {
    if (!accountId || owner.current !== accountId || !Number.isFinite(balance)) return;
    const entry = accounts.get(accountId);
    if (!entry?.snapshot.account) return;
    entry.revision += 1;
    entry.updatedAt = Date.now();
    publish(entry, { account: { ...entry.snapshot.account, balance, bonusGranted: false }, error: false });
  }, [accountId]);

  return {
    account: state.account,
    loading: Boolean(accountId) && !state.account && (state.refreshing || !state.error),
    refreshing: state.refreshing,
    error: state.error,
    refresh,
    setBalance,
  };
}
