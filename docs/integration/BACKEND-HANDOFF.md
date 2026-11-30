# Backend handoff to the frontend session

Status: **backend implemented, tested locally, and DEPLOYED to staging with R2 enabled; 65 live smoke checks pass (including real media upload/serve/delete).** Production is not provisioned.
Written 2026-12-01 on `feat/cloudflare-backend`.

## 1. Staging API URL

**`https://amigurumi-api-staging.amigurumi-patterns.workers.dev`** (Worker `amigurumi-api-staging`, version `11c084b7-5760-45b5-b254-c32ebcd089f2`, deployed 2026-11-30 22:21 UTC). Probes: `/health`, `/ready`. Use this as `VITE_API_BASE_URL` with `VITE_API_MODE=staging`. The staging CORS allow-list is `http://localhost:8100` and `http://localhost:4200` only; add the deployed admin origin to `wrangler.jsonc` when it exists.

Staging contains **synthetic data only** (4 patterns: 1 EN + 1 AR published, 1 draft, 1 scheduled) and **no administrator accounts**: create yours with `apps/api/scripts/create-admin-sql.ts` (a password only you know). Windows note: `curl` (Schannel) fails the TLS handshake with workers.dev on this machine; Node's `fetch` and browsers work.

## 2. Verified Cloudflare account and resources

|                                |                                                                                                                                                                                       |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Account                        | "Amigurumi Patterns", ID `4a9ca95c0eee5068eccc796c838997ad` (the only account the connector can see; Gharzetak untouched)                                                             |
| D1 `amigurumi-db-staging`      | **created and migrated**, ID `d115dfc8-f646-49c1-a2ad-1f0e87b78e7b`                                                                                                                   |
| Worker `amigurumi-api-staging` | **deployed** (version `6112ac6a-7124-446b-ab20-a0e8720f8715`), `https://amigurumi-api-staging.amigurumi-patterns.workers.dev`, cron `*/5 * * * *`, secrets set (random, staging-only) |
| R2 `amigurumi-media-staging`   | **created, private, bound as `MEDIA`** (r2.dev public access disabled)                                                                                                                |
| Production                     | templates only, nothing provisioned                                                                                                                                                   |

Full table: `docs/infrastructure/RESOURCE-INVENTORY.md`.

## 3. Run the API locally (use this now)

```powershell
cd D:\projects\amigurumi-wt\backend
pnpm install
copy apps\api\.dev.vars.example apps\api\.dev.vars   # set the three secrets to any random strings
pnpm --filter @amigurumi/api db:migrate:local
pnpm --filter @amigurumi/api db:seed:local
pnpm --filter @amigurumi/api dev                       # http://localhost:8787
```

Frontend: `VITE_API_MODE=local` and `VITE_API_BASE_URL=http://localhost:8787` (origin only; the client adds `/api/v1`).

Seeded **local-only** admins (password `Synthetic-Admin-Pass-1`): `owner@example.test`, `editor@example.test`, `analyst@example.test`. Readers self-register. Seeded content: 2 categories, 2 tags, 4 patterns (1 EN + 1 AR published, 1 draft, 1 scheduled) with the fixed ids exported from `apps/api/src/seed/synthetic.ts` (`IDS`). Cover images are database rows only; with simulated R2 and no uploaded file, `variants[].url` returns `404` until you upload through the admin flow.

## 4. Routes

All 80 operations in `packages/contracts/src/routes.ts` / `docs/integration/openapi.yaml` are implemented (base `/api/v1`). Plus non-contract routes:

| Route                                                            | Notes                                                                                                         |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `GET /health`, `GET /ready`                                      | no auth; `/ready` checks D1                                                                                   |
| `GET /api/v1/_ba/verify-email?token=`                            | email verification link (Better Auth)                                                                         |
| `PUT /api/v1/admin/media/uploads/{id}/content?expires&signature` | the `uploadUrl` returned by `adminCreateMediaUpload`: send raw bytes with the returned headers, **no cookie** |
| `GET /api/v1/media/{id}`                                         | image bytes (the `variants[].url` of every `MediaRef`)                                                        |

## 5. Authentication requirements

| Caller | Credential                                         | Notes                                                                                                                                                                                                             |
| ------ | -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Guest  | none                                               | catalogue, config, ads config, analytics ingest, auth                                                                                                                                                             |
| Reader | `Authorization: Bearer <accessToken>`              | 15 min. On `401` call `/auth/refresh` once (serialise concurrent refreshes), retry once, else sign out. Refresh tokens are single-use                                                                             |
| Admin  | cookie `__Host-amg_admin` (HttpOnly, set by login) | send with `credentials: 'include'`; **every state-changing admin request must send header `X-Amigurumi-Client: admin`** and the browser's `Origin` must be in `ALLOWED_ORIGINS` (`http://localhost:4200` locally) |

`403` on `/me/*` means the account is suspended. Unknown ids and other people's ids are both `404`.

## 6. Environment variables

