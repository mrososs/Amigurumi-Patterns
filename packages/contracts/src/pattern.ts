import { z } from 'zod';
import { ArticleDocumentSchema } from './article.ts';
import {
  IdSchema,
  IsoDateTimeSchema,
  LocaleSchema,
  SlugSchema,
  named,
  paginated,
} from './common.ts';
import { MediaRefSchema } from './media.ts';
import { CategorySchema, TagSchema } from './taxonomy.ts';

export const DifficultySchema = z.enum(['beginner', 'easy', 'intermediate', 'advanced']);
export type Difficulty = z.infer<typeof DifficultySchema>;

export const PatternStatusSchema = z.enum(['draft', 'scheduled', 'published', 'archived']);
export type PatternStatus = z.infer<typeof PatternStatusSchema>;

export const DesignerSchema = z.strictObject({
  name: z.string().min(1).max(120),
  url: z.url({ protocol: /^https?$/ }).nullable(),
});

export const SourceCreditSchema = z.strictObject({
  label: z.string().min(1).max(200),
  url: z.url({ protocol: /^https?$/ }).nullable(),
});

/** Fields shared by every representation of a pattern. */
const patternBase = {
  id: IdSchema,
  slug: SlugSchema,
  /** A pattern is written in one language; AR and EN are separate patterns that may be linked. */
  locale: LocaleSchema,
  title: z.string().min(1).max(160),
  summary: z.string().max(400),
  coverMediaId: IdSchema.nullable(),
  categoryId: IdSchema,
  tagIds: z.array(IdSchema).max(12),
  difficulty: DifficultySchema,
  readingMinutes: z.number().int().min(1),
  designer: DesignerSchema,
  credits: z.array(SourceCreditSchema).max(10),
  /** When true the mobile app enables native content protection while this pattern is open. */
  protected: z.boolean(),
  status: PatternStatusSchema,
  publishedAt: IsoDateTimeSchema.nullable(),
  updatedAt: IsoDateTimeSchema,
};

/** List card. Never contains the article body. */
export const PatternSummarySchema = named(
  'PatternSummary',
  z.strictObject({ ...patternBase, cover: MediaRefSchema.nullable() }),
);
export type PatternSummary = z.infer<typeof PatternSummarySchema>;

/** Reader payload: summary + article + every media asset the article references. */
export const PatternDetailSchema = named(
  'PatternDetail',
  z.strictObject({
    ...patternBase,
    cover: MediaRefSchema.nullable(),
    category: CategorySchema,
    tags: z.array(TagSchema),
    article: ArticleDocumentSchema,
    /** Keyed by media id. Every `image` block's mediaId is present here. */
    media: z.record(IdSchema, MediaRefSchema),
    /** Whether the signed-in reader saved this pattern. Absent for anonymous callers or older servers. */
    favorited: z.boolean().optional(),
  }),
);
export type PatternDetail = z.infer<typeof PatternDetailSchema>;

export const PatternPageSchema = paginated('PatternSummaryPage', PatternSummarySchema);

export const PatternListQuerySchema = z.strictObject({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
  locale: LocaleSchema.optional(),
  categoryId: IdSchema.optional(),
  tagId: IdSchema.optional(),
  difficulty: DifficultySchema.optional(),
  sort: z.enum(['newest', 'popular', 'title']).default('newest'),
});

export const PatternSearchQuerySchema = z.strictObject({
  q: z.string().trim().min(1).max(100),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
  locale: LocaleSchema.optional(),
});

// ── Admin ─────────────────────────────────────────────────────────────────

export const AdminPatternSchema = named(
  'AdminPattern',
  z.strictObject({
    ...patternBase,
    cover: MediaRefSchema.nullable(),
    article: ArticleDocumentSchema,
    media: z.record(IdSchema, MediaRefSchema),
    scheduledFor: IsoDateTimeSchema.nullable(),
    createdByAdminId: IdSchema,
    createdAt: IsoDateTimeSchema,
  }),
);
export type AdminPattern = z.infer<typeof AdminPatternSchema>;

export const AdminPatternSummarySchema = named(
  'AdminPatternSummary',
  z.strictObject({
    ...patternBase,
    cover: MediaRefSchema.nullable(),
    scheduledFor: IsoDateTimeSchema.nullable(),
    views: z.number().int().min(0),
    completions: z.number().int().min(0),
  }),
);
export const AdminPatternPageSchema = paginated('AdminPatternPage', AdminPatternSummarySchema);

export const AdminPatternListQuerySchema = z.strictObject({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  status: PatternStatusSchema.optional(),
  locale: LocaleSchema.optional(),
  categoryId: IdSchema.optional(),
  search: z.string().max(100).optional(),
  sort: z.enum(['updated', 'title', 'views']).default('updated'),
});

const editableFields = {
  slug: SlugSchema,
  locale: LocaleSchema,
  title: z.string().min(1).max(160),
  summary: z.string().max(400),
  coverMediaId: IdSchema.nullable(),
  categoryId: IdSchema,
  tagIds: z.array(IdSchema).max(12),
  difficulty: DifficultySchema,
  designer: DesignerSchema,
  credits: z.array(SourceCreditSchema).max(10),
  protected: z.boolean(),
  article: ArticleDocumentSchema,
};

export const CreatePatternRequestSchema = named(
  'CreatePatternRequest',
  z.strictObject(editableFields),
);

/**
 * Partial update with optimistic concurrency. `expectedRevision` is the `article.revision`
 * the editor loaded; if the stored revision differs the API answers `409 revision_conflict`.
 * When `article` is sent its `revision` must be `expectedRevision + 1`.
 */
export const UpdatePatternRequestSchema = named(
  'UpdatePatternRequest',
  z
    .strictObject(editableFields)
    .partial()
    .extend({ expectedRevision: z.number().int().min(1) }),
);

export const PublishPatternRequestSchema = named(
  'PublishPatternRequest',
  z.strictObject({
    expectedRevision: z.number().int().min(1),
    /** Omit to publish immediately. */
    scheduledFor: IsoDateTimeSchema.optional(),
  }),
);

/** Stateless validation helper so the editor can show the same errors the API would. */
export const ValidateArticleRequestSchema = named(
  'ValidateArticleRequest',
  z.strictObject({ article: z.unknown() }),
);
