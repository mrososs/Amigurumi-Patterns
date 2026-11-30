# API contract

**Source of truth:** `packages/contracts/src` (Zod schemas + `routes.ts`).
**Generated reference:** [`openapi.yaml`](./openapi.yaml). Never edit it by hand; run `pnpm contracts:generate`.
CI runs `pnpm contracts:check` and fails when the committed file is stale.

Both tracks import `@amigurumi/contracts`. Do not redeclare a request, response or entity type anywhere else.

## Conventions

| Topic          | Rule                                                                                                                                      |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Base path      | `/api/v1`. Local: `http://localhost:8787/api/v1`.                                                                                         |
| Format         | JSON, UTF-8, `Content-Type: application/json`. Dates are ISO 8601 with offset (UTC from the API). Ids are UUIDv7 strings.                 |
| Field style    | `camelCase`. Unknown request fields are rejected (`strictObject`), which also prevents mass assignment.                                   |
| Success        | The resource itself, not wrapped. Lists use the pagination envelope below. Deletes and side-effect actions answer `{ "ok": true }`.       |
| Errors         | Always `ApiError` (below). Never an HTML page, never a bare string.                                                                       |
| Request id     | Every response carries `X-Request-Id`. It is repeated in `error.requestId`.                                                               |
| Localisation   | The API never translates. `error.message` is English for developers; clients translate from `error.code`.                                 |
| Language       | A pattern has one `locale`. Catalogue endpoints filter with `?locale=ar\|en`.                                                             |
| Idempotency    | `PUT` routes are idempotent. Annotations use **client-generated UUIDv7 ids** so offline creation can be replayed safely.                  |
| Concurrency    | Pattern edits send `expectedRevision`; mismatch → `409 revision_conflict` with the current revision in `details`.                         |
| Caching        | Public catalogue `GET`s: `Cache-Control: public, max-age=60, stale-while-revalidate=300` plus `ETag`. `/me/*` and `/admin/*`: `no-store`. |
| Rate limits    | `429 rate_limited` with `Retry-After`. Auth routes are the strictest (see AUTH-FLOW).                                                     |
| Payload limits | JSON bodies ≤ 1 MB, article documents ≤ 512 KB, images ≤ 10 MB (direct to R2).                                                            |

## Pagination

Offset pagination: `?page=1&pageSize=20` (`pageSize` ≤ 100, ≤ 50 for the public catalogue).

```json
{ "items": [], "page": 1, "pageSize": 20, "total": 134, "hasMore": true }
```

Sorting and filtering are explicit per-route query parameters (see `openapi.yaml`). Unknown parameters are a `400`.

## Errors

```json
{
  "error": {
    "code": "validation_failed",
    "message": "Invalid request",
    "requestId": "req_01J...",
    "details": [{ "path": "article.content.content.2.attrs.id", "message": "Duplicate block id" }]
  }
}
```

| code                     | HTTP | When                                                                                                  |
| ------------------------ | ---- | ----------------------------------------------------------------------------------------------------- |
| `validation_failed`      | 400  | Body, query or params failed the schema                                                               |
| `unauthenticated`        | 401  | Missing, expired or revoked credentials                                                               |
| `forbidden`              | 403  | Authenticated but not allowed (role, ownership, suspended)                                            |
| `not_found`              | 404  | Resource missing **or not owned by the caller** (never reveal which)                                  |
| `conflict`               | 409  | Unique constraint, deleting a non-empty category, etc.                                                |
| `revision_conflict`      | 409  | `expectedRevision` is stale                                                                           |
| `payload_too_large`      | 413  |                                                                                                       |
| `unsupported_media_type` | 415  | Upload is not JPEG, PNG or WebP                                                                       |
| `content_unsafe`         | 422  | Article passed JSON shape checks but failed a safety rule (e.g. unconfirmed media licence on publish) |
| `rate_limited`           | 429  |                                                                                                       |
| `internal_error`         | 500  | Never leaks stack traces                                                                              |
| `unavailable`            | 503  |                                                                                                       |

## Authorization

`openapi.yaml` marks each operation with `security` and, for admin routes, `x-roles`.

| Caller          | Credential                           | May call                                                   |
| --------------- | ------------------------------------ | ---------------------------------------------------------- |
| Anonymous       | none                                 | `public` routes: catalogue, config, auth, analytics ingest |
| Reader          | `Authorization: Bearer <access JWT>` | `/me/*`, `logout`                                          |
| Admin `owner`   | `__Host-amg_admin` cookie            | everything under `/admin`                                  |
| Admin `editor`  | cookie                               | content routes (patterns, taxonomy, media, broadcasts)     |
| Admin `analyst` | cookie                               | read-only plus analytics                                   |

