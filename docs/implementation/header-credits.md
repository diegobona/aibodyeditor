# Header credit balance

## Account-only editing and 15 welcome credits — released 2026-11-30

Published with navigation, Google-only authentication and the compact purchase dialog as Worker `390452cf-347a-4c68-bc53-d033e84885fe`. Existing user balances are unchanged. Production public configuration and disabled guest-session issuance were verified. See `all-local-changes-release-2026-11-30.md` for release evidence.

Supersedes the local 20-credit revision below. New accounts receive 15 ordinary credits once; each edit costs 10. `freeTrialEdits` is the whole number of edits affordable from that grant (1), not a separate guest allowance. Existing ledger IDs and balances are preserved.

Anonymous guest-session issuance and generation fallback are commented out in the HTTP boundary, server wiring and browser hook. The signed-out editor action opens Google authorization directly. The old guest repository, cookie parser and private-result read/recovery paths remain for historical results until expiry; they cannot authorize new generation. Public config reports `guestTrialEdits: 0`. EN/ZH public copy and SEO require sign-in and advertise 15 welcome credits. No balance migration is included.

Local checks passed: 242 unit checks (3 optional PostgreSQL integrations skipped), typecheck/build, 8 focused Edge cases, and 7 local Worker pages plus public config. No production accounts, provider requests or deployment were used. See `test-results/account-only-15-*` receipts.

## Welcome credit revision — 2026-11-29, superseded local proposal

`BODY_EDIT_WELCOME_CREDITS` is now 20, usable for two edits at 10 credits each. Account initialization and first-edit reservation share this configuration; the public account offer derives two edits from it. EN/ZH homepage, topic, pricing FAQ and sign-in copy use 20 credits. Existing once-only grant identifiers remain unchanged: historical 10/30-credit grants and current balances are preserved, with no top-up, clawback or production migration. The separate no-sign-in guest trial still allows one successful edit. This revision is not deployed.

Local validation passed: 215 unit checks, typecheck/build, five related Microsoft Edge cases across the main run and corrected SSR-selector rerun, and local Worker SSR/public-offer checks. Tests used an in-memory database or mocked account/provider responses; no real user balance, generation, payment or production deployment was changed. Receipts: `test-results/welcome-20-{unit,typecheck,build,e2e,copy-e2e}.log` and `welcome-20-cf-evidence.json`. Edge and temporary preview were closed.

## Welcome credits — released 2026-11-29

Published in Worker `bc06eb52-1208-4d16-890c-3172c05c8ac2` with all pending changes. The checks below were completed locally before release.

`BODY_EDIT_WELCOME_CREDITS` is now 30. Both account initialization and the first generation reservation read this value. English and Chinese signup copy, pricing FAQs and tool pages reflect 30 credits. The existing `body_edit_trial:<userId>` record remains the once-only grant key: accounts that already received 10 credits do not receive another grant or a top-up. No balance migration is included. Each edit still costs 10 credits, and the separate guest allowance remains one successful edit per browser.

Local validation passed: 221 existing and updated unit checks, typecheck, build, and 3 focused Microsoft Edge checks for public/SSR copy, the signup prompt and a mocked 30-credit welcome balance. No real registration, generation, payment or deployment was performed. Logs: `test-results/welcome-30-unit.log`, `welcome-30-typecheck.log`, `welcome-30-build.log` and `welcome-credit-e2e.log`. The temporary Edge session and local preview were closed.

## Original header release

Signed-in users see their credit balance beside the account controls in the public site header. Desktop includes the credit label; compact screens show a coin icon and amount with an accessible label. Zero is displayed normally. Loading and retry states are distinct from a zero balance. Selecting the balance opens the localized homepage pricing section.

The header and editor share the account hook. Editor balance changes and refunds update all mounted views; a verified fulfilled purchase requests a fresh balance, and returning to a visible tab refreshes it. Responses stay scoped to their account, and older requests cannot overwrite newer local balance updates.

This change does not reset or increase existing balances. The server's welcome grant remains 10 credits once per account, recorded under `body_edit_trial:<userId>`. Linking Google to an existing account preserves that account's ledger; it does not grant another welcome bonus. The guest trial is a separate browser-bound allowance.

The header initializes the same account endpoint already used by the editor, so eligible accounts can receive their existing one-time welcome grant when they first open a page containing the header. The server serializes the initialization and checks the existing grant record.

Validation follows the user's preference for limited checks: typecheck, build and a brief visual inspection with mocked display data; no real payment or generation requests and no account balance adjustments.

Released to `https://aibodyeditor.net` on 2026-11-28 as Worker version `b7ee5a53-ffb3-4c97-9826-22523d476c28`. Typecheck and production build passed. Microsoft Edge confirmed the deployed header at 1280, 390 and 320 px using intercepted account responses: zero balance is visible and links to `/#pricing`. Screenshots are saved under ignored `test-results/header-credits/`; the temporary browser was closed. This display inspection does not exercise actual payment fulfillment.
