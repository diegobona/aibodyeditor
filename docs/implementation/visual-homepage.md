# Homepage photo upload

The homepage opens with its single local photo uploader directly below a compact `AI Body Editor` h1. In `#home-hero`, the `#try` entry occupies the left column and the concept comparison occupies the right; on mobile, the uploader comes first. Explanatory content and examples follow below. The page retains `routeHead('home')` and SSR-visible body copy, meaningful image alt, FAQ answers and keyword links to published guides.

## Assets and disclosure

Six original AI-generated concept diptychs live in `apps/tanstack-app/public/examples/v2`. Each is 1536 × 1024 with two equal 768 × 1024 portrait panels. The left panel represents an original concept and the right panel a modest corresponding change. These are fictional adults, not customers or results from the application's editor. The concept label appears above the hero image and disclosures accompany the galleries. Actual prompts, provenance and encoding details are in `homepage-image-prompts.md`.

After the user flagged an apparently reversed Slim comparison, full-image and CSS inspection confirmed the source halves were correctly mapped but the original Slim contours were not clear enough. The active Slim primary now uses `slim-editorial-v2.webp`, an edit of our own original asset with more consistent right-side slimming. Hero, feature card, detail views, sample picker and original sample preview all share that manifest entry. The old asset remains archived. Other mode mappings are unchanged.

WebP files total about 1 MB. The hero is eager/high priority; later examples and detail views load lazily. Repeated uses of a file share the browser cache. PNG originals are stored outside public assets for provenance.

## Interaction and shared code

`config/body-editor.ts` supplies three concept mode IDs for the showcase and four editing mode IDs for the uploader, including Breast. `showcase-data.ts` maps the concept modes to asset paths. The framework-independent `libs/react-shared/components/photo-comparison.tsx` displays each appropriate half with CSS and clips the original half over the edited concept using a native range. Home/End and arrow keys operate the control; a focus ring identifies it. Initial photos and labels render on the server. Selecting a hero mode updates the photos, alt and short caption, and selects the same mode in the uploader. The hero pairs the title and uploader with the comparison, mode controls and concept disclosure.

At slider position 0, only the edited half is visible and the Original label is hidden. At 100, only the original half is visible and the Edited label is hidden. Both labels remain in their correct positions at intermediate values. This prevents a full single-side photo from displaying the other side's label.

The homepage coordinates mode and sample selection. The separate `#samples` section contains sample thumbnails. Its links and the example Preview links point to `#try`, returning to the same uploader at the top. A sample loads its original half into that preview, selects the mode, clears the previous local file and resets the file input so the same file may be chosen again. A valid local file replaces the sample and creates a blob URL; that URL is revoked on replacement/unmount. Clearing a sample removes it. JPG/PNG/WebP and the 10 MB limit remain unchanged.

Selecting a file or sample only creates a local preview. Explicit submission through Edit my photo sends the original to the authenticated AI editing API, with four modes and three intensities. The uploader provides sign-in without losing the selected photo, cost/trial information, pending/error states, actual result comparison and private download. Topic guides reuse this same flow. See `body-edit-rabbit.md` for the provider, job and credit lifecycle.

## Content and pricing

Sequence: hero uploader and concept comparison → three photo-led goals → sample picker → three supplementary concepts → two detail comparisons → preparation/privacy/steps → compact pricing state → FAQ → guide links and CTA. English copy is mirrored in Chinese; only English is routable. FAQ text still comes from the same translations as FAQPage JSON-LD. Native details allow expansion without JavaScript. Reduced-motion preferences disable smooth anchor scrolling.

The uploader states the configured 15-credit editing cost and one account trial. Configured paid packs, if any, obtain prices and credits from `public-offer.ts`, which also supplies JSON-LD. There are no fabricated reviews or ratings.

## Verification

Acceptance scenarios are recorded in TEST-CATALOG sections 27, 29 and 30. Public Playwright coverage uses `E2E_SKIP_CLEANUP=true` and exercises this homepage alongside shared-editor/SEO regressions. Browser walkthrough, typecheck, production build, SEO audit and a local Workers SSR preview are required before delivery.

