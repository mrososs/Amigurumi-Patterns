import {
  CompleteMediaUploadRequestSchema,
  CreateMediaUploadRequestSchema,
  type LicenseStatus,
  type MediaAsset,
} from '@amigurumi/contracts';

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
export const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export type AcceptedType = (typeof ACCEPTED_TYPES)[number];

export const LICENSE_STATUSES: readonly LicenseStatus[] = [
  'confirmed',
  'pending-confirmation',
  'licence-check',
  'blocked',
];

/** Message-key suffix for a licence status (vue-i18n keys avoid hyphens). */
export function licenceKey(status: LicenseStatus): 'confirmed' | 'pending' | 'check' | 'blocked' {
  if (status === 'pending-confirmation') return 'pending';
  if (status === 'licence-check') return 'check';
  return status;
}

export type MediaTone = 'sage' | 'apricot' | 'primary' | 'error';
export function licenceTone(status: LicenseStatus): MediaTone {
  switch (status) {
    case 'confirmed':
      return 'sage';
    case 'pending-confirmation':
      return 'apricot';
    case 'licence-check':
      return 'primary';
    case 'blocked':
      return 'error';
  }
}

/** Editable metadata of one photo, as the form holds it (strings only). */
export interface MediaMeta {
  altAr: string;
  altEn: string;
  licenseStatus: LicenseStatus;
  licenseSource: string;
  licenseNotes: string;
}

export function emptyMeta(): MediaMeta {
  return {
    altAr: '',
    altEn: '',
    licenseStatus: 'pending-confirmation',
    licenseSource: '',
    licenseNotes: '',
  };
}

export function metaFromAsset(asset: MediaAsset): MediaMeta {
  return {
    altAr: asset.altText.ar ?? '',
    altEn: asset.altText.en ?? '',
    licenseStatus: asset.license.status,
    licenseSource: asset.license.source,
    licenseNotes: asset.license.notes ?? '',
  };
}

/** The request body shared by "complete upload" and "edit details". Empty alt texts are left out. */
export function metaToRequest(meta: MediaMeta) {
  const ar = meta.altAr.trim();
  const en = meta.altEn.trim();
  const notes = meta.licenseNotes.trim();
  return {
    altText: { ...(ar ? { ar } : {}), ...(en ? { en } : {}) },
    licenseStatus: meta.licenseStatus,
    licenseSource: meta.licenseSource.trim(),
    ...(notes ? { licenseNotes: notes } : {}),
  };
}

export type MetaErrors = Partial<
  Record<'alt' | 'altAr' | 'altEn' | 'licenseSource' | 'licenseNotes', true>
>;

/** Client-side check with the contract schema, plus the editorial rule that every photo needs alt text. */
export function validateMeta(meta: MediaMeta): MetaErrors {
  const errors: MetaErrors = {};
  const request = metaToRequest(meta);
  if (!request.altText.ar && !request.altText.en) errors.alt = true;
  const parsed = CompleteMediaUploadRequestSchema.safeParse(request);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const [head, tail] = issue.path;
      if (head === 'altText' && tail === 'ar') errors.altAr = true;
      if (head === 'altText' && tail === 'en') errors.altEn = true;
      if (head === 'licenseSource') errors.licenseSource = true;
      if (head === 'licenseNotes') errors.licenseNotes = true;
    }
  }
  return errors;
}

export type FileProblem = 'wrongType' | 'tooLarge' | null;

/** Checks a chosen file before any request is made. */
export function fileProblem(file: { type: string; size: number }): FileProblem {
  if (!(ACCEPTED_TYPES as readonly string[]).includes(file.type)) return 'wrongType';
  if (file.size > MAX_UPLOAD_BYTES || file.size <= 0) return 'tooLarge';
  return null;
}

/** Step 1 request for a file that passed `fileProblem`, validated with the contract schema. */
export function uploadRequest(file: { name: string; type: string; size: number }) {
  return CreateMediaUploadRequestSchema.parse({
    fileName: file.name,
    mimeType: file.type,
    bytes: file.size,
  });
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
