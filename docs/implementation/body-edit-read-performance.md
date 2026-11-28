# Body editor read performance

Account and saved-image reads use the request's existing PostgreSQL connection. The deployed Hyperdrive configuration disables query caching so balances and task states remain current.

- Account initialization reads the user and welcome-credit ledger in one query. Previously granted accounts return the current balance directly. First-time grants still recheck the ledger inside the original locked transaction.
- Task lookups read the owner, task and balance together without a write lock. Completed tasks and unexpired processing tasks return immediately. Expired processing tasks enter the original locked transaction, recheck the latest state, and refund only when still eligible. Guest lookups follow the same pattern.
- Authorization, account bans, ownership, image retention, credit reservation and refund rules remain enforced. Private results retain `Cache-Control: private, no-store`.
- The account hook combines concurrent reads, reuses successful reads for 30 seconds, and preserves the displayed balance during background refresh. Explicit edit/refund/payment refreshes bypass this freshness window.
- A loaded result Blob is shared within the current batch for inline display, enlarged comparison and ZIP packaging. It is not persisted or shared across accounts.
- Completed edits remain visible in the current workspace, but are not restored on the next page load. The brand link opens the default homepage with a new workspace; saved server results remain in My works.
- Session recovery retains unresolved submitted edits only. A batch with unresolved requests retains its other rows for progress context; reloading reconciles submitted requests without posting them again. As before, local files are not persisted and unsubmitted queued photos cannot resume after a full reload.

Account and image responses expose numeric `Server-Timing` phases (`auth`, `account` or `ownership`/`storage`, plus `total`). These timings contain no account IDs, storage paths or credentials, and distinguish server work from network transfer.

The 2026-11-28 real-network observation found slow static-resource delivery on the local browser's network path, including CDN cache hits, while anonymous configuration/session GETs were about 0.2–0.3 seconds. The machine had a local proxy enabled. This does not measure authenticated balance/image server latency or establish that the proxy alone caused the delay. Read-path changes were separately verified with mocked PostgreSQL, API and Edge regression checks.
