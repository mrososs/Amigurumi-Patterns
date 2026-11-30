# Resource inventory

Non-secret. Only values returned by Cloudflare appear as IDs; anything not created says so. Last verified 2026-11-30 22:50 UTC (after R2 activation and redeploy).

## Account

| Item         | Value                                                                                  |
| ------------ | -------------------------------------------------------------------------------------- |
| Account name | Amigurumi Patterns                                                                     |
| Account ID   | `4a9ca95c0eee5068eccc796c838997ad`                                                     |
| Plan         | Not readable by the connector. Treated as **Workers Free** (no subscription was added) |

## Staging

| Resource                               | Name                                                            | Status                                                                                                                                                            | ID / URL                                                     |
| -------------------------------------- | --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| D1 database                            | `amigurumi-db-staging`                                          | **Created**, region hint EEUR, migrated                                                                                                                           | `d115dfc8-f646-49c1-a2ad-1f0e87b78e7b`                       |
| D1 migrations applied                  | `0000_init.sql`                                                 | **Applied** (67 statements, 33 data-model tables + `d1_migrations`, 0 foreign-key violations)                                                                     | recorded in `d1_migrations`                                  |
| Worker                                 | `amigurumi-api-staging`                                         | **Deployed**, version `6112ac6a-7124-446b-ab20-a0e8720f8715` (the only Worker in the account; includes the R2 binding)                                            | https://amigurumi-api-staging.amigurumi-patterns.workers.dev |
| workers.dev subdomain                  | `amigurumi-patterns`                                            | **Registered** 2026-11-30 (free; changeable in the dashboard, which would change the URL)                                                                         | `amigurumi-patterns.workers.dev`                             |
| Cron trigger                           | `*/5 * * * *`                                                   | **Registered** on the Worker (verified through the API)                                                                                                           | counts 1 of 5 free triggers                                  |
| R2 bucket                              | `amigurumi-media-staging`                                       | **Created** 2026-11-30 (Standard, EEUR, private; r2.dev public access **disabled**; no custom domain). Bound as `MEDIA`. 0 objects after the smoke test           | bucket id `e1e6791592cc45c49e858649777bdead`                 |
| KV namespace                           | none needed                                                     | Rate limits use D1                                                                                                                                                | none                                                         |
| Secrets                                | `JWT_SIGNING_KEY`, `ADMIN_SESSION_PEPPER`, `BETTER_AUTH_SECRET` | **Set** (names verified with `wrangler secret list`); random 48-byte values piped straight into Wrangler, never displayed, stored or committed; unique to staging | n/a                                                          |
| Admin worker `amigurumi-admin-staging` | n/a                                                             | Out of scope (frontend track)                                                                                                                                     | n/a                                                          |

Synthetic data **applied** on 2026-11-30 (2 categories, 2 tags, 2 media rows, 4 patterns, 1 ad placement; no administrators). Staging currently has **0 administrators and 0 readers**.

## Production (templates only)

| Resource | Name                         | Status                                            |
| -------- | ---------------------------- | ------------------------------------------------- |
| Worker   | `amigurumi-api-production`   | Template in `wrangler.jsonc`; **not provisioned** |
| D1       | `amigurumi-db-production`    | **Not created**                                   |
| R2       | `amigurumi-media-production` | **Not created**                                   |
| Admin    | `amigurumi-admin-production` | Out of scope                                      |

`wrangler.jsonc` production values are `REPLACE_WITH_…` placeholders and the deploy guard refuses them.

## Bindings (staging)

| Binding | Type       | Target                                                                                                                               |
| ------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `DB`    | D1         | `amigurumi-db-staging` (`d115dfc8-…`)                                                                                                |
| `MEDIA` | R2         | `amigurumi-media-staging`                                                                                                            |
| Vars    | plain text | `ENVIRONMENT=staging`, `ALLOWED_ORIGINS`, `JWT_ISSUER`, `JWT_AUDIENCE`, `APP_BASE_URL`, `EMAIL_MODE=outbox`, `MEDIA_PUBLIC_BASE_URL` |

Nothing in staging references a production database, bucket or secret; none exist.

## Isolation from Gharzetak

No Gharzetak resource was observed or touched (see CLOUDFLARE-SETUP.md). Nothing is shared: names, IDs, secrets and tokens are all new.
