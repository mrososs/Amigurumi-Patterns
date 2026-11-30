import { base64Url, constantTimeEqual, fromBase64Url } from './crypto.ts';

/**
 * Password hashing with WebCrypto PBKDF2-SHA256.
 *
 * Why not scrypt/Argon2id: the Workers runtime caps PBKDF2 at 100 000 iterations, but a JavaScript scrypt/Argon2 would
 * exceed the 10 ms CPU limit of the Workers Free plan by an order of magnitude. 100 000 is therefore the ceiling and
 * is BELOW the OWASP 2023 recommendation (600 000). Compensating controls: strict per-IP and per-account rate limits,
 * per-user salts, constant-time comparison. See docs/backend/SECURITY-REVIEW.md ("Known limitations") and
 * docs/backend/AUTHENTICATION.md for the upgrade path (Argon2id on a paid plan).
 *
 * Format: `pbkdf2-sha256$<iterations>$<salt>$<hash>`. The iteration count is stored per hash so it can be raised later.
 */
const encoder = new TextEncoder();
const KEY_BITS = 256;

async function derive(
  password: string,
  salt: Uint8Array<ArrayBuffer>,
  iterations: number,
): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(password.normalize('NFKC')),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
    key,
    KEY_BITS,
  );
  return base64Url(bits);
}

export function createPasswordHasher(iterations: number) {
  return {
    async hash(password: string): Promise<string> {
      const salt = crypto.getRandomValues(new Uint8Array(16));
      return `pbkdf2-sha256$${iterations}$${base64Url(salt)}$${await derive(password, salt, iterations)}`;
    },
    async verify({ hash, password }: { hash: string; password: string }): Promise<boolean> {
      const [scheme, iter, salt, expected] = hash.split('$');
      const count = Number(iter);
      if (
        scheme !== 'pbkdf2-sha256' ||
        !salt ||
        !expected ||
        !Number.isInteger(count) ||
        count > 100_000
      ) {
        return false;
      }
      return constantTimeEqual(await derive(password, fromBase64Url(salt), count), expected);
    },
  };
}
