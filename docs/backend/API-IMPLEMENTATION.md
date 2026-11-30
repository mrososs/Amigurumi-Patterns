# API implementation

`apps/api`: Cloudflare Worker, Hono, D1 via Drizzle, Better Auth, R2. Implements **all 80 operations** of `packages/contracts/src/routes.ts` (a test fails if one is missing).

## Request pipeline

```
requestContext      request id (sanitised), config (validated once per isolate), Drizzle handle, structured access log
securityHeaders     nosniff, X-Frame-Options, CSP default-src 'none', Referrer-Policy, Permissions-Policy, HSTS (non-local)
cors                exact-match allow-list; credentials only on /admin; preflight only for allowed origins
requestSizeLimit    1 MB JSON, 10 MB for the media content route (413 payload_too_large)
router (generated from the contract's route table), per operation:
  1. per-IP rate limit (sensitive routes only)
  2. authentication/authorisation: reader JWT + live session row, or admin cookie + DB role
  3. CSRF (admin, state-changing): X-Amigurumi-Client header + Origin allow-list
  4. validation: params, query, body with the contract's Zod schemas (strict: unknown fields → 400)
  5. handler
  6. local/test only: the response is validated against the contract schema (violations fail loudly)
onError             ApiException / Zod / HTTPException → contract ApiError; unexpected → generic 500 + safe log
```

## Layout

```
src/
  app.ts, index.ts            app factory, Worker entry (fetch + scheduled)
  env.ts                      Bindings, principals
  config/                     env validation
  db/                         Drizzle client
  middleware/                 platform middleware
  routes/                     define.ts (typed handler map), register.ts (router)
  security/                   crypto/JWT, password hashing, rate limit, reader + admin session auth
  services/                   auth (Better Auth), email, media, notify, patterns, audit, scheduled
  modules/                    one file per feature (handlers only)
    auth, admin-auth, catalog, library (favourites/progress/preferences/highlights/notes/reminders),
    notifications (reader + broadcasts), analytics, admin-patterns, admin-taxonomy, admin-media,
    admin-people (users, admins, ad placements), extras (probes, signed upload, media delivery)
  seed/                       synthetic data (tests + local + staging)
```

The route table makes handlers type-safe: a handler's `params`, `query`, `body` and **return value** are inferred from the contract, so a response that does not match its schema is a compile error; the local response check covers what types cannot.

## Behaviour worth knowing

| Area             | Behaviour                                                                                                                                                                                                                                                                                                        |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Public catalogue | Only `published`. Drafts, scheduled and archived return `404`, identical to a missing id. Cached 60 s (+ stale-while-revalidate). Search is an AND of normalised terms (Arabic diacritics/tatweel stripped, alef/yeh/teh-marbuta unified) over title, summary and article text                                   |
| Publishing       | Requires cover and summary. In `production` also requires every media asset's licence = `confirmed`. Optional `scheduledFor` (future) → `scheduled`; the 5-minute cron publishes it exactly once. First publish fans out in-app notifications to active readers of the pattern's language who have not opted out |
| Concurrency      | `expectedRevision` on update/publish; stale → `409 revision_conflict` with the current revision in `details[0].message`. `article.revision` must be `expectedRevision + 1`. The article UPDATE is also guarded by `revision = ?` inside a D1 batch                                                               |
| History          | Last 30 revisions per pattern                                                                                                                                                                                                                                                                                    |
| Deleting         | Owners only; draft or never-annotated patterns. A pattern with reader notes/highlights can only be unpublished (409), and annotation FKs are `RESTRICT`                                                                                                                                                          |
| Annotations      | Stored verbatim per reader with client-generated ids. The server does **not** interpret anchors (they are resolved by `@amigurumi/article-schema` on the client), so article edits never delete or move a note                                                                                                   |
| Media            | `POST /admin/media/uploads` → signed Worker URL (10 min) → `PUT` bytes (type, size, magic bytes, dimensions verified) → `POST /complete`. Delivery `GET /api/v1/media/{id}` is public only while used by a published pattern or a category cover; otherwise admin-only; pending uploads are never served         |
| Analytics        | Anonymous; contract rejects free text, nested props and user ids; dedupe key collapses retries; stale (> 7 days) / future events dropped; daily aggregates + pattern counters; raw events deleted after 90 days                                                                                                  |
| Ads              | Admin-managed placements; the app reads only enabled ones. `testMode` is surfaced. No revenue data exists anywhere                                                                                                                                                                                               |
| Notifications    | In-app only. Push is a recorded dry-run (`notification_deliveries`: `dry-run / skipped`); push tokens are stored hashed. Email goes to the `email_outbox` table                                                                                                                                                  |
| Rate limits      | `register` 5/h, `login` 10/15 min (+10/15 min per account), `refresh` 60/h, `forgotPassword` 3/h, `resetPassword` 10/h, `adminLogin` 5/15 min (+5 per account), `ingestAnalytics` 120/min, media upload targets 60/h                                                                                             |
| Cron             | `*/5 * * * *`: publish due patterns, send due broadcasts, purge rate-limit windows, expired admin sessions, old analytics                                                                                                                                                                                        |

## Non-contract routes

| Route                                                            | Purpose                                                                            |
| ---------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `GET /health`, `GET /ready`                                      | liveness; readiness with a database check. No configuration or version information |
| `GET /api/v1/_ba/verify-email`                                   | Better Auth email-verification link target. Every other `_ba` path is `404`        |
| `PUT /api/v1/admin/media/uploads/{id}/content?expires&signature` | signed, expiring upload target (no cookie)                                         |
| `GET /api/v1/media/{id}`                                         | media bytes                                                                        |

## Tests

`apps/api/tests`: 128 integration tests running **inside workerd** (the Workers runtime) with real D1 and R2 provided by miniflare, applying the committed migrations. They call the real app with real requests. See SECURITY-REVIEW.md for what they cover. They are local integration tests, not staging tests.
