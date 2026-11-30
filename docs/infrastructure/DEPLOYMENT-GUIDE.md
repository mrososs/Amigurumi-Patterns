# Deployment guide

Staging only. Production is a template and needs an explicit, approved task.

## One-time

1. **Authenticate Wrangler** for this account (owner action): `wrangler login`, or set `CLOUDFLARE_API_TOKEN` to a token restricted to the Amigurumi account with _Workers Scripts: Edit_ and _D1: Edit_. Never put the token in Git. Leave `CLOUDFLARE_ACCOUNT_ID` unset or equal to `4a9ca95c0eee5068eccc796c838997ad`.
2. **Register the workers.dev subdomain** (free; dashboard → Workers & Pages, or `PUT /accounts/{id}/workers/subdomain`). The URL will be `https://amigurumi-api-staging.<subdomain>.workers.dev`.
3. **Database** exists: `amigurumi-db-staging` (`d115dfc8-f646-49c1-a2ad-1f0e87b78e7b`), migration `0000_init.sql` applied, and its id is already recorded under `env.staging` in `wrangler.jsonc` (the deploy guard refuses a placeholder).

## Every deploy

```powershell
cd D:\projects\amigurumi-wt\backend
pnpm check                                    # format, lint, typecheck, tests, contracts
pnpm --filter @amigurumi/api deploy:staging   # runs deploy-guard first, then wrangler deploy --env staging
```

`deploy-guard` verifies account id, `staging` target, worker/database names and that the database id is a real, non-local, non-production UUID.

## Migrations

```powershell
# generate after changing packages/database/src/schema.ts
pnpm --filter @amigurumi/database generate
# local first
pnpm --filter @amigurumi/api db:migrate:local ; pnpm --filter @amigurumi/api test
# staging (verify target first; take a Time Travel bookmark; see BACKUP-RESTORE.md)
cd apps/api
wrangler d1 time-travel info amigurumi-db-staging --env staging
wrangler d1 migrations apply DB --env staging --remote
```

Rules: migrations are forward-only and additive where possible; never edit an applied migration (add a new one); apply to local, then staging, never to production from here.

## Secrets (staging)

Set once, random and independent of every other environment:

```powershell
cd apps/api
# generate values locally, e.g.  node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
wrangler secret put JWT_SIGNING_KEY --env staging
wrangler secret put ADMIN_SESSION_PEPPER --env staging
wrangler secret put BETTER_AUTH_SECRET --env staging
wrangler secret put PASSWORD_PEPPER --env staging   # NEW, required: the Worker refuses to start without it outside local
```

Rotating `JWT_SIGNING_KEY` signs every reader out (access tokens fail, refresh tokens continue to work). Rotating `ADMIN_SESSION_PEPPER` signs every administrator out.

## Seed and first administrator

```powershell
# synthetic catalogue (no admins). Statements are generated, then run against staging:
pnpm --filter @amigurumi/api exec tsx scripts/seed-statements.ts > seed.json
#   apply seed.json's statements with `wrangler d1 execute amigurumi-db-staging --env staging --remote --command "..."`
#   (one statement per call) or via the connector; delete seed.json afterwards.

# first administrator: interactive, hidden password (see docs/backend/AUTHENTICATION.md)
pnpm --filter @amigurumi/api admin:bootstrap -- --staging
```

## Deploying the update (contract updates 1 and 2)

Deploy only from your own shell, authenticated with `wrangler login` (never paste a token into a chat or a file). Order matters:

1. Contract PRs merged and the **clients that accept the new optional fields** shipped first (strict response schemas; see `CONTRACT-CHANGELOG.md`, "Deployment order").
2. Take a Time Travel bookmark, then apply migration `0001`: `wrangler d1 migrations apply amigurumi-db-staging --env staging --remote`.
3. `wrangler secret put PASSWORD_PEPPER --env staging` (random, 32+ characters, independent of every other secret).
4. Set `ADMIN_ALLOWED_ORIGINS` (dashboard origin) in `wrangler.jsonc`; keep `RATE_LIMIT_MULTIPLIER=5` and `EMAIL_MODE=outbox`; leave `EMAIL_DELIVERY_ENABLED` and `PUSH_DELIVERY_ENABLED` off.
5. `pnpm --filter @amigurumi/api deploy:staging`, then `pnpm --filter @amigurumi/api admin:bootstrap -- --staging`, then the smoke test.
6. Deploy the admin proxy (`infrastructure/cloudflare/admin-proxy`) after building the dashboard, and add its URL to `ADMIN_ALLOWED_ORIGINS`.

## Smoke test after deploy

Automated (live, creates and deletes two throwaway readers):

```powershell
node apps/api/scripts/smoke-staging.mjs https://amigurumi-api-staging.amigurumi-patterns.workers.dev
# optional admin checks: set SMOKE_ADMIN_EMAIL and SMOKE_ADMIN_PASSWORD in the environment first
```

It refuses any URL that is not `https://amigurumi-api-staging.<subdomain>.workers.dev`. The last live run (before update 2) passed 65/65. The script never clears rate-limit records: it uses fresh random accounts and staging scales per-IP limits with `RATE_LIMIT_MULTIPLIER`; update-2 checks run only when the deployed Worker contains them. Also watch `wrangler tail --env staging` for 1102 (CPU) errors. On Windows use Node (the script) or a browser: `curl` fails the TLS handshake to workers.dev on some machines.

## Rollback

- **Code:** `wrangler rollback --env staging` (previous version) or redeploy the previous commit.
- **Data:** D1 Time Travel (BACKUP-RESTORE.md).
- **Emergency stop:** `wrangler delete --env staging` removes the Worker; the database is untouched.

## Safeguards against accidental production deployment

- no production deploy script exists;
- `deploy-guard.mjs` accepts only `staging`;
- production `wrangler.jsonc` values are placeholders;
- the account id is pinned and checked;
- CI has no deploy job.
