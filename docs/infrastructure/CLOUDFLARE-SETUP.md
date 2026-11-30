# Cloudflare setup and account isolation

Verified on 2026-11-30 with the Cloudflare connector (read-only discovery, then the writes listed in RESOURCE-INVENTORY.md).

## Account isolation

| Check                             | Result                                                                                                                                                                                           |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Accounts visible to the connector | **1**: "Amigurumi Patterns" (`4a9ca95c0eee5068eccc796c838997ad`, type standard, created 2026-11-30)                                                                                              |
| Gharzetak account                 | **Not visible to this connection and never touched.** The connector is authorised for the Amigurumi account only. No Gharzetak resource was listed, read, modified, migrated, renamed or deleted |
| Amigurumi account existed?        | Yes, created by the owner before this task. Nothing to create                                                                                                                                    |
| Contents when found               | Empty: 0 Workers, 0 D1 databases, 0 KV namespaces, 0 zones, no workers.dev subdomain                                                                                                             |
| Connector membership              | Owner of the account (Super Administrator). Billing and subscription _reads_ are denied to the connector (HTTP 403 `10000`), so the plan could not be confirmed from the API                     |
| Local Wrangler                    | **Not authenticated** (`wrangler whoami` → "not authenticated"), and `CLOUDFLARE_ACCOUNT_ID` / `CLOUDFLARE_API_TOKEN` are unset. Wrangler cannot reach any account until someone logs it in      |

Controls that keep it that way:

1. `apps/api/wrangler.jsonc` pins `account_id` to the Amigurumi account at the top level.
2. `apps/api/scripts/deploy-guard.mjs` runs before every deploy (`pnpm deploy:staging`). It refuses to continue unless: the target is `staging`; `account_id` is the Amigurumi id; `CLOUDFLARE_ACCOUNT_ID` (if set) is the same id; the worker is `amigurumi-api-staging`; the database is `amigurumi-db-staging` with a real UUID (not a placeholder, not the local id, not the production id). There is deliberately no production deploy script.
3. Every remote write made through the connector re-verified the account id and name first, and the database id/name/emptiness before applying a migration.
4. Nothing from Gharzetak is reused: databases, buckets, secrets, tokens and email credentials are all new for this project.

## What the connector can and cannot do

| Capability                                                   | Status                                                                                                                                                                                          |
| ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Read accounts, Workers, D1, KV, members                      | Works                                                                                                                                                                                           |
| Create/query D1 databases                                    | Works (used)                                                                                                                                                                                    |
| Create Workers / secrets / schedules / workers.dev subdomain | Permitted by the role; not yet used (see below)                                                                                                                                                 |
| R2                                                           | **Blocked: "Please enable R2 through the Cloudflare Dashboard" (HTTP 403 `10042`)**. R2 must be activated on the account first; that step can require a payment method, so it was not attempted |
| Subscriptions / billing                                      | Read denied                                                                                                                                                                                     |
| Fetch from the public internet inside the sandbox            | Blocked (GitHub raw returned 403)                                                                                                                                                               |
| Upload a Worker bundle                                       | Technically possible but the 2.9 MB bundle cannot be passed through a tool call and the sandbox cannot download it, so the **Worker upload needs Wrangler with credentials**                    |

## Deployment credentials (done 2026-11-30)

The owner supplied an API token in chat. It was verified (`/user/tokens/verify` → active; `/accounts` → **only** "Amigurumi Patterns"), used only as an environment variable for the deploy/secret/seed/smoke commands, and **written to no file** (a scan of the repo, worktrees and scratch files found no copy). Wrangler is therefore authenticated for that one account.

**Recommended now:** because the token appeared in a chat transcript, **roll or revoke it** in the Cloudflare dashboard (My Profile → API Tokens) and create a new one with only _Workers Scripts: Edit_ and _D1: Edit_ for this account when the next deploy is needed. Prefer `wrangler login` or setting the token in your own shell for future sessions.

## Steps that need the owner (and why)

1. ~~Authenticate Wrangler once for deployment.~~ **Done** (see above); revoke the shared token.
2. ~~Choose the workers.dev subdomain.~~ **Done**: `amigurumi-patterns` (proposed name used).
3. **R2 (optional, later).** Enable R2 in the dashboard when image upload is needed. Free tier: 10 GB-month, 1 M Class A, 10 M Class B operations per month, free egress; activation may require a payment method. Until then media routes answer `503 unavailable` and local/test use miniflare's simulated R2.

## Reproducing the discovery

```text
GET /accounts                                   → one account
GET /accounts/{id}/workers/scripts              → []
GET /accounts/{id}/d1/database                  → [] (before provisioning)
GET /accounts/{id}/workers/subdomain            → 404 code 10007 "no workers.dev subdomain"
GET /accounts/{id}/r2/buckets                   → 403 code 10042 "enable R2"
```
