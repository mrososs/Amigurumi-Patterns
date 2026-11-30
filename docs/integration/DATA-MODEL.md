# Data model

Logical model for Cloudflare **D1** (SQLite). Track B owns the migrations (`apps/api/migrations/`); this document fixes the
entities, relationships and privacy rules so the SQL and the Zod schemas in `packages/contracts` cannot diverge.
A column here maps 1:1 to a field in the corresponding contract schema unless noted.

Conventions: ids are UUIDv7 `TEXT`; timestamps are ISO-8601 UTC `TEXT`; booleans are `INTEGER 0/1`; JSON is `TEXT` validated
with Zod on write. Deleting a user cascades to every table with `user_id`.

## Entities

### Identity

| Table             | Key columns                                                                                                                                                                     | Notes                                  |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| `users`           | `id`, `email` (unique, lower-cased), `password_hash`, `display_name`, `avatar_media_id?`, `locale`, `status` (`active\|suspended\|deleted`), `email_verified_at?`, `created_at` | `password_hash` never leaves the API   |
| `sessions`        | `id`, `user_id`, `device_label?`, `created_at`, `last_used_at`, `expires_at`, `revoked_at?`                                                                                     | maps to `Session`                      |
| `refresh_tokens`  | `id`, `session_id`, `family_id`, `token_hash`, `used_at?`, `expires_at`                                                                                                         | rotation + reuse detection (AUTH-FLOW) |
| `password_resets` | `token_hash`, `user_id`, `expires_at`, `used_at?`                                                                                                                               |                                        |
| `admin_users`     | `id`, `email`, `password_hash`, `display_name`, `role` (`owner\|editor\|analyst`), `status` (`active\|disabled`), `last_login_at?`, `created_at`                                | separate from `users`                  |
| `admin_sessions`  | `id` (the cookie value hash), `admin_id`, `created_at`, `last_used_at`, `expires_at`, `revoked_at?`                                                                             |                                        |

### Content (public once published)

| Table                       | Key columns                                                                                                                                                                                                                                                                           | Notes                                                                   |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `categories`                | `id`, `slug` (unique), `name_ar`, `name_en`, `description_ar?`, `description_en?`, `cover_media_id?`, `sort_order`                                                                                                                                                                    | `patternCount` is computed                                              |
| `tags`                      | `id`, `slug` (unique), `name_ar`, `name_en`                                                                                                                                                                                                                                           |                                                                         |
| `patterns`                  | `id`, `slug` (unique), `locale`, `title`, `summary`, `cover_media_id?`, `category_id`, `difficulty`, `reading_minutes`, `designer_name`, `designer_url?`, `credits_json`, `protected`, `status`, `scheduled_for?`, `published_at?`, `created_by_admin_id`, `created_at`, `updated_at` |                                                                         |
| `pattern_tags`              | `pattern_id`, `tag_id`                                                                                                                                                                                                                                                                | composite PK                                                            |
| `pattern_articles`          | `pattern_id` (PK), `revision`, `schema_version`, `document_json`, `updated_at`                                                                                                                                                                                                        | current article; one row per pattern                                    |
| `pattern_article_revisions` | `pattern_id`, `revision`, `document_json`, `saved_by_admin_id`, `saved_at`                                                                                                                                                                                                            | history for restore; keep the last 30                                   |
| `media_assets`              | `id`, `r2_key`, `file_name`, `mime_type`, `bytes`, `width`, `height`, `alt_ar?`, `alt_en?`, `license_status`, `license_source`, `license_notes?`, `uploaded_by_admin_id`, `created_at`                                                                                                | variants are derived from `r2_key` (Cloudflare Images or Worker resize) |

The article document stays a single JSON value per revision. It is not exploded into block rows: the document is always read and
written whole, and indexing individual blocks would add cost without a reader.

### Reader-private (never exposed to admin routes)

