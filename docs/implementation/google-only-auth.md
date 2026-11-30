# Google-only authentication

Released 2026-11-30 (Asia/Shanghai) as Worker `390452cf-347a-4c68-bc53-d033e84885fe`. Production Google authorization initialization returns the expected Google host and `https://aibodyeditor.net/api/auth/callback/google`; an external consent/account-creation flow was not completed.

The sign-in/sign-up pages and editor dialog expose Google only. Email/password forms, recovery pages, dashboard password controls and Better Auth email/phone configuration are commented out and retained. Existing accounts and balances are not migrated; the welcome grant remains 15 credits once per account.

`libs/auth/login-policy.ts` rejects retired email, verification, password and phone endpoints at the HTTP boundary before opening a database connection. Better Auth also disables these paths and email/password authentication. Google callbacks, sessions and sign-out remain enabled. Existing-account linking requires the provider to verify the matching email.

The editor's `Sign in to try free now` action opens Google authorization directly in a popup and requests `disableRedirect: true`; there is no intermediate dialog. The same `useSocialSignIn` logic drives the standard Google button. It checks the session until success, cancellation or timeout; its local photos/settings stay mounted. Standalone sign-in continues to use a validated `returnTo`. Requests with no credentials return an anonymous session before opening the database during auth-page SSR.

After sign-in, the action area displays the actual shared account balance. If it cannot cover the next edit (or selected batch), the existing action becomes `Buy credits` and displays a purchase prompt. A 15-credit welcome grant permits one 10-credit edit, leaving 5 credits; the result remains downloadable. Opening the purchase panel neither generates an edit nor initiates checkout.

Verification uses the real Better Auth handler with an in-memory adapter, isolated local Worker endpoints, and Microsoft Edge with simulated OAuth completion. It does not create production accounts, consume credits, call the image provider or complete an external Google consent flow. The legacy email-auth E2E suite is retained but disabled; `google-only-auth.spec.ts` covers the replacement behavior.
