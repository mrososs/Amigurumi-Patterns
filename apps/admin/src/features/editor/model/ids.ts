/** Node types that carry a stable `attrs.id` (see docs/integration/ARTICLE-SCHEMA.md). */
export const ID_NODE_TYPES = [
  'heading',
  'paragraph',
  'bulletList',
  'orderedList',
  'listItem',
  'table',
  'tableRow',
  'tableCell',
  'tableHeader',
  'image',
  'callout',
] as const;

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-';
const ID_LENGTH = 12;

function randomBytes(length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  const webCrypto = globalThis.crypto as Crypto | undefined;
  if (webCrypto) {
    webCrypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  }
  return bytes;
}

/**
 * A fresh block id: `b_` plus 12 URL-safe characters (matches `BlockIdSchema`).
 * 64 symbols and a 6-bit mask, so the distribution is uniform.
 */
export function newBlockId(random: (length: number) => Uint8Array = randomBytes): string {
  const bytes = random(ID_LENGTH);
  let id = 'b_';
  for (let i = 0; i < ID_LENGTH; i += 1) id += ALPHABET.charAt((bytes[i] ?? 0) & 63);
  return id;
}
