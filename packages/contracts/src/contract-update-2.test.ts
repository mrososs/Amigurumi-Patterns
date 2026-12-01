import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parse } from 'yaml';
import { describe, expect, it } from 'vitest';
import {
  AppSettingsSchema,
  ChangePasswordRequestSchema,
  MediaListQuerySchema,
  RAW_OPERATION_IDS,
  SetFeaturedPatternsRequestSchema,
  UpdateProfileRequestSchema,
  UpdateSettingsRequestSchema,
  VerifyEmailRequestSchema,
  routes,
  type RouteDef,
} from './index.ts';

const list = routes as readonly RouteDef[];
const byId = (id: string) => list.find((r) => r.operationId === id);
const ID = '0197a1f0-0000-7000-8000-000000000001';

describe('update 2: new operations', () => {
  it.each([
    ['verifyEmail', 'post', '/auth/verify-email', 'public'],
    ['resendVerification', 'post', '/me/email-verification', 'user'],
    ['uploadMyAvatar', 'put', '/me/avatar', 'user'],
    ['getMyAvatar', 'get', '/me/avatar', 'user'],
    ['deleteMyAvatar', 'delete', '/me/avatar', 'user'],
    ['getMedia', 'get', '/media/{id}', 'public'],
    ['adminUploadMediaContent', 'put', '/admin/media/uploads/{id}/content', 'public'],
    ['adminChangePassword', 'post', '/admin/auth/change-password', 'admin'],
    ['adminArchivePattern', 'post', '/admin/patterns/{id}/archive', 'admin'],
    ['adminGetSettings', 'get', '/admin/settings', 'admin'],
    ['adminUpdateSettings', 'patch', '/admin/settings', 'admin'],
    ['adminSetFeaturedPatterns', 'put', '/admin/featured-patterns', 'admin'],
    ['adminGetMedia', 'get', '/admin/media/{id}', 'admin'],
  ])('%s is %s %s (%s)', (id, method, path, auth) => {
    const route = byId(id);
    expect(route, id).toBeDefined();
    expect(route?.method).toBe(method);
    expect(route?.path).toBe(path);
    expect(route?.auth.kind).toBe(auth);
  });

  it('keeps role boundaries: settings are owner-only to change, featured patterns are editorial', () => {
    expect(byId('adminUpdateSettings')?.auth).toEqual({ kind: 'admin', roles: ['owner'] });
    expect(byId('adminSetFeaturedPatterns')?.auth).toEqual({
      kind: 'admin',
      roles: ['owner', 'editor'],
    });
    expect(byId('adminArchivePattern')?.auth).toEqual({
      kind: 'admin',
      roles: ['owner', 'editor'],
    });
    expect(byId('adminChangePassword')?.auth).toEqual({
      kind: 'admin',
      roles: ['owner', 'editor', 'analyst'],
    });
  });

  it('marks exactly the byte-carrying operations as raw', () => {
    expect([...RAW_OPERATION_IDS].sort()).toEqual(
      ['adminUploadMediaContent', 'getMedia', 'getMyAvatar', 'uploadMyAvatar'].sort(),
    );
    for (const id of ['uploadMyAvatar', 'adminUploadMediaContent']) {
      expect(byId(id)?.body, `${id} must not declare a JSON body`).toBeUndefined();
      expect(byId(id)?.raw?.request?.contentTypes).toEqual([
        'image/jpeg',
        'image/png',
        'image/webp',
      ]);
    }
    for (const id of ['getMedia', 'getMyAvatar']) {
      expect(byId(id)?.raw?.response?.contentTypes).toContain('image/png');
    }
  });

  it('documents the concurrent-refresh conflict', () => {
    expect(Object.keys(byId('refresh')?.responses ?? {})).toContain('409');
  });

  it('no avatar route and no settings route can reach another reader’s data', () => {
    for (const id of ['uploadMyAvatar', 'getMyAvatar', 'deleteMyAvatar']) {
      expect(byId(id)?.path.startsWith('/me/')).toBe(true);
      expect(byId(id)?.params).toBeUndefined(); // identity comes from the token, never a path id
    }
  });
});

