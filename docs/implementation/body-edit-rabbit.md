# Rabbit API body photo editing

## Current production release — 2026-11-29

The user authorized deploying all pending changes. Worker `c0b6b72e-83a6-4bfe-93db-5f19c662b627` replaces `bc06eb52-1208-4d16-890c-3172c05c8ac2` and publishes the native `nano-banana-2` / `imageSize: "4K"` adapter and interrupted-edit recovery described below, together with the pricing and example UI updates. Guest and account paths share the adapter. Existing gateway secrets, Stripe Price IDs, Hyperdrive and private result bucket bindings were preserved.

The verified production build and Wrangler dry-run passed. Production checks returned HTTP 200 for the homepage, pricing and all five focused tool pages; the real public editing configuration reports available and 10 credits per edit. Microsoft Edge verified pricing, top-strip preview/use, large-card direct use and mobile dialog layout. No live generation or Checkout was submitted during this release; actual 4K generation evidence remains the authorized local calls below. Deployment and smoke receipts: `test-results/final-all-production-deploy.log`, `final-all-production-smoke.log`, `final-all-production-smoke.json`. A subsequent optional Cloudflare deployment-list read failed with a transport error; the successful deployment receipt and live application checks establish this release.

The homepage and published guides share one AI editing flow. Guests get one successful edit per browser without signing in; signed-in edits require existing credits. Users choose an original photo, one of four modes and a continuous intensity from 1 to 100 (default 70), then explicitly generate a result to compare and download. Moving the slider makes no provider call. Promotional concept photos remain labeled as illustrations rather than outputs from this editor. See [guest trial implementation](body-guest-trial.md) for ownership, limits and migration details.

## Interrupted account edit settlement — 2026-11-29, local only

The later account job `d4857bfa-1505-49ad-8348-52065e9ddc3b` failed in the provider stage without an HTTP status. Database connection errors also interrupted its failure settlement: the persisted job remained processing, with no refund, and the browser fell back to manual status checking. The old provider log has no nested network code, so the exact transport cause cannot be established retroactively. Canonical expiry reconciliation has now marked that job failed and refunded it; the account balance is 80.

Terminal database transitions retry once after a recognized transient connection failure, using the same job and existing idempotent ledger. Disconnected PostgreSQL transaction clients are discarded. Neither reservation nor image generation is retried. A lost success-COMMIT acknowledgement retains the stored result and job identifier for reconciliation, instead of attempting to refund/delete a possibly successful output. If settlement remains unavailable, the API preserves the job ID. The browser automatically reads the original request/job after interrupted responses, with its existing four-minute bound and manual recovery fallback. Provider diagnostics now retain only allowlisted network codes, never private image content, credentials or raw error strings.

With explicit user permission, one real local request used the user's exact source file (renamed to `3452.png`, input hash matched to the failed account job), Slim 100, no extra focus/instructions, and fixed `nano-banana-2` / `4K`. It succeeded in **73.653 seconds**, returning the provider's **4420 × 3840 JPEG**, 7,109,207 bytes. This real call used an ordinary guest session, leaving existing account credits unchanged. An isolated Microsoft Edge session recovered, displayed and downloaded the same job through real APIs, without mocking or a second generation. The downloaded SHA-256 is `5a9c0de0ed947829517b190a70eff6a0d31b249b77162dc49ed035712f14fbe4`. Evidence is saved under `test-results/local-exact-photo-*`.

170 related unit checks, two signed-in Edge interruption/recovery tests (mocked API faults), fresh typecheck/build and local Worker SSR passed. The Worker smoke request supplies the HTTPS forwarding header required by canonical URL handling. The existing build chunk-size warning remains. Test Edge and temporary preview were closed. These results verify the tested request and recovery changes, not a guarantee against future upstream/network outages. No deployment was performed.

## Local application 503 investigation — 2026-11-29, not deployed

The user's 16:32 local account edit failed at the provider stage in 3.263 seconds with HTTP 503 and no provider request ID. The job is marked failed and refunded. The running Vite process had the expected gateway origin/path, matching gateway credential, `nano-banana-2` and `4K`; no environment proxy was configured. The available evidence does not establish which upstream gateway emitted that earlier 503. It was not a size-validation failure, and absence from the token log alone does not prove that the application never sent an HTTP request.

