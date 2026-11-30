# Local changes release — 2026-11-30

The user explicitly requested deploying the navigation adjustment and all preceding local changes together. Cloudflare deployment `f1d343ab-1cba-4ede-82a8-ae5f7c136d9e` serves Worker version `390452cf-347a-4c68-bc53-d033e84885fe` at 100% on https://aibodyeditor.net. Deployment time: 2026-11-30 00:00:28 Asia/Shanghai. Previous version: `04252143-73a8-4c17-a4cb-237eae48c662`.

## Published behavior

- Primary navigation: Home, AI Muscle Generator, Waist Slimmer, More tools, Pricing, with matching expanded mobile order.
- Only Google sign-in remains active; retired email/password UI, recovery and provider configuration are retained as commented code. Direct retired authentication endpoints are blocked.
- Anonymous trial issuance and new generation are disabled, retaining original-owner access to historical guest results until expiry.
- New accounts receive 15 credits once. Existing grants and balances are preserved. Each edit remains 10 credits.
- The editor uses direct Google sign-in, then the actual account balance, and Buy credits when the next edit/batch is unaffordable. Login does not automatically generate an edit.
- Compact purchase dialog: three side-by-side desktop packs plus the first-time Mini offer; small phones use pack selection. Prices and first-purchase limits remain unchanged.

The local checkout configuration correction was in ignored local environment files. Production already had the Stripe secret names and four Price IDs configured. The local environment file was not uploaded. No schema migration, balance adjustment or provider/model change was part of this release. Existing production secrets were preserved with normal Wrangler deployment behavior; `--keep-vars` preserved remote variables.

## Verification

Current product typecheck and build passed using matching Turbo cache entries. The release ran 222 isolated unit tests and 24 related Edge scenarios. A local Wrangler proxy crash interrupted the first browser run; the affected cases passed after restarting. Dialog geometry checks now await fonts and opening animations before measuring. No product patch was necessary during release verification.

Dry-run succeeded, and deployment inventory confirmed the new version at 100%. Ten public production URLs returned 200. Real production API checks confirmed generation availability, cost 10, guest allowance 0, guest-session rejection, email-login rejection and the correct Google authorization/callback host.

Four production dialog scenarios and the Google sign-in page passed with simulated business responses. Remaining duplicate browser tests were stopped in favor of a focused Edge smoke test using the real anonymous session: desktop/mobile navigation, welcome copy, editor CTA and Google-only sign-in passed. Image downloads were excluded from that focused check. No real payment, generation or completed Google consent/signup was performed.

Evidence is saved under ignored `test-results/all-local-release-*`. Test-created Edge sessions and the temporary Workers preview were closed; the user's existing local development server was preserved.
