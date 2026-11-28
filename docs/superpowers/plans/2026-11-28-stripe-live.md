# Stripe live payments implementation plan

> **For agentic workers:** Follow the project's Spec → Code → Verify → Test → Green workflow. Preserve existing unrelated working changes. Execute in this chat; review with a focused subagent.

**Goal:** Enable real Stripe Checkout payments for AI Body Editor on account `acct_1Ugca3GelOOAaEaP`, with authenticated purchase verification and idempotent credit delivery.

**Architecture:** Keep payment logic in `libs/payment`, offers in `config`, and TanStack routes as adapters. Use Stripe-hosted Checkout and signed raw-body webhooks; the return page reads payment/fulfillment state without granting credits. Only TanStack exists in this repository.

**Tech stack:** TanStack Start, PostgreSQL/Hyperdrive, Cloudflare Workers, Stripe Node SDK, Vitest, Playwright with Microsoft Edge.

## Tasks

- [ ] Record acceptance scenarios in `tests/e2e/TEST-CATALOG.md` before implementation.
- [ ] Read credentials only from ignored `.env.stripe.local`; verify the Stripe account ID and live capability before mutations. Do not log credentials or use the plugin's unrelated connected account.
- [ ] Replace template public offerings with body-edit credit packs after price preference; expose only configured offers to checkout. Use runtime price IDs and one source for displayed prices and credits.
- [ ] Harden `libs/payment/providers/stripe.ts`: validate price/currency, idempotent session creation, gate fulfillment on paid status, handle delayed success/failure and expiry, correlate session/order/user/amount, retain purchased credit snapshot and retry-safe credit ledger behavior.
- [ ] Harden TanStack initiate and verify routes: authenticate and enforce ownership/provider/plan; remove request-lifetime expiration timer; handle pending settlement and callback retry on the return page with EN/ZH translations.
- [ ] Create an idempotent local setup script to check the target account, reuse/create products/prices and webhook, and persist credentials/price IDs in ignored local configuration. Never charge a real payment as an automated test.
- [ ] Test signing, unpaid/async states, mismatched orders, duplicate/retried credit delivery and authorization with focused unit/API tests. Walk the UI using Edge, then write focused E2E against its actual DOM.
- [ ] Run `pnpm typecheck`, `pnpm build`, related tests and Cloudflare preview; inspect SSR/SEO for altered offer copy. Deploy and verify live Checkout/webhook setup when credentials and pricing are available. Report any external blocker precisely.

## Acceptance

Unauthenticated purchase requires sign-in. Only the chosen product's configured packs can be bought. Displayed amount matches Stripe amount; redirects use the configured site origin. Success is shown only for the signed-in purchaser and confirmed fulfillment. Unpaid/failed/expired sessions never grant credits. Repeated successful notifications grant once, and failed delivery can be retried. No secret is emitted into client assets, source control, logs or chat.

## Confirmed production details

- Delivery completed: production Worker version `daaf7e2d-4332-419e-b8d7-90a7688a5741`. User will perform payment acceptance personally and requested no further payment testing. No real payment was submitted.
- User approved $5 / 100 credits (10 edits) and $15 / 400 credits (40 edits).
- Canonical production return origin is `https://aibodyeditor.net`, never an inbound Host/Origin header.
- Runtime credentials are Cloudflare Worker secrets; live credentials stay separate from local/sandbox testing.
- Credit balance and purchase ledger are one database transaction, protected by `credit_transaction_purchase_order_id_idx`. The ledger is the fulfillment marker; an order marked paid without a ledger remains processing and is repaired on webhook retry.
- Verify the existing unique index before release. No schema migration should be needed.
- Preserve current user work and existing production functionality; verify the complete candidate build. Prior production version: `62862267-143e-47ad-a079-824b45256924`. Do not reset to stale Git HEAD, which predates existing production changes.
