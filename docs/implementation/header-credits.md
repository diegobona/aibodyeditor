# Header credit balance

Signed-in users see their credit balance beside the account controls in the public site header. Desktop includes the credit label; compact screens show a coin icon and amount with an accessible label. Zero is displayed normally. Loading and retry states are distinct from a zero balance. Selecting the balance opens the localized homepage pricing section.

The header and editor share the account hook. Editor balance changes and refunds update all mounted views; a verified fulfilled purchase requests a fresh balance, and returning to a visible tab refreshes it. Responses stay scoped to their account, and older requests cannot overwrite newer local balance updates.

This change does not reset or increase existing balances. The server's welcome grant remains 10 credits once per account, recorded under `body_edit_trial:<userId>`. Linking Google to an existing account preserves that account's ledger; it does not grant another welcome bonus. The guest trial is a separate browser-bound allowance.

The header initializes the same account endpoint already used by the editor, so eligible accounts can receive their existing one-time welcome grant when they first open a page containing the header. The server serializes the initialization and checks the existing grant record.

Validation follows the user's preference for limited checks: typecheck, build and a brief visual inspection with mocked display data; no real payment or generation requests and no account balance adjustments.

Released to `https://aibodyeditor.net` on 2026-11-28 as Worker version `b7ee5a53-ffb3-4c97-9826-22523d476c28`. Typecheck and production build passed. Microsoft Edge confirmed the deployed header at 1280, 390 and 320 px using intercepted account responses: zero balance is visible and links to `/#pricing`. Screenshots are saved under ignored `test-results/header-credits/`; the temporary browser was closed. This display inspection does not exercise actual payment fulfillment.
