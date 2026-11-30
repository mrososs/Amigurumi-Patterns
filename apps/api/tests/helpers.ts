import { env } from 'cloudflare:workers';
import { createApp } from '../src/app.ts';
import { createDb } from '../src/db/client.ts';
import { IDS, SYNTHETIC_ADMIN_PASSWORD, seedSynthetic } from '../src/seed/synthetic.ts';

export { IDS, SYNTHETIC_ADMIN_PASSWORD };

const app = createApp();
export const db = () => createDb(env.DB);
export const ORIGIN = 'http://localhost:4200';

export interface Reply<T = unknown> {
  status: number;
  headers: Headers;
  body: T;
  raw: Response;
}

export interface CallOptions {
  method?: string;
  token?: string;
  cookie?: string;
  json?: unknown;
  body?: BodyInit;
  headers?: Record<string, string>;
  admin?: boolean;
  /** Client IP (cf-connecting-ip). Each call gets a fresh one by default so rate limits do not leak between tests. */
  ip?: string;
}

let ipCounter = 0;

export async function call<T = unknown>(
  path: string,
  options: CallOptions = {},
): Promise<Reply<T>> {
  const headers: Record<string, string> = {
    'cf-connecting-ip':
      options.ip ?? `10.${(ipCounter >> 16) & 255}.${(ipCounter >> 8) & 255}.${ipCounter++ & 255}`,
    ...options.headers,
  };
  if (options.token) headers.authorization = `Bearer ${options.token}`;
  if (options.cookie) headers.cookie = options.cookie;
  if (options.admin) {
    headers['x-amigurumi-client'] = 'admin';
    headers.origin = ORIGIN;
  }
  let body = options.body;
  if (options.json !== undefined) {
    headers['content-type'] = 'application/json';
    body = JSON.stringify(options.json);
  }
  const raw = await app.request(
    `http://localhost:8787/api/v1${path}`,
    { method: options.method ?? 'GET', headers, ...(body !== undefined ? { body } : {}) },
    env,
  );
  const text = await raw.text();
  let parsed: unknown = text;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    // non-JSON body (media bytes, etc.)
  }
  return { status: raw.status, headers: raw.headers, body: parsed as T, raw };
}

/** Raw request against any path (health, media, verification links). */
export async function rawCall(path: string, init: RequestInit = {}): Promise<Response> {
  return app.request(`http://localhost:8787${path}`, init, env);
}

export async function seed(): Promise<void> {
  await seedSynthetic(db(), {
    passwordIterations: Number(env.PASSWORD_PBKDF2_ITERATIONS ?? 10_000),
  });
}

let counter = 0;
export const uniqueEmail = () => `reader${Date.now()}${counter++}@example.test`;
export const GOOD_PASSWORD = 'correct-horse-battery-1';

export interface Session {
  token: string;
  refreshToken: string;
  userId: string;
  email: string;
}

export async function registerReader(
  email = uniqueEmail(),
  locale: 'ar' | 'en' = 'en',
): Promise<Session> {
  const res = await call<{
    user: { id: string };
    tokens: { accessToken: string; refreshToken: string };
  }>('/auth/register', {
    method: 'POST',
    json: {
      email,
      password: GOOD_PASSWORD,
      displayName: 'Synthetic Reader',
      locale,
      acceptedTerms: true,
    },
  });
  if (res.status !== 201)
    throw new Error(`register failed: ${res.status} ${JSON.stringify(res.body)}`);
  return {
    token: res.body.tokens.accessToken,
    refreshToken: res.body.tokens.refreshToken,
    userId: res.body.user.id,
    email,
  };
}

export async function loginAdmin(
  email: 'owner@example.test' | 'editor@example.test' | 'analyst@example.test',
): Promise<string> {
  const res = await call('/admin/auth/login', {
    method: 'POST',
    admin: true,
    json: { email, password: SYNTHETIC_ADMIN_PASSWORD },
  });
  if (res.status !== 200)
    throw new Error(`admin login failed: ${res.status} ${JSON.stringify(res.body)}`);
  const cookie = res.headers.get('set-cookie')?.split(';')[0];
  if (!cookie) throw new Error('no admin cookie');
  return cookie;
}
