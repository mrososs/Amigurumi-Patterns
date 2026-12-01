import {
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core';

/**
 * D1 schema. Mirrors docs/integration/DATA-MODEL.md.
 * Conventions: ids are UUIDv7 text; timestamps are ISO-8601 UTC text; booleans are 0/1 integers; JSON is text validated with Zod on write.
 *
 * Tables `users`, `sessions`, `accounts`, `verifications` follow Better Auth's core schema (model names are mapped in apps/api).
 * PRIVACY: favorites, reading_progress, highlights, sticky_notes, reminders, devices, notifications and reading/notification preferences
 * are reader-private. Only code paths that take `user_id` from a verified session may query them.
 */

const id = () => text('id').primaryKey();
const createdAt = () => text('created_at').notNull();
const iso = (name: string) => text(name);

// ── Authentication (Better Auth core + our additional user fields) ─────────

export const users = sqliteTable(
  'users',
  {
    id: id(),
    name: text('name').notNull(),
    email: text('email').notNull(),
    emailVerified: integer('email_verified', { mode: 'boolean' }).notNull().default(false),
    image: text('image'),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
    // additional fields
    locale: text('locale', { enum: ['ar', 'en'] })
      .notNull()
      .default('ar'),
    status: text('status', { enum: ['active', 'suspended', 'deleted'] })
      .notNull()
      .default('active'),
    avatarMediaId: text('avatar_media_id'),
    /** Set when the address is verified. Better Auth only stores a boolean, a hook fills this in. */
    emailVerifiedAt: integer('email_verified_at', { mode: 'timestamp_ms' }),
  },
  (t) => [uniqueIndex('users_email_uq').on(t.email), index('users_status_idx').on(t.status)],
);

export const sessions = sqliteTable(
  'sessions',
  {
    id: id(),
    expiresAt: integer('expires_at', { mode: 'timestamp_ms' }).notNull(),
    token: text('token').notNull(),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
  },
  (t) => [uniqueIndex('sessions_token_uq').on(t.token), index('sessions_user_idx').on(t.userId)],
);

export const accounts = sqliteTable(
  'accounts',
  {
    id: id(),
    accountId: text('account_id').notNull(),
    providerId: text('provider_id').notNull(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    accessToken: text('access_token'),
    refreshToken: text('refresh_token'),
    idToken: text('id_token'),
    accessTokenExpiresAt: integer('access_token_expires_at', { mode: 'timestamp_ms' }),
    refreshTokenExpiresAt: integer('refresh_token_expires_at', { mode: 'timestamp_ms' }),
    scope: text('scope'),
    password: text('password'),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
  },
  (t) => [index('accounts_user_idx').on(t.userId)],
);

export const verifications = sqliteTable(
  'verifications',
  {
    id: id(),
    identifier: text('identifier').notNull(),
    value: text('value').notNull(),
    expiresAt: integer('expires_at', { mode: 'timestamp_ms' }).notNull(),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
  },
  (t) => [index('verifications_identifier_idx').on(t.identifier)],
);

/** Single-use rotating refresh tokens (docs/integration/AUTH-FLOW.md). `family_id` is the Better Auth session id. */
export const refreshTokens = sqliteTable(
  'refresh_tokens',
  {
    id: id(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    sessionId: text('session_id')
      .notNull()
      .references(() => sessions.id, { onDelete: 'cascade' }),
    familyId: text('family_id').notNull(),
    tokenHash: text('token_hash').notNull(),
    usedAt: iso('used_at'),
    expiresAt: text('expires_at').notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('refresh_tokens_hash_uq').on(t.tokenHash),
    index('refresh_tokens_family_idx').on(t.familyId),
    index('refresh_tokens_user_idx').on(t.userId),
  ],
);

export const adminUsers = sqliteTable(
  'admin_users',
  {
    id: id(),
    email: text('email').notNull(),
    passwordHash: text('password_hash').notNull(),
    displayName: text('display_name').notNull(),
    role: text('role', { enum: ['owner', 'editor', 'analyst'] }).notNull(),
    status: text('status', { enum: ['active', 'disabled'] })
      .notNull()
      .default('active'),
    lastLoginAt: iso('last_login_at'),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('admin_users_email_uq').on(t.email)],
);

export const adminSessions = sqliteTable(
  'admin_sessions',
  {
    /** SHA-256 (peppered) of the cookie value. The raw value is never stored. */
    id: id(),
    adminId: text('admin_id')
      .notNull()
      .references(() => adminUsers.id, { onDelete: 'cascade' }),
    createdAt: createdAt(),
    lastUsedAt: text('last_used_at').notNull(),
    expiresAt: text('expires_at').notNull(),
    revokedAt: iso('revoked_at'),
  },
  (t) => [index('admin_sessions_admin_idx').on(t.adminId)],
);

/** D1-backed fixed-window rate limiter (KV is optional and not provisioned by default). */
export const rateLimits = sqliteTable(
  'rate_limits',
  {
    key: text('key').notNull(),
    windowStart: integer('window_start').notNull(),
    count: integer('count').notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.key, t.windowStart] })],
);

