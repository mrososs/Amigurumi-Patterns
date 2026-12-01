/** Shared binary fixtures. All synthetic. */
export const enc = new TextEncoder();
export const SECRET = 'SECRET-GPS-48.8584N-2.2945E';

/** A valid 1×1 PNG. */
export const PNG = Uint8Array.from(
  atob(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  ),
  (c) => c.charCodeAt(0),
);

export const concat = (...parts: Uint8Array[]): Uint8Array => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
};

export const contains = (haystack: Uint8Array, needle: string): boolean => {
  const n = enc.encode(needle);
  outer: for (let i = 0; i + n.length <= haystack.length; i += 1) {
    for (let j = 0; j < n.length; j += 1) if (haystack[i + j] !== n[j]) continue outer;
    return true;
  }
  return false;
};

const segment = (marker: number, payload: Uint8Array) =>
  concat(
    Uint8Array.from([0xff, marker, (payload.length + 2) >> 8, (payload.length + 2) & 0xff]),
    payload,
  );

/** A JPEG whose EXIF holds a private "GPS" string, XMP and a comment, with the given orientation. */
export function jpegWithGps(orientation = 1): Uint8Array {
  const tiff = concat(
    Uint8Array.from([0x4d, 0x4d, 0x00, 0x2a, 0, 0, 0, 8, 0x00, 0x02]),
    Uint8Array.from([0x01, 0x12, 0x00, 0x03, 0, 0, 0, 1, 0x00, orientation, 0, 0]),
    Uint8Array.from([0x88, 0x25, 0x00, 0x04, 0, 0, 0, 1, 0, 0, 0, 38, 0, 0, 0, 0]),
    enc.encode(`${SECRET}\0`),
  );
  return concat(
    Uint8Array.from([0xff, 0xd8]),
    segment(0xe0, enc.encode('JFIF\0\x01\x01\x00\x00\x01\x00\x01\x00\x00')),
    segment(0xe1, concat(enc.encode('Exif\0\0'), tiff)),
    segment(0xe1, enc.encode(`http://ns.adobe.com/xap/1.0/\0<x:xmpmeta>${SECRET}</x:xmpmeta>`)),
    segment(0xfe, enc.encode(`comment ${SECRET}`)),
    segment(0xdb, new Uint8Array(65).fill(1)),
    segment(0xc0, Uint8Array.from([8, 0, 3, 0, 4, 1, 1, 0x11, 0])),
    segment(0xda, Uint8Array.from([1, 1, 0, 0, 63, 0])),
    Uint8Array.from([0x12, 0x34, 0xff, 0x00, 0x56, 0xff, 0xd0, 0x78, 0xff, 0xd9]),
  );
}
