# AI Body Editor Stripe payments

## Production configuration

Target Stripe account: `acct_1Ugca3GelOOAaEaP`. Target Cloudflare Worker: `aibodyeditor`, canonical origin `https://aibodyeditor.net`.

| Plan | USD price | Credits | Photo edits | Stripe live Price |
| --- | --- | --- | --- | --- |
| `bodyStarter` | $4.99 | 200 | 20 | `price_1UgecXGelOOAaEaPYDXhy967` |
| `bodyPro` (recommended) | $9.99 | 1,000 | 100 | `price_1UgecZGelOOAaEaP20uMaU0r` |
| `bodyUltimate` | $29.99 | 4,000 | 400 | `price_1UgecbGelOOAaEaPshMb3YaQ` |

All three packs are one-time purchases; credits do not expire. Each photo edit costs 10 credits. Pro is the only recommended pack. Definitions live in `config/body-credit-packs.ts`, with runtime Price IDs supplied through Wrangler vars. Template plans remain for historical compatibility but cannot be purchased through the product checkout API.

`STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` are Worker secrets. `.env.stripe.local` is Git-ignored and is only a provisioning input; it is deliberately not automatically loaded into local app development. Hosted Checkout does not require the publishable key in the browser. Keep local/sandbox keys and prices separate from live configuration. Restricted keys are preferred: runtime requires Customers read/write, Prices read and Checkout Sessions read/write. Provisioning additionally requires account read, Products/Prices write and Webhook Endpoints management.

Run `node --import tsx scripts/setup-stripe-live.ts` for an account capability check. Add `--apply` to reuse/create the approved products, prices and webhook. The script verifies the exact account, saves returned values to the ignored file, and never logs secret values. It does not submit payments.

For price changes, use `--apply --prices-only` to prepare versioned Products and Prices without changing the webhook. Copy all returned Price IDs into source Wrangler vars, build, and deploy with Wrangler; existing Worker secrets are retained. Only after the new deployment is live, run `--apply --retire-previous` to archive previous Products/Prices belonging to this app and its replaced plans. The script validates every current offer before archiving any old resource. Historical orders keep their original amount and purchased-credit snapshot.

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
- `node scripts/manual/stripe-live-smoke.mjs` creates a dedicated generated test user, opens the configured real hosted Checkout pages in Microsoft Edge, checks actual Stripe expiry callbacks, and confirms the credit balance did not change. It does not enter payment details or submit a charge. After success it deletes only its generated customer/user; expired Stripe sessions remain as audit records. On a failure it retains the receipt for diagnosis and expires any open test sessions. Do not run it under the current user instruction reserving payment tests for themselves.

## Release record — 2026-11-28

- User requested stopping further payment testing and will perform payment acceptance personally. No further test runs or live charges are authorized by this task continuation.
- Deployed Worker version: `daaf7e2d-4332-419e-b8d7-90a7688a5741`; previous version: `62862267-143e-47ad-a079-824b45256924`.
- 48 payment unit tests, typecheck and production Cloudflare build passed. Edge UI suite: 6/6 locally and 6/6 on production.
- Both live USD prices and hosted Checkout pages verified. Actual expiry callbacks reached the signed production endpoint and canceled the matching unpaid orders; balances remained unchanged. Invalid signatures returned 400. Existing Worker secrets were retained; temporary deployment secrets and local verification credentials were removed.
- Production charge completion has not been performed. Paid credit delivery, duplicate notifications and transient failures are covered by signed fixtures/unit tests. A sandbox card completion requires separate sandbox credentials; a real paid purchase can be performed manually from the public pricing section.
- Local receipts and screenshots are under ignored `test-results/stripe/`; these contain no keys, passwords or login cookies.

## Three permanent credit packs — 2026-11-28