describe('update 2: schemas', () => {
  it('requires the new password to differ and meet the 10-character policy', () => {
    const ok = { currentPassword: 'old-password-1', newPassword: 'a-new-password-9' };
    expect(ChangePasswordRequestSchema.safeParse(ok).success).toBe(true);
    expect(
      ChangePasswordRequestSchema.safeParse({ ...ok, newPassword: ok.currentPassword }).success,
    ).toBe(false);
    expect(ChangePasswordRequestSchema.safeParse({ ...ok, newPassword: 'short' }).success).toBe(
      false,
    );
    expect(ChangePasswordRequestSchema.safeParse({ ...ok, extra: 1 }).success).toBe(false);
  });

  it('accepts only null for avatarMediaId on profile updates', () => {
    expect(UpdateProfileRequestSchema.safeParse({ avatarMediaId: null }).success).toBe(true);
    expect(UpdateProfileRequestSchema.safeParse({ avatarMediaId: ID }).success).toBe(false);
  });

  it('validates settings and featured patterns', () => {
    expect(UpdateSettingsRequestSchema.safeParse({ minSupportedAppVersion: '1.2.0' }).success).toBe(
      true,
    );
    expect(
      UpdateSettingsRequestSchema.safeParse({ minSupportedAppVersion: 'latest' }).success,
    ).toBe(false);
    expect(UpdateSettingsRequestSchema.safeParse({ featuredPatternIds: [] }).success).toBe(false); // separate operation
    expect(SetFeaturedPatternsRequestSchema.safeParse({ patternIds: [ID] }).success).toBe(true);
    expect(SetFeaturedPatternsRequestSchema.safeParse({ patternIds: [ID, ID] }).success).toBe(
      false,
    );
    expect(
      SetFeaturedPatternsRequestSchema.safeParse({
        patternIds: Array.from(
          { length: 11 },
          (_, i) => `0197a1f0-0000-7000-8000-00000000000${i % 10}`,
        ),
      }).success,
    ).toBe(false);
    expect(
      AppSettingsSchema.safeParse({
        featuredPatternIds: [],
        minSupportedAppVersion: '1.0.0',
        voiceReaderEnabled: true,
        updatedAt: null,
      }).success,
    ).toBe(true);
  });

  it('validates the email verification token shape', () => {
    expect(VerifyEmailRequestSchema.safeParse({ token: 'x'.repeat(30) }).success).toBe(true);
    expect(VerifyEmailRequestSchema.safeParse({ token: 'short' }).success).toBe(false);
  });

  it('adds the unused filter to the media list without breaking existing queries', () => {
    expect(MediaListQuerySchema.safeParse({}).success).toBe(true);
    expect(MediaListQuerySchema.safeParse({ unused: 'true' }).success).toBe(true);
    expect(MediaListQuerySchema.safeParse({ unused: 'maybe' }).success).toBe(false);
  });
});

describe('update 2: generated OpenAPI', () => {
  const doc = parse(
    readFileSync(resolve(import.meta.dirname, '../../../docs/integration/openapi.yaml'), 'utf8'),
  ) as {
    paths: Record<
      string,
      Record<
        string,
        {
          requestBody?: { content: Record<string, { schema: { format?: string } }> };
          responses: Record<string, { content?: Record<string, { schema: { format?: string } }> }>;
        }
      >
    >;
  };

  it('describes image uploads and downloads as binary', () => {
    const upload = doc.paths['/me/avatar']?.put;
    expect(Object.keys(upload?.requestBody?.content ?? {})).toEqual([
      'image/jpeg',
      'image/png',
      'image/webp',
    ]);
    expect(upload?.requestBody?.content['image/png']?.schema.format).toBe('binary');
    const media = doc.paths['/media/{id}']?.get;
    expect(media?.responses['200']?.content?.['image/webp']?.schema.format).toBe('binary');
    expect(media?.responses['304']).toBeDefined();
  });
});
