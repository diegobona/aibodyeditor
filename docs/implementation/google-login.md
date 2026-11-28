# Google login

AI Body Editor uses Better Auth at `/api/auth`. The production Google OAuth Web client uses JavaScript origin `https://aibodyeditor.net` and redirect URI `https://aibodyeditor.net/api/auth/callback/google`.

Credentials are supplied through ignored `.env.google.local` with `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. They are not automatically loaded into browser builds. `node scripts/deploy-google-login.mjs --check` checks their format without printing them. After `pnpm typecheck` and `pnpm build`, `node scripts/deploy-google-login.mjs` deploys the built Worker and these two Cloudflare secrets, preserving existing secrets and removing its temporary secret file.

Provider flags are in `config/auth.ts`. Google is enabled; GitHub and WeChat remain disabled. Email/password remains available. Login and registration pages share a full-width Google button and preserve safe local return paths, including purchase query parameters and fragments. The editor's inline email dialog retains its existing in-place behavior so an OAuth redirect does not discard an unsaved uploaded photo.

The backend uses Google's default basic login scopes. Matching existing accounts are linked only with provider-verified email; no forced trusted-provider bypass is configured. Better Auth handles OAuth state, code exchange and session cookies. The production `BETTER_AUTH_URL` remains the canonical origin.

Google Cloud's Audience and publishing status are controlled by the account owner. Credentials alone do not change those settings. The user completes real Google account authorization; no payment tests or automated Google consent are performed.

## Delivery

Released on 2026-11-28 as Worker version `1d718a7e-50e1-4bca-97eb-7532a2a6be9a`. Previous version: `259e260f-213e-4c90-ae27-5c5f801b591c`.

Typecheck and Cloudflare build passed. Both production auth pages return 200 with one Google button and the email form, and no GitHub button. OAuth initiation returns Google's authorization URL with the configured client ID, exact production callback and only email/profile/openid scopes. Actual Google authorization/code exchange was not performed by the agent. Receipt: ignored `test-results/google-login-release.json`. The temporary secrets file was removed after deployment.
