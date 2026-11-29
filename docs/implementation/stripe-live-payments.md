# AI Body Editor Stripe payments

## Latest presentation release — 2026-11-29

Worker `c0b6b72e-83a6-4bfe-93db-5f19c662b627` retains the four configured Prices and once-per-account Mini enforcement below. Pro now displays **Popular**, Ultimate **Best Value**, and the main cards and purchase options state **4K high-resolution edits**. The underlying editor now uses the native `nano-banana-2` fixed-4K adapter. Production Edge verified all four prices, quantities, labels and the Mini banner; no Checkout or payment was started. Evidence: `test-results/final-all-production-smoke.json` and `final-all-production-pricing.png`.

## Current production four-pack revision — released 2026-11-29

Worker `bc06eb52-1208-4d16-890c-3172c05c8ac2` publishes all pending changes and supersedes the earlier Mini proposal below:

| Plan | USD price | Credits | Photo edits |
| --- | ---: | ---: | ---: |
| `bodyStarter` | $3.99 | 100 | 10 |
| `bodyPro` (recommended) | $8.99 | 500 | 50 |
| `bodyUltimate` | $18.99 | 2,000 | 200 |
| `bodyMini` | $0.99 | 50 | 5 |

All four are one-time purchases with nonexpiring credits. Mini is limited to one purchase per account and shows **First-time only**; the other three remain repeatable. Pro is the only recommendation, with Mini below the three main cards. Registration grants 30 credits once and every edit costs 10. Fixed-consumption configuration includes `gpt-image-2.5` at 10 credits and retains `gpt-image-2.5-1k` for compatibility.

The four live Prices were provisioned in account `acct_1Ugca3GelOOAaEaP`, verified against shared amounts and credits, and configured in source and generated Wrangler configuration. Existing Worker secrets were retained. Starter uses `price_1Uh16wGelOOAaEaPutq9kVfN`, Pro `price_1Uh170GelOOAaEaPzlehsnIf`, Ultimate `price_1Uh171GelOOAaEaPuQrBxjNe`, and Mini `price_1Uh173GelOOAaEaPwbqPnXfo`.

Production migration `libs/database/migrations/body-mini-once.sql` adds a partial unique index reserving one Mini order per user across pending, paid and refunded states. Paid/refunded accounts receive `OFFER_ALREADY_USED`; pending purchases resume the same Checkout, including concurrent clicks. Confirmed expired sessions release the reservation. The authenticated GET `/api/payment/initiate` exposes only the current user's eligibility. The UI replaces an already-used Mini purchase button with its used status. Stripe product metadata records the limit; enforcement is in the application and database.

Six superseded products were archived after the new website passed its production display check. Stripe refuses to archive a product's default Price, so those Prices remain attached to archived products for history; the website uses only the four current IDs. The retirement script now handles this restriction. Receipt: `test-results/all-pending-stripe-retire-complete.log`.

Paid orders keep the amount and credits saved at purchase. Offline signed-event checks confirm that previous Starter 500-credit, Pro 1,500-credit and Ultimate 4,000-credit purchases still receive those full quantities after the current plan quantities decrease. Existing balances are not recalculated, and fulfillment retains its duplicate-delivery protection.

Verification: earlier four-pack checks passed (58 tests); the final once-only change passed 27 checkout/configuration/database checks and 14 webhook checks. Typecheck, build and Wrangler dry-run passed. All four focused local Edge cases passed, including a rerun after fixing Mini focus restoration. The production read-only Edge pricing check passed. No real Checkout session, payment or image generation was initiated. Logs: `mini-once-unit.log`, `mini-once-webhook-unit.log`, `mini-once-typecheck.log`, `mini-once-build.log`, `mini-once-e2e.log`, `mini-once-focus-e2e.log`, `all-pending-production-deploy.log`, and `all-pending-production-display.log`, all under `test-results/`.

## Superseded local Mini proposal — 2026-11-29, never deployed

This section records the earlier $1.99 proposal and its checks. The current local offer is the four-pack revision above.

Added `bodyMini`: **$1.99 / 100 credits / 10 photo edits**, one-time with nonexpiring credits. It is a normal pack that can be purchased repeatedly; there is no first-purchase restriction. The existing $4.99 / 50-edit, $9.99 / 150-edit (recommended), and $19.99 / 400-edit plans are unchanged, as are the 10-credit edit cost and 30-credit registration grant.