Frontend: `VITE_API_MODE`, `VITE_API_BASE_URL` (unchanged). Worker: see `docs/integration/ENVIRONMENT-VARIABLES.md` **plus the additions below** (`BETTER_AUTH_SECRET`, optional `PASSWORD_PBKDF2_ITERATIONS`). Local values: `apps/api/.dev.vars.example`. Secrets are never committed.

## 7. Example requests and responses

```http
POST /api/v1/auth/register
{"email":"a@example.test","password":"correct-horse-battery-1","displayName":"A","locale":"en","acceptedTerms":true}

201 {"user":{"id":"01a2…","email":"a@example.test","displayName":"A","avatarMediaId":null,"locale":"en","status":"active","emailVerifiedAt":null,"createdAt":"2026-11-30T21:54:31.602Z"},
      "tokens":{"accessToken":"eyJ…","accessTokenExpiresAt":"…","refreshToken":"…","refreshTokenExpiresAt":"…"}}
```

```http
GET /api/v1/patterns?locale=ar&pageSize=2
200 {"items":[{"id":"0197a1f0-…b002","slug":"arnab-nayem","locale":"ar","title":"الأرنب النعسان","summary":"…",
      "coverMediaId":"…e001","categoryId":"…c001","tagIds":["…d001"],"difficulty":"beginner","readingMinutes":1,
      "designer":{"name":"Synthetic Designer","url":null},"credits":[{"label":"Synthetic source","url":null}],
      "protected":true,"status":"published","publishedAt":"…","updatedAt":"…","cover":{"id":"…e001","width":960,"height":1200,
      "variants":[{"width":960,"url":"http://localhost:8787/api/v1/media/…e001"}],"placeholder":null,"altText":{"en":"Synthetic cover"}}}],
     "page":1,"pageSize":2,"total":1,"hasMore":false}
```

```http
PUT /api/v1/me/notes/0197…aa            Authorization: Bearer …
{"patternId":"0197a1f0-…b001","anchor":{"blockId":"b_intro___","start":0,"end":6,"quote":"Cotton","prefix":"","suffix":" yarn, a 2.5 mm hook","articleRevision":1},"body":"Use 2.0 mm","color":"yellow"}
200 {"id":"0197…aa","patternId":"…","anchor":{…},"body":"Use 2.0 mm","color":"yellow","createdAt":"…","updatedAt":"…"}
```

```http
PATCH /api/v1/admin/patterns/{id}       Cookie: __Host-amg_admin=…   X-Amigurumi-Client: admin   Origin: http://localhost:4200
{"expectedRevision":1,"article":{…"revision":2…}}
409 {"error":{"code":"revision_conflict","message":"The pattern was changed by someone else","requestId":"req_…","details":[{"path":"revision","message":"2"}]}}
```

Every error is `{"error":{"code","message","requestId","details?"}}`; clients translate from `code`.

## 8. Migration status

| Environment | State                                                                                                                                                                                       |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Local       | `0000_init.sql` applied (wrangler and in-memory tests)                                                                                                                                      |
| Staging     | `0000_init.sql` applied to `amigurumi-db-staging` on 2026-11-30: 67 statements, 33 tables, 0 foreign-key violations, recorded in `d1_migrations`. The database was empty (no backup needed) |
| Production  | none                                                                                                                                                                                        |

## 9. Test results

**Local integration (workerd, in-memory D1/R2):** `pnpm --filter @amigurumi/api test` → **128 tests, 9 files, all passing**. `pnpm check` (format, lint, typecheck, all tests, OpenAPI freshness) passes. A mutation check confirmed the cross-user isolation tests fail when the ownership filter is removed.

**Live staging smoke test** (`apps/api/scripts/smoke-staging.mjs <staging URL>`, real Worker + real D1 + real R2, 2026-11-30): **65/65 checks passed, 0 unexpected 5xx.** Covers probes and headers, catalogue visibility (drafts/scheduled are 404), Arabic search, SQL metacharacters, register/login/wrong password, refresh rotation and reuse revocation, private notes isolated between two readers (list, overwrite and delete attempts), favourites and progress, admin 401/403 paths, CORS allow/deny, admin login/CSRF/logout, account deletion, and **the media flow on R2**: signed upload target, fake bytes / wrong content-type / forged signature rejected, valid PNG stored, size/type/dimensions verified from the file, draft media 404 to the public but readable by an admin (private cache), public with `public, max-age=300` after publish, withdrawn on unpublish, in-use media undeletable (409), then deleted (0 objects left in the bucket). Register ≈ 650-700 ms and login ≈ 580 ms round trip from this machine, **with no CPU-limit (1102) errors observed**. The smoke test registers 2 readers per run and the register limit is 5/hour per IP, so a third run within an hour correctly gets `429` (clear the `rate_limits` table in staging to rerun immediately). The throwaway readers, pattern, media and temporary admin were deleted afterwards (staging has 0 readers and 0 administrators).

**Not done:** load testing; scheduled publishing on Cloudflare (the cron is registered but nothing was due); real email/push; sustained-traffic CPU behaviour on Workers Free (a handful of requests passed; see `docs/infrastructure/COST-ESTIMATE.md`).

