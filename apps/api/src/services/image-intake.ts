import { ApiException, validationFailed } from '../utils/errors.ts';
import { stripImageMetadata } from './image-clean.ts';
import { imageSize, sniffMime, type ImageMime } from './media.ts';

export interface CleanImage {
  bytes: Uint8Array;
  mime: ImageMime;
  width: number;
  height: number;
}

/**
 * Validates an uploaded image against what the client declared and removes personal metadata.
 * The declared type must equal the real type (magic bytes), the dimensions must be readable and sane, and the result is
 * re-validated after cleaning so a bad file can never be stored.
 */
export function intakeImage(bytes: Uint8Array, declared: ImageMime): CleanImage {
  const mime = sniffMime(bytes);
  if (mime !== declared)
    throw validationFailed('File content is not a valid image of the declared type');
  if (!imageSize(bytes, mime))
    throw validationFailed('Image dimensions could not be read or are too large');

  const cleaned = stripImageMetadata(bytes, mime);
  if (!cleaned) throw new ApiException('content_unsafe', 'The image file is damaged or malformed');
  const size = imageSize(cleaned, mime);
  if (sniffMime(cleaned) !== mime || !size) {
    throw new ApiException('content_unsafe', 'The image could not be sanitised safely');
  }
  return { bytes: cleaned, mime, width: size.width, height: size.height };
}

export function isImageMime(value: string | undefined): value is ImageMime {
  return value === 'image/jpeg' || value === 'image/png' || value === 'image/webp';
}

/** Content-Type header without parameters, lower-cased. */
export function contentTypeOf(header: string | undefined): string {
  return (header ?? '').split(';')[0]?.trim().toLowerCase() ?? '';
}