| Table                      | Key columns                                                                                                              | Notes                                          |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------- |
| `favorites`                | `user_id`, `pattern_id`, `created_at`                                                                                    | PK `(user_id, pattern_id)`                     |
| `reading_progress`         | `user_id`, `pattern_id`, `scroll_ratio`, `block_id?`, `article_revision`, `completed_at?`, `last_read_at`                | PK `(user_id, pattern_id)`                     |
| `highlights`               | `id` (client UUIDv7), `user_id`, `pattern_id`, `anchor_json`, `color`, `created_at`                                      | index `(user_id, pattern_id)`                  |
| `sticky_notes`             | `id` (client UUIDv7), `user_id`, `pattern_id`, `anchor_json`, `body`, `color`, `created_at`, `updated_at`                | `body` ≤ 2000; index `(user_id, pattern_id)`   |
| `reading_preferences`      | `user_id` (PK), `theme`, `font_size`, `line_spacing`, `updated_at`                                                       |                                                |
| `reminders`                | `id`, `user_id`, `pattern_id?`, `title`, `time`, `repeat`, `weekdays_json`, `date?`, `timezone`, `enabled`, `created_at` |                                                |
| `notification_preferences` | `user_id` (PK), `new_patterns`, `reminders`, `announcements`                                                             |                                                |
| `devices`                  | `user_id`, `platform`, `token_hash`, `locale`, `updated_at`                                                              | push tokens                                    |
| `notifications`            | `id`, `user_id`, `kind`, `title`, `body`, `pattern_id?`, `read_at?`, `created_at`                                        | per-user inbox rows fanned out from broadcasts |

### Operations

| Table              | Key columns                                                                                                                   | Notes                               |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| `broadcasts`       | `id`, `title`, `body`, `audience`, `pattern_id?`, `status`, `scheduled_for?`, `sent_at?`, `created_by_admin_id`, `created_at` |                                     |
| `analytics_events` | `id`, `name`, `occurred_at`, `anonymous_id`, `session_id`, `locale`, `pattern_id?`, `props_json`                              | raw, short retention (e.g. 90 days) |
| `analytics_daily`  | `date`, `metric`, `dimension`, `value`                                                                                        | rollups the dashboard reads         |
| `ad_placements`    | `id`, `slot` (unique), `format`, `ad_unit_id`, `test_mode`, `enabled`, `every_nth?`, `reserved_height`, `updated_at`          |                                     |

## Relationships

```
categories 1─* patterns *─* tags            (pattern_tags)
patterns   1─1 pattern_articles 1─* pattern_article_revisions
patterns   *─1 media_assets (cover)         article image blocks reference media_assets by id (not a FK; validated on write)
users      1─* sessions 1─* refresh_tokens
users      1─* favorites | reading_progress | highlights | sticky_notes | reminders | notifications | devices
users      1─1 reading_preferences | notification_preferences
admin_users 1─* admin_sessions
```

## Rules

- **Privacy partition.** `favorites`, `reading_progress`, `highlights`, `sticky_notes`, `reminders`, `notifications`, `devices`
  are queried only by code paths that take `user_id` from the verified token. No admin handler imports them. The admin "users"
  screen uses `ManagedUser`, which carries only `completedPatterns`, an aggregate computed with `COUNT`.
- **Analytics are anonymous.** `anonymous_id` is a per-install random id, unrelated to `users.id`. Event props are flat primitives
  (validated); note text, highlight text and search queries are never stored.
- **Media references.** Deleting an asset that a pattern, category or article still references answers `409 conflict`.
- **Publishing.** `status` moves `draft → scheduled|published → archived`. Publishing bumps `published_at`, validates the article
  and media licences, and enqueues `new-pattern` notifications.
- **Optimistic concurrency.** `pattern_articles.revision` is compared with `expectedRevision` inside the write transaction.
- **Deletion.** Account deletion removes reader-private rows in one transaction; `analytics_events` are not linked and remain.
- **Indexes (minimum).** `patterns(status, locale, published_at DESC)`, `patterns(category_id, status)`, `pattern_tags(tag_id)`,
  `notifications(user_id, created_at DESC)`, `analytics_events(name, occurred_at)`, plus the PKs above.
- **Search.** Start with SQLite FTS5 over `patterns.title`, `summary` and article plain text (`pattern_search` virtual table, rebuilt on publish). Arabic needs a normalising tokenizer (strip diacritics and tatweel, unify alef/yeh forms) applied to both index and query.