## 10. Known limitations

1. Staging is reachable only from the allow-listed origins for browsers (`localhost:8100`, `localhost:4200`); add production-like origins as they appear.
2. **Staging media:** R2 is enabled, but the seeded synthetic covers are database rows without files, so their image URLs return `404` until real images are uploaded through the admin flow. Single variant only (the original).
3. **Workers Free 10 ms CPU limit:** register, login and admin login (PBKDF2) all succeeded on staging with no 1102, so the limit did not bite in the smoke test. It is not proven under load or for heavier requests (article saves); the account plan could not be read, so it may already be Paid. Fix if it appears: Workers Paid ($5/month). Not upgraded.
4. Passwords use PBKDF2 at the Workers maximum of 100 000 iterations (below OWASP). See `docs/backend/AUTHENTICATION.md`.
5. Email goes to the `email_outbox` table and push is a dry-run: no real messages are sent.
6. Media variants: a single variant (the original). No resizing, no EXIF stripping, no placeholder generation yet.
7. Search is a normalised substring scan (FTS5 planned). `ETag` is sent but conditional `304` is not implemented.
8. `GET /home` "featured" reads `app_settings.featuredPatternIds` (no admin route sets it yet); otherwise it falls back to the most popular.
9. Articles that readers annotated can be edited freely; the server never rewrites anchors. Clients resolve them (`@amigurumi/article-schema`).
10. Cron/scheduled publishing exists in code and tests but has not run on Cloudflare.

## 11. Contract deviations, additions and proposals

No file in `packages/contracts`, `packages/article-schema` or `openapi.yaml` was changed on this branch. The backend works with the contract as baselined; the points below need a `contract:` PR (or a decision) coordinated with the frontend session.

| #   | Item                                                                                                                                   | Proposal                                                                               |
| --- | -------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| 1   | **New env var `BETTER_AUTH_SECRET`** (and optional `PASSWORD_PBKDF2_ITERATIONS`)                                                       | add to ENVIRONMENT-VARIABLES.md                                                        |
| 2   | **Non-contract routes** (section 4), notably the media upload `PUT` and media delivery                                                 | add `adminUploadMediaContent` and `getMedia` operations to `routes.ts` (binary bodies) |
| 3   | `MediaUploadTarget.uploadUrl` points at the Worker, not directly at R2 (R2 pre-signed URLs need S3 credentials and an enabled account) | document as intended, or revisit when R2 is enabled                                    |
| 4   | `User.emailVerifiedAt` is derived (`updatedAt` when verified)                                                                          | change to `emailVerified: boolean`, or keep and document                               |
| 5   | `UpdateProfileRequest.avatarMediaId`: non-null is rejected (no reader upload route exists)                                             | add a reader avatar upload flow or drop the field                                      |
| 6   | No **archive** operation although `status = archived` exists                                                                           | add `adminArchivePattern`                                                              |
| 7   | No **admin change-password / reset** operation                                                                                         | add `adminChangePassword` (+ owner reset)                                              |
| 8   | No **settings** routes although `app_settings` exists, and no way to set featured patterns                                             | add `adminGetSettings`/`adminUpdateSettings` incl. `featuredPatternIds`                |
| 9   | Verification email link target is not in the contract                                                                                  | add `GET /auth/verify-email` (token) and have the app handle the deep link             |
| 10  | Brief's "pattern categories" join table not created (contract = one category per pattern)                                              | keep single category                                                                   |
| 11  | `ApiError` has no `not_implemented` code; unimplemented operations (none today) would answer `503 unavailable`                         | n/a                                                                                    |

DATA-MODEL.md deviations are listed in `docs/backend/DATABASE-SCHEMA.md`.

## 12. Frontend integration instructions

1. Point the API client at `http://localhost:8787` (local mode). Cookies for admin work across `localhost:4200` → `localhost:8787` (same site); use `fetch(..., { credentials: 'include' })` and send `X-Amigurumi-Client: admin` on every non-GET admin call.
2. Mobile (Capacitor) origins `https://localhost` and `capacitor://localhost` are already allowed; readers use bearer tokens only (no cookies).
3. Keep the **mock adapter's behaviour aligned** with the real API: unknown/foreign ids are `404`; admin writes need the CSRF header; stale `expectedRevision` → `409 revision_conflict` with the current revision in `details[0].message`; suspended reader → `403`; the media upload `PUT` carries raw bytes.
4. Annotations: create ids client-side (UUIDv7) and `PUT`; handle `orphaned` anchors client-side; never expect the server to move them.
5. Treat `isSampleData` as always `false` from this API (analytics and ads are real aggregates; empty means zeros, not fixtures).
6. Switching to staging later is a configuration change (`VITE_API_MODE=staging`, `VITE_API_BASE_URL=<staging origin>`); add the staging admin origin to `ALLOWED_ORIGINS` in `wrangler.jsonc` when the admin is deployed.
7. After pulling `develop`, run `pnpm install`; never hand-merge `pnpm-lock.yaml`.