A subsequent **real request through the user's running `http://localhost:7001/api/body-edit`**, using a normal guest session and the existing public example, succeeded in 77.185 seconds. It returned a **3584 × 4780 JPEG**, 6,949,885 bytes, persisted by the actual application and read back through its owner-checked image endpoint. The Rabbit token log also contains the request. No existing account credits were spent and no generation was repeated automatically.

An isolated Microsoft Edge session recovered that same job through the real application API, displayed the image and downloaded it. There were no mocked responses or second generation. Download and stored-result SHA-256 both equal `3ee65817d10b8cb44bd92141e26b5bb286798b87bee51293551faf05124f3378`. Evidence: `test-results/local-7001-live-repro.evidence.json`, `local-7001-live-result-edge.evidence.json`, and `local-7001-live-result-edge.png`. Edge was closed and temporary credential/config logging removed. This confirms the current local pipeline works for the tested request; it does not establish a permanent fix for intermittent upstream 503 responses. No deployment was performed.

## Current local fixed 4K — 2026-11-29, not deployed

The shared adapter now calls `POST /v1beta/models/nano-banana-2:generateContent` with the original photo in `contents[].parts[].inlineData`, the existing focused edit prompt, and `generationConfig: { responseModalities: ["TEXT", "IMAGE"], imageConfig: { imageSize: "4K" } }`. The model name has no resolution suffix. No aspect ratio is forced; the reference photo guides it. Login, guest, homepage, topic, batch and continuation paths share this adapter, with the same 10-credit charge and failure-refund behavior.

