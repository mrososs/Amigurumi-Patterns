import type { ImageMime } from './media.ts';

/**
 * Lossless metadata removal. No decoding, no re-encoding, no paid service: the file is walked as a sequence of
 * segments/chunks and everything that can carry personal data (EXIF incl. GPS, XMP, IPTC, comments, text chunks,
 * thumbnails, maker notes, trailing data after the image) is dropped. Pixel data is byte-for-byte unchanged.
 *
 * JPEG orientation is the one EXIF value that affects how the picture is shown, so when it is not "normal" it is kept
 * in a minimal EXIF block that contains nothing else.
 */

const u16be = (b: Uint8Array, o: number) => ((b[o] ?? 0) << 8) | (b[o + 1] ?? 0);
const u32le = (b: Uint8Array, o: number) =>
  ((b[o] ?? 0) | ((b[o + 1] ?? 0) << 8) | ((b[o + 2] ?? 0) << 16) | ((b[o + 3] ?? 0) << 24)) >>> 0;
const ascii = (b: Uint8Array, o: number, n: number) => String.fromCharCode(...b.subarray(o, o + n));

function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

// ── JPEG ──────────────────────────────────────────────────────────────────

/** EXIF orientation (1-8) from an APP1 "Exif" segment payload, or 1 when absent/invalid. */
export function exifOrientation(segment: Uint8Array): number {
  // segment = payload after the 2 length bytes: "Exif\0\0" + TIFF
  if (segment.length < 14 || ascii(segment, 0, 4) !== 'Exif') return 1;
  const t = 6;
  const little = ascii(segment, t, 2) === 'II';
  if (!little && ascii(segment, t, 2) !== 'MM') return 1;
  const r16 = (o: number) =>
    little ? (segment[o] ?? 0) | ((segment[o + 1] ?? 0) << 8) : u16be(segment, o);
  const r32 = (o: number) =>
    little
      ? u32le(segment, o)
      : (((segment[o] ?? 0) << 24) |
          ((segment[o + 1] ?? 0) << 16) |
          ((segment[o + 2] ?? 0) << 8) |
          (segment[o + 3] ?? 0)) >>>
        0;
  if (r16(t + 2) !== 42) return 1;
  const ifd = t + r32(t + 4);
  if (ifd + 2 > segment.length) return 1;
  const count = r16(ifd);
  for (let i = 0; i < count && i < 64; i += 1) {
    const e = ifd + 2 + i * 12;
    if (e + 12 > segment.length) return 1;
    if (r16(e) === 0x0112 && r16(e + 2) === 3) {
      const v = r16(e + 8);
      return v >= 1 && v <= 8 ? v : 1;
    }
  }
  return 1;
}

/** A complete APP1 segment holding only the orientation tag (little-endian TIFF, one IFD entry, no next IFD). */
export function minimalExifSegment(orientation: number): Uint8Array {
  const tiff = Uint8Array.from([
    0x49,
    0x49,
    0x2a,
    0x00,
    0x08,
    0x00,
    0x00,
    0x00, // II, 42, IFD0 at 8
    0x01,
    0x00, // one entry
    0x12,
    0x01,
    0x03,
    0x00,
    0x01,
    0x00,
    0x00,
    0x00,
    orientation,
    0x00,
    0x00,
    0x00, // 0x0112 SHORT x1
    0x00,
    0x00,
    0x00,
    0x00, // no next IFD
  ]);
  const payload = concat([Uint8Array.from([0x45, 0x78, 0x69, 0x66, 0x00, 0x00]), tiff]);
  const length = payload.length + 2;
  return concat([Uint8Array.from([0xff, 0xe1, length >> 8, length & 0xff]), payload]);
}

/** First EXIF orientation found before the image data starts (1 = normal / absent). */
function jpegOrientation(b: Uint8Array): number {
  let i = 2;
  while (i + 4 <= b.length && b[i] === 0xff) {
    const m = b[i + 1] ?? 0;
    if (m === 0xda || m === 0xd9) break;
    const length = u16be(b, i + 2);
    if (length < 2 || i + 2 + length > b.length) break;
    if (m === 0xe1) {
      const o = exifOrientation(b.subarray(i + 4, i + 2 + length));
      if (o > 1) return o;
    }
    i += 2 + length;
  }
  return 1;
}

