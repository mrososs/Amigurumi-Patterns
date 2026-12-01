import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const mobileSrc = join(import.meta.dirname, '..');
const clientSrc = join(
  import.meta.dirname,
  '..',
  '..',
  '..',
  '..',
  'packages',
  'api-client',
  'src',
);

/** Every non-test source file (test helpers and fakes included: they must not set a bad example either). */
function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === 'mock' ? [] : sources(path);
    return /\.(vue|ts)$/u.test(name) && !/\.test\.ts$/u.test(name) ? [path] : [];
  });
}

/** Code without comments (comments may explain the rule by naming the forbidden APIs). */
function code(file: string): string {
  return readFileSync(file, 'utf8')
    .replace(/\/\*[\s\S]*?\*\//gu, '')
    .replace(/(^|[^:'"`])\/\/.*$/gmu, '$1');
}

const mobileFiles = sources(mobileSrc);
const clientFiles = sources(clientSrc);
const label = (file: string): string => relative(join(mobileSrc, '..', '..', '..'), file);

/** The only file allowed to touch the browser's plain-text storage: non-sensitive settings (language, reading size...). */
const BROWSER_STORAGE_OWNER = join(mobileSrc, 'native', 'storage.ts');

describe('tokens and secrets never go to plain-text storage (AGENTS.md)', () => {
  it('Capacitor Preferences (plain text) is not used anywhere in the app or the API client', () => {
    const offenders = [...mobileFiles, ...clientFiles]
      .filter((file) => /@capacitor\/preferences|\bPreferences\.(get|set)\(/u.test(code(file)))
      .map(label);
    expect(offenders).toEqual([]);
  });

  it('localStorage, sessionStorage and IndexedDB are used only by native/storage.ts', () => {
    const offenders = [...mobileFiles, ...clientFiles]
      .filter((file) => file !== BROWSER_STORAGE_OWNER)
      .filter((file) => /\b(localStorage|sessionStorage|indexedDB)\b/u.test(code(file)))
      .map(label);
    expect(offenders).toEqual([]);
  });

  it('nothing that talks to browser storage mentions a token, a secret, a password or the secure session', () => {
    const secret =
      /\b(accessToken|refreshToken|authToken|bearer|secureSession|createPersistentTokenStore|credentials?|password|secret)\b|tokens\.(get|set)\(/iu;
    const users = mobileFiles.filter((file) =>
      /\b(localStorage|sessionStorage|createWebStorage|KeyValueStorage)\b/u.test(code(file)),
    );
    // the guard is meaningful: it does find the settings code that uses browser storage
    expect(users.map(label)).toEqual(
      expect.arrayContaining([
        label(BROWSER_STORAGE_OWNER),
        label(join(mobileSrc, 'stores', 'preferences.ts')),
      ]),
    );
    const offenders = users.filter((file) => secret.test(code(file))).map(label);
    expect(offenders).toEqual([]);
  });

  it('the token store is backed by the secure session, never by the web storage helpers', () => {
    const api = code(join(mobileSrc, 'app', 'api.ts'));
    expect(api).toContain('createPersistentTokenStore(secure');
    expect(api).not.toMatch(/createWebStorage|KeyValueStorage|localStorage/u);
    const persistent = code(join(clientSrc, 'persistentTokens.ts'));
    expect(persistent).not.toMatch(/localStorage|sessionStorage|indexedDB|document\.cookie/u);
  });

  it('the web fallback keeps tokens in memory only', () => {
    const secure = code(join(mobileSrc, 'native', 'secureSession.ts'));
    expect(secure).toContain('createMemorySecureSession');
    expect(secure).not.toMatch(/localStorage|sessionStorage|indexedDB/u);
  });
});

describe('no token reaches a log, a URL or an error message', () => {
  it('no console call or thrown message names a token, a secret or a password', () => {
    const loud =
      /console\.\w+\([^;]*\b(token|tokens|accessToken|refreshToken|secret|password|authorization|bearer)\b/iu;
    const offenders = [...mobileFiles, ...clientFiles]
      .filter((file) => loud.test(code(file)))
      .map(label);
    expect(offenders).toEqual([]);
  });

  it('tokens are never put into a URL or a query string', () => {
    const lines = [...mobileFiles, ...clientFiles].flatMap((file) =>
      code(file)
        .split('\n')
        .map((text) => ({ file: label(file), text })),
    );
    // no `?token=` / `&refresh_token=` in any code
    const inQuery = lines.filter(({ text }) => /[?&][a-z_]*token=/iu.test(text));
    expect(inQuery).toEqual([]);
    // the only place a session token is interpolated into a string is the Authorization header
    const interpolated = lines.filter(({ text }) =>
      /\$\{[^}]*(accessToken|refreshToken)[^}]*\}/u.test(text),
    );
    for (const { file, text } of interpolated) {
      expect(text, file).toMatch(/Bearer \$\{request\.accessToken\}/u);
    }
  });

  it('the secure session bridge never logs', () => {
    for (const file of ['secureSession.ts', 'secureSessionPlugin.ts']) {
      expect(code(join(mobileSrc, 'native', file)), file).not.toMatch(/console\./u);
    }
    expect(code(join(clientSrc, 'persistentTokens.ts'))).not.toMatch(/console\./u);
  });

  it('the pinia session store holds the profile only', () => {
    const store = code(join(mobileSrc, 'stores', 'session.ts'));
    expect(store).not.toMatch(/token/iu);
    const restore = code(join(mobileSrc, 'stores', 'sessionRestore.ts'));
    expect(restore).not.toMatch(/token/iu);
  });
});
