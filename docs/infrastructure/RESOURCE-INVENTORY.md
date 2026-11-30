# Resource inventory

Non-secret. Only values returned by Cloudflare appear as IDs; anything not created says so. Last verified 2026-11-30.

## Account

| Item         | Value                                                                                  |
| ------------ | -------------------------------------------------------------------------------------- |
| Account name | Amigurumi Patterns                                                                     |
| Account ID   | `4a9ca95c0eee5068eccc796c838997ad`                                                     |
| Plan         | Not readable by the connector. Treated as **Workers Free** (no subscription was added) |

## Staging

| Resource                               | Name                                                            | Status                                                                                        | ID / URL                               |
| -------------------------------------- | --------------------------------------------------------------- | --------------------------------------------------------------------------------------------- | -------------------------------------- |
| D1 database                            | `amigurumi-db-staging`                                          | **Created**, region hint EEUR, migrated                                                       | `d115dfc8-f646-49c1-a2ad-1f0e87b78e7b` |
| D1 migrations applied                  | `0000_init.sql`                                                 | **Applied** (67 statements, 33 data-model tables + `d1_migrations`, 0 foreign-key violations) | recorded in `d1_migrations`            |
| Worker                                 | `amigurumi-api-staging`                                         | **Not deployed** (needs Wrangler credentials, see CLOUDFLARE-SETUP.md)                        | no URL yet                             |
| workers.dev subdomain                  | n/a                                                             | **Not registered** (needs the owner's choice)                                                 | none                                   |
| Cron trigger                           | `*/5 * * * *`                                                   | Configured in `wrangler.jsonc`, applied on deploy                                             | counts 1 of 5 free triggers            |
| R2 bucket                              | `amigurumi-media-staging`                                       | **Not created: R2 is not enabled on the account**                                             | none                                   |
| KV namespace                           | none needed                                                     | Rate limits use D1                                                                            | none                                   |
| Secrets                                | `JWT_SIGNING_KEY`, `ADMIN_SESSION_PEPPER`, `BETTER_AUTH_SECRET` | **Not set yet** (set on deploy, random values, never stored in Git)                           | n/a                                    |
| Admin worker `amigurumi-admin-staging` | n/a                                                             | Out of scope (frontend track)                                                                 | n/a                                    |

Synthetic staging data is prepared (`apps/api/scripts/seed-statements.ts`, no administrators) and is applied at deploy time.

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
| `MEDIA` | R2         | _absent until R2 is enabled_                                                                                                         |
| Vars    | plain text | `ENVIRONMENT=staging`, `ALLOWED_ORIGINS`, `JWT_ISSUER`, `JWT_AUDIENCE`, `APP_BASE_URL`, `EMAIL_MODE=outbox`, `MEDIA_PUBLIC_BASE_URL` |

Nothing in staging references a production database, bucket or secret; none exist.

## Isolation from Gharzetak

No Gharzetak resource was observed or touched (see CLOUDFLARE-SETUP.md). Nothing is shared: names, IDs, secrets and tokens are all new.
