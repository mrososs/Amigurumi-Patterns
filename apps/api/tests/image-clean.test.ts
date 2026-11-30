import { describe, expect, it } from 'vitest';
import {
  exifOrientation,
  minimalExifSegment,
  stripImageMetadata,
} from '../src/services/image-clean.ts';
import { imageSize, sniffMime } from '../src/services/media.ts';

const enc = new TextEncoder();
const SECRET = 'SECRET-GPS-48.8584N-2.2945E';

const concat = (...parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
};
const contains = (haystack: Uint8Array, needle: string) => {
  const n = enc.encode(needle);
  outer: for (let i = 0; i + n.length <= haystack.length; i += 1) {
    for (let j = 0; j < n.length; j += 1) if (haystack[i + j] !== n[j]) continue outer;
    return true;
  }
  return false;
};

/** Big-endian TIFF with Orientation, a GPS IFD pointer and a private string standing in for coordinates. */
function exifWithGps(orientation: number): Uint8Array {
  const text = enc.encode(`${SECRET}\0`);
  const tiff = concat(
    Uint8Array.from([0x4d, 0x4d, 0x00, 0x2a, 0, 0, 0, 8]), // MM, 42, IFD0 at 8
    Uint8Array.from([0x00, 0x02]), // two entries
    Uint8Array.from([0x01, 0x12, 0x00, 0x03, 0, 0, 0, 1, 0x00, orientation, 0, 0]), // Orientation (SHORT)
    Uint8Array.from([0x88, 0x25, 0x00, 0x04, 0, 0, 0, 1, 0, 0, 0, 38]), // GPS IFD pointer
    Uint8Array.from([0, 0, 0, 0]),
    text,
  );
  return concat(enc.encode('Exif\0\0'), tiff);
}

const segment = (marker: number, payload: Uint8Array) =>
  concat(
    Uint8Array.from([0xff, marker, (payload.length + 2) >> 8, (payload.length + 2) & 0xff]),
    payload,
  );

function jpeg(
  opts: { orientation?: number; gps?: boolean; comment?: boolean; trailing?: boolean } = {},
): Uint8Array {
  const parts: Uint8Array[] = [Uint8Array.from([0xff, 0xd8])];
  parts.push(segment(0xe0, enc.encode('JFIF\0\x01\x01\x00\x00\x01\x00\x01\x00\x00')));
  if (opts.gps || opts.orientation) parts.push(segment(0xe1, exifWithGps(opts.orientation ?? 1)));
  parts.push(
    segment(0xe1, enc.encode(`http://ns.adobe.com/xap/1.0/\0<x:xmpmeta>${SECRET}</x:xmpmeta>`)),
  );
  parts.push(segment(0xed, enc.encode(`Photoshop 3.0\0${SECRET}`)));
  if (opts.comment) parts.push(segment(0xfe, enc.encode(`comment ${SECRET}`)));
  parts.push(segment(0xdb, new Uint8Array(65).fill(1)));
  parts.push(segment(0xc0, Uint8Array.from([8, 0, 3, 0, 4, 1, 1, 0x11, 0])));
  parts.push(segment(0xda, Uint8Array.from([1, 1, 0, 0, 63, 0])));
  parts.push(
    Uint8Array.from([0x12, 0x34, 0xff, 0x00, 0x56, 0xff, 0xd0, 0x78]),
    Uint8Array.from([0xff, 0xd9]),
  );
  if (opts.trailing) parts.push(enc.encode(`TRAILING ${SECRET}`));
  return concat(...parts);
}

describe('JPEG metadata removal', () => {
  it('removes EXIF/GPS, XMP, IPTC, comments and trailing data but keeps a valid image', () => {
    const source = jpeg({ gps: true, comment: true, trailing: true });
    expect(contains(source, SECRET)).toBe(true);
    const clean = stripImageMetadata(source, 'image/jpeg');
    expect(clean).not.toBeNull();
    expect(contains(clean ?? new Uint8Array(), SECRET)).toBe(false);
    expect(contains(clean ?? new Uint8Array(), 'Exif')).toBe(false); // normal orientation: no EXIF at all
    expect(contains(clean ?? new Uint8Array(), 'xmpmeta')).toBe(false);
    expect(sniffMime(clean ?? new Uint8Array())).toBe('image/jpeg');
    expect(imageSize(clean ?? new Uint8Array(), 'image/jpeg')).toEqual({ width: 4, height: 3 });
  });

  it('leaves the pixel data byte-for-byte identical', () => {
    const clean = stripImageMetadata(jpeg({ gps: true }), 'image/jpeg') ?? new Uint8Array();
    const tail = Uint8Array.from([0x12, 0x34, 0xff, 0x00, 0x56, 0xff, 0xd0, 0x78, 0xff, 0xd9]);
    expect(Array.from(clean.slice(-tail.length))).toEqual(Array.from(tail));
  });

  it('keeps ONLY the orientation when the photo is rotated (so it still displays upright)', () => {
    const clean = stripImageMetadata(jpeg({ orientation: 6 }), 'image/jpeg') ?? new Uint8Array();
    expect(contains(clean, SECRET)).toBe(false);
    const i = clean.findIndex((_, k) => clean[k] === 0xff && clean[k + 1] === 0xe1);
    expect(i).toBeGreaterThan(0);
    const len = ((clean[i + 2] ?? 0) << 8) | (clean[i + 3] ?? 0);
    expect(exifOrientation(clean.subarray(i + 4, i + 2 + len))).toBe(6);
    expect(len).toBeLessThan(40); // nothing but the orientation entry
  });

  it('builds a minimal EXIF block the parser can read back for every orientation', () => {
    for (let o = 2; o <= 8; o += 1) {
      const seg = minimalExifSegment(o);
      expect(exifOrientation(seg.subarray(4))).toBe(o);
    }
  });

  it('places the orientation block right after the JFIF header', () => {
    const clean = stripImageMetadata(jpeg({ orientation: 3 }), 'image/jpeg') ?? new Uint8Array();
    expect(Array.from(clean.slice(0, 4))).toEqual([0xff, 0xd8, 0xff, 0xe0]);
    const jfifLen = ((clean[4] ?? 0) << 8) | (clean[5] ?? 0);
    const next = 4 + jfifLen;
    expect([clean[next], clean[next + 1]]).toEqual([0xff, 0xe1]);
  });

  it('rejects files that are not structurally valid JPEGs', () => {
    expect(
      stripImageMetadata(Uint8Array.from([0xff, 0xd8, 0xff, 0xe1, 0xff, 0xff]), 'image/jpeg'),
    ).toBeNull();
    expect(stripImageMetadata(enc.encode('not an image at all'), 'image/jpeg')).toBeNull();
  });
});

