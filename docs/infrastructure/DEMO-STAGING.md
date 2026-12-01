# Client demo on staging: release, content and accounts

Staging only. Production is not touched by any command here.

## 1. Release (one command, your own terminal)

```powershell
cd D:\projects\amigurumi-wt\backend
pnpm --filter @amigurumi/api release:staging --admin-dist D:\projects\amigurumi-wt\integration\apps\admin\dist --admin-env-file D:\projects\amigurumi-wt\integration\.env.e2e.local
```

Authorisation is **your own Wrangler login** (a browser sign-in the command opens if you are not signed in yet). The command never asks for, accepts, prints or stores an API token and refuses to run if `CLOUDFLARE_API_TOKEN` is set. Steps, each stopping the release on failure:

1. verifies the Amigurumi Patterns account and the staging database id;
2. records a D1 Time Travel bookmark and exports a full SQL backup to `apps/api/.backups/` (git-ignored);
3. **rehearses the migrations on a local copy of that backup** and checks every row count and `PRAGMA foreign_key_check`;
4. applies migrations `0001` and `0002` to staging, then compares row counts before and after;
5. creates the `PASSWORD_PEPPER` secret if missing (random, never displayed);
6. deploys the Worker through `deploy-guard.mjs` (staging only), then the admin dashboard Worker `amigurumi-admin-staging` from the build directory you pass;
7. runs the live smoke test.

The data-safety steps (2-4) were rehearsed end to end against a local database that held the old schema and seeded rows (`node scripts/release-staging.mjs --rehearse`). Rollback text is printed and saved next to the backup:

- code: `wrangler rollback --env staging` (migrations are additive, the previous version keeps working);
- data: `wrangler d1 time-travel restore amigurumi-db-staging --env staging --bookmark=<printed bookmark>`;
- backup file: restore into an **empty** database from the `.restorable.sql` variant (see `BACKUP-RESTORE.md`).

## 2. Dashboard

`https://amigurumi-admin-staging.amigurumi-patterns.workers.dev`: static assets + a service binding to the API, same origin, so the `__Host-` SameSite=Strict cookie works. The API accepts admin writes only from `ADMIN_ALLOWED_ORIGINS` (this origin and `http://localhost:4200`); the APK origin `https://localhost` is in the app CORS list only.

## 3. Content

Reusable importer for the client's two Blogger sites: `apps/api/scripts/blogger-import.mjs`.

```powershell
cd apps\api
node scripts\blogger-import.mjs                                   # dry run: nothing is changed, writes .import-cache\report.html
node scripts\blogger-import.mjs --apply --env-file <owner login file> [--remove-synthetic]
```

- Reads the public Blogger feeds only; the blogs are never modified. Everything downloaded stays in the git-ignored `.import-cache/`.
- Converts each article to the app's article format (headings, lists, one paragraph per instruction row, inline photographs, links), validates it against the real schema, uploads photographs through the normal admin flow (metadata stripped by the API), and creates category, tags, designer attribution and the original source link as a credit.
- **Rights screen (text based):** third-party credits, paid or for-sale signals and incomplete posts are **excluded**; trademarked or licensed characters become **drafts** (licence `licence-check`); everything else is imported with licence `pending-confirmation` and published **in staging only**. Production refuses unconfirmed licences. The screen cannot see photographs: **look at every cover in `report.html` for another designer's watermark** and use `--hold <url|slug>` to keep a post unpublished.
- Duplicate detection: same slug, same normalised title, or already imported (manifest) are skipped, so re-running is safe.
- Featured patterns: six published patterns, mixed Arabic/English, spread across categories, best first. The dashboard lets the owner change them.
- `--remove-synthetic` deletes the old synthetic test patterns, media, category and tags only after at least one real pattern was published.

## 4. Accounts

| Account                | Purpose                     | How it is handled                                                                                                                                         |
| ---------------------- | --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| temporary E2E owner    | automated integration tests | credentials only in the integration worktree's git-ignored `.env.e2e.local`; removed after the tests (sessions revoked, account deleted, audit rows kept) |
| persistent demo owner  | the client demonstration    | random password, saved only to `apps/api/.demo-credentials/demo-accounts.txt` (git-ignored, ACL restricted to the Windows user)                           |
| persistent demo reader | the client demonstration    | same file; registered through the public API after the release                                                                                            |

Passwords are never typed, printed, committed, logged or put in a frontend bundle (no `VITE_` variable carries a credential).
