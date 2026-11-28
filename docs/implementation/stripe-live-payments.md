# AI Body Editor Stripe payments

## Production configuration

Target Stripe account: `acct_1Ugca3GelOOAaEaP`. Target Cloudflare Worker: `aibodyeditor`, canonical origin `https://aibodyeditor.net`.

| Plan | USD price | Credits | Photo edits | Stripe live Price |
| --- | --- | --- | --- | --- |
| `bodyStarter` | $5 | 100 | 10 | `price_1UgcsiGelOOAaEaPZoUeAKLu` |
| `bodyPro` | $15 | 400 | 40 | `price_1UgcsjGelOOAaEaPeORIqSKL` |

Both packs are one-time purchases; credits do not expire. Each photo edit costs 10 credits. Definitions live in `config/body-credit-packs.ts`, with runtime Price IDs supplied through Wrangler vars. Template plans remain for historical compatibility but cannot be purchased through the product checkout API.

`STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` are Worker secrets. `.env.stripe.local` is Git-ignored and is only a provisioning input; it is deliberately not automatically loaded into local app development. Hosted Checkout does not require the publishable key in the browser. Keep local/sandbox keys and prices separate from live configuration. Restricted keys are preferred: runtime requires Customers read/write, Prices read and Checkout Sessions read/write. Provisioning additionally requires account read, Products/Prices write and Webhook Endpoints management.

Run `node --import tsx scripts/setup-stripe-live.ts` for an account capability check. Add `--apply` to reuse/create the approved products, prices and webhook. The script verifies the exact account, saves returned values to the ignored file, and never logs secret values. It does not submit payments.

After verification and `pnpm build`, run `node scripts/deploy-stripe-live.mjs`. It verifies the generated Worker target, uploads only the two Stripe runtime secrets alongside code, preserves existing secrets, and removes its temporary secret file. Price variables live in the source Wrangler config.

## Checkout and delivery

`POST /api/payment/initiate` requires authentication, checks the request origin when present, and accepts only a configured body-credit plan using Stripe. Prices, currency and credit quantities come from server configuration. The provider checks that Stripe's active Price matches the configured amount and currency. Adaptive currency pricing is disabled so the advertised USD price matches payment and reconciliation. Payment methods use Stripe's Dashboard-driven selection.

The local pending order stores the purchased credit quantity before Checkout is created. Customer and Checkout creation use idempotency keys. Stripe expires unpaid sessions after two hours; no long-lived timer is used inside a Worker request. Return URLs come from the configured origin, never client input.

Webhook endpoint: `https://aibodyeditor.net/api/payment/webhook/stripe` (`we_1UgcskGelOOAaEaPVAdhceFx`, API version `2026-11-18.endive`). Required events:

- `checkout.session.completed`
- `checkout.session.async_payment_succeeded`
- `checkout.session.async_payment_failed`
- `checkout.session.expired`

The handler verifies the raw body and Stripe signature before any state change. Only `payment_status=paid` grants credits. Session/order/user/plan/amount/currency must match the saved purchase. Failed and expired notifications update only pending orders, so late notifications cannot undo successful delivery. Invalid signatures return 400; transient processing failures return 500 for Stripe retries.

Credit balance and purchase ledger writes share a database transaction. `credit_transaction_purchase_order_id_idx` enforces one purchase entry per order, including concurrent deliveries. A paid order missing a credit ledger is retried safely; the saved purchase snapshot determines credits even after a pricing change. The return page never grants credits: authenticated `GET /api/payment/verify/stripe` restricts lookup to the purchaser and reports fulfilled only when both Stripe payment and the local purchase ledger exist.

Refunds remain an operator workflow: review usage and reconcile the money refund and credit balance together. This change does not automatically revoke credits for a refund issued independently in Stripe Dashboard. Existing AI-generation failure refunds continue to use the project's credit service.

## Verification

- `pnpm typecheck` and `pnpm build` (project pnpm 9.4.0).
- `node node_modules/vitest/vitest.mjs run tests/unit/payment`.
- Build then run `wrangler dev --port 7001 --local --host localhost` for Cloudflare preview, with `E2E_BASE_URL=http://localhost:7001`. Use an ignored `.dev.vars` with local/test credentials. The explicit local host avoids production custom-domain canonical redirects.
- `node node_modules/@playwright/test/cli.js test --config=tests/e2e/stripe-live.config.ts` uses Microsoft Edge only and never submits a live charge.
- `node scripts/manual/stripe-live-smoke.mjs` creates a dedicated generated test user, opens both real hosted Checkout pages in Microsoft Edge, checks actual Stripe expiry callbacks, and confirms the credit balance did not change. It does not enter payment details or submit a charge. After success it deletes only its generated customer/user; expired Stripe sessions remain as audit records. On a failure it retains the receipt for diagnosis and expires any open test sessions.

## Release record — 2026-11-28

- User requested stopping further payment testing and will perform payment acceptance personally. No further test runs or live charges are authorized by this task continuation.
- Deployed Worker version: `daaf7e2d-4332-419e-b8d7-90a7688a5741`; previous version: `62862267-143e-47ad-a079-824b45256924`.
- 48 payment unit tests, typecheck and production Cloudflare build passed. Edge UI suite: 6/6 locally and 6/6 on production.
- Both live USD prices and hosted Checkout pages verified. Actual expiry callbacks reached the signed production endpoint and canceled the matching unpaid orders; balances remained unchanged. Invalid signatures returned 400. Existing Worker secrets were retained; temporary deployment secrets and local verification credentials were removed.
- Production charge completion has not been performed. Paid credit delivery, duplicate notifications and transient failures are covered by signed fixtures/unit tests. A sandbox card completion requires separate sandbox credentials; a real paid purchase can be performed manually from the public pricing section.
- Local receipts and screenshots are under ignored `test-results/stripe/`; these contain no keys, passwords or login cookies.