// ── Content ───────────────────────────────────────────────────────────────

export const categories = sqliteTable(
  'categories',
  {
    id: id(),
    slug: text('slug').notNull(),
    nameAr: text('name_ar').notNull(),
    nameEn: text('name_en').notNull(),
    descriptionAr: text('description_ar'),
    descriptionEn: text('description_en'),
    coverMediaId: text('cover_media_id'),
    sortOrder: integer('sort_order').notNull().default(0),
  },
  (t) => [uniqueIndex('categories_slug_uq').on(t.slug)],
);

export const tags = sqliteTable(
  'tags',
  {
    id: id(),
    slug: text('slug').notNull(),
    nameAr: text('name_ar').notNull(),
    nameEn: text('name_en').notNull(),
  },
  (t) => [uniqueIndex('tags_slug_uq').on(t.slug)],
);

export const mediaAssets = sqliteTable(
  'media_assets',
  {
    id: id(),
    r2Key: text('r2_key').notNull(),
    fileName: text('file_name').notNull(),
    mimeType: text('mime_type', { enum: ['image/jpeg', 'image/png', 'image/webp'] }).notNull(),
    bytes: integer('bytes').notNull(),
    width: integer('width'),
    height: integer('height'),
    altAr: text('alt_ar'),
    altEn: text('alt_en'),
    licenseStatus: text('license_status', {
      enum: ['confirmed', 'pending-confirmation', 'licence-check', 'blocked'],
    })
      .notNull()
      .default('pending-confirmation'),
    licenseSource: text('license_source').notNull().default(''),
    licenseNotes: text('license_notes'),
    /** `pending` until the upload is verified by `complete`. Pending rows are never served. */
    state: text('state', { enum: ['pending', 'ready'] })
      .notNull()
      .default('pending'),
    uploadedByAdminId: text('uploaded_by_admin_id').notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('media_assets_key_uq').on(t.r2Key),
    index('media_assets_state_idx').on(t.state),
  ],
);

export const patterns = sqliteTable(
  'patterns',
  {
    id: id(),
    slug: text('slug').notNull(),
    locale: text('locale', { enum: ['ar', 'en'] }).notNull(),
    title: text('title').notNull(),
    summary: text('summary').notNull().default(''),
    coverMediaId: text('cover_media_id'),
    categoryId: text('category_id')
      .notNull()
      .references(() => categories.id, { onDelete: 'restrict' }),
    difficulty: text('difficulty', {
      enum: ['beginner', 'easy', 'intermediate', 'advanced'],
    }).notNull(),
    readingMinutes: integer('reading_minutes').notNull().default(1),
    designerName: text('designer_name').notNull(),
    designerUrl: text('designer_url'),
    creditsJson: text('credits_json').notNull().default('[]'),
    isProtected: integer('protected', { mode: 'boolean' }).notNull().default(true),
    status: text('status', { enum: ['draft', 'scheduled', 'published', 'archived'] })
      .notNull()
      .default('draft'),
    scheduledFor: iso('scheduled_for'),
    publishedAt: iso('published_at'),
    /** Denormalised counters updated by analytics rollups (never by raw per-view writes). */
    viewCount: integer('view_count').notNull().default(0),
    completionCount: integer('completion_count').notNull().default(0),
    createdByAdminId: text('created_by_admin_id').notNull(),
    createdAt: createdAt(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [
    uniqueIndex('patterns_slug_uq').on(t.slug),
    index('patterns_public_idx').on(t.status, t.locale, t.publishedAt),
    index('patterns_category_idx').on(t.categoryId, t.status),
    index('patterns_popular_idx').on(t.status, t.viewCount),
  ],
);

export const patternTags = sqliteTable(
  'pattern_tags',
  {
    patternId: text('pattern_id')
      .notNull()
      .references(() => patterns.id, { onDelete: 'cascade' }),
    tagId: text('tag_id')
      .notNull()
      .references(() => tags.id, { onDelete: 'cascade' }),
  },
  (t) => [
    primaryKey({ columns: [t.patternId, t.tagId] }),
    index('pattern_tags_tag_idx').on(t.tagId),
  ],
);

/** Which media assets a pattern uses (cover + article images). Drives public media access, usage counts and safe deletion. */
export const patternMedia = sqliteTable(
  'pattern_media',
  {
    patternId: text('pattern_id')
      .notNull()
      .references(() => patterns.id, { onDelete: 'cascade' }),
    mediaId: text('media_id')
      .notNull()
      .references(() => mediaAssets.id, { onDelete: 'restrict' }),
  },
  (t) => [
    primaryKey({ columns: [t.patternId, t.mediaId] }),
    index('pattern_media_media_idx').on(t.mediaId),
  ],
);

/** Current article. One row per pattern; the document is read and written whole. */
export const patternArticles = sqliteTable('pattern_articles', {
  patternId: text('pattern_id')
    .primaryKey()
    .references(() => patterns.id, { onDelete: 'cascade' }),
  revision: integer('revision').notNull(),
  schemaVersion: integer('schema_version').notNull(),
  documentJson: text('document_json').notNull(),
  /** Plain text of the article, for search. */
  searchText: text('search_text').notNull().default(''),
  updatedAt: text('updated_at').notNull(),
});

export const patternArticleRevisions = sqliteTable(
  'pattern_article_revisions',
  {
    patternId: text('pattern_id')
      .notNull()
      .references(() => patterns.id, { onDelete: 'cascade' }),
    revision: integer('revision').notNull(),
    documentJson: text('document_json').notNull(),
    savedByAdminId: text('saved_by_admin_id').notNull(),
    savedAt: text('saved_at').notNull(),
  },
  (t) => [primaryKey({ columns: [t.patternId, t.revision] })],
);

// ── Reader-private ────────────────────────────────────────────────────────

export const favorites = sqliteTable(
  'favorites',
  {
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    patternId: text('pattern_id')
      .notNull()
      .references(() => patterns.id, { onDelete: 'cascade' }),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.patternId] }),
    index('favorites_user_created_idx').on(t.userId, t.createdAt),
  ],
);

