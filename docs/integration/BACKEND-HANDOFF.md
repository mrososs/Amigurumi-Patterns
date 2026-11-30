# Backend handoff to the frontend session

Status: **backend implemented and tested locally; staging database provisioned and migrated; staging Worker NOT yet deployed.**
Written 2026-12-01 on `feat/cloudflare-backend`.

## 1. Staging API URL

**There is none yet, and none is invented here.** The staging Worker needs (a) Wrangler credentials for the Amigurumi account and (b) a workers.dev subdomain choice (both owner actions, see `docs/infrastructure/CLOUDFLARE-SETUP.md`). When deployed the URL will be `https://amigurumi-api-staging.<subdomain>.workers.dev`. Until then integrate against the **local API** below, which is the same code.

## 2. Verified Cloudflare account and resources

|                                |                                                                                                                           |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------- |
| Account                        | "Amigurumi Patterns", ID `4a9ca95c0eee5068eccc796c838997ad` (the only account the connector can see; Gharzetak untouched) |
| D1 `amigurumi-db-staging`      | **created and migrated**, ID `d115dfc8-f646-49c1-a2ad-1f0e87b78e7b`                                                       |
| Worker `amigurumi-api-staging` | not deployed                                                                                                              |
| R2 `amigurumi-media-staging`   | not created: **R2 is not enabled on the account**                                                                         |
| Production                     | templates only, nothing provisioned                                                                                       |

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

## 9. Test results (local integration only)

`pnpm --filter @amigurumi/api test` → **128 tests, 9 files, all passing**, running inside workerd with in-memory D1 and R2 and the committed migrations. Also passing: `pnpm lint`, `pnpm typecheck` (all packages), `pnpm check` and the OpenAPI freshness check (unchanged by this branch). A mutation check confirmed the cross-user isolation tests fail when the ownership filter is removed. Real HTTP checks against `wrangler dev` succeeded for `/health`, `/ready`, `/patterns`, register, `/me`, and admin login (cookie attributes confirmed).

**Not done:** staging smoke tests (nothing deployed), CPU-limit behaviour on Workers Free (cannot be measured locally), real email/push, R2 on Cloudflare, load testing.

## 10. Known limitations

1. **No staging URL yet** (credentials + subdomain pending).
2. **R2 not enabled**, so staging media routes answer `503 unavailable` until it is. Local/test R2 is simulated.
3. **Workers Free 10 ms CPU limit** may break register/login (password hashing). Unknown until staging runs; fix is Workers Paid ($5/month). Not upgraded.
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