/** A valid 1×1 PNG plus ancillary chunks we want gone. */
const PNG_BASE = Uint8Array.from(
  atob(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  ),
  (c) => c.charCodeAt(0),
);
function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  out.set(enc.encode(type), 4);
  out.set(data, 8);
  return out; // CRC left zero: the stripper never re-validates the chunks it removes
}

describe('PNG metadata removal', () => {
  it('drops tEXt, iTXt, zTXt, eXIf, tIME and trailing bytes, keeps image chunks', () => {
    const iend = PNG_BASE.length - 12;
    const dirty = concat(
      PNG_BASE.slice(0, iend),
      pngChunk('tEXt', enc.encode(`Comment\0${SECRET}`)),
      pngChunk('iTXt', enc.encode(`XML:com.adobe.xmp\0\0\0\0\0${SECRET}`)),
      pngChunk('eXIf', exifWithGps(1)),
      pngChunk('tIME', new Uint8Array(7)),
      PNG_BASE.slice(iend),
      enc.encode(`TRAILING ${SECRET}`),
    );
    const clean = stripImageMetadata(dirty, 'image/png') ?? new Uint8Array();
    expect(contains(dirty, SECRET)).toBe(true);
    expect(contains(clean, SECRET)).toBe(false);
    expect(Array.from(clean)).toEqual(Array.from(PNG_BASE)); // identical to the original image
    expect(imageSize(clean, 'image/png')).toEqual({ width: 1, height: 1 });
  });

  it('rejects truncated PNGs', () => {
    expect(stripImageMetadata(PNG_BASE.slice(0, 30), 'image/png')).toBeNull();
  });
});

function riffChunk(type: string, data: Uint8Array): Uint8Array {
  const pad = data.length % 2;
  const out = new Uint8Array(8 + data.length + pad);
  out.set(enc.encode(type), 0);
  new DataView(out.buffer).setUint32(4, data.length, true);
  out.set(data, 8);
  return out;
}
function webp(chunks: Uint8Array[]): Uint8Array {
  const body = concat(...chunks);
  const header = new Uint8Array(12);
  header.set(enc.encode('RIFF'), 0);
  new DataView(header.buffer).setUint32(4, body.length + 4, true);
  header.set(enc.encode('WEBP'), 8);
  return concat(header, body);
}

describe('WebP metadata removal', () => {
  it('drops EXIF and XMP chunks and clears their VP8X flags', () => {
    const vp8x = new Uint8Array(10);
    vp8x[0] = 0x08 | 0x04 | 0x10; // EXIF + XMP + alpha
    new DataView(vp8x.buffer).setUint16(4, 3, true); // width-1 low bytes (4 wide)
    vp8x[7] = 2; // height-1 = 2 (3 tall)
    const vp8 = new Uint8Array(20);
    const dirty = webp([
      riffChunk('VP8X', vp8x),
      riffChunk('VP8 ', vp8),
      riffChunk('EXIF', exifWithGps(1)),
      riffChunk('XMP ', enc.encode(SECRET)),
    ]);
    const clean = stripImageMetadata(dirty, 'image/webp') ?? new Uint8Array();
    expect(contains(dirty, SECRET)).toBe(true);
    expect(contains(clean, SECRET)).toBe(false);
    expect(contains(clean, 'EXIF')).toBe(false);
    expect(sniffMime(clean)).toBe('image/webp');
    expect((clean[20] ?? 0) & 0x0c).toBe(0); // flags byte of VP8X: EXIF and XMP bits cleared
    expect((clean[20] ?? 0) & 0x10).toBe(0x10); // alpha flag preserved
    const riffSize = new DataView(clean.buffer, clean.byteOffset).getUint32(4, true);
    expect(riffSize).toBe(clean.length - 8);
  });
});