- Released the production configuration shown above as Worker version `e9709334-17d4-4390-bf93-0b953308ad1e`, replacing `b7ee5a53-ffb3-4c97-9826-22523d476c28`.
- Homepage pricing, editor purchase options and SEO offers use the same three plans. Pro is the only recommended choice; all three are one-time purchases with no expiration. Existing balances and historical order snapshots remain unchanged.
- Created new versioned live Stripe Products/Prices, validated their amounts/credits and deployed their IDs as Worker vars. Existing secrets and webhook were retained. Archived the previous $5/100-credit and $15/400-credit Products/Prices only after confirming the new page was live.
- `pnpm typecheck` and `pnpm build` passed. The production build retains non-blocking bundle-size warnings. A brief Microsoft Edge inspection at `https://aibodyeditor.net/#pricing` confirmed all three cards, amounts, counts, expiration wording and Pro emphasis. Closed the task tab immediately afterward.
- No Checkout sessions, payment tests, charges, generation runs or user-account mutations were performed. The user handles payment acceptance personally. Updated existing test expectations without executing them.
- Local logs: ignored `test-results/three-packs-typecheck.log`, `three-packs-build.log`, `three-packs-deploy.log`, `three-packs-stripe-setup.log` and `three-packs-stripe-retire.log`.

## Dedicated pricing page — 2026-11-28

- Added public SSR `/pricing` with complete three-pack cards, Pro emphasis, credit-use explanation, shared benefits and six pricing FAQs. All data continues to come from the approved pack configuration. Stripe Products/Prices and fulfillment are unchanged.
- Header desktop/mobile Pricing, credit balance, footer, dashboard plan links and payment retry destinations now point to `/pricing`. Homepage `#pricing` is a compact preview linking to the complete page. Anonymous purchases preserve `/pricing?buy=planId` through sign-in, then focus the selected pack without automatically initiating Checkout.
- Added central SEO metadata, canonical `https://aibodyeditor.net/pricing`, current offers and visible FAQ structured data, plus the sitemap whitelist entry. English and Chinese copy are kept together in the locale dictionaries.
- Released Worker version `26972da3-352c-4788-acca-d0681c08e860`, replacing `e9709334-17d4-4390-bf93-0b953308ad1e`. Typecheck and production build passed (existing non-blocking bundle-size warnings). Local Cloudflare preview confirmed 200/SSR/SEO; brief Microsoft Edge inspection confirmed the production layout. The public sitemap includes the page. Preview stopped and task-created browser tab closed.
- No payment/E2E tests, Checkout sessions or Stripe API changes. Existing UI test expectations were updated only. Receipts: ignored `test-results/pricing-page-*.log` and `test-results/pricing-page-*.json`.

## Pricing promotional banner — 2026-11-28

- Added the user's explicitly requested advertising copy above the plan cards in a prominent primary-color banner: EN “More powerful features. The lowest prices online.”; ZH “功能更强、价格全网最低！”. This records the requested promotional wording, not a verified competitor-comparison result.
- Released Worker version `316a4235-8068-4192-bdc0-9bce80d7a328`. Typecheck/build passed; production HTML returned the banner. No payment tests or Stripe configuration changes. Logs: ignored `test-results/pricing-claim-*.log`.

## Pricing layout cleanup — 2026-11-28

- Preserved the requested promotional text and changed it to plain purple typography without button-like background, padding, rounded container or shadow.
- Consolidated common benefits into one line; removed repeated card benefits, descriptions, the extra benefits section and bottom trial block. Retained prices, edit counts, unit prices, credits and purchase buttons. Reduced FAQ to three short questions; its JSON-LD uses the same items.
- Released Worker version `2c2c52b2-4805-45a2-bbda-c85ac34832be`. Typecheck/build passed; Microsoft Edge confirmed the deployed layout and the task tab was closed. No payment tests or Stripe changes. Logs: ignored `test-results/pricing-cleanup-*.log`.

## Homepage pricing entry — 2026-11-28

- Removed homepage plan-preview cards. The existing `#pricing` anchor now contains a short one-time/never-expire explanation and a localized “View pricing” link to `/pricing`. Full plan comparison and purchase controls remain on the dedicated pricing page.
- Removed individual offers from homepage JSON-LD to match its visible content; the pricing page retains the three configured offers. English and Chinese copy were updated together.
- Released Worker version `e7cd01f3-0fe2-429e-9adc-fdce0bbe0661`. `pnpm typecheck`, `pnpm build` and `git diff --check` passed. Microsoft Edge confirmed the compact homepage layout and followed its link to the three-plan pricing page; the task tab was closed immediately afterward.
- No payment tests, Checkout sessions or Stripe changes. Logs: ignored `test-results/home-pricing-entry-*.log`.
