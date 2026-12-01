# Backup, restore and rollback

## What protects the data

| Mechanism          | Detail                                                                                                                                                                                                    |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **D1 Time Travel** | Always on, no cost. Restore to any minute within **7 days on Workers Free / 30 days on Paid** (Cloudflare docs, Nov 2026). Available because `amigurumi-db-staging` is `version: production`              |
| Manual export      | `wrangler d1 export amigurumi-db-staging --env staging --remote --output backup.sql` for longer retention. Store the file privately (it may contain personal data once real users exist); never commit it |
| Revision history   | Articles keep the last 30 revisions in `pattern_article_revisions` (content only, not reader data)                                                                                                        |
| Soft guards        | Deleting a pattern with reader notes is refused (409); annotation foreign keys are `RESTRICT`; at least one active owner must remain                                                                      |

## Before any remote migration or risky change

1. Verify the target: account `4a9ca95c0eee5068eccc796c838997ad`, database `amigurumi-db-staging`, environment staging.
2. Record the bookmark:
   ```powershell
   cd apps/api
   wrangler d1 time-travel info amigurumi-db-staging --env staging
   ```
3. Export if the data matters: `wrangler d1 export ... --remote --output pre-migration.sql`.
4. Apply the migration, run the smoke test.

(The first staging migration was applied to an **empty** database after confirming `num_tables = 0`, so no backup was needed.)

## Restore

```powershell
# destructive: overwrites the database in place, cancels in-flight queries
wrangler d1 time-travel restore amigurumi-db-staging --env staging --timestamp=<unix seconds>
# or to a bookmark taken earlier
wrangler d1 time-travel restore amigurumi-db-staging --env staging --bookmark=<bookmark>
```

The command prints the previous bookmark so the restore itself can be undone.

## Rollback

| Problem                  | Action                                                                                                                                                                       |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Bad code deploy          | `wrangler rollback --env staging` or redeploy the previous commit                                                                                                            |
| Bad migration            | restore to the pre-migration bookmark, then fix forward with a new migration; never edit an applied one                                                                      |
| Accidental data deletion | Time Travel to just before it (within retention)                                                                                                                             |
| Leaked secret            | rotate it (`wrangler secret put`); rotating `JWT_SIGNING_KEY` / `ADMIN_SESSION_PEPPER` signs everyone out; revoke sessions by deleting rows in `sessions` / `admin_sessions` |
| Compromised admin        | set `admin_users.status = 'disabled'` (takes effect on the next request) and delete their `admin_sessions`                                                                   |

## Reader data and deletion

`DELETE /me` removes the user and, by cascade, every private record. Backups and Time Travel history can still contain that data until they age out (7/30 days). State this in the privacy notice before real users sign up.

## Recovery drills

Do once before production: restore staging to a bookmark, check row counts and a catalogue request, then undo the restore using the printed previous bookmark.

## Drill result and a restore caveat (2026-12-01)

`pnpm --filter @amigurumi/api backup:drill` exports the local database, imports it into an empty one and compares every table: 35/35 restored with identical row counts. **`wrangler d1 export` output cannot be imported as is**: it lists tables alphabetically, so child rows (`accounts`) arrive before their parent table (`users`) exists and SQLite refuses them. Run the export through `node apps/api/scripts/lib/dump-order.mjs backup.sql backup.restorable.sql` (schema first, rows after) before importing into an empty database. Time Travel restores are not affected. The drill has not yet been run against staging; see `STAGING-RELIABILITY.md`.
