import { z } from 'zod';
import {
  IdSchema,
  IsoDateTimeSchema,
  PartialLocalizedTextSchema,
  named,
  paginated,
} from './common.ts';

/** Mirrors docs/design/ASSETS.md. Only `confirmed` assets may be attached to a published pattern. */
export const LicenseStatusSchema = z.enum([
  'confirmed',
  'pending-confirmation',
  'licence-check',
  'blocked',
]);
export type LicenseStatus = z.infer<typeof LicenseStatusSchema>;

export const MediaVariantSchema = z.strictObject({
  width: z.number().int().positive(),
  url: z.url(),
});

/** What a client needs to render an image. Embedded wherever a media id is resolved. */
export const MediaRefSchema = named(
  'MediaRef',
  z.strictObject({
    id: IdSchema,
    width: z.number().int().positive(),
    height: z.number().int().positive(),
    /** Delivery variants, e.g. 480 / 960 / 1440 wide WebP. */
    variants: z.array(MediaVariantSchema).min(1),
    /** Tiny base64 or hash placeholder for blur-up. Optional. */
    placeholder: z.string().max(400).nullable(),
    altText: PartialLocalizedTextSchema,
    /** Licence state of the asset. Lets the dashboard warn before publishing. Absent on older servers. */
    licenseStatus: LicenseStatusSchema.optional(),
  }),
);
export type MediaRef = z.infer<typeof MediaRefSchema>;

export const MediaAssetSchema = named(
  'MediaAsset',
  z.strictObject({
    id: IdSchema,
    fileName: z.string().max(200),
    mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
    bytes: z.number().int().positive(),
    width: z.number().int().positive(),
    height: z.number().int().positive(),
    variants: z.array(z.strictObject({ width: z.number().int().positive(), url: z.url() })),
    altText: PartialLocalizedTextSchema,
    license: z.strictObject({
      status: LicenseStatusSchema,
      source: z.string().max(200),
      notes: z.string().max(500).nullable(),
    }),
    usageCount: z.number().int().min(0),
    uploadedByAdminId: IdSchema,
    createdAt: IsoDateTimeSchema,
  }),
);
export type MediaAsset = z.infer<typeof MediaAssetSchema>;

export const MediaListSchema = paginated('MediaAssetPage', MediaAssetSchema);

export const MediaListQuerySchema = z.strictObject({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(24),
  search: z.string().max(100).optional(),
  license: LicenseStatusSchema.optional(),
  /** `true` lists only assets no pattern or category uses (candidates for clean-up). */
  unused: z.enum(['true']).optional(),
});

/** Step 1 of an upload: ask for a one-time upload target. Maximum 10 MB. */
export const CreateMediaUploadRequestSchema = named(
  'CreateMediaUploadRequest',
  z.strictObject({
    fileName: z.string().min(1).max(200),
    mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
    bytes: z
      .number()
      .int()
      .positive()
      .max(10 * 1024 * 1024),
  }),
);
export const MediaUploadTargetSchema = named(
  'MediaUploadTarget',
  z.strictObject({
    mediaId: IdSchema,
    uploadUrl: z.url(),
    method: z.literal('PUT'),
    headers: z.record(z.string(), z.string()),
    expiresAt: IsoDateTimeSchema,
  }),
);
/** Step 3: after the PUT succeeds the client confirms and supplies metadata. The API verifies size, type and dimensions. */
export const CompleteMediaUploadRequestSchema = named(
  'CompleteMediaUploadRequest',
  z.strictObject({
    altText: PartialLocalizedTextSchema,
    licenseStatus: LicenseStatusSchema,
    licenseSource: z.string().max(200),
    licenseNotes: z.string().max(500).optional(),
  }),
);
export const UpdateMediaRequestSchema = named(
  'UpdateMediaRequest',
  CompleteMediaUploadRequestSchema.partial(),
);