function stripJpeg(b: Uint8Array): Uint8Array | null {
  if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8) return null;
  const out: Uint8Array[] = [Uint8Array.from([0xff, 0xd8])];
  const orientation = jpegOrientation(b);
  let pendingExif = orientation > 1;
  let sawSof = false;
  let i = 2;

  const emit = (segment: Uint8Array, isJfif: boolean) => {
    if (pendingExif && !isJfif) {
      out.push(minimalExifSegment(orientation)); // no JFIF header: put it before the first kept segment
      pendingExif = false;
    }
    out.push(segment);
    if (pendingExif && isJfif) {
      out.push(minimalExifSegment(orientation)); // directly after JFIF, where decoders expect it
      pendingExif = false;
    }
  };

  while (i < b.length) {
    if (b[i] !== 0xff) {
      const start = i; // entropy-coded data: copy until the next marker
      while (i < b.length && b[i] !== 0xff) i += 1;
      out.push(b.subarray(start, i));
      continue;
    }
    const m = b[i + 1] ?? 0;
    if (m === 0xff) {
      i += 1; // fill byte
      continue;
    }
    if (m === 0x00 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) {
      out.push(b.subarray(i, i + 2)); // stuffed byte, TEM, RSTn
      i += 2;
      continue;
    }
    if (m === 0xd9) {
      out.push(Uint8Array.from([0xff, 0xd9])); // EOI: trailing data after it is dropped
      break;
    }
    const length = u16be(b, i + 2);
    const end = i + 2 + length;
    if (length < 2 || end > b.length) return null;
    const payload = b.subarray(i + 4, end);

    const isSof = m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc;
    if (isSof) sawSof = true;
    const keep =
      isSof ||
      m === 0xc4 || // DHT
      m === 0xcc || // DAC
      m === 0xdb || // DQT
      m === 0xdd || // DRI
      m === 0xda || // SOS
      m === 0xe0 || // JFIF
      m === 0xee || // Adobe (colour transform)
      (m === 0xe2 && ascii(payload, 0, 11) === 'ICC_PROFILE'); // colour profile only
    if (keep) emit(b.subarray(i, end), m === 0xe0);
    i = end;
  }
  if (!sawSof) return null;
  return concat(out);
}

// ── PNG ───────────────────────────────────────────────────────────────────

const PNG_KEEP = new Set([
  'IHDR',
  'PLTE',
  'IDAT',
  'IEND',
  'tRNS',
  'gAMA',
  'cHRM',
  'sRGB',
  'iCCP',
  'sBIT',
  'bKGD',
  'pHYs',
  'acTL',
  'fcTL',
  'fdAT',
]);

function stripPng(b: Uint8Array): Uint8Array | null {
  if (b.length < 8) return null;
  const out: Uint8Array[] = [b.subarray(0, 8)];
  let i = 8;
  let sawEnd = false;
  while (i + 12 <= b.length) {
    const length =
      (b[i] ?? 0) * 2 ** 24 + ((b[i + 1] ?? 0) << 16) + ((b[i + 2] ?? 0) << 8) + (b[i + 3] ?? 0);
    const type = ascii(b, i + 4, 4);
    const end = i + 12 + length;
    if (end > b.length) return null;
    if (PNG_KEEP.has(type)) out.push(b.subarray(i, end));
    i = end;
    if (type === 'IEND') {
      sawEnd = true;
      break; // trailing bytes after IEND are dropped
    }
  }
  return sawEnd ? concat(out) : null;
}

// ── WebP (RIFF) ───────────────────────────────────────────────────────────

const WEBP_KEEP = new Set(['VP8 ', 'VP8L', 'VP8X', 'ALPH', 'ANIM', 'ANMF', 'ICCP']);

function stripWebp(b: Uint8Array): Uint8Array | null {
  if (b.length < 12) return null;
  const chunks: Uint8Array[] = [];
  let i = 12;
  while (i + 8 <= b.length) {
    const type = ascii(b, i, 4);
    const size = u32le(b, i + 4);
    const end = i + 8 + size + (size % 2);
    if (i + 8 + size > b.length) return null;
    if (WEBP_KEEP.has(type)) {
      const chunk = b.slice(i, Math.min(end, b.length));
      if (type === 'VP8X' && chunk.length > 8) chunk[8] = (chunk[8] ?? 0) & ~0x0c; // clear the EXIF and XMP flags
      chunks.push(chunk);
    }
    i = end;
  }
  if (chunks.length === 0) return null;
  const body = concat(chunks);
  const header = Uint8Array.from([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]);
  const total = 4 + body.length;
  header[4] = total & 0xff;
  header[5] = (total >> 8) & 0xff;
  header[6] = (total >> 16) & 0xff;
  header[7] = (total >>> 24) & 0xff;
  return concat([header, body]);
}

/** Returns the image without personal metadata, or `null` when the file is structurally invalid. */
export function stripImageMetadata(bytes: Uint8Array, mime: ImageMime): Uint8Array | null {
  switch (mime) {
    case 'image/jpeg':
      return stripJpeg(bytes);
    case 'image/png':
      return stripPng(bytes);
    case 'image/webp':
      return stripWebp(bytes);
  }
}