Verified on 2026-10-14: the related E2E group passed 18/18 (10 homepage, 8 entrypoint regressions), typecheck and a fresh production build passed, and SEO audit passed for all four indexable pages. Desktop/mobile screenshots were inspected. Local Wrangler preview on port 7003 served `/` and `/body-editor` with the correct SSR titles and the new concept/caption content, and the WebP asset returned `image/webp`. The temporary preview was stopped after verification. Port 7002 already belonged to another project's worker, so it was not used as proof for this app. The build retains existing warnings for chunks exceeding 500 kB.

After the Slim correction on the same date: E2E passed 20/20 (12 homepage, 8 entrypoint), including source-half transforms, Home/End/50% label states and the shared asset across cards/closeups/samples. Fresh typecheck and build passed. Workers preview on 7003 returned the new source in SSR and image bytes with a matching SHA-256; it was stopped afterward. Updated desktop/mobile and three comparison-state screenshots are under `test-results/concept-direction`. TEST-CATALOG section 29 contains the complete record.

After moving the uploader to the hero on the same date: E2E passed 23/23 (15 homepage, 8 entrypoint), including complete upload controls in the first viewport at 320/390/768/1280, desktop left/right alignment, file preservation through both mode controls, and samples returning to the hero without writes. Fresh typecheck and build, SEO audit and Workers SSR preview passed. Desktop/mobile screenshots are under `test-results/upload-first-homepage`; TEST-CATALOG section 30 has the logs. The temporary Workers server was stopped and the browser viewport reset. The build retains the existing large-chunk warning.

After activating real editing on the same date: 34/34 related E2E tests passed (11 editing, 15 homepage, eight entrypoint), with mocked auth/provider responses. Four modes and three intensity controls remain within the upload-first layout; refreshed desktop/mobile screenshots are in `test-results/upload-first-homepage`. Fresh typecheck/build/SEO and Workers SSR/config preflight passed. One separate real Rabbit request produced an inspected Slim result. TEST-CATALOG section 31 records the scope and production configuration still required.

## Short homepage introduction — 2026-11-28

Reduced `home.hero.seoIntro` from 53 to 13 English words: “Slim your waist, define muscles, and adjust proportions. First edit free, no sign-up.” The Chinese dictionary mirrors the shorter copy. Detailed instructions remain in the existing how-it-works section and FAQ. The existing SSR paragraph, H1 and metadata are unchanged.

Released Worker version `d9a537d0-1091-48d8-9c1f-1280fda1583f`. Typecheck, production build and diff whitespace checks passed. Microsoft Edge confirmed the deployed introduction on one desktop line; the task tab was closed. Updated the existing copy-test expectations without running the E2E suite, in accordance with the user's request to avoid detailed tests. No payment or generation requests. Logs: ignored `test-results/home-hero-copy-*.log`.

## Upload-first homepage and concise copy — 2026-11-28

The homepage now displays the upload/editor before examples. Its empty-state primary button opens the local photo picker; once a photo exists, the existing authentication, credit and generation checks apply. Selecting a lower sample returns to the editor. The shared editor keeps accessible labels while removing duplicate visible labels, helper paragraphs and placeholder instructions.

Removed the duplicate mode-card section, three result-review cards, repeated photo-preparation block and long closing CTA. Retained a short three-step guide, the dedicated pricing-page entry, five concise FAQs and crawlable guide links. Homepage result cards keep before/after images, meaningful alt text, titles and settings; full custom prompts are available in native disclosures and remain unchanged for generation. Topic pages keep their existing sample position and full gallery descriptions. FAQ JSON-LD continues to use the visible FAQ data.

Released final Worker version `ef5acb79-b0e1-435e-a3b8-2a6ccc00bee1`. Final typecheck, Cloudflare build and diff checks passed. A brief Microsoft Edge inspection confirmed the deployed upload-first layout, active upload button, collapsed instructions and five FAQs; the task tab was closed. Existing E2E expectations were maintained but the suite was not executed, per the user's instruction. No payment or AI-generation calls. Logs: ignored `test-results/home-declutter-*.log`.

