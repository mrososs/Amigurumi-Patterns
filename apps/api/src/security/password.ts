import { base64Url, constantTimeEqual, fromBase64Url, hmacHex } from './crypto.ts';

/**
 * Password hashing with WebCrypto PBKDF2-SHA256 and a server-side pepper.
 *
 * Why not scrypt/Argon2id: the Workers runtime caps PBKDF2 at 100 000 iterations, but a JavaScript scrypt/Argon2 would
 * exceed the 10 ms CPU limit of the Workers Free plan by an order of magnitude. 100 000 is therefore the ceiling and is
 * BELOW the OWASP recommendation (600 000). Two compensating controls:
 *   1. a PEPPER: the password is first keyed with HMAC-SHA256(PASSWORD_PEPPER, password) and only that value enters PBKDF2.
 *      A stolen database alone cannot be attacked offline; the attacker also needs a Worker secret that is not in D1.
 *   2. strict per-IP and per-account rate limits and lockout.
 *
 * Formats (the iteration count is stored per hash so it can be raised later):
 *   pbkdf2-sha256-p1$<iterations>$<salt>$<hash>   peppered (current)
 *   pbkdf2-sha256$<iterations>$<salt>$<hash>      legacy / bootstrap (no pepper). Still verified so an administrator created
 *                                                 with the bootstrap command (which never sees the secret pepper) can sign in;
 *                                                 `needsUpgrade` then tells the caller to re-hash with the pepper.
 */
const encoder = new TextEncoder();
const KEY_BITS = 256;
const MAX_ITERATIONS = 100_000;

async function derive(
  secret: string,
  salt: Uint8Array<ArrayBuffer>,
  iterations: number,
): Promise<string> {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), 'PBKDF2', false, [
    'deriveBits',
  ]);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
    key,
    KEY_BITS,
  );
  return base64Url(bits);
}

async function prepare(password: string, pepper: string | undefined): Promise<string> {
  const normalised = password.normalize('NFKC');
  return pepper ? hmacHex(pepper, normalised) : normalised;
}

export interface PasswordHasher {
  hash(password: string): Promise<string>;
  verify(input: { hash: string; password: string }): Promise<boolean>;
  /** True when a stored hash should be replaced (legacy format or fewer iterations than configured). */
  needsUpgrade(hash: string): boolean;
}

export function createPasswordHasher(iterations: number, pepper?: string): PasswordHasher {
  const scheme = pepper ? 'pbkdf2-sha256-p1' : 'pbkdf2-sha256';
  return {
    async hash(password) {
      const salt = crypto.getRandomValues(new Uint8Array(16));
      const hash = await derive(await prepare(password, pepper), salt, iterations);
      return `${scheme}$${iterations}$${base64Url(salt)}$${hash}`;
    },

    async verify({ hash, password }) {
      const [stored, iter, salt, expected] = hash.split('$');
      const count = Number(iter);
      if (!salt || !expected || !Number.isInteger(count) || count < 1 || count > MAX_ITERATIONS)
        return false;
      if (stored === 'pbkdf2-sha256-p1') {
        if (!pepper) return false; // peppered hash but no pepper configured: never accept
        return constantTimeEqual(
          await derive(await prepare(password, pepper), fromBase64Url(salt), count),
          expected,
        );
      }
      if (stored === 'pbkdf2-sha256') {
        return constantTimeEqual(
          await derive(await prepare(password, undefined), fromBase64Url(salt), count),
          expected,
        );
      }
      return false;
    },

    needsUpgrade(hash) {
      const [stored, iter] = hash.split('$');
      return stored !== scheme || Number(iter) < iterations;
    },
  };
}