Rules the API enforces on every request:

1. A reader can only read or write rows where `user_id` equals the token subject. A foreign id answers `404`, not `403`.
2. Admin tokens are rejected on `/me/*`, and reader tokens on `/admin/*`.
3. **No admin route returns notes, highlights, reading positions, favourites or reminders**, per-user or in bulk. Admin user views show account facts and aggregate counts only (`ManagedUser`).
4. A suspended or deleted reader receives `403 forbidden` on `/me/*`.
5. Drafts, scheduled and archived patterns are invisible to public routes (`404`).

## Validation

- Every body, query and path parameter is parsed with the Zod schema from `routes.ts` before any business logic. Failure → `400 validation_failed` with `details`.
- Article documents are parsed with `parseArticle()` from `@amigurumi/article-schema`: strict node/attribute allow-list, safe URLs only, unique block ids. Failure → `400`. See ARTICLE-SCHEMA.
- Publishing additionally checks: cover set, every `image` block's media exists with `license.status = confirmed` (production), non-empty title/summary, category exists.

## Adding or changing an endpoint

Follow [Contract change protocol](./FRONTEND-BACKEND-BOUNDARIES.md#contract-change-protocol). In short: change `packages/contracts`, regenerate `openapi.yaml`, update the mock adapter, open a PR to `develop`, and tell the other track.

## Optional fields added in update 1

These are additive and optional, so a server that does not send them yet stays valid; clients must treat "absent" as "unknown".

| Field                     | Meaning when present                                                                                                                           |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `MediaRef.licenseStatus`  | licence state of the asset (`confirmed`, `pending-confirmation`, `licence-check`, `blocked`). The dashboard uses it to warn before publishing. |
| `PatternDetail.favorited` | whether the **signed-in** reader saved the pattern. Omit for anonymous requests. Saves the reader a scan of the favourites list.               |
| `Category.cover`          | resolved cover image for category tiles (`null` if none). `coverMediaId` stays authoritative.                                                  |

Tightened: `DesignerSchema.url` and `SourceCreditSchema.url` accept only `http` and `https` URLs.

## Update 2 additions

### Raw (non-JSON) operations

`getMedia`, `getMyAvatar` (response) and `uploadMyAvatar`, `adminUploadMediaContent` (request) carry image bytes (`image/jpeg`, `image/png`, `image/webp`).
They are in the route table with a `raw` spec and documented as `format: binary` in openapi.yaml. The Worker mounts them by hand; every other operation goes
through the JSON router. Limits: avatars ≤ 2 MB, library images ≤ 10 MB. **Image metadata (EXIF, GPS, XMP, IPTC, comments, text chunks) is removed before storage**;
only the orientation needed to display the picture upright is kept.

### Caching rules (privacy)

| Response                                                                                                                            | `Cache-Control`                                                                                                                                   |
| ----------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Public catalogue (anonymous request)                                                                                                | `public, max-age=60, stale-while-revalidate=300`                                                                                                  |
| Any catalogue request that carries `Authorization` or the admin cookie (personalised: `PatternDetail.favorited`, drafts for admins) | `private, no-store`, plus `Vary: Authorization, Cookie`                                                                                           |
| `/me/*`, `/admin/*`, errors                                                                                                         | `no-store`                                                                                                                                        |
| `getMedia`, published asset                                                                                                         | `public, no-cache` + `ETag`: caches **must revalidate**, so unpublishing takes effect immediately; `If-None-Match` → `304` after the access check |
| `getMedia`, unpublished asset (admin only), `getMyAvatar`                                                                           | `private, no-store`                                                                                                                               |

### Concurrent refresh

`POST /auth/refresh` with a token that was consumed less than 5 seconds ago **while its successor is still unused** answers `409 conflict` (the caller lost a race) and does **not**
revoke the session. Replaying a consumed token at any other time still revokes the whole session (`401`). Clients keep a single in-flight refresh and, on `409`, wait for it and use its result.

### Other additions

- `adminArchivePattern`: `archived` is hidden from readers like a draft, keeps history and readers’ notes; publishing an archived pattern is allowed.
- `adminChangePassword`: own password; wrong current password → `400 validation_failed` (`details[0].path = "currentPassword"`); other sessions of that administrator are revoked.
- `adminGetSettings` / `adminUpdateSettings` (owner) / `adminSetFeaturedPatterns` (editor+): `featuredPatternIds` must be published patterns (max 10, order kept); `GET /config` reports `minSupportedAppVersion` and `voiceReader` from these settings; Home “featured” uses them.
- `GET /admin/media?unused=true`: assets used by no pattern and no category cover.
