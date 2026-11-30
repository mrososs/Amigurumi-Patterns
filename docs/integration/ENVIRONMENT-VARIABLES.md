# Environment variables

The committed template is [`.env.example`](../../.env.example). Real values live only in untracked files
(`.env.local`, `.dev.vars`) or in Cloudflare secrets. **Never commit a secret.**

## Frontends (mobile and admin)

Vite exposes only `VITE_*` variables, and everything with that prefix ends up in the public bundle. Put nothing secret here.

| Variable            | Required           | Default | Meaning                                                           |
| ------------------- | ------------------ | ------- | ----------------------------------------------------------------- |
| `VITE_API_MODE`     | no                 | `mock`  | `mock`, `local` or `staging`                                      |
| `VITE_API_BASE_URL` | when mode ≠ `mock` | none    | Origin of the API, no path suffix. Local: `http://localhost:8787` |

Validated once at start-up by `parseClientEnv()` (`packages/contracts/src/env.ts`). An invalid value fails fast with a readable error.
Components read the parsed config from a single module; they never touch `import.meta.env` or hard-code a URL.

| Mode    | Command                                                                       | Backend needed          |
| ------- | ----------------------------------------------------------------------------- | ----------------------- |
| mock    | `pnpm dev:mobile`                                                             | none                    |
| local   | `VITE_API_MODE=local VITE_API_BASE_URL=http://localhost:8787 pnpm dev:mobile` | `pnpm dev:api`          |
| staging | `VITE_API_MODE=staging VITE_API_BASE_URL=<staging origin> pnpm dev:mobile`    | deployed staging Worker |

There is no `production` mode in this repository's scripts. Production builds are a later, separate task.

## API (Worker), Track B

Defined and validated by the Worker (Zod parse of `env` on first request). Names are fixed here so the frontend docs and the Worker agree.

| Name                                           | Kind                  | Purpose                                                                                                                              |
| ---------------------------------------------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `DB`                                           | D1 binding            | primary database                                                                                                                     |
| `MEDIA`                                        | R2 binding            | image storage                                                                                                                        |
| `CACHE`                                        | KV binding (optional) | rate-limit counters, catalogue cache                                                                                                 |
| `ENVIRONMENT`                                  | var                   | `local`, `staging` or `production`                                                                                                   |
| `ALLOWED_ORIGINS`                              | var                   | comma-separated CORS / CSRF allow-list. Local: `http://localhost:8100,http://localhost:4200,https://localhost,capacitor://localhost` |
| `MEDIA_PUBLIC_BASE_URL`                        | var                   | origin that serves `variants[].url`                                                                                                  |
| `JWT_ISSUER`, `JWT_AUDIENCE`                   | var                   | token claims (`amigurumi-app`)                                                                                                       |
| `JWT_SIGNING_KEY`                              | **secret**            | signs reader access tokens                                                                                                           |
| `ADMIN_SESSION_PEPPER`                         | **secret**            | keyed hash of admin session ids                                                                                                      |
| `ADMIN_SEED_EMAIL`, `ADMIN_SEED_PASSWORD_HASH` | var / **secret**      | first owner, used by the seed script only                                                                                            |
| `EMAIL_API_KEY`, `EMAIL_FROM`                  | **secret** / var      | transactional email (password reset)                                                                                                 |
| `FCM_SERVICE_ACCOUNT`                          | **secret**            | push delivery (later native task)                                                                                                    |
| `R2_UPLOAD_SIGNING_SECRET`                     | **secret**            | signs one-time upload URLs, if not using R2 presigned URLs                                                                           |

Local development: copy `apps/api/.dev.vars.example` to `apps/api/.dev.vars` (git-ignored). Staging and production secrets are set with
`wrangler secret put` and are never written to a file in this repository. This session does not create Cloudflare resources.

## Native (later)

AdMob app ids and unit ids belong in native config and in the `ad_placements` table. They are public identifiers, not secrets, but
`testMode = true` must use Google's sample ids until a release is approved.

## CI

GitHub Actions needs no secrets for build, lint, typecheck and test. Playwright runs against the mock API.
