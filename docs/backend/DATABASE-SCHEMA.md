# Database schema

Source: `packages/database/src/schema.ts` (Drizzle). Migration: `packages/database/migrations/0000_init.sql` (generated with `drizzle-kit generate`, applied with `wrangler d1 migrations apply`). Logical model: `docs/integration/DATA-MODEL.md`.

**33 tables.** Ids are UUIDv7 text. Timestamps are ISO-8601 UTC text, **except the four Better Auth tables which use millisecond integers** (Better Auth writes JavaScript `Date` values and D1 cannot bind them as text).

## Tables

| Group                        | Tables                                                                                                                                                    |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Authentication (Better Auth) | `users`, `sessions`, `accounts`, `verifications` (+ our additional user fields `locale`, `status`, `avatar_media_id`)                                     |
| Our auth additions           | `refresh_tokens` (rotating, hashed, family = session), `admin_users`, `admin_sessions` (hashed session id), `rate_limits`                                 |
| Content                      | `categories`, `tags`, `patterns`, `pattern_tags`, `pattern_articles` (current document), `pattern_article_revisions`, `pattern_media`, `media_assets`     |
| Reader-private               | `favorites`, `reading_progress`, `highlights`, `sticky_notes`, `reading_preferences`, `reminders`, `notification_preferences`, `devices`, `notifications` |
| Operations                   | `broadcasts`, `notification_deliveries`, `analytics_events`, `analytics_daily`, `ad_placements`, `app_settings`, `audit_logs`, `email_outbox`             |

Better Auth's schema is used as-is (renamed to plural model names via `modelName`), not duplicated.

## Constraints and ownership

- **Foreign keys are enforced** (D1 enables them). Reader-private tables cascade from `users`, so deleting the account removes everything in one statement.
- **`highlights.pattern_id` and `sticky_notes.pattern_id` are `ON DELETE RESTRICT`.** Deleting a pattern can never silently destroy a reader's notes. `patterns.category_id` and `pattern_media.media_id` are also `RESTRICT`.
- Uniques: `users.email`, `sessions.token`, `refresh_tokens.token_hash`, `admin_users.email`, `categories.slug`, `tags.slug`, `patterns.slug`, `media_assets.r2_key`, `ad_placements.slot`, `analytics_events.dedupe_key`.
- Composite primary keys: `(user_id, pattern_id)` for favourites and progress, `(pattern_id, revision)` for revisions, `(date, metric, dimension)` for rollups.
- **Ownership is enforced in code, not by SQL alone**: every reader-private query includes `user_id = <token subject>`; a foreign id yields `404`. No admin module imports these tables. The admin "users" view selects account columns plus one `COUNT(*)` of completed patterns.
- JSON columns (`credits_json`, `document_json`, `anchor_json`, `weekdays_json`, `props_json`) are validated with Zod before they are written.

## Indexes (and the queries they serve)

| Index                                                                       | Query                                                                                         |
| --------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `patterns(status, locale, published_at)`                                    | public listing, newest first (verified by `EXPLAIN QUERY PLAN` in `tests/migrations.test.ts`) |
| `patterns(category_id, status)`                                             | category pages and counts                                                                     |
| `patterns(status, view_count)`                                              | popular                                                                                       |
| `pattern_tags(tag_id)`, PK `(pattern_id, tag_id)`                           | tag filter                                                                                    |
| `favorites(user_id, created_at)`, `reading_progress(user_id, last_read_at)` | library lists, newest first                                                                   |
| `highlights(user_id, pattern_id)`, `sticky_notes(user_id, pattern_id)`      | reader notes for one pattern                                                                  |
| `notifications(user_id, created_at)`                                        | inbox                                                                                         |
| `refresh_tokens(token_hash)`, `(family_id)`, `(user_id)`                    | rotation and revocation                                                                       |
| `analytics_events(dedupe_key)`, `(name, occurred_at)`                       | idempotent ingest; ranges                                                                     |
| `broadcasts(status, scheduled_for)`                                         | scheduler                                                                                     |

All list endpoints use `LIMIT/OFFSET` with an index-backed ordering. **Known scans:** search uses `instr()` over `pattern_articles.search_text` for published patterns (fine at catalogue sizes in the hundreds; FTS5 is the planned upgrade), and the admin user list filters with `LIKE`.

## Pagination

Offset pagination with a total (`COUNT(*)` on the same filter). Page size ≤ 50 (public) / 100 (admin).

## D1 limits designed around

- **100 bound parameters per statement:** analytics ingest uses one statement per event inside `db.batch`; fan-out is a single `INSERT … SELECT`.
- **No interactive transactions:** multi-table writes use `db.batch` (atomic); Better Auth runs with `transaction: false`.
- **Row writes:** index rows count as writes; fan-out is capped at 5 000 recipients; analytics are deduplicated and aggregated.

## Migrations and history

| Version         | Content          |
| --------------- | ---------------- |
| `0000_init.sql` | everything above |

Process: edit schema → `pnpm --filter @amigurumi/database generate` → apply locally → tests → staging (DEPLOYMENT-GUIDE.md). Never edit an applied migration. Applied to staging: `0000_init.sql` (67 statements, 0 foreign-key violations, recorded in `d1_migrations`).

## Deviations from DATA-MODEL.md

Added: `pattern_media`, `notification_deliveries`, `app_settings`, `audit_logs`, `email_outbox`, `rate_limits`. Changed: Better Auth tables are plural and use integer timestamps; `highlights`/`sticky_notes` FKs are `RESTRICT` instead of cascading from patterns; `pattern_articles.search_text` normalised for search; `patterns.view_count/completion_count` denormalised counters. The brief's "pattern categories" join table is **not** created because the contract defines one category per pattern.

## Migration `0001_email_verified_avatars_push.sql` (additive)

| Change                                                                                | Purpose                                                           |
| ------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| `users.email_verified_at`                                                             | real verification time (replaces the approximation)               |
| `user_avatars` (`id`, `user_id` unique, `r2_key`, `mime_type`, `bytes`, `created_at`) | private reader avatars, cascade-deleted with the user             |
| `devices.token_ciphertext`                                                            | AES-GCM ciphertext of the push token; null until push is approved |
| `reminder_runs` (`reminder_id`, `fire_key`) primary key                               | de-duplicates reminder deliveries across overlapping cron runs    |

Apply to staging **before** deploying the new Worker (`wrangler d1 migrations apply amigurumi-db-staging --env staging --remote`, after a Time Travel bookmark). Existing rows are untouched.
