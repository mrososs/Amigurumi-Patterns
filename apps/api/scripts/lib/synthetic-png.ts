import { crc32, deflateSync } from 'node:zlib';

/**
 * Generates a valid, metadata-free PNG from code: soft vertical gradient with a round "yarn ball" motif. Entirely synthetic,
 * so there is no copyright or licence question and no third-party artwork. Used for local/staging test data only.
 */
export function syntheticPng(
  width: number,
  height: number,
  rgb: [number, number, number],
): Uint8Array {
  const stride = width * 3 + 1;
  const raw = new Uint8Array(stride * height);
  const cx = width / 2;
  const cy = height * 0.55;
  const radius = Math.min(width, height) * 0.28;
  for (let y = 0; y < height; y += 1) {
    const row = y * stride; // filter byte stays 0 (none)
    const shade = 0.55 + 0.45 * (1 - y / height);
    for (let x = 0; x < width; x += 1) {
      const inBall = (x - cx) ** 2 + (y - cy) ** 2 < radius ** 2;
      const stripe = inBall && Math.floor((x + y) / 24) % 2 === 0 ? 0.78 : 1;
      const k = inBall ? stripe : shade;
      for (let c = 0; c < 3; c += 1) {
        const channel = rgb[c] ?? 0;
        raw[row + 1 + x * 3 + c] = Math.round((inBall ? 255 - channel / 2 : channel) * k);
      }
    }
  }

  const u32 = (value: number): Uint8Array => {
    const out = new Uint8Array(4);
    new DataView(out.buffer).setUint32(0, value);
    return out;
  };
  const join = (...parts: Uint8Array[]): Uint8Array => {
    const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let offset = 0;
    for (const part of parts) {
      out.set(part, offset);
      offset += part.length;
    }
    return out;
  };
  const chunk = (type: string, data: Uint8Array): Uint8Array => {
    const body = join(new TextEncoder().encode(type), data);
    return join(u32(data.length), body, u32(crc32(body)));
  };

  const header = join(u32(width), u32(height), Uint8Array.of(8, 2, 0, 0, 0)); // 8-bit RGB
  return join(
    Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a),
    chunk('IHDR', header),
    chunk('IDAT', new Uint8Array(deflateSync(raw, { level: 9 }))),
    chunk('IEND', new Uint8Array(0)),
  );
}
