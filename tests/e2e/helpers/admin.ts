// Typed admin API helper for cleanup and server-side assertions. It signs in with the admin cookie (kept in a small jar),
// sends `X-Amigurumi-Client: admin` and the dashboard Origin like the browser does, and validates responses with the
// contract schemas. Also: unauthenticated (public) reads and the local rate-limit reset.
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  AdminPatternSchema,
  AdminSessionResponseSchema,
  ApiErrorSchema,
  CategorySchema,
  MediaAssetSchema,
  type AdminPattern,
  type Category,
  type MediaAsset,
} from '@amigurumi/contracts';
import { API_ORIGIN, ApiFailure, currentTarget } from './api';

export const ADMIN_ORIGIN = 'http://localhost:4200';
export const ADMIN_COOKIE = '__Host-amg_admin';

export const SEEDED_ADMINS = {
  owner: { email: 'owner@example.test', password: 'Synthetic-Admin-Pass-1' },
  editor: { email: 'editor@example.test', password: 'Synthetic-Admin-Pass-1' },
  analyst: { email: 'analyst@example.test', password: 'Synthetic-Admin-Pass-1' },
} as const;

/**
 * The administrator the tests sign in as. Locally that is the seeded synthetic owner. On staging it is the TEMPORARY
 * test owner that the backend session provisioned for tests, read from the git-ignored `.env.e2e.local`
 * (E2E_ADMIN_EMAIL / E2E_ADMIN_PASSWORD) or the environment. The values are never printed or logged.
 */
function readEnvFile(): Record<string, string> {
  try {
    const text = readFileSync(resolve(import.meta.dirname, '../../../.env.e2e.local'), 'utf8');
    return Object.fromEntries(
      text
        .split(/\r?\n/)
        .map((line) => /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line))
        .filter((m): m is RegExpExecArray => m !== null)
        .map((m) => [m[1] ?? '', (m[2] ?? '').replace(/^"|"$/g, '')]),
    );
  } catch {
    return {};
  }
}

export function ownerCredentials(): { email: string; password: string } {
  if (currentTarget() !== 'staging') return SEEDED_ADMINS.owner;
  const file = readEnvFile();
  const email = process.env.E2E_ADMIN_EMAIL ?? file.E2E_ADMIN_EMAIL;
  const password = process.env.E2E_ADMIN_PASSWORD ?? file.E2E_ADMIN_PASSWORD;
  if (!email || !password) {
    throw new Error(
      'Staging admin tests need E2E_ADMIN_EMAIL and E2E_ADMIN_PASSWORD (git-ignored .env.e2e.local or the environment)',
    );
  }
  return { email, password };
}

export interface Raw {
  status: number;
  json: unknown;
}

function fail(res: Raw, expected: number): never {
  const err = ApiErrorSchema.safeParse(res.json);
  throw new ApiFailure(
    res.status,
    err.success ? err.data.error.code : 'unknown',
    `Expected ${String(expected)}, got ${String(res.status)}: ${JSON.stringify(res.json)}`,
  );
}

/** Local only: login is limited to 5 per 15 minutes per IP and registration to 5 per hour. Never touches staging. */
export function clearLocalRateLimits(): void {
  if (currentTarget() !== 'local') return;
  execSync('pnpm exec wrangler d1 execute DB --local --command "DELETE FROM rate_limits"', {
    cwd: resolve(import.meta.dirname, '../../../apps/api'),
    stdio: 'ignore',
  });
}

/** Unauthenticated request, exactly what a guest (or the mobile app without a session) sends. */
export async function publicRequest(path: string): Promise<Raw> {
  const response = await fetch(`${API_ORIGIN[currentTarget()]}/api/v1${path}`, {
    headers: { Accept: 'application/json', 'X-Amigurumi-Client': 'mobile' },
  });
  const text = await response.text();
  return { status: response.status, json: text ? (JSON.parse(text) as unknown) : null };
}

/** Every id that readers can currently see: the catalogue list, the home feed sections and the category counts. */
export async function publicSnapshot(): Promise<{
  list: string[];
  home: string[];
  categories: string[];
}> {
  const ids = (items: unknown): string[] =>
    Array.isArray(items) ? items.map((item) => String((item as { id: unknown }).id)).sort() : [];
  const list: string[] = [];
  for (const locale of ['ar', 'en']) {
    const res = await publicRequest(`/patterns?locale=${locale}&pageSize=50`);
    list.push(...ids((res.json as { items?: unknown }).items));
  }
  const home: string[] = [];
  for (const locale of ['ar', 'en']) {
    const feed = (await publicRequest(`/home?locale=${locale}`)).json as Record<string, unknown>;
    for (const section of ['featured', 'newest', 'popular']) home.push(...ids(feed[section]));
  }
  const cats = (await publicRequest('/categories')).json as { items?: unknown };
  return {
    list: [...new Set(list)].sort(),
    home: [...new Set(home)].sort(),
    categories: ids(cats.items),
  };
}

export class AdminApi {
  private constructor(private cookie: string) {}