The pricing page keeps its three main cards and places Mini in a compact **Just a few photos?** banner below them, using the same purchase flow. `creditsConfig.publicOffer.packs` appends `{ key: 'mini', planId: 'bodyMini' }`; `config/payment.ts` already includes the shared plans, so the checkout whitelist, order snapshot and credit fulfillment need no new mechanism. Signed payment events grant the purchased 100 credits from the order snapshot, with existing duplicate-delivery protection.

`STRIPE_PRICE_BODY_MINI` is documented in `env.example` and remains empty. No live Stripe Product/Price has been created, no Worker variable or secret has changed, and this addition has not been deployed. Until a real Price ID is supplied, the server rejects Mini Checkout before creating an order or a session. Do not substitute a main-pack Price ID.

For a separately authorized release, the existing `scripts/setup-stripe-live.ts --apply --prices-only` workflow automatically includes Mini through `Object.values(bodyCreditPlans)`. It reuses the three unchanged offers and provisions the Mini product/price with lookup key `aibodyeditor_bodyMini_199_100_usd`, then saves the returned real ID as `STRIPE_PRICE_BODY_MINI` in the ignored provisioning file. Supply that returned ID to the release configuration before deployment. Mini is additive; its release does not require retiring the three main packs. The setup script was not run for this local change.

Local offline checks passed: **49 tests across five files**, covering unchanged main offers and welcome credits, Mini's empty/configured environment mapping, checkout whitelist and server-owned price/credit snapshot, signed completion events, and existing fulfillment idempotency. Log: `test-results/mini-pack-unit.log`. Typecheck and production build also passed (`mini-pack-typecheck.log`, `mini-pack-build.log`). All Stripe calls and persistence were mocked; no real Checkout session, payment, generation or account mutation occurred. Focused Edge display and purchase-entry checks are recorded in `tests/e2e/TEST-CATALOG.md`.

## Previous released offer — 2026-11-29 (superseded)

After local verification, the user explicitly authorized deployment. The website and live Stripe catalog now use these quantities and prices:

| Plan | USD price | Credits | Photo edits |
| --- | ---: | ---: | ---: |
| `bodyStarter` | $4.99 | 500 | 50 |
| `bodyPro` (recommended) | $9.99 | 1,500 | 150 |
| `bodyUltimate` | $19.99 | 4,000 | 400 |

All remain one-time purchases with nonexpiring credits and 10 credits per edit. Pricing cards, purchase options, unit prices and structured offers derive from the shared configuration. EN/ZH metadata and descriptions use the new counts.

Provisioned versioned Stripe Products/Prices using `--apply --prices-only`, updated all three source Wrangler Price IDs, rebuilt and deployed Worker version `ff5ae65a-adb9-4b5a-8cba-f8e8d54af35f`, replacing `ec88e25f-d727-4fc4-90da-7b3e32a6d24f`. Existing runtime secrets, webhook and historical order snapshots are retained. The user handles payment acceptance; no payment tests or Checkout sessions were initiated.

Typecheck, production build and Wrangler dry-run passed. The focused Microsoft Edge production display check passed (9.2 seconds): all three prices, edit and credit quantities, only Pro recommended, one-time payment and nonexpiring credits were visible. JavaScript was disabled, no write requests occurred, and Edge was closed. Logs: `test-results/revised-packs-stripe-setup.log`, `revised-packs-release-build.log`, `revised-packs-release-dry-run.log`, `revised-packs-production-deploy.log`, and `revised-packs-production-display.log`.

Previous Products/Prices remain active in Stripe but are no longer selected by the website. Automatic approval review rejected the retirement command before execution because deactivation could affect historical checkout links and required separate explicit authorization. No retry or workaround was attempted; retirement is pending user authorization and is not required for the completed release.

## Previous production configuration (historical)

Target Stripe account: `acct_1Ugca3GelOOAaEaP`. Target Cloudflare Worker: `aibodyeditor`, canonical origin `https://aibodyeditor.net`.

| Plan | USD price | Credits | Photo edits | Stripe live Price |
| --- | --- | --- | --- | --- |
| `bodyStarter` | $4.99 | 500 | 50 | `price_1UgoVnGelOOAaEaPWJHBOApY` |
| `bodyPro` (recommended) | $9.99 | 1,500 | 150 | `price_1UgoVpGelOOAaEaPwA9knBjL` |
| `bodyUltimate` | $19.99 | 4,000 | 400 | `price_1UgoVsGelOOAaEaPQ4qZscnH` |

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

- Released the original three-pack configuration ($4.99 / 20 edits, $9.99 / 100 edits, $29.99 / 400 edits) as Worker version `e9709334-17d4-4390-bf93-0b953308ad1e`, replacing `b7ee5a53-ffb3-4c97-9826-22523d476c28`.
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
