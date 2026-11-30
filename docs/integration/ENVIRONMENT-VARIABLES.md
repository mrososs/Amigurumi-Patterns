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

## Update 2 additions (Worker)

| Name                         | Kind           | Purpose                                                                                                                                                                       |
| ---------------------------- | -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `BETTER_AUTH_SECRET`         | **secret**     | Better Auth internal signing/encryption (≥ 32 characters)                                                                                                                     |
| `ADMIN_ALLOWED_ORIGINS`      | var            | dashboard origin(s) allowed to drive the admin cookie (CSRF Origin check and credentialed CORS). Local: `http://localhost:4200`. Never the mobile app origins; `*` is refused |
| `PASSWORD_PEPPER`            | **secret**     | Keyed pre-hash of passwords (≥ 32 characters). Required outside `local`; rotating it invalidates every password, so treat it as permanent                                     |
| `PASSWORD_PBKDF2_ITERATIONS` | var (optional) | Default 100 000 (the Workers maximum)                                                                                                                                         |
| `RATE_LIMIT_MULTIPLIER`      | var (optional) | Integer 1–10 multiplying per-IP limits. **Must be 1 in production** (validated). Used in staging so repeatable smoke tests do not need the limiter cleared                    |
| `EMAIL_MODE`                 | var            | `outbox` (default) or `resend`                                                                                                                                                |
| `EMAIL_DELIVERY_ENABLED`     | var            | `true` only after sender, key and recipients are approved. Default `false` (messages are queued, not sent)                                                                    |
| `EMAIL_FROM`                 | var            | verified sender address                                                                                                                                                       |
| `EMAIL_ALLOWED_RECIPIENTS`   | var            | comma-separated addresses or `@domain` patterns; **mandatory outside production** so test mail cannot reach real people                                                       |
| `RESEND_API_KEY`             | **secret**     | Resend API key                                                                                                                                                                |
| `PUSH_DELIVERY_ENABLED`      | var            | `true` only after Firebase credentials and a test recipient are approved. Default `false`                                                                                     |
| `FCM_SERVICE_ACCOUNT`        | **secret**     | Firebase service-account JSON                                                                                                                                                 |
| `PUSH_TOKEN_KEY`             | **secret**     | random secret (32+ characters) from which the AES-GCM key for stored push tokens is derived                                                                                   |