  /** Signs in with the real endpoint and keeps the session cookie. */
  static async login(email: string, password: string): Promise<AdminApi> {
    const response = await fetch(`${API_ORIGIN[currentTarget()]}/api/v1/admin/auth/login`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'X-Amigurumi-Client': 'admin',
        Origin: ADMIN_ORIGIN,
      },
      body: JSON.stringify({ email, password }),
    });
    const text = await response.text();
    const json: unknown = text ? JSON.parse(text) : null;
    if (response.status !== 200) fail({ status: response.status, json }, 200);
    AdminSessionResponseSchema.parse(json);
    const set = response.headers.getSetCookie().find((c) => c.startsWith(`${ADMIN_COOKIE}=`));
    const value = set?.split(';')[0]?.slice(ADMIN_COOKIE.length + 1);
    if (!value) throw new Error('no admin session cookie in the login response');
    return new AdminApi(value);
  }

  static owner(): Promise<AdminApi> {
    const owner = ownerCredentials();
    return AdminApi.login(owner.email, owner.password);
  }

  /** The cookie value (to prove a browser session is the same one, or to revoke it from outside). */
  get sessionCookie(): string {
    return this.cookie;
  }

  async raw(method: string, path: string, body?: unknown): Promise<Raw> {
    const response = await fetch(`${API_ORIGIN[currentTarget()]}/api/v1${path}`, {
      method,
      headers: {
        Accept: 'application/json',
        'X-Amigurumi-Client': 'admin',
        Origin: ADMIN_ORIGIN,
        Cookie: `${ADMIN_COOKIE}=${this.cookie}`,
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const text = await response.text();
    return { status: response.status, json: text ? (JSON.parse(text) as unknown) : null };
  }

  private async ok(
    method: string,
    path: string,
    expected: number,
    body?: unknown,
  ): Promise<unknown> {
    const res = await this.raw(method, path, body);
    if (res.status !== expected) fail(res, expected);
    return res.json;
  }

  async getPattern(id: string): Promise<AdminPattern> {
    return AdminPatternSchema.parse(await this.ok('GET', `/admin/patterns/${id}`, 200));
  }

  /** Status code only (404 once deleted). */
  async patternStatus(id: string): Promise<number> {
    return (await this.raw('GET', `/admin/patterns/${id}`)).status;
  }

  async listPatterns(
    search: string,
  ): Promise<{ id: string; slug: string; title: string; status: string }[]> {
    const json = (await this.ok(
      'GET',
      `/admin/patterns?pageSize=100&search=${encodeURIComponent(search)}`,
      200,
    )) as { items: { id: string; slug: string; title: string; status: string }[] };
    return json.items;
  }

  async createPattern(body: unknown): Promise<AdminPattern> {
    return AdminPatternSchema.parse(await this.ok('POST', '/admin/patterns', 201, body));
  }

  async updatePattern(id: string, body: unknown): Promise<AdminPattern> {
    return AdminPatternSchema.parse(await this.ok('PATCH', `/admin/patterns/${id}`, 200, body));
  }

  async publishPattern(id: string, expectedRevision: number): Promise<AdminPattern> {
    return AdminPatternSchema.parse(
      await this.ok('POST', `/admin/patterns/${id}/publish`, 200, { expectedRevision }),
    );
  }

  async unpublishPattern(id: string): Promise<AdminPattern> {
    return AdminPatternSchema.parse(await this.ok('POST', `/admin/patterns/${id}/unpublish`, 200));
  }

  async deletePattern(id: string): Promise<void> {
    await this.ok('DELETE', `/admin/patterns/${id}`, 200);
  }

  async getCategoryBySlug(slug: string): Promise<Category | undefined> {
    const json = (await publicRequest('/categories')).json as { items: unknown[] };
    return json.items.map((c) => CategorySchema.parse(c)).find((c) => c.slug === slug);
  }

  async deleteCategory(id: string): Promise<void> {
    await this.ok('DELETE', `/admin/categories/${id}`, 200);
  }

  async findMedia(fileName: string): Promise<MediaAsset | undefined> {
    const json = (await this.ok('GET', '/admin/media?pageSize=100', 200)) as { items: unknown[] };
    return json.items.map((m) => MediaAssetSchema.parse(m)).find((m) => m.fileName === fileName);
  }

  async deleteMedia(id: string): Promise<void> {
    await this.ok('DELETE', `/admin/media/${id}`, 200);
  }

  async logout(): Promise<void> {
    await this.raw('POST', '/admin/auth/logout');
  }
}

/** Revokes a browser's admin session from outside (the second request of the "expired session" case). */
export async function revokeAdminSession(cookieValue: string): Promise<number> {
  const response = await fetch(`${API_ORIGIN[currentTarget()]}/api/v1/admin/auth/logout`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'X-Amigurumi-Client': 'admin',
      Origin: ADMIN_ORIGIN,
      Cookie: `${ADMIN_COOKIE}=${cookieValue}`,
    },
  });
  return response.status;
}

/**
 * Safety net: removes anything an earlier (crashed or interrupted) run left behind. Only records created by the e2e
 * specs are touched: patterns whose slug starts with `e2e-`, media files named `e2e-*`, categories with slug `e2e-*`.
 */
export async function sweepE2eLeftovers(api: AdminApi): Promise<string[]> {
  const removed: string[] = [];
  for (const pattern of await api.listPatterns('e2e')) {
    if (!pattern.slug.startsWith('e2e-')) continue;
    if (pattern.status === 'published' || pattern.status === 'scheduled') {
      await api.unpublishPattern(pattern.id).catch(() => undefined);
    }
    await api.deletePattern(pattern.id).catch(() => undefined);
    removed.push(`pattern ${pattern.slug}`);
  }
  const media = (await api.raw('GET', '/admin/media?pageSize=100')).json as {
    items?: { id: string; fileName: string }[];
  };
  for (const item of media.items ?? []) {
    if (!item.fileName.startsWith('e2e-')) continue;
    await api.deleteMedia(item.id).catch(() => undefined);
    removed.push(`media ${item.fileName}`);
  }
  const categories = (await publicRequest('/categories')).json as {
    items?: { id: string; slug: string }[];
  };
  for (const category of categories.items ?? []) {
    if (!category.slug.startsWith('e2e-')) continue;
    await api.deleteCategory(category.id).catch(() => undefined);
    removed.push(`category ${category.slug}`);
  }
  return removed;
}
