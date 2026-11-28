# PostHog analytics implementation plan

> Execute in this session using the repository's Spec → Code → Verify → Test → Green workflow. Review scope before implementation.

**Goal:** Enable aibodyeditor.net visit/referral analytics in existing US PostHog project 666244, matching zombie-couple-video.net.

**Architecture:** Static defaults in config/analytics.ts; client-only SDK initialization and privacy filtering in libs/analytics/index.ts. A TanStack adapter supplies public Vite configuration and starts once after hydration. Reuse pinned posthog-js/no-external and the existing public ingestion token; separate sites by Host. No project, billing, identity, recording or click changes.

**Tech Stack:** TanStack Start, React, posthog-js 1.438.10, Cloudflare Workers, Playwright.

- [x] Record acceptance scenarios in tests/e2e/TEST-CATALOG.md before coding.
- [x] Implement config, shared initializer and TanStack root hook; add root SDK dependency and public root .env.production values.
- [x] Add EN/ZH privacy disclosure, update config/legal.ts date, document configuration in env.example and docs/implementation/posthog-analytics.md.
- [x] Build Cloudflare app, run local Workers preview on an unused port and inspect homepage/privacy in browser.
- [x] Write real-SDK Playwright tests after DOM inspection: production Host, AI referrer/UTM, private URL/referrer filtering, stable anonymous ID, page-load-only events, localhost/preview exclusion and SSR disclosure. Intercept analytics/auth/editor status; no generation or database cleanup.
- [x] Run pinned pnpm typecheck, build, focused E2E, and wrangler deploy --dry-run; record evidence.
- [x] Deploy existing aibodyeditor Worker, verify direct-visit ingestion/SSR, open domain-filtered PostHog and save a preset. No fabricated AI referrals.

Only TanStack exists; old three-app references do not apply. Preserve pre-existing working changes. Complete live integration, including deployment, is user-authorized.
