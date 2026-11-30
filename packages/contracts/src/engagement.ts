import { z } from 'zod';
import { IdSchema, IsoDateTimeSchema, LocaleSchema, named, paginated } from './common.ts';

// ── Notifications ─────────────────────────────────────────────────────────

export const NotificationKindSchema = z.enum(['new-pattern', 'reminder', 'announcement', 'system']);

export const NotificationSchema = named(
  'Notification',
  z.strictObject({
    id: IdSchema,
    kind: NotificationKindSchema,
    title: z.string().max(120),
    body: z.string().max(400),
    patternId: IdSchema.nullable(),
    readAt: IsoDateTimeSchema.nullable(),
    createdAt: IsoDateTimeSchema,
  }),
);
export type Notification = z.infer<typeof NotificationSchema>;

export const NotificationPageSchema = paginated('NotificationPage', NotificationSchema);

export const UnreadCountSchema = named(
  'UnreadCount',
  z.strictObject({ count: z.number().int().min(0) }),
);

/** Register or refresh the push token of this install. Push delivery itself is a later native task. */
export const RegisterDeviceRequestSchema = named(
  'RegisterDeviceRequest',
  z.strictObject({
    platform: z.literal('android'),
    token: z.string().min(10).max(4096),
    locale: LocaleSchema,
  }),
);

export const NotificationPreferencesSchema = named(
  'NotificationPreferences',
  z.strictObject({
    newPatterns: z.boolean(),
    reminders: z.boolean(),
    announcements: z.boolean(),
  }),
);

/** Admin broadcast. */
export const BroadcastAudienceSchema = z.enum(['all', 'ar', 'en']);
export const BroadcastSchema = named(
  'Broadcast',
  z.strictObject({
    id: IdSchema,
    title: z.string().min(1).max(120),
    body: z.string().min(1).max(400),
    audience: BroadcastAudienceSchema,
    patternId: IdSchema.nullable(),
    status: z.enum(['draft', 'scheduled', 'sent', 'cancelled']),
    scheduledFor: IsoDateTimeSchema.nullable(),
    sentAt: IsoDateTimeSchema.nullable(),
    createdAt: IsoDateTimeSchema,
  }),
);
export const BroadcastInputSchema = named(
  'BroadcastInput',
  z.strictObject({
    title: z.string().min(1).max(120),
    body: z.string().min(1).max(400),
    audience: BroadcastAudienceSchema,
    patternId: IdSchema.nullable(),
    scheduledFor: IsoDateTimeSchema.nullable(),
  }),
);
export const BroadcastPageSchema = paginated('BroadcastPage', BroadcastSchema);

// ── Analytics ─────────────────────────────────────────────────────────────

export const AnalyticsEventNameSchema = z.enum([
  'app_open',
  'pattern_impression',
  'pattern_open',
  'reader_scroll_depth',
  'pattern_complete',
  'search_performed',
  'favorite_added',
  'favorite_removed',
  'toc_used',
  'reading_settings_changed',
  'voice_reader_started',
  'ad_impression',
  'ad_click',
]);
export type AnalyticsEventName = z.infer<typeof AnalyticsEventNameSchema>;

/**
 * Event properties are flat and primitive. Free text is forbidden by construction:
 * notes, highlights and search queries must never be sent (`search_performed` carries only a result count and length).
 */
export const AnalyticsPropsSchema = z
  .record(
    z.string().regex(/^[a-z][a-z0-9_]{0,39}$/),
    z.union([z.string().max(64), z.number(), z.boolean()]),
  )
  .refine((props) => Object.keys(props).length <= 12, 'At most 12 properties');

export const AnalyticsEventSchema = named(
  'AnalyticsEvent',
  z.strictObject({
    name: AnalyticsEventNameSchema,
    occurredAt: IsoDateTimeSchema,
    /** Random per-install id. Rotates on sign-out and is never the user id. */
    anonymousId: z.uuid(),
    sessionId: z.uuid(),
    locale: LocaleSchema,
    patternId: IdSchema.optional(),
    props: AnalyticsPropsSchema.optional(),
  }),
);
export type AnalyticsEvent = z.infer<typeof AnalyticsEventSchema>;

export const AnalyticsBatchRequestSchema = named(
  'AnalyticsBatchRequest',
  z.strictObject({ events: z.array(AnalyticsEventSchema).min(1).max(50) }),
);

export const AnalyticsRangeSchema = z.enum(['7d', '30d', '90d']);

export const AnalyticsOverviewSchema = named(
  'AnalyticsOverview',
  z.strictObject({
    range: AnalyticsRangeSchema,
    /** True when the numbers come from fixtures. The dashboard must label sample data as such. */
    isSampleData: z.boolean(),
    totals: z.strictObject({
      activeUsers: z.number().int().min(0),
      newUsers: z.number().int().min(0),
      patternOpens: z.number().int().min(0),
      completions: z.number().int().min(0),
      averageCompletionRate: z.number().min(0).max(1),
    }),
    daily: z.array(
      z.strictObject({
        date: z.iso.date(),
        activeUsers: z.number().int().min(0),
        patternOpens: z.number().int().min(0),
        completions: z.number().int().min(0),
      }),
    ),
    topPatterns: z
      .array(
        z.strictObject({
          patternId: IdSchema,
          title: z.string(),
          opens: z.number().int().min(0),
          completions: z.number().int().min(0),
        }),
      )
      .max(20),
    languageSplit: z.strictObject({ ar: z.number().min(0).max(1), en: z.number().min(0).max(1) }),
  }),
);
export type AnalyticsOverview = z.infer<typeof AnalyticsOverviewSchema>;

// ── Advertising ───────────────────────────────────────────────────────────

/** Placement slots defined by the design hand-off. */
export const AdSlotSchema = z.enum([
  'home-between-sections',
  'explore-grid',
  'reader-between-sections',
]);
export type AdSlot = z.infer<typeof AdSlotSchema>;

export const AdPlacementSchema = named(
  'AdPlacement',
  z.strictObject({
    id: IdSchema,
    slot: AdSlotSchema,
    provider: z.literal('admob'),
    format: z.enum(['banner', 'native']),
    /** AdMob unit ids are public identifiers, not secrets. */
    adUnitId: z.string().min(1).max(80),
    /** When true the app must use Google's sample unit ids and never serve real ads. */
    testMode: z.boolean(),
    enabled: z.boolean(),
    /** Explore: show an ad every Nth card. Ignored for other slots. */
    everyNth: z.number().int().min(2).max(20).nullable(),
    /** Fixed height the app reserves so the layout never jumps. */
    reservedHeight: z.number().int().min(50).max(400),
    updatedAt: IsoDateTimeSchema,
  }),
);
export type AdPlacement = z.infer<typeof AdPlacementSchema>;

export const AdPlacementInputSchema = named(
  'AdPlacementInput',
  AdPlacementSchema.omit({ id: true, updatedAt: true }),
);

export const AdConfigSchema = named(
  'AdConfig',
  z.strictObject({ items: z.array(AdPlacementSchema), isSampleData: z.boolean() }),
);
