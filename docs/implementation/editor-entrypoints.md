# Homepage and topic-page entry points

The homepage introduces AI Body Editor, its editing modes and pricing. `/body-editor` provides a body-reshaping guide with photo preparation advice, examples, limitations and FAQs. The topic page uses the same editor as the homepage; it does not expose a separate manual editor or additional region sliders.

The header groups published topic pages under Tools. Its desktop disclosure uses native `details` and `summary` so tool links remain in server-rendered HTML. The mobile menu shows the same Tools group. Keyword anchors, footer links, canonical URLs and sitemap paths are retained.

JSON-LD describes one AI Body Editor application with a shared `@id`. Each topic page has its own WebPage, FAQ and breadcrumb data. A planned free edit is not emitted as an available Offer; configured credit-pack offers still come from the existing public-offer data.

Both entry points reuse `UploadDropzone`, with Slim, Muscle, Proportions and Breast choices and three intensity levels. Selection previews the original locally; explicit submission uses the shared authenticated Rabbit editing API. The uploader displays cost/trial information, pending/error states, real result comparison and private download.

Topic pages provide relevant examples and guidance while using the same editing flow. The clothed bust guide defaults to Breast. Authentication, atomic trial/credit charging, failure refunds, recoverable jobs and private result storage are described in `body-edit-rabbit.md` and verified in TEST-CATALOG section 31.

Waist Slimmer and Leg Lengthener now use fixed, server-validated targets rather than the general mode controls. Their settings, buttons, sample context, outline and provider prompts match the selected body area; blank extra instructions do not remove the target. See [focused editor tools](focused-editor-tools.md).

Verification covers desktop and mobile navigation, photo preview and mode selection, page-specific content, and SSR metadata and links. Run `editor-entrypoints.spec.ts` with `E2E_SKIP_CLEANUP=true`: this public-page suite creates no users and needs no database cleanup.

## Inline example actions — released 2026-11-29

The Before & after gallery keeps its inline draggable comparisons. Each large card offers **Use example**, which loads the original photo and its recipe directly into the editor, and **Use on my photo**, which applies the recipe to the user's photo. Large cards do not have an additional preview dialog entry.

The small top strip retains **View example** and **Use on my photo**. Its thumbnail and View example open a larger comparison dialog. Below the comparison, **Use example** and **Use on my photo** appear side by side. Opening or dismissing the dialog preserves the current editor photo/settings. Using the example loads its original and recipe (including topic focus) and closes the dialog. Using the user's photo applies the same recipe and closes the dialog; it preserves an existing local/generated photo, or opens the system picker directly from the click when the editor is empty or showing a sample. All example actions remain disabled during generation; viewing or selecting examples never generates or charges credits.

Large-gallery actions are compact, single-row buttons with no arrow icon. They fit beside each other at the four-column breakpoint and narrow mobile widths, while the external top-strip actions remain unchanged.

This follow-up was released as Worker `04252143-73a8-4c17-a4cb-237eae48c662`. Five local Edge regressions, typecheck, production build and Wrangler dry-run passed. Production Edge confirmed the 1280/1024/390/320 layouts and opening the system picker from the modal, loading the chosen photo and applying its recipe. Business APIs were mocked, with no generation or payment. Evidence: `test-results/example-actions-production.json`; test browsers were closed.

Released with all pending changes as Worker `c0b6b72e-83a6-4bfe-93db-5f19c662b627`. Production Microsoft Edge checks passed for both entry points, cancellation/focus restoration and the mobile dialog. The browser guest-session initialization was mocked for this display check; no generation or payment was submitted. Evidence: `test-results/final-all-production-smoke.json` and the accompanying pricing/mobile screenshots. The test browser was closed.

## Previous direct use of example photos — 2026-11-29, released

The example strip's thumbnail and the preview dialog's **Use example photo** action load the original half of the existing example asset into the shared editor with the example's mode, intensity and instructions. The saved result is labeled as an example, not a newly generated output. No generation or credit operation occurs until the user explicitly submits. Preview remains non-destructive, and **Use on my photo** preserves local/generated photos while opening the picker when the editor is empty or showing a sample. All example actions remain disabled during processing.

After local typecheck/build and three focused Edge checks passed, the user explicitly authorized deployment. Released the same verified build as Worker version `a332475e-c61d-43e6-88db-8980f1d401d1`, replacing `ff5ae65a-adb9-4b5a-8cba-f8e8d54af35f`. Wrangler dry-run passed; the current three-pack Stripe IDs and existing runtime secrets were preserved. No Stripe catalog changes, payment tests or real image generation were performed. Deployment log: `test-results/example-photo-production-deploy.log`.

The focused production Edge check passed (31.6 seconds): both thumbnail and preview-dialog actions load the original image with the correct settings, with no automatic generation request. Backend APIs were mocked for this UI check; no production account or balance was changed. Log: `test-results/example-photo-production-e2e.log`.
