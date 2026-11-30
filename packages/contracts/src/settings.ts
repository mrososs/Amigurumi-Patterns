import { z } from 'zod';
import { IdSchema, IsoDateTimeSchema, named } from './common.ts';

/** Administrator-managed application settings. */
export const AppSettingsSchema = named(
  'AppSettings',
  z.strictObject({
    /** Published patterns shown first on Home, in this order. At most 10. */
    featuredPatternIds: z.array(IdSchema).max(10),
    /** Oldest app version the API still supports (semantic version). Drives forced-update prompts. */
    minSupportedAppVersion: z.string().regex(/^\d+\.\d+\.\d+$/),
    voiceReaderEnabled: z.boolean(),
    updatedAt: IsoDateTimeSchema.nullable(),
  }),
);
export type AppSettings = z.infer<typeof AppSettingsSchema>;

/** Owner-only. */
export const UpdateSettingsRequestSchema = named(
  'UpdateSettingsRequest',
  z.strictObject({
    minSupportedAppVersion: z
      .string()
      .regex(/^\d+\.\d+\.\d+$/)
      .optional(),
    voiceReaderEnabled: z.boolean().optional(),
  }),
);

/** Editors and owners. Every id must be a published pattern; the order is kept. */
export const SetFeaturedPatternsRequestSchema = named(
  'SetFeaturedPatternsRequest',
  z.strictObject({
    patternIds: z
      .array(IdSchema)
      .max(10)
      .refine((ids) => new Set(ids).size === ids.length, 'Duplicate pattern ids'),
  }),
);
