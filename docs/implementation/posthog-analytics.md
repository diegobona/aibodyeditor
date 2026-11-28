# Anonymous visitor analytics

The TanStack app uses US PostHog project `666244`, shared with zombie-couple-video.net. Collection is limited to `https://aibodyeditor.net`; no project-wide filters, billing changes or changes to other websites are needed.

## Collection and visitor quality

- `config/analytics.ts` owns public defaults. `libs/analytics/index.ts` configures the pinned `posthog-js@1.438.10` SDK, loaded through `posthog-js/no-external` after hydration. The app adapter and root effect initialize it once.
- Root `.env.production` contains only public Vite ingestion configuration: `VITE_POSTHOG_PROJECT_TOKEN` and `VITE_POSTHOG_HOST`. Changes require rebuilding. Never use a personal API key or upload the server `.env`.
- Production page loads and pathname changes send `$pageview`. Query/hash-only changes do not add a page view. `$pageleave` provides the final page duration; SPA transitions carry previous-page timing in the next pageview. Delivery on abrupt browser termination is best effort.
- Keep `opt_out_useragent_filter: false`: this enables the SDK's known-bot filter. An additional `navigator.webdriver` guard prevents ordinary automated test browsers from initializing the SDK. Neither is proof that every remaining visitor is human; disguised bots can still evade these filters.
- Localhost and preview domains never initialize analytics. Automated production verification retains the WebDriver guard and intercepts every PostHog request. Tests must not produce live synthetic visitors.
- Do not remove all short sessions, Direct visits or particular countries as a substitute for bot detection. Genuine visitors can have those characteristics. Existing historical visits cannot be classified or their durations repaired retrospectively.

## Exclude owner and staff browsers

Open [Exclude this browser](https://aibodyeditor.net/?analytics=off) in each browser/profile used for internal work. The preference is saved as `aibodyeditor:analytics:internal=1` in localStorage before SDK initialization and the control parameter is removed. An English notice confirms the choice. Reloads remain excluded; already-open tabs consult the same preference before every event. Authentication, guest allowance and anonymous visitor identity are unaffected.

Open [Restore anonymous analytics](https://aibodyeditor.net/?analytics=on) to clear the preference. Other devices/profiles and private browsing have separate storage. Clearing site storage removes the exclusion. If storage is unavailable, the notice explains that the choice lasts only until reload.

This is a collection preference, independent of PostHog's project-wide “Filter test accounts” switch. We do not change the shared project's internal-user rules or claim that toggling an unconfigured switch identifies the owner.

## Geography and dashboard

Open [AI Body Editor Web Analytics](https://us.posthog.com/project/666244/web?domain=https%3A%2F%2Faibodyeditor.net&geography_tab=REGIONS). Select domain `https://aibodyeditor.net` before reading Visitors, Sessions, Sources or Geography. The saved preset **aibodyeditor.net · Regions** fixes this domain and shows the regional breakdown; the earlier **aibodyeditor.net** preset is retained.

Geography → Countries / Regions / Cities switches between IP-derived country, state/province and city. Existing records were verified to include these properties (for example California, Ontario and Quebec). Some values are unavailable; VPNs/proxies can reflect the exit location. No GPS/browser location permission is requested. PostHog's existing enrichment remains active.

Channels → AI and Referrers distinguish supplied attribution. Missing referrers cannot reliably be reconstructed; use UTM tags on links you control. The old 0-second sessions came from the earlier page-load-only integration. New timing starts with this release. Recording and click autocapture remain disabled, so interaction-based reports and bounce classification have limited signals.

## Privacy boundaries

Only `$pageview` and `$pageleave` are allowed by `before_send`. No identity linking, editor clicks, recordings, surveys, flags, performance or exception collection. Keep campaign/ref/source attribution, remove unrelated page URL queries/fragments, and reduce referrers to origins. No photo, filename, editing prompt, generated image link, account or guest identifier is supplied. Anonymous browser identifiers remain localStorage-based and separate by website. EN/ZH privacy disclosure is server rendered at `/privacy` and explains timing, coarse location and browser exclusion.

## Verification

Run the focused real-SDK suite against the built Workers preview:

```powershell
# apps/tanstack-app; localhost upstream avoids production-route HTTPS redirects
npx --yes pnpm@9.4.0 exec wrangler dev --port 7015 --local-upstream localhost
# repository root
npx --yes pnpm@9.4.0 exec playwright test --config=tests/e2e/analytics.config.ts
node scripts/manual/posthog-production-smoke.mjs
```

The eight E2E scenarios intercept all PostHog ingestion and app APIs, avoiding the placeholder local Hyperdrive database, provider jobs and charges. They cover SDK pagehide timing, SPA navigation, private-data filtering, stable identity, independent ChatGPT referrer-only and UTM-only visits, opt-out/reload/restore, cross-tab suppression, known bots/WebDriver, preview/local exclusion and SSR disclosure. Pagehide is dispatched while the test document remains alive: Chromium can abort a routed beacon during document destruction, so this test does not assert guaranteed delivery after actual departure. Production smoke is read-only with intercepted ingestion; it verifies live SSR and the exclusion preference without creating live analytics events.

October 19 validation: typecheck passed (28.6s), Cloudflare build passed (1m24.8s, existing large-chunk warning), and all 6 E2E scenarios passed (21.4s). Packaging dry-run completed; its CLI remained open afterward and was stopped. Worker version `df66fe26-9c81-4707-942a-ffc6124e85b1` was deployed with variables preserved. Live SSR and browser exclusion/reload checks passed with no browser errors, analytics requests or provider jobs. The owner's current Edge profile was visibly excluded; the saved regional preset is `8TGP3ZzB`. Release and browser verification are recorded in `tests/e2e/TEST-CATALOG.md`. Logs: `test-results/analytics-clean-{typecheck,build,e2e,dry-run-verified,deploy,production}.log`; live smoke report: `test-results/posthog-production-smoke.json`.

References: [PostHog configuration](https://posthog.com/docs/libraries/js/config), [Web Analytics dashboard](https://posthog.com/docs/web-analytics/dashboard).

Attribution recheck on October 19: 8 focused scenarios passed (28.1s), including `chatgpt.com` referrer without UTMs and `utm_source=chatgpt.com&utm_medium=ai-assistant` without a referrer. Live `main-CIGPJPAh.js`, which contains the analytics setup, matched the tested build byte for byte. Evidence: `test-results/analytics-ai-recheck-e2e.log`. These tests verify outgoing attribution fields; they do not create or prove a live ChatGPT-referred session classified as AI in the project's backend. PostHog's documented default channel rules classify identified AI referrals. Missing referrers/UTMs, blocked or failed ingestion, browser exclusion and an existing session's entry attribution can affect the observed result.
