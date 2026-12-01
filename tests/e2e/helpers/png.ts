// Generates a valid, synthetic PNG in memory (no photographs, no files from assets-private).
import { deflateSync } from 'node:zlib';

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const byte of bytes) c = (CRC_TABLE[(c ^ byte) & 0xff] ?? 0) ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Uint8Array): Buffer {
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const out = Buffer.alloc(8 + data.length + 4);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), 8 + data.length);
  return out;
}

export interface SyntheticPng {
  bytes: Buffer;
  width: number;
  height: number;
}

/**
 * An RGB gradient with a soft diagonal band, so the image is not a flat colour and compresses well.
 * `hue` (0-1) shifts the colours so two uploads in one run are distinguishable.
 */
export function syntheticPng(width = 960, height = 1200, hue = 0.9): SyntheticPng {
  const stride = width * 3 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y += 1) {
    const row = y * stride;
    raw[row] = 0; // filter: none
    for (let x = 0; x < width; x += 1) {
      const t = (x / width + y / height) / 2;
      const band = Math.sin((x + y) / 60) * 0.5 + 0.5;
      const o = row + 1 + x * 3;
      raw[o] = Math.round(
        255 * (0.55 + 0.4 * Math.sin(Math.PI * 2 * (hue + t)) * 0.5 + 0.2 * band),
      );
      raw[o + 1] = Math.round(255 * (0.35 + 0.5 * t));
      raw[o + 2] = Math.round(255 * (0.5 + 0.4 * (1 - t) * band));
    }
  }
  return { bytes: encode(width, height, raw), width, height };
}

function encode(width: number, height: number, raw: Buffer): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; // bit depth
  header[9] = 2; // colour type: RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** A small solid-colour PNG (used by scripts that only need valid bytes). */
export function makePng(
  width: number,
  height: number,
  rgb: readonly [number, number, number],
): Buffer {
  const stride = width * 3 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const o = y * stride + 1 + x * 3;
      raw[o] = rgb[0];
      raw[o + 1] = rgb[1];
      raw[o + 2] = rgb[2];
    }
  }
  return encode(width, height, raw);
}
