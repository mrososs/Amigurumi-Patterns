/**
 * UUID version 7 (RFC 9562): 48-bit Unix millisecond timestamp, then random bits, with the version and variant set.
 * Annotation ids are generated on the client so a highlight or note can be created offline and replayed with an
 * idempotent `PUT` (docs/integration/API-CONTRACT.md). The time prefix keeps ids sortable by creation time.
 */
export function uuidv7(
  now: number = Date.now(),
  randomBytes: (length: number) => Uint8Array = defaultRandomBytes,
): string {
  const bytes = randomBytes(16);
  const time = BigInt(Math.max(0, Math.floor(now)));

  for (let i = 0; i < 6; i += 1) {
    bytes[i] = Number((time >> BigInt(8 * (5 - i))) & 0xffn);
  }
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x70; // version 7
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80; // variant 10xx

  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function defaultRandomBytes(length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  globalThis.crypto.getRandomValues(bytes);
  return bytes;
}
