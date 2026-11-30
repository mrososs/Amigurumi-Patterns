# Environments

Three fully separate environments. Nothing is inherited between them except compatibility settings, and no staging resource may point at production.

|             | Local                                                                            | Staging                                                                           | Production                                   |
| ----------- | -------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | -------------------------------------------- |
| Where       | your machine                                                                     | Cloudflare account "Amigurumi Patterns"                                           | not provisioned                              |
| Config      | top level of `apps/api/wrangler.jsonc`                                           | `env.staging`                                                                     | `env.production` (template, placeholders)    |
| Worker name | `amigurumi-api-local` (never deployed)                                           | `amigurumi-api-staging`                                                           | `amigurumi-api-production`                   |
| Database    | miniflare D1 `amigurumi-db-local` (`.wrangler/state`)                            | `amigurumi-db-staging` (`d115dfc8-f646-49c1-a2ad-1f0e87b78e7b`)                   | `amigurumi-db-production` (not created)      |
| Media       | miniflare R2 `amigurumi-media-local`                                             | `amigurumi-media-staging` (private bucket, created 2026-11-30)                    | `amigurumi-media-production` (not created)   |
| Secrets     | `apps/api/.dev.vars` (git-ignored, throwaway)                                    | Cloudflare secrets, random, staging-only                                          | Cloudflare secrets, separate again           |
| Email       | `outbox` table                                                                   | `outbox` table (no provider approved)                                             | `provider` (not implemented; needs approval) |
| Push        | dry-run                                                                          | dry-run                                                                           | dry-run until FCM approved                   |
| Data        | synthetic seed                                                                   | synthetic only, **no administrators seeded**                                      | real (later)                                 |
| CORS        | `localhost:8100`, `localhost:4200`, `https://localhost`, `capacitor://localhost` | `localhost:8100`, `localhost:4200` (add the deployed admin origin when it exists) | production origins only                      |
| Cron        | none                                                                             | `*/5 * * * *`                                                                     | `*/5 * * * *`                                |
| Deploy      | `pnpm dev`                                                                       | `pnpm deploy:staging` (guarded)                                                   | **no script; explicit approved task**        |

## Rules

1. **Separate secrets per environment.** `JWT_SIGNING_KEY`, `ADMIN_SESSION_PEPPER` and `BETTER_AUTH_SECRET` are generated independently for each. A token issued by staging is rejected by production (different issuer, audience and key).
2. **Separate identities.** `JWT_ISSUER`/`JWT_AUDIENCE` differ per environment (`amigurumi-api-staging` / `amigurumi-app-staging`).
3. **Config is validated at start-up** (`src/config/config.ts`): missing or weak secrets, or an unknown `ENVIRONMENT`, fail fast.
4. **Environment-specific behaviour** is driven by `ENVIRONMENT` only: response-contract validation runs in `local`; HSTS is added outside `local`; the media-licence publish gate is enforced in `production`.
5. **No production data in lower environments.** Staging uses synthetic data only. Do not copy a production export into staging.
6. **Admin accounts.** Local/test seed known synthetic admins. Staging and production must never contain a known password: create admins with `scripts/create-admin-sql.ts` using a password only its owner knows.

## Local quick start

```powershell
cd D:\projects\amigurumi-wt\backend
pnpm install
copy apps\api\.dev.vars.example apps\api\.dev.vars      # then set the three secrets to any random values
pnpm --filter @amigurumi/api db:migrate:local
pnpm --filter @amigurumi/api db:seed:local              # synthetic data, local admins
pnpm --filter @amigurumi/api dev                         # http://localhost:8787
pnpm --filter @amigurumi/api test                        # runs inside workerd with in-memory D1/R2
```