export const readingProgress = sqliteTable(
  'reading_progress',
  {
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    patternId: text('pattern_id')
      .notNull()
      .references(() => patterns.id, { onDelete: 'cascade' }),
    scrollRatio: real('scroll_ratio').notNull(),
    blockId: text('block_id'),
    articleRevision: integer('article_revision').notNull(),
    completedAt: iso('completed_at'),
    lastReadAt: text('last_read_at').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.patternId] }),
    index('reading_progress_user_last_idx').on(t.userId, t.lastReadAt),
  ],
);

export const highlights = sqliteTable(
  'highlights',
  {
    id: id(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    patternId: text('pattern_id')
      .notNull()
      // restrict: deleting a pattern must never silently destroy readers' private notes and highlights
      .references(() => patterns.id, { onDelete: 'restrict' }),
    anchorJson: text('anchor_json').notNull(),
    color: text('color', { enum: ['yellow', 'pink', 'green', 'blue', 'lilac'] }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [index('highlights_user_pattern_idx').on(t.userId, t.patternId)],
);

export const stickyNotes = sqliteTable(
  'sticky_notes',
  {
    id: id(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    patternId: text('pattern_id')
      .notNull()
      // restrict: deleting a pattern must never silently destroy readers' private notes and highlights
      .references(() => patterns.id, { onDelete: 'restrict' }),
    anchorJson: text('anchor_json').notNull(),
    body: text('body').notNull(),
    color: text('color', { enum: ['yellow', 'pink', 'green', 'blue', 'lilac'] }).notNull(),
    createdAt: createdAt(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [index('sticky_notes_user_pattern_idx').on(t.userId, t.patternId)],
);

export const readingPreferences = sqliteTable('reading_preferences', {
  userId: text('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  theme: text('theme', { enum: ['system', 'light', 'dark', 'sepia'] }).notNull(),
  fontSize: integer('font_size').notNull(),
  lineSpacing: text('line_spacing', { enum: ['compact', 'normal', 'relaxed'] }).notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const reminders = sqliteTable(
  'reminders',
  {
    id: id(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    patternId: text('pattern_id').references(() => patterns.id, { onDelete: 'set null' }),
    title: text('title').notNull(),
    time: text('time').notNull(),
    repeat: text('repeat', { enum: ['once', 'daily', 'weekly'] }).notNull(),
    weekdaysJson: text('weekdays_json').notNull().default('[]'),
    date: text('date'),
    timezone: text('timezone').notNull(),
    enabled: integer('enabled', { mode: 'boolean' }).notNull().default(true),
    /** Set when this reminder mirrors a notebook note (managed only through the note). Same id as the note. */
    notebookNoteId: text('notebook_note_id').references(() => notebookNotes.id, {
      onDelete: 'cascade',
    }),
    createdAt: createdAt(),
  },
  (t) => [
    index('reminders_user_idx').on(t.userId),
    index('reminders_notebook_idx').on(t.notebookNoteId),
  ],
);

/**
 * MY NOTEBOOK: standalone private notes (separate from pattern annotations). Owner-only; removed with the account.
 * `search_text` holds the normalised title, body, item text and customer name for substring search.
 */
export const notebookNotes = sqliteTable(
  'notebook_notes',
  {
    id: id(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    type: text('type', { enum: ['note', 'checklist', 'delivery', 'shopping'] }).notNull(),
    title: text('title').notNull(),
    body: text('body').notNull(),
    customerName: text('customer_name'),
    category: text('category', {
      enum: ['general', 'orders', 'deliveries', 'shopping', 'tools', 'ideas'],
    }).notNull(),
    color: text('color', {
      enum: ['default', 'yellow', 'pink', 'green', 'blue', 'lilac'],
    }).notNull(),
    pinned: integer('pinned', { mode: 'boolean' }).notNull().default(false),
    dueDate: text('due_date'),
    reminderDate: text('reminder_date'),
    reminderTime: text('reminder_time'),
    reminderTz: text('reminder_tz'),
    completed: integer('completed', { mode: 'boolean' }).notNull().default(false),
    completedAt: iso('completed_at'),
    archivedAt: iso('archived_at'),
    searchText: text('search_text').notNull().default(''),
    createdAt: createdAt(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [
    index('notebook_user_list_idx').on(t.userId, t.archivedAt, t.pinned, t.updatedAt),
    index('notebook_user_due_idx').on(t.userId, t.dueDate),
    index('notebook_user_category_idx').on(t.userId, t.category),
  ],
);

export const notebookItems = sqliteTable(
  'notebook_items',
  {
    id: id(),
    noteId: text('note_id')
      .notNull()
      .references(() => notebookNotes.id, { onDelete: 'cascade' }),
    position: integer('position').notNull(),
    text: text('text').notNull(),
    done: integer('done', { mode: 'boolean' }).notNull().default(false),
    quantity: text('quantity'),
  },
  (t) => [index('notebook_items_note_idx').on(t.noteId, t.position)],
);

export const notificationPreferences = sqliteTable('notification_preferences', {
  userId: text('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  newPatterns: integer('new_patterns', { mode: 'boolean' }).notNull().default(true),
  reminders: integer('reminders', { mode: 'boolean' }).notNull().default(true),
  announcements: integer('announcements', { mode: 'boolean' }).notNull().default(true),
});

export const devices = sqliteTable(
  'devices',
  {
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    platform: text('platform', { enum: ['android'] }).notNull(),
    /** SHA-256 of the push token; the raw token is not stored until push delivery is authorised. */
    tokenHash: text('token_hash').notNull(),
    /** AES-GCM ciphertext of the raw FCM token. Null until push delivery is authorised and a key is configured. */
    tokenCiphertext: text('token_ciphertext'),
    locale: text('locale', { enum: ['ar', 'en'] }).notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.tokenHash] })],
);

export const notifications = sqliteTable(
  'notifications',
  {
    id: id(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    kind: text('kind', { enum: ['new-pattern', 'reminder', 'announcement', 'system'] }).notNull(),
    title: text('title').notNull(),
    body: text('body').notNull(),
    patternId: text('pattern_id').references(() => patterns.id, { onDelete: 'set null' }),
    readAt: iso('read_at'),
    createdAt: createdAt(),
  },
  (t) => [index('notifications_user_created_idx').on(t.userId, t.createdAt)],
);

// ── Operations ────────────────────────────────────────────────────────────

export const broadcasts = sqliteTable(
  'broadcasts',
  {
    id: id(),
    title: text('title').notNull(),
    body: text('body').notNull(),
    audience: text('audience', { enum: ['all', 'ar', 'en'] }).notNull(),
    patternId: text('pattern_id').references(() => patterns.id, { onDelete: 'set null' }),
    status: text('status', { enum: ['draft', 'scheduled', 'sent', 'cancelled'] }).notNull(),
    scheduledFor: iso('scheduled_for'),
    sentAt: iso('sent_at'),
    createdByAdminId: text('created_by_admin_id').notNull(),
    createdAt: createdAt(),
  },
  (t) => [index('broadcasts_status_idx').on(t.status, t.scheduledFor)],
);

/** Delivery attempts per channel. `dry-run` is the only channel used until push and email credentials are approved. */
export const notificationDeliveries = sqliteTable(
  'notification_deliveries',
  {
    id: id(),
    broadcastId: text('broadcast_id').references(() => broadcasts.id, { onDelete: 'cascade' }),
    notificationId: text('notification_id').references(() => notifications.id, {
      onDelete: 'cascade',
    }),
    channel: text('channel', { enum: ['in-app', 'push', 'email', 'dry-run'] }).notNull(),
    status: text('status', { enum: ['queued', 'sent', 'failed', 'skipped'] }).notNull(),
    detail: text('detail'),
    createdAt: createdAt(),
  },
  (t) => [index('deliveries_broadcast_idx').on(t.broadcastId)],
);

export const analyticsEvents = sqliteTable(
  'analytics_events',
  {
    id: id(),
    name: text('name').notNull(),
    occurredAt: text('occurred_at').notNull(),
    anonymousId: text('anonymous_id').notNull(),
    sessionId: text('session_id').notNull(),
    locale: text('locale', { enum: ['ar', 'en'] }).notNull(),
    patternId: text('pattern_id'),
    propsJson: text('props_json').notNull().default('{}'),
    /** Hash of (name, session, pattern, minute) so retries and duplicate sends collapse to one row. */
    dedupeKey: text('dedupe_key').notNull(),
  },
  (t) => [
    uniqueIndex('analytics_events_dedupe_uq').on(t.dedupeKey),
    index('analytics_events_name_time_idx').on(t.name, t.occurredAt),
  ],
);

export const analyticsDaily = sqliteTable(
  'analytics_daily',
  {
    date: text('date').notNull(),
    metric: text('metric').notNull(),
    dimension: text('dimension').notNull().default(''),
    value: integer('value').notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.date, t.metric, t.dimension] })],
);

export const adPlacements = sqliteTable(
  'ad_placements',
  {
    id: id(),
    slot: text('slot', {
      enum: ['home-between-sections', 'explore-grid', 'reader-between-sections'],
    }).notNull(),
    provider: text('provider', { enum: ['admob'] })
      .notNull()
      .default('admob'),
    format: text('format', { enum: ['banner', 'native'] }).notNull(),
    adUnitId: text('ad_unit_id').notNull(),
    testMode: integer('test_mode', { mode: 'boolean' }).notNull().default(true),
    enabled: integer('enabled', { mode: 'boolean' }).notNull().default(false),
    everyNth: integer('every_nth'),
    reservedHeight: integer('reserved_height').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [uniqueIndex('ad_placements_slot_uq').on(t.slot)],
);

export const appSettings = sqliteTable('app_settings', {
  key: text('key').primaryKey(),
  valueJson: text('value_json').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const auditLogs = sqliteTable(
  'audit_logs',
  {
    id: id(),
    adminId: text('admin_id').notNull(),
    action: text('action').notNull(),
    targetType: text('target_type').notNull(),
    targetId: text('target_id'),
    /** Never contains secrets, passwords or reader-private content. */
    detailJson: text('detail_json').notNull().default('{}'),
    requestId: text('request_id'),
    createdAt: createdAt(),
  },
  (t) => [
    index('audit_logs_created_idx').on(t.createdAt),
    index('audit_logs_admin_idx').on(t.adminId),
  ],
);

/** Development email adapter output. Not used in staging/production once a provider is configured. */
export const emailOutbox = sqliteTable('email_outbox', {
  id: id(),
  to: text('to_address').notNull(),
  subject: text('subject').notNull(),
  body: text('body').notNull(),
  createdAt: createdAt(),
});

/** One avatar per reader. Private: only the owner can read the bytes. */
export const userAvatars = sqliteTable(
  'user_avatars',
  {
    id: id(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    r2Key: text('r2_key').notNull(),
    mimeType: text('mime_type', { enum: ['image/jpeg', 'image/png', 'image/webp'] }).notNull(),
    bytes: integer('bytes').notNull(),
    width: integer('width').notNull(),
    height: integer('height').notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('user_avatars_user_uq').on(t.userId),
    uniqueIndex('user_avatars_key_uq').on(t.r2Key),
  ],
);

/** Ledger that makes reminder firing idempotent: one row per (reminder, occurrence). */
export const reminderRuns = sqliteTable(
  'reminder_runs',
  {
    reminderId: text('reminder_id')
      .notNull()
      .references(() => reminders.id, { onDelete: 'cascade' }),
    /** e.g. `2026-12-01T20:30` in the reminder's own time zone. */
    fireKey: text('fire_key').notNull(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.reminderId, t.fireKey] })],
);
