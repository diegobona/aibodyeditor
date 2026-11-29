# Focused editing tools

## Homepage muscle targets — released 2026-11-29

Published with all pending changes in Worker `bc06eb52-1208-4d16-890c-3172c05c8ac2`. The checks below were completed locally before release.

The homepage keeps its general mode controls and adds the same muscle target controls below them when Muscle is selected. Explicit muscle selections submit `muscle`, `arms`, `shoulders` or `abs` through the existing single/batch focus path. Switching general modes clears inherited focus, while selecting a muscle or shoulder example supplies its matching focus. Existing mixed-area example instructions remain unscoped until a specific muscle area is chosen, which clears the inherited recipe. No backend, charging, storage or schema changes are needed.

The mixed-recipe state is explicit: ordinary extra instructions do not remove a selected muscle target, including after finishing a batch and choosing a new photo. Typecheck and build passed. Seven related local Edge checks passed; after the state fix, the three homepage checks passed again on the final build (6.5 seconds), including that batch-to-single boundary and legacy mixed-example continuation. Logs: `test-results/home-muscle-targets-typecheck.log`, `home-muscle-targets-build.log`, `home-muscle-targets-e2e.log`, and `home-muscle-boundary-e2e.log`. Screenshot: `test-results/homepage-muscle-targets.png`. Business requests were mocked; no real generation or payment occurred. Task Edge and preview were closed.

## Slimming, muscle and bust extension — released 2026-11-29

This release extends fixed scopes to Skinny Filter, AI Muscle Generator and Breast Expansion. Their entry defaults are `slim`/60, `muscle`/60 and `breast`/40 respectively. The general homepage and Body Editor retain their four mode controls. Existing waist and leg scopes are unchanged.

Muscle Generator has four radio choices: **Athletic build**, **Arms**, **Shoulders** and **Abs**. These submit `muscle`, `arms`, `shoulders` and `abs`, all with mode `muscle`. Their actions are **Add muscle**, **Build arms**, **Define shoulders** and **Define abs**. The page keeps only its real athletic-build and shoulders-only cases; the shoulder-and-waist combination is not presented as a focused muscle example. EN/ZH hero, steps, tips and FAQs describe direct area selection, optional instructions and the shared batch flow. Existing screenshot metadata, alt text, URLs and SSR/SEO wiring remain intact.

`BODY_EDIT_FOCUS_MODES` now validates eight scopes, and `MUSCLE_EDIT_FOCI` supplies the four muscle choices. Each new scope retains numeric strength and excludes unrelated areas even when extra instructions are blank or conflicting. Slimming targets waist, abdomen, upper arms and thighs while preserving height and bust size. Arms and shoulders are separate targets. Abs enhances only already visible abdominal definition: it does not uncover skin, draw muscles onto fabric or narrow the waist. Breast focuses on clothed bust fullness and retains the effective high-strength volume-reconstruction instruction. The existing request hash, credit checks, refunds, private metadata, recovery and history handoff support these scopes without new migrations or database round trips.

Local verification passed: **268 backend checks in five files**, **42 outline checks**, typecheck and production build. **12 local Edge checks** cover single/batch requests, continued edits, example selection, all muscle targets, SSR metadata and the existing waist/leg flows. Switching from a shoulder example to another muscle area clears that example's area-specific instructions. The shoulder example and its gallery label use the shoulder target; the general homepage keeps its four modes. The abs outline marks only the core area and does not invent a preview of muscle detail.

Logs: `test-results/expanded-topic-focus-unit.log`, `expanded-tools-typecheck.log`, `expanded-tools-build.log` and `expanded-tools-e2e.log`. Screenshots include `focused-tool-muscle-initial.png`, `focused-tool-slim-local.png` and `focused-tool-breast-local.png`. Providers and business requests were mocked; no real generation or payment occurred.

Deployed with explicit user authorization to `aibodyeditor.net` as Worker version `371a6927-0384-4f4d-84c2-3531be11967e`, replacing `6811a9c7-1791-47d3-837f-a178fb526e3d`. Wrangler dry-run passed; existing Stripe prices and runtime bindings were retained. Deployment log: `test-results/expanded-tools-production-deploy.log`.

Production Edge display verification passed for all three pages in one reused tab (17.106 seconds): dedicated targets, sliders, actions and real-case lists, including the shoulder example's target change. No generation or payment requests were sent; the task browser was closed. Log: `test-results/expanded-tools-production-display.log`. The initial temporary check clicked before hydration; using the existing guest-session readiness wait resolved that check without product changes.

## Historical waist and leg release — 2026-11-29

The deployment and checks below apply to the earlier waist/leg release only, not to the local extension above.

The waist and leg topic pages use the shared editor with a fixed `focus` defined in `config/editing-topics.ts`: `waist` requires `slim`, and `legs` requires `proportions`. Their upload guidance, settings title, strength label, result labels and single/batch buttons use matching EN/ZH copy. The four general mode controls are omitted on these two pages; other tools remain available through Tools. Each page retains its relevant real example and the option to use its original photo.

`focus` is separate from optional instructions. Both single and batch FormData submit it, and the API rejects unknown or mismatched focus before credit reservation. The provider prompt uses a dedicated scope and numeric strength target instead of the generic mode's extra body-area goals. Waist requests preserve arms, legs, hips and chest; leg requests preserve body widths and do not include waist slimming. Extra instructions can refine the focused edit but cannot remove its scope. Blank instructions retain the same target.

The purple outline uses the same focused region: waist-only deformation excludes limbs and hips; leg-only deformation changes vertical proportions without narrowing the waist. It remains an illustrative guide, not a generated-image preview or a guarantee of unchanged pixels.

Focus is retained for continued edits, example settings and batch requests. Paid jobs store it in existing debit metadata and read it with the existing job query; no database migration or extra database round trip is required. Guest recovery retains it in the existing browser recovery record. Scoped requests use the v3 request hash; older general requests preserve their prior hashes and prompts. Existing costs, refunds, ownership checks, private results and ZIP handling remain shared.

Existing page URLs, SSR, canonical/OG URLs and sitemap entries are unchanged. Topic instructions, how-to steps and FAQs now describe the default focused behavior instead of asking users to load an example to activate it.

Validation passed: 452 related backend/provider/recovery unit checks across ten files, 34 geometry checks, typecheck, production build, Wrangler dry-run, and five targeted local Edge checks with mocked backend responses. These verify direct uploads, blank instructions, examples, continued editing, batch focus/cost labels, unchanged general homepage modes and SSR/SEO. No real generation or payment is part of verification.

Released with explicit user authorization as Worker `ed93d162-44d3-459d-ac4c-006c458284a1`, replacing `a332475e-c61d-43e6-88db-8980f1d401d1`. Existing Stripe configuration and runtime secrets were retained. No database migration was needed. Logs: `test-results/topic-focus-unit-summary.md`, `focused-tools-typecheck.log`, `focused-tools-build.log`, `focused-tools-e2e.log`, and `focused-tools-production-deploy.log`.

Production Edge display check passed (18.4 seconds), reusing one tab for both pages. Confirmed H1, fixed target, specific strength labels, absence of the four general mode controls, relevant example and correct submit label after loading the example. All account APIs were mocked and writes were blocked; no generation or payment occurred. Edge was closed. Log: `test-results/focused-tools-production-display.log`.