## Desktop example-picker fit — 2026-11-28

The homepage opts into a shorter desktop workbench: `100dvh - 300px`, bounded between 320px and 640px. This reserves 64px more vertical space than the prior layout. The sample picker's top gap is reduced from 16px to 12px. Topic-page and mobile workbench sizing are unchanged.

Released Worker version `f7753d40-b423-41d5-b0e8-b7a1f057a950`. Typecheck, production build and diff checks passed. Edge confirmed the entire `#samples` region inside both the current 1552×874 viewport (bottom 829.75px) and a 1366×768 laptop viewport (bottom 723.75px), leaving about 44px below it. Restored the viewport override and closed the task tab. No payment/generation calls or detailed E2E run. Logs: ignored `test-results/home-example-fit-*.log`.

## Homepage entry stays at the top — 2026-11-28

Reproduced a return-to-home jump in Edge: scroll the homepage to 874px, visit `/pricing`, then go back; the homepage restores 874px. TanStack Router's enabled scroll restoration retained that position, and global smooth-scroll styling could animate the restoration.

The router now excludes the localized homepage from cached scroll restoration. A no-hash homepage entry resets instantly to the top on route render and on persisted `pageshow` (browser back/forward cache). Other pages retain position restoration; explicit hash destinations continue to work. Manual scrolling within the current homepage is unaffected.

Released Worker version `c9066bec-8777-4c6f-9ace-0cbd8dfb4a78`. Typecheck, Cloudflare build and diff checks passed. Brief Edge verification confirmed a fresh homepage at 0px, and a lower-content → pricing → back sequence returning to 0px and staying there after hydration. Closed task-created tabs and preserved existing user tabs. No payment/generation calls or detailed E2E suite. Logs: ignored `test-results/home-entry-scroll-*.log`.

## Registration credits wording — 2026-11-28

The homepage intro and guest hint now mention 10 free signup credits alongside the no-signup trial. Homepage and pricing FAQs explain that the grant is once per account; welcome and sign-in notices use concise credit wording without translating the gift into edit counts. EN/ZH dictionaries are aligned. Credit grants and billing logic are unchanged.

Released Worker version `d5990992-9d93-4dd8-a0fa-76c8351734aa`. Typecheck, production build and diff checks passed. Brief Edge inspection confirmed the new homepage copy and expanded pricing FAQ; homepage entry remained at 0px and the sample picker remained fully visible (bottom 829.75px in an 874px viewport). Closed the task tab. No payment, signup or generation tests, and no E2E suite run. Logs: ignored `test-results/signup-credit-copy-*.log`.

## Explicit example preview and application — 2026-11-28

The sample strip and results gallery now expose View example and Use on my photo separately. Viewing opens a saved before/after comparison in a dialog without touching editor state. Applying transfers the recipe's mode, intensity and extra instructions to the current photo, retaining its existing result for comparison. Without a selected photo, the action opens the local file picker and preserves the recipe through photo selection. Neither action generates or spends credits.

Removed the settings-only switch. The compact sample strip retains a single short row of cards; the same behavior is shared by all topic pages. Closing a preview restores focus to its opener; applying returns focus to the editor. Existing sample-loading regression expectations in `visual-homepage.spec.ts` describe the superseded interaction and are not release evidence for this change. The user requested no detailed E2E execution.

Released Worker version `632a4752-caf6-47f1-b444-4256a727a677`. Final typecheck, production build and diff checks passed. Edge confirmed the homepage at 0px with the complete sample strip (bottom 809.75px in an 874px viewport), a saved comparison dialog, and applying a recipe without a photo opening the picker. A project-owned WebP selected locally retained Breast/40 settings. Viewing another example preserved that photo and settings; applying Waist only from the gallery preserved the same preview URL and selected Slim/70 with its waist-specific instructions. No generation or payment was submitted. Closed the task tab. Logs: ignored `test-results/example-actions-*.log`.
