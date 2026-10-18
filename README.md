# AI Body Editor

An online photo editor for adjusting body shape and proportions. Upload a portrait, choose an editing mode, adjust the intensity, and generate an edited photo. Use optional instructions for specific changes such as a slimmer waist, broader shoulders, or longer-looking legs.

**[Open AI Body Editor](https://aibodyeditor.net)**

## Features

- **Four editing modes:** Slim, Muscle, Proportions, and Breast, with adjustable intensity from 1 to 100.
- **Custom instructions:** Describe targeted changes alongside the selected mode and intensity.
- **10 interactive examples:** Compare original photos with saved editor results and load an example's photo and settings into the editor.
- **Side-by-side workspace:** View the input and generated result separately, download the output, or continue editing it as the next input.
- **Optional outline preview:** A visual guide for the selected settings. Generating an edit does not depend on outline detection.
- **My Works:** Signed-in users can revisit, download, continue editing, and delete their saved results.
- **Focused tools:** Body Editor, Skinny Filter, Breast Expansion, Muscle Generator, Leg Lengthener, and Waist Slimmer share the same editor with relevant defaults and examples.
- **Responsive interface:** Desktop and mobile layouts with server-rendered public pages.

Changing settings does not generate a new image automatically. Select **Edit Photo** to apply the current settings. Results vary by photo.

## Current MVP

- Guests receive one free edit.
- An account receives a one-time grant of **10 welcome credits**. Each edit costs **10 credits**; welcome credits can also be used to continue editing a result.
- Failed edits preserve the guest opportunity or refund the charged credits, subject to retry limits.
- Email and password registration and sign-in are available. Social login and password-reset emails are deferred.
- Credit-pack checkout is not available yet.
- Generated results are stored privately for **30 days**, with scheduled expiry cleanup and individual deletion from My Works.

Read the [Privacy Policy](https://aibodyeditor.net/privacy), [Terms of Service](https://aibodyeditor.net/terms), and [Image Deletion and Retention](https://aibodyeditor.net/deletion) pages for details.

## Technology

| Area | Stack |
| --- | --- |
| Application | TanStack Start, TanStack Router, React, TypeScript, Vite |
| Interface | Tailwind CSS, Radix UI, shared React components |
| Authentication | Better Auth |
| Database | PostgreSQL and Drizzle ORM; Cloudflare Hyperdrive in production |
| Hosting | Cloudflare Workers and static assets |
| Result storage | Private Cloudflare R2 bucket; local filesystem during Node development |
| Image editing | Server-side image-edit gateway integration |
| Tooling | pnpm workspaces, Turborepo, Vitest, Playwright |

## Repository Structure

```text
apps/tanstack-app/   Web application, routes, editor UI, and Worker entry point
libs/               Shared AI, authentication, credits, database, and storage logic
libs/react-shared/  Shared React components and hooks
config/             Editing modes, topic defaults, credits, and service configuration
tests/              Unit, API, and browser tests
scripts/            Development and verification utilities
docs/               Implementation notes and deployment guides
```

This repository contains one application: `apps/tanstack-app`.

## Local Development

Requirements: **Node.js 22+**, **pnpm 9.4.0** through Corepack, a development PostgreSQL database, and credentials for the configured image-edit gateway.

```bash
git clone https://github.com/diegobona/aibodyeditor.git
cd aibodyeditor
corepack pnpm install --frozen-lockfile
cp env.example .env
```

Set these values in the root `.env` file:

| Variable | Purpose |
| --- | --- |
| `APP_BASE_URL` | Local application origin, usually `http://localhost:7001` |
| `BETTER_AUTH_URL` | Same local origin |
| `BETTER_AUTH_SECRET` | A private random signing secret of at least 32 characters |
| `DB_DIALECT` | `pg` |
| `DATABASE_URL` | Connection string for your development PostgreSQL database |
| `OPENAI_API_KEY` | API key for the configured image-edit gateway |
| `OPENAI_BASE_URL` | Compatible gateway origin or base URL ending in `/v1` |

The image-edit model and request limits are configured in [`config/body-editor.ts`](config/body-editor.ts). The configured gateway must support that model and the image-edit endpoint. Keep credentials out of version control.

Initialize your development database and start the application:

```bash
corepack pnpm db:push
corepack pnpm dev
```

Open [localhost:7001](http://localhost:7001). Local generated results are stored under `data/body-edits/`.

## Verification

```bash
corepack pnpm typecheck
corepack pnpm build
corepack pnpm exec vitest run tests/unit/ai/body-edit.test.ts tests/unit/ai/body-edit-result.test.ts
```

Browser tests require a running app and their test dependencies. See [`tests/e2e/TEST-CATALOG.md`](tests/e2e/TEST-CATALOG.md) for scenarios and [`tests/e2e/AGENTS.md`](tests/e2e/AGENTS.md) for setup.

## Deployment

The live site runs on Cloudflare Workers at **https://aibodyeditor.net**. Production uses PostgreSQL through Hyperdrive and a private R2 bucket for generated results. An hourly scheduled task removes expired results.

Deployment configuration is in [`apps/tanstack-app/wrangler.jsonc`](apps/tanstack-app/wrangler.jsonc). Configure your own Cloudflare account, domain, database connection, bucket bindings, and Worker secrets before deploying a separate instance.

```bash
corepack pnpm build
cd apps/tanstack-app
corepack pnpm exec wrangler deploy
```

See the [deployment guide](docs/user-guide/deployment/cloudflare-workers.md) and [Workers compatibility notes](apps/tanstack-app/CF-NOTES.md).

## Contact

Operated by **AI Body Editor**. For support, privacy, or deletion requests: **zw83716@gmail.com**.

The project was built on the TinyShip foundation and customized for AI Body Editor.
