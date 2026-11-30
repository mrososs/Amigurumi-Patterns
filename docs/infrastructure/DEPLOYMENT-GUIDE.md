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
```

Rotating `JWT_SIGNING_KEY` signs every reader out (access tokens fail, refresh tokens continue to work). Rotating `ADMIN_SESSION_PEPPER` signs every administrator out.

## Seed and first administrator

```powershell
# synthetic catalogue (no admins). Statements are generated, then run against staging:
pnpm --filter @amigurumi/api exec tsx scripts/seed-statements.ts > seed.json
#   apply seed.json's statements with `wrangler d1 execute amigurumi-db-staging --env staging --remote --command "..."`
#   (one statement per call) or via the connector; delete seed.json afterwards.

# first administrator, with a password only you know
$env:ADMIN_PASSWORD = Read-Host "Admin password (12+ chars)"
pnpm --filter @amigurumi/api exec tsx scripts/create-admin-sql.ts you@example.com "Your Name" owner
#   run the printed INSERT with wrangler d1 execute ... --remote --command "<sql>"
Remove-Item Env:ADMIN_PASSWORD
```

## Smoke test after deploy

```powershell
$u = "https://amigurumi-api-staging.<subdomain>.workers.dev"
curl "$u/health"                      # {"status":"ok"}
curl "$u/ready"                       # {"status":"ready","checks":{"database":"ok"}}
curl "$u/api/v1/patterns"             # only published synthetic patterns
curl "$u/api/v1/patterns/<draft id>"  # 404
```

Then: register a test reader, log in, save progress, confirm a second reader cannot see the first reader's note (the automated equivalent lives in `tests/library.test.ts`). Check `wrangler tail --env staging` for `response_contract_violation`-free structured logs and **for CPU-limit errors (1102)**, see COST-ESTIMATE.md.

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