This uses [Rabbit's native Gemini endpoint](https://api.tu-zi.com/docs/api/reference-relay-gemini-image) and [Google's ImageConfig](https://ai.google.dev/api/generate-content#ImageConfig), which defines `imageSize` separately from aspect ratio. Existing `OPENAI_API_KEY`/`OPENAI_BASE_URL` gateway credentials are reused; `/v1` is replaced with `/v1beta/models/...:generateContent`. The internal `openai` provider identifier remains for billing/history compatibility; it does not select an OpenAI model.

One real request using the existing public 768 × 1024 example returned a **3584 × 4780 JPEG**, 6,874,972 bytes, in 139.4 seconds. No resizing or artificial upscaling was performed. The raw response was replayed offline through the application adapter: its request exactly matched the live request, and the parsed/download bytes matched the provider file SHA-256 `d8896ea66d015da50e698d0156fac131620926884e4210e4a68e146a366b0a4a`. Artifacts are `test-results/nano-banana-native-4k.{jpeg,evidence.json}` and `nano-banana-native-4k-replay.evidence.json`. One sample establishes successful 4K delivery for this request, not identical dimensions/latency for every aspect ratio.

The response reader allows 32 MB of JSON to accommodate base64 encoding of the existing 20 MB output limit. It parses native camelCase/snake_case image parts and ignores thought previews, blocked candidates and text-only answers. Existing byte validation, cancellation, no automatic retry, and restricted CDN download rules remain. The public API and result/download UI are unchanged. Related unit/contract checks (292 across six files), typecheck, Cloudflare build and one local Worker Edge large-result/continuation/download regression passed. Edge used mocked API responses. Temporary preview and test browser were closed. No deployment or payment test is included.

## Previous local model-name correction — 2026-11-29

The user supplied a support reply instructing use of `nano-banana-2` without the `-4k` suffix. The local model now follows that exact name. One comparison generation with the same public example succeeded and returned a JPEG. This proves generation works through `/v1/images/edits`; it does not verify 4K. The actual file is **896 × 1195**, 522,237 bytes, and the provider log records quality `standard`.

Nano Banana returned a result on `apioss19.sydney-ai.com/img/`. Materialization previously allowed only GPT's `/ximg/`; it now accepts either exact path prefix on the same numbered HTTPS CDN hosts, with the existing no-credentials, no-redirect and byte/type checks. No new generation was made to recover this result: its provider URL was retained locally, and only the download was retried after the first download timed out. The second download succeeded. Files: `test-results/nano-banana-base-live-result.jpeg`, `nano-banana-base-live-result.json`, `nano-banana-base-access-evidence.json`.

No undocumented 4K fields were added to the multipart request. The supplier's base-model correction alone does not meet the earlier fixed-4K requirement; that output requirement remains unresolved. Login, guest, topic and batch paths all use the same corrected model. Per-edit credit cost stays 10, with existing refund and recovery rules. Production remains unchanged.

Validation passed: 283 initial contract checks, then 64 result/repository checks after the CDN path fix, final typecheck/build, and one Edge continuation/download regression on the local Worker preview. The UI check used a mocked image. Task Edge and preview were closed; no payment test or deployment occurred. See `tests/e2e/TEST-CATALOG.md` for logs and timings.

## Superseded local Nano Banana 4K alias — 2026-11-29

The user requested trying `nano-banana-2-4k`. Rabbit's [exact model entry](https://api.tu-zi.com/pricing?tag=%E7%94%9F%E5%9B%BE&vendor=Gemini&model=nano-banana-2-4k) lists multipart `/v1/images/edits` support and describes the `-4k` alias as a fixed output tier. The local configuration now selects that alias, retaining the existing gateway key, original-image upload, prompts, result handling and 10-credit charge/refund policy. Both account and guest services read the same model config; batch and topic tools share it. The OpenAI-compatible transport name remains `openai`; this is not a claim that Google supplies an OpenAI model.

The multipart fields are `model`, `image`, `prompt`, `n=1`, and `response_format=url`. Optional numeric `size` is omitted to preserve reference framing; GPT's `quality=4K` selector is removed because the new model already fixes its tier. Client-supplied model/size/quality fields cannot override the server request. Legacy model cost mappings and historical job recovery remain compatible.

One actual call using the existing public fictional-adult example returned HTTP 503. A read-only `/v1/models` check confirms this token can see `nano-banana-2-4k`; `/api/log/token` records `The service is temporarily unavailable. Please try again later.`, with quota 0. No generated result was returned, so actual 4K dimensions have **not** been verified. No second generation request was sent. Evidence: `test-results/nano-banana-live-check.log` and `nano-banana-access-evidence.json`.

Local verification passed: 283 related checks across seven files, typecheck, Cloudflare build, and one Edge regression for large result continuation and unchanged downloads on the local Worker preview. Browser/provider regression responses were mocked. Logs are `test-results/nano-banana-{contract,typecheck,build,e2e}.log`. Temporary Edge and port 7095 preview were closed. No payment test or deployment occurred.

## Previous release status — 2026-11-29

The user authorized publishing all pending changes after being informed of the output discrepancy below. Worker `bc06eb52-1208-4d16-890c-3172c05c8ac2` now includes `gpt-image-2.5` with `quality=4K` for signed-in and guest edits, larger result handling, and the removal of resolution/file-size UI text. This release does not resolve or certify actual 4K pixel output. No billable generation was run during release.

## Configuration and protocol

The server reuses the existing variables in the root `.env` for local development, or Worker secrets and variables in deployment. Never expose the key through `VITE_*`, a browser payload or Git.

```dotenv
OPENAI_API_KEY="<your Rabbit API key>"
OPENAI_BASE_URL="https://api.tu-zi.com/v1"
```

The local fixed model and resolution are `nano-banana-2` and `imageSize: "4K"` in `config/body-editor.ts`. Gemini native JSON is used instead of the old multipart request. There is no `size`, `quality`, `n` or `response_format` parameter in the current request. The browser cannot override the model or resolution. `AI_PROVIDER` does not select this adapter. Production still runs the previously released GPT configuration until separately authorized.

### Historical GPT multipart protocol

[Rabbit's image documentation](https://api.tu-zi.com/docs/api/images) establishes multipart `POST /v1/images/edits` with `model`, `prompt` and `image`, and URL or Base64 results in `data[]`. Its editing example requests `response_format=url`. Generic documentation allows `url` or `b64_json` subject to model and channel support; it does not establish the exact alias's default format or guarantee that alias's Base64 support. The [endpoint matrix](https://api.tu-zi.com/docs/use-cases/endpoint-matrix) distinguishes model visibility from endpoint compatibility.

The 2026-11-29 initial local version incorrectly copied `size=4K` from the pricing conditions into an image-edit request. The user's real request at 11:56:54 returned HTTP 400 (`invalid_request`, size must be width x height), with CNY 0 charged. A pricing condition is not proof that every endpoint accepts that field value. The corrected request uses the model page's alternative `quality=4K` selector and omits optional `size`, as supported by the [multipart edit protocol](https://api.tu-zi.com/docs/api/reference-relay-image-edit). The [model pricing table](https://api.tu-zi.com/pricing?model=gpt-image-2.5) lists CNY 0.21 per 4K request for default/Tier 2; the Codex group and `gpt-image-2.5-1k` are resolution-limited and unsuitable. The existing credential must have access to the default 4K channel. Do not silently downgrade or regenerate if the channel rejects the request. Local checks reproduce the rejected size syntax and intercept the corrected multipart request; they do not establish live channel acceptance, returned pixel dimensions or image quality. No billable generation or deployment is part of this fix.

### Live output discrepancy (2026-11-29)

The user's local generation at 12:10 Beijing time succeeded but did **not** deliver 4K pixels. A read-only query of `/api/log/token` for gateway request `202611290410052907769918268d9d6GGqd7SN4` confirms requested and upstream-request `quality=4K`, matched billing tier `4K`, and `allow_image_size_downgrade=false`. Neither request metadata nor the upstream response records explicit output dimensions. The provider's delivered PNG is 1346 × 1169, 1,800,686 bytes, byte-for-byte identical to local result `48999541-0696-4ca4-9352-9a0e09b83891`. Storage/download resizing is therefore excluded for this result.

`quality=4K` selects a billed tier but is not sufficient evidence of actual 4K output. The current request omits numeric `size`; whether explicit dimensions or a channel correction is required remains unresolved. The checked documentation does not establish a requirement for a 4K input photo. Do not claim a verified 4K output contract, manufacture one by enlarging the downloaded file, or deploy this change as a resolved 4K integration. Sanitized diagnostics are saved in `test-results/4k-output-provider-evidence.json`; this investigation made no new generation request.

On 2026-10-14, `GET /v1/models` confirmed access to the previous `gpt-image-2.5-1k` alias, and one real `POST /v1/images/edits` succeeded using a fictional, clothed adult original with Slim/Balanced. The response used `data[].url` on `apioss8.sydney-ai.com` under `/ximg/`. The materializer downloaded and validated a 2,001,365-byte PNG (1086 × 1448); the result is saved at `test-results/body-edit-live-result.png`. Visual inspection confirmed slimmer waist/arm contours, with some pose and background variation. This one live check does not establish quality for every mode or guarantee identity/pixel preservation. Mock tests do not establish live image quality or supplier pricing.

## Server architecture

- `libs/ai/body-edit.ts` constructs the fixed prompt and native Gemini 4K JSON request, validates signatures and enums, bounds provider responses and materializes supported results.
- `libs/ai/body-editor-service.ts` coordinates input hashing, job reservation, generation, private result storage and terminal transitions through injected dependencies.
- `libs/credits/body-edit-repository.ts` owns account debit/refund, persistent jobs and idempotency. New accounts receive the configured one-time welcome credits. `body-guest-repository.ts` separately reserves free guest jobs without auth users or credit transactions. PostgreSQL uses transactions and locks; local SQLite uses an immediate transaction. D1 is not activated for this flow.
- `libs/storage/body-edit-results.ts` stores generated results privately in Node development or the dedicated Worker R2 binding.
- `apps/tanstack-app/src/lib/body-edit-api.ts` validates HTTP requests and exposes safe DTOs. `body-edit-server.ts` resolves server authentication, database and storage dependencies per request. Route files are thin adapters.

Uploaded originals are passed to the image provider for the requested edit and are not persistently stored by the application's server. Selecting a file initially creates a local preview; submitting an edit sends it for processing. Browser state may retain the original while the user signs in. Provider retention is separate from the application's result storage and is not claimed to be controlled by this code.

## HTTP contract

| Request | Behavior |
| --- | --- |
| `GET /api/body-edit` | Public availability, `costCredits`, `freeTrialEdits: 0`, `guestTrialEdits: 1`; no credentials |
| `POST /api/body-edit/guest-session` | Same-origin initialization of an opaque HttpOnly guest cookie and remaining allowance; no generation |
| `GET /api/body-edit?requestId=<UUID>` | Account/guest owner lookup when the initial response was lost before a job ID was received |
| `POST /api/body-edit` | Account or guest, same-origin multipart `image`, `mode`, `intensity`, `requestId`, optional `instructions` |
| `GET /api/body-edit/{jobId}` | Account/guest owner status and result links |
| `GET /api/body-edit/{jobId}/image` | Owner-checked image bytes, with private no-store headers |
| `GET /api/body-edit/{jobId}/image?download=1` | The same owner-checked bytes with an attachment filename |

Submission accepts one nonempty PNG, JPEG or WebP image up to 10 MB. MIME must match its signature. Signature checks identify the container; they do not fully decode the photo, verify its subject or guarantee usable anatomy. The multipart body has a separate bounded overhead allowance. Mode, intensity and optional instructions are validated before credit reservation. Instructions may specify the body-change target within server-owned preservation/output rules; client fields cannot override the model or credentials. See [optional instructions](body-edit-instructions.md) for normalization, precedence and limits.

`requestId` is a client-generated UUID. Reusing it for the same owner and identical image, MIME, mode, intensity and normalized instructions returns the existing job; a different payload is rejected. Blank instructions retain the historical hash format. A processing duplicate returns HTTP 202 with `jobId`, `status: "processing"`, `retryAfterSeconds` and `Retry-After`. Success returns `jobId`, `status: "succeeded"`, private result/download paths, mode, intensity, charged credits, balance and `reused`; raw instructions are not included.

Errors use `error.code` and, when known, `jobId` and `error.refunded`. Status and image access resolve the current account, reject banned users and verify the owner before reading result bytes. Responses do not expose storage keys, another account's result, credentials or raw provider errors.

Before submission, the browser saves the request UUID and account ID in session storage. After a reload, it uses the authenticated request lookup to recover a job even if the initial response was lost before a job ID arrived. A same-payload retry retains that UUID; it must not generate a new UUID just because a response was lost. Once the job ID is known, status requests recover a completed result without another generation request. The original image is only in browser memory, so a recovered result remains downloadable after reload but cannot be compared with the lost local original.

## Credits and job lifecycle

Application cost is `BODY_EDIT_CREDIT_COST` in `config/credits.ts`: currently 10 credits per signed-in edit. This policy is separate from Rabbit's cash price. The browser guest allowance provides one free successful edit using the same fixed 4K model. Registration grants the configured one-time 30 welcome credits; existing account balances and previously granted bonuses are preserved.

Account reservation records the job and debit atomically. The canonical consumption description is `ai_body_edit`; historical `body_edit_trial` labels remain readable. A failed account edit returns consumed credits once. Guest reservations cost zero credits and use a separate table; a failed guest edit restores its opportunity subject to retry limits.

Persistent states are `processing`, `succeeded` and `failed`. Duplicates do not start a second provider call or charge again. A processing job past its deadline is failed and refunded when reconciled. A late result cannot turn an already failed/refunded job into success; newly stored late output is removed. The deadline combines provider timeout, result-fetch timeout and storage allowance.

Preflight checks the key, gateway URL and private storage before reservation. Missing configuration returns `NOT_CONFIGURED` without charging. Provider rejection, timeout, malformed output or storage failure becomes a failed job with a refund path. A supplier may still charge an uncertain request even when this app returns the user's credits, so provider requests are never automatically repeated.

## Private result storage

Node development writes only generated results under the repository's `data/body-edits`, outside `public`. Keys derive from a validated job UUID and inferred format. Creation does not overwrite existing files; reads reject unsupported paths and symbolic-link result files. This directory is a local development store, not production hosting or a public asset path.

Workers require a dedicated `BODY_EDIT_RESULTS_BUCKET` binding. `apps/tanstack-app/wrangler.jsonc` names `aibodyeditor-private-results`; create it in the deployment account and bind it before enabling production editing. From the TanStack app directory:

```powershell
pnpm exec wrangler r2 bucket create aibodyeditor-private-results
```

Keep public access and custom public domains disabled for this results bucket. The app never falls back to public-upload `R2_BUCKET` or `R2_PUBLIC_URL`. Missing private storage makes editing unavailable. Results and downloads go through the owner API instead of an R2 public URL.

Provider Base64 data is validated and stored privately. For URL output, the server accepts only `apioss<digits>.sydney-ai.com` with an `/ximg/` path, never a browser-supplied URL. It requires HTTPS and the standard port, rejects credentials/fragments/redirects, and applies timeout, size and signature checks before storage. The lower-level provider URL is temporary; it is not exposed as a durable public result path.

The original upload limit remains 10 MB. Generated result downloads and storage have a 20 MB limit to accommodate larger 4K files. Provider JSON remains bounded at 20 MB, including any inline Base64 fallback; requesting URL results avoids JSON expansion. Validated CDN results pass directly to storage as binary bytes, avoiding the previous binary → Base64 → binary copies in Workers. Oversized results fail with the existing refund path; they never trigger a lower-resolution retry. Model and output settings do not enter the historical input hash, so recovery and repeated submission of an old-model job reuse its existing record instead of generating or charging again.

The first live check returned `apioss8`, but a later Muscle/Balanced request returned `apioss28`. An exact single-host allowlist incorrectly rejected the latter with `INVALID_RESPONSE`, even though generation succeeded. The numbered-node rule fixes that routing variation without accepting arbitrary subdomains or lookalike domains. On 2026-10-14, the same previously rejected response downloaded successfully after the fix (2,020,304-byte PNG at `test-results/body-edit-cdn-fixed-result.png`), with no second generation request. Failures now log job/model/stage/code and safe provider diagnostics, including the result hostname; raw errors, full signed URLs and image content remain excluded.

Node-fix verification: 256 related unit tests and 11 editing E2E tests passed, together with fresh typecheck/build and Workers SSR/configuration smoke checks. The live generated result was inspected. TEST-CATALOG records the initial E2E setup timeout under concurrent build load and the successful independent rerun.

## Modes, intensity and user flow

| Mode | Intended change |
| --- | --- |
| `slim` | Restrained waist and upper-arm contours |
| `muscle` | Athletic shoulders and arms under original clothes |
| `proportions` | Shoulder, waist and leg balance in original framing |
| `breast` | Fuller clothed bust silhouette, retaining neckline and coverage |

Shared prompt instructions preserve identity, face, age, expression, pose, camera angle, lighting, background, outfit design/coverage, framing and aspect ratio, while allowing fabric contours and folds to adapt to the changed body. Integer strengths 1–100 continuously interpolate mode-specific relative visual targets: waist/arm/thigh narrowing, shoulder width and muscle volume, leg-to-torso proportion, or clothed bust fullness/projection. These are approximate prompt guides, not measured physical changes or provider API parameters. High strength explicitly requests a substantial transformation, including muscular/bodybuilder volume where applicable. Users must review the result.

Multipart requests carry `intensity` as a canonical integer string; the service and response expose a number. Validation rejects fractions, out-of-range values, whitespace, exponent/hex forms, empty strings and duplicate intensity fields before credits are reserved. Existing `subtle`, `balanced`, `noticeable` requests remain accepted as 25, 50, 80. Historical named request hashes remain unchanged for safe retries. The existing text DB column stores new numeric strings and normalizes historical names on read; no destructive migration is needed. Credit metadata records the exact numeric strength; every strength costs the same 15 credits.

### Continuous intensity verification (2026-10-14)

Related verification passed: 295 units, 23 browser E2E cases, uncached typecheck/build, and Workers SSR checks for `/`, `/body-editor`, `/skinny-filter`, `/breast-expansion`. Turbo now includes root shared libraries/configuration in its global dependency hash; previously a shared-prompt-only edit could incorrectly reuse a prior build or typecheck cache entry.

Bounded live checks used only the original halves of this project's fictional-adult concepts, never private user photos. Thirteen explicit Rabbit calls returned ten valid PNGs (1086 × 1448), one 502 and two timeouts. Source/strength comparison images and safe manifests are ignored under `test-results/body-intensity-live/`. Slim and Muscle were compared at 20/90; Proportions at 20/90 after strengthening the leg-to-torso target and landmark instructions. Breast's first 20/90 pass was conservative; its final prompt increases the bust-volume target and explicitly changes the underlying clothed contour. A final strength-70 call succeeded after the new strength-90 call timed out. The final breast prompt therefore has a successful default-strength check, not a completed multi-strength quality sweep. These observations are a spot check; generation is stochastic and neither monotonic visible change nor exact geometry can be promised for arbitrary photos. CLI tests bypass app credits and preserve response files before CDN downloads to avoid accidental paid re-generation.

The shared uploader provides local preview, mode/intensity choices, sign-in guidance with the image retained, configured cost/trial information, pending status, localized errors, original/result comparison and owner download. Samples load their original half into that uploader. Selecting a sample alone generates nothing; submitting it uses the same authenticated credit flow as a local photo. The marketing gallery still contains three concept directions while the working editor supports all four modes.

The result viewer fetches the owner image API with same-origin credentials, validates HTTP status, MIME and the 10 MB limit, then displays a local blob URL. This matters in Node development: Nitro's Vite middleware classifies `Sec-Fetch-Dest: image` as a static asset, so direct `<img src="/api/body-edit/.../image">` requests return 404 without reaching the authenticated route, although document navigation and ordinary fetch work. No authentication or file-publicity changes are needed. The blob URL is revoked on replacement/unmount, and pending fetches are aborted.

The preview reserves 320 px on mobile and 420 px on larger screens while loading or failing. Comparison controls appear only after the generated image decodes. Two automatic image-GET retries are followed by a localized Reload image action if needed. Reloading retrieves the saved output; it never submits another edit or consumes credits. The original preview stays available in an uninterrupted tab, but a full browser/development reload still discards the in-memory original as documented above.

## Local adapter smoke command and verification

The development smoke command defaults to a dry run and sends no request:

```powershell
pnpm exec tsx scripts/body-editor-smoke-test.ts --input "apps/tanstack-app/public/favicon-32x32.png" --mode slim
```

This fixture checks construction, not portrait quality. With credentials configured, `--execute --output <new-file-prefix>` opts into one potentially billable provider edit. The direct adapter command is separate from website jobs, account credits and private downloads. Use an approved original portrait for a live check; do not repeat paid calls as a regression suite. Neither command prints API keys or raw provider errors.

Final verification on 2026-10-14: 246 unit tests across eight suites passed, including transport, result materialization, API ownership, service lifecycle, real SQLite credit transactions and storage. The related Playwright group passed 34/34 (11 editing contracts, 15 homepage, eight entrypoint regressions), with browser auth/provider responses mocked and database cleanup disabled. A browser walkthrough and desktop/mobile screenshots confirmed the upload-first layout. Fresh typecheck, Cloudflare production build and SEO audit passed; the build retains its existing large-chunk warning. Evidence is under `test-results/live-edit-*.log` and TEST-CATALOG section 31.

The configured Neon database received only the reviewed additive `0006_body_image_edit.sql` migration. Its existing setup has no Drizzle migration journal; historical migrations were not replayed. Node development at port 7001 reports editing available. Local Workers preview at port 7003 returned HTTP 200 for the SSR homepage and configuration API, without SSR errors; editing correctly reported unavailable because deployment secrets/database bindings are not configured there. The temporary Workers preview was stopped. This verifies Worker rendering and preflight, not production editing or deployment. Production still needs the actual Hyperdrive configuration, server secrets and dedicated private R2 bucket.
