// Direct, typed calls to the real API from the test runner (Node fetch). Responses are validated with the
// contract schemas, so a drifting backend fails the test with a precise message instead of a vague UI failure.
import type { z } from 'zod';
import {
  ApiErrorSchema,
  AuthResponseSchema,
  FavoriteSchema,
  HighlightListSchema,
  LibraryFavoritePageSchema,
  PatternPageSchema,
  ReadingProgressSchema,
  StickyNoteListSchema,
  type AuthResponse,
} from '@amigurumi/contracts';

export type Target = 'local' | 'staging';

export const API_ORIGIN: Record<Target, string> = {
  local: process.env.E2E_LOCAL_API ?? 'http://localhost:8788',
  staging: 'https://amigurumi-api-staging.amigurumi-patterns.workers.dev',
};

export function currentTarget(): Target {
  return process.env.E2E_TARGET === 'staging' ? 'staging' : 'local';
}

export class ApiFailure extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

async function request(
  method: string,
  path: string,
  options: { token?: string; body?: unknown; origin?: string } = {},
): Promise<{ status: number; json: unknown }> {
  const response = await fetch(`${options.origin ?? API_ORIGIN[currentTarget()]}/api/v1${path}`, {
    method,
    headers: {
      Accept: 'application/json',
      'X-Amigurumi-Client': 'mobile',
      ...(options.body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
    },
    ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
  });
  const text = await response.text();
  return { status: response.status, json: text ? (JSON.parse(text) as unknown) : null };
}

function ok<T>(schema: z.ZodType<T>, res: { status: number; json: unknown }, expected = 200): T {
  if (res.status !== expected) {
    const err = ApiErrorSchema.safeParse(res.json);
    throw new ApiFailure(
      res.status,
      err.success ? err.data.error.code : 'unknown',
      `Expected ${String(expected)}, got ${String(res.status)}: ${JSON.stringify(res.json)}`,
    );
  }
  return schema.parse(res.json);
}

export interface TestReader {
  email: string;
  password: string;
  displayName: string;
}

export function newReader(tag: string): TestReader {
  const unique = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  return {
    email: `e2e-${tag}-${unique}@example.test`,
    password: `E2e-${unique}-Pass-1`,
    displayName: `E2E ${tag}`,
  };
}

export async function registerReader(
  reader: TestReader,
  locale: 'ar' | 'en',
): Promise<AuthResponse> {
  return ok(
    AuthResponseSchema,
    await request('POST', '/auth/register', {
      body: { ...reader, locale, acceptedTerms: true },
    }),
    201,
  );
}

export async function loginReader(reader: TestReader): Promise<AuthResponse> {
  return ok(
    AuthResponseSchema,
    await request('POST', '/auth/login', {
      body: { email: reader.email, password: reader.password },
    }),
  );
}

export async function deleteReader(token: string): Promise<void> {
  await request('DELETE', '/me', { token });
}

export async function publishedPatterns(locale: 'ar' | 'en') {
  return ok(PatternPageSchema, await request('GET', `/patterns?locale=${locale}&pageSize=20`))
    .items;
}

export async function draftIsHidden(patternId: string): Promise<number> {
  return (await request('GET', `/patterns/${patternId}`)).status;
}

export async function myNotes(token: string) {
  return ok(StickyNoteListSchema, await request('GET', '/me/notes', { token })).items;
}

export async function myHighlights(token: string) {
  return ok(HighlightListSchema, await request('GET', '/me/highlights', { token })).items;
}

export async function myFavorites(token: string) {
  return ok(
    LibraryFavoritePageSchema,
    await request('GET', '/me/favorites?pageSize=100', { token }),
  ).items;
}

export async function myProgress(token: string, patternId: string) {
  return ok(ReadingProgressSchema, await request('GET', `/me/progress/${patternId}`, { token }));
}

/** Status only: used to prove another reader cannot touch someone else's note. */
export async function rawNoteStatus(
  token: string,
  method: 'GET' | 'PUT' | 'DELETE',
  noteId: string,
  body?: unknown,
) {
  return (
    await request(method, `/me/notes/${noteId}`, { token, ...(body === undefined ? {} : { body }) })
  ).status;
}

export { FavoriteSchema };
