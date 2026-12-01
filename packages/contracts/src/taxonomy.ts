import { z } from 'zod';
import { IdSchema, LocalizedTextSchema, SlugSchema, named } from './common.ts';
import { MediaRefSchema } from './media.ts';

export const CategorySchema = named(
  'Category',
  z.strictObject({
    id: IdSchema,
    slug: SlugSchema,
    name: LocalizedTextSchema,
    description: z.strictObject({ ar: z.string().max(400), en: z.string().max(400) }).nullable(),
    coverMediaId: IdSchema.nullable(),
    /** Resolved cover for tiles. Absent on older servers. */
    cover: MediaRefSchema.nullable().optional(),
    sortOrder: z.number().int().min(0),
    /** Published patterns only. */
    patternCount: z.number().int().min(0),
  }),
);
export type Category = z.infer<typeof CategorySchema>;

export const CategoryInputSchema = named(
  'CategoryInput',
  z.strictObject({
    slug: SlugSchema,
    name: LocalizedTextSchema,
    description: z.strictObject({ ar: z.string().max(400), en: z.string().max(400) }).nullable(),
    coverMediaId: IdSchema.nullable(),
    sortOrder: z.number().int().min(0),
  }),
);

export const TagSchema = named(
  'Tag',
  z.strictObject({
    id: IdSchema,
    slug: SlugSchema,
    name: LocalizedTextSchema,
    patternCount: z.number().int().min(0),
  }),
);
export type Tag = z.infer<typeof TagSchema>;

export const TagInputSchema = named(
  'TagInput',
  z.strictObject({ slug: SlugSchema, name: LocalizedTextSchema }),
);
