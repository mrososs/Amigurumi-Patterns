import type { mediaAssets } from '@amigurumi/database';
import type { MediaAsset } from '@amigurumi/contracts';

export type ImageMime = 'image/jpeg' | 'image/png' | 'image/webp';

export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
/** Reject absurd images (decompression bombs). 40 megapixels. */
export const MAX_PIXELS = 40_000_000;
export const EXTENSION: Record<ImageMime, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

/** Content sniffing: never trust the declared MIME type or file name. */
export function sniffMime(b: Uint8Array): ImageMime | null {
  if (
    b.length >= 8 &&
    b[0] === 0x89 &&
    b[1] === 0x50 &&
    b[2] === 0x4e &&
    b[3] === 0x47 &&
    b[4] === 0x0d &&
    b[5] === 0x0a &&
    b[6] === 0x1a &&
    b[7] === 0x0a
  ) {
    return 'image/png';
  }
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (
    b.length >= 12 &&
    String.fromCharCode(b[0] ?? 0, b[1] ?? 0, b[2] ?? 0, b[3] ?? 0) === 'RIFF' &&
    String.fromCharCode(b[8] ?? 0, b[9] ?? 0, b[10] ?? 0, b[11] ?? 0) === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

const u16be = (b: Uint8Array, o: number) => ((b[o] ?? 0) << 8) | (b[o + 1] ?? 0);
const u16le = (b: Uint8Array, o: number) => (b[o] ?? 0) | ((b[o + 1] ?? 0) << 8);
const u24le = (b: Uint8Array, o: number) =>
  (b[o] ?? 0) | ((b[o + 1] ?? 0) << 8) | ((b[o + 2] ?? 0) << 16);
const u32be = (b: Uint8Array, o: number) =>
  (((b[o] ?? 0) << 24) | ((b[o + 1] ?? 0) << 16) | ((b[o + 2] ?? 0) << 8) | (b[o + 3] ?? 0)) >>> 0;

/** Pixel dimensions read from the header, or `null` when the header is malformed or truncated. */
export function imageSize(
  b: Uint8Array,
  mime: ImageMime,
): { width: number; height: number } | null {
  let size: { width: number; height: number } | null = null;
  if (mime === 'image/png' && b.length >= 24) {
    size = { width: u32be(b, 16), height: u32be(b, 20) };
  } else if (mime === 'image/jpeg') {
    let o = 2;
    while (o + 9 < b.length) {
      if (b[o] !== 0xff) {
        o += 1;
        continue;
      }
      const marker = b[o + 1] ?? 0;
      if (marker === 0xff) {
        o += 1;
        continue;
      }
      const isSof = marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);
      if (isSof) {
        size = { height: u16be(b, o + 5), width: u16be(b, o + 7) };
        break;
      }
      o += 2 + u16be(b, o + 2);
    }
  } else if (mime === 'image/webp' && b.length >= 30) {
    const chunk = String.fromCharCode(b[12] ?? 0, b[13] ?? 0, b[14] ?? 0, b[15] ?? 0);
    if (chunk === 'VP8 ') size = { width: u16le(b, 26) & 0x3fff, height: u16le(b, 28) & 0x3fff };
    else if (chunk === 'VP8L') {
      const b0 = b[21] ?? 0,
        b1 = b[22] ?? 0,
        b2 = b[23] ?? 0,
        b3 = b[24] ?? 0;
      size = {
        width: 1 + (((b1 & 0x3f) << 8) | b0),
        height: 1 + (((b3 & 0x0f) << 10) | (b2 << 2) | ((b1 & 0xc0) >> 6)),
      };
    } else if (chunk === 'VP8X') size = { width: 1 + u24le(b, 24), height: 1 + u24le(b, 27) };
  }
  if (!size || size.width < 1 || size.height < 1 || size.width * size.height > MAX_PIXELS)
    return null;
  return size;
}

/** Display name only; the storage key never includes it. */
export function safeFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? 'image';
  let cleaned = '';
  for (let i = 0; i < base.length; i += 1) {
    const code = base.charCodeAt(i);
    if (code > 31 && code !== 127 && !'<>:"|?*'.includes(base.charAt(i))) cleaned += base.charAt(i);
  }
  return cleaned.trim().slice(0, 120) || 'image';
}

export function toMediaAsset(
  row: typeof mediaAssets.$inferSelect,
  base: string,
  usageCount: number,
): MediaAsset {
  return {
    id: row.id,
    fileName: row.fileName,
    mimeType: row.mimeType,
    bytes: row.bytes,
    width: row.width ?? 1,
    height: row.height ?? 1,
    variants: [{ width: row.width ?? 1, url: `${base}/${row.id}` }],
    altText: {
      ...(row.altAr ? { ar: row.altAr } : {}),
      ...(row.altEn ? { en: row.altEn } : {}),
    },
    license: { status: row.licenseStatus, source: row.licenseSource, notes: row.licenseNotes },
    usageCount,
    uploadedByAdminId: row.uploadedByAdminId,
    createdAt: row.createdAt,
  };
}
