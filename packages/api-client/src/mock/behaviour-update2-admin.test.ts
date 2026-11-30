import { describe, expect, it } from 'vitest';
import {
  CategorySchema,
  MediaRefSchema,
  PatternDetailSchema,
  type PatternDetail,
} from '@amigurumi/contracts';
import { MOCK_CREDENTIALS } from './fixtures/readers.ts';
import { MOCK_IDS } from './ids.ts';
import {
  createKit,
  errorCode,
  expectApiError,
  idOf,
  raw,
  signInAdmin,
  signInDemo,
} from './testkit.ts';

const ELLIE = idOf('ellie-elephant', 'ar');
const ELLIE_EN = idOf('ellie-elephant', 'en');
const LUMI = idOf('lumi-baby-doll', 'ar');
const BUNNY = idOf('sweet-bunny', 'ar');
const DRAFT = idOf('colourwork-cushion', 'en');

describe('adminArchivePattern', () => {
  it("archives: hidden from the public like a draft, history and readers' data kept", async () => {
    const kit = createKit();
    await signInAdmin(kit, 'editor');
    const archived = await kit.client.call('adminArchivePattern', { params: { id: ELLIE } });
    expect(archived.status).toBe('archived');
    expect(archived.article.revision).toBe(1);

    await expectApiError(
      kit.client.call('getPattern', { params: { id: ELLIE } }),
      'not_found',
      404,
    );
    const list = await kit.client.call('listPatterns', { query: { pageSize: 50 } });
    expect(list.items.some((p) => p.id === ELLIE)).toBe(false);
    const search = await kit.client.call('searchPatterns', { query: { q: 'فيلة' } });
    expect(search.items.some((p) => p.id === ELLIE)).toBe(false);
    const home = await kit.client.call('getHomeFeed', { query: { locale: 'ar' } });
    for (const section of [home.featured, home.newest, home.popular]) {
      expect(section.some((p) => p.id === ELLIE)).toBe(false);
    }
    const admin = await kit.client.call('adminListPatterns', { query: { status: 'archived' } });
    expect(admin.items.some((p) => p.id === ELLIE)).toBe(true);

    // The demo reader's notes, highlights and progress for it are untouched.
    expect(kit.db.notes.some((n) => n.patternId === ELLIE)).toBe(true);
    expect(kit.db.highlights.some((h) => h.patternId === ELLIE)).toBe(true);
    expect(kit.db.progress.some((p) => p.patternId === ELLIE)).toBe(true);
    await signInDemo(kit);
    const notes = await kit.client.call('listStickyNotes', { query: { patternId: ELLIE } });
    expect(notes.items.length).toBeGreaterThan(0);
    expect(
      (await kit.client.call('getProgress', { params: { patternId: ELLIE } })).scrollRatio,
    ).toBe(0.42);
    await expectApiError(
      kit.client.call('putProgress', {
        params: { patternId: ELLIE },
        body: { scrollRatio: 0.5, blockId: null, articleRevision: 1 },
      }),
      'not_found',
      404,
    );
  });

  it('an archived pattern can be published again', async () => {
    const kit = createKit();
    await signInAdmin(kit, 'owner');
    await kit.client.call('adminArchivePattern', { params: { id: ELLIE } });
    const back = await kit.client.call('adminPublishPattern', {
      params: { id: ELLIE },
      body: { expectedRevision: 1 },
    });
    expect(back.status).toBe('published');
    expect((await kit.client.call('getPattern', { params: { id: ELLIE } })).id).toBe(ELLIE);
  });

  it('is for editors and owners only, and unknown ids are 404', async () => {
    const kit = createKit();
    await signInAdmin(kit, 'analyst');
    await expectApiError(
      kit.client.call('adminArchivePattern', { params: { id: ELLIE } }),
      'forbidden',
      403,
    );
    await signInAdmin(kit, 'editor');
    await expectApiError(
      kit.client.call('adminArchivePattern', {
        params: { id: '0197a1f0-0000-7000-8000-00000000ffff' },
      }),
      'not_found',
      404,
    );
    await kit.client.call('adminArchivePattern', { params: { id: DRAFT } });
  });
});

describe('featured patterns and settings', () => {
  it('Home featured reflects the chosen ids in order', async () => {
    const kit = createKit();
    await signInAdmin(kit, 'editor');
    const saved = await kit.client.call('adminSetFeaturedPatterns', {
      body: { patternIds: [BUNNY, ELLIE, LUMI] },
    });
    expect(saved.featuredPatternIds).toEqual([BUNNY, ELLIE, LUMI]);
    expect((await kit.client.call('adminGetSettings')).featuredPatternIds).toEqual([
      BUNNY,
      ELLIE,
      LUMI,
    ]);
    const home = await kit.client.call('getHomeFeed', { query: {} });
    expect(home.featured.map((p) => p.id)).toEqual([BUNNY, ELLIE, LUMI]);
    const en = await kit.client.call('getHomeFeed', { query: { locale: 'en' } });
    expect(en.featured.every((p) => p.locale === 'en')).toBe(true);
  });

  it('falls back to the most popular patterns when nothing usable is featured', async () => {
    const kit = createKit();
    await signInAdmin(kit, 'owner');
    await kit.client.call('adminSetFeaturedPatterns', { body: { patternIds: [] } });
    const home = await kit.client.call('getHomeFeed', { query: { locale: 'ar' } });
    expect(home.featured.map((p) => p.id)).toEqual(home.popular.slice(0, 3).map((p) => p.id));
    expect(home.featured.length).toBeGreaterThan(0);
  });

  it('drops a featured pattern from Home once it is no longer published', async () => {
    const kit = createKit();
    await signInAdmin(kit, 'editor');
    await kit.client.call('adminSetFeaturedPatterns', { body: { patternIds: [ELLIE, LUMI] } });
    await kit.client.call('adminArchivePattern', { params: { id: ELLIE } });
    const home = await kit.client.call('getHomeFeed', { query: {} });
    expect(home.featured.map((p) => p.id)).toEqual([LUMI]);
  });

  it('rejects unpublished, unknown, duplicate and more than ten ids with 400', async () => {
    const kit = createKit();
    await signInAdmin(kit, 'editor');
    const draft = await raw(kit, 'adminSetFeaturedPatterns', {
      body: { patternIds: [ELLIE, DRAFT] },
    });
    expect(draft.status).toBe(400);
    expect(errorCode(draft)).toBe('validation_failed');
    expect(JSON.stringify(draft.body)).toContain('"path":"patternIds.1"');

    const unknown = await raw(kit, 'adminSetFeaturedPatterns', {
      body: { patternIds: ['0197a1f0-0000-7000-8000-00000000ffff'] },
    });
    expect(unknown.status).toBe(400);

    const dup = await raw(kit, 'adminSetFeaturedPatterns', {
      body: { patternIds: [ELLIE, ELLIE] },
    });
    expect(dup.status).toBe(400);
    expect(JSON.stringify(dup.body)).toContain('Duplicate');

    const published = [...kit.db.patterns.values()].filter((p) => p.status === 'published');
    const eleven = published.slice(0, 11).map((p) => p.id);
    expect(
      (await raw(kit, 'adminSetFeaturedPatterns', { body: { patternIds: eleven } })).status,
    ).toBe(400);
    const ten = await kit.client.call('adminSetFeaturedPatterns', {
      body: { patternIds: eleven.slice(0, 10) },
    });
    expect(ten.featuredPatternIds).toHaveLength(10);
    // A refused request changes nothing.
    expect((await kit.client.call('adminGetSettings')).featuredPatternIds).toHaveLength(10);
  });

  it('analysts cannot change featured patterns', async () => {
    const kit = createKit();
    await signInAdmin(kit, 'analyst');
    await expectApiError(
      kit.client.call('adminSetFeaturedPatterns', { body: { patternIds: [ELLIE_EN] } }),
      'forbidden',
      403,
    );
  });

  it('settings: everyone reads, only owners change, getConfig reflects the values', async () => {
    const kit = createKit();
    await signInAdmin(kit, 'analyst');
    const before = await kit.client.call('adminGetSettings');
    expect(before.minSupportedAppVersion).toBe('0.1.0');
    await expectApiError(
      kit.client.call('adminUpdateSettings', { body: { voiceReaderEnabled: false } }),
      'forbidden',
      403,
    );
    await signInAdmin(kit, 'editor');
    await expectApiError(
      kit.client.call('adminUpdateSettings', { body: { voiceReaderEnabled: false } }),
      'forbidden',
      403,
    );

    await signInAdmin(kit, 'owner');
    const after = await kit.client.call('adminUpdateSettings', {
      body: { minSupportedAppVersion: '1.2.3', voiceReaderEnabled: false },
    });
    expect(after.minSupportedAppVersion).toBe('1.2.3');
    expect(after.updatedAt).not.toBeNull();
    const config = await kit.client.call('getConfig');
    expect(config.minSupportedAppVersion).toBe('1.2.3');
    expect(config.features.voiceReader).toBe(false);

    // Partial updates keep the other value.
    const partial = await kit.client.call('adminUpdateSettings', {
      body: { voiceReaderEnabled: true },
    });
    expect(partial.minSupportedAppVersion).toBe('1.2.3');
    const bad = await raw(kit, 'adminUpdateSettings', {
      body: { minSupportedAppVersion: 'latest' },
    });
    expect(bad.status).toBe(400);
  });
});

describe('adminChangePassword', () => {
  const change = (current: string, next: string) => ({
    body: { currentPassword: current, newPassword: next },
  });

  it('rejects a wrong current password with 400 on currentPassword', async () => {
    const kit = createKit();
    await signInAdmin(kit);
    const res = await raw(kit, 'adminChangePassword', change('not-it', 'a-new-admin-password'));
    expect(res.status).toBe(400);
    expect(errorCode(res)).toBe('validation_failed');
    expect(JSON.stringify(res.body)).toContain('"path":"currentPassword"');
  });

  it('rejects a short or unchanged new password', async () => {
    const kit = createKit();
    await signInAdmin(kit);
    const short = await raw(kit, 'adminChangePassword', change('admin-password-1', 'short'));
    expect(short.status).toBe(400);
    expect(JSON.stringify(short.body)).toContain('newPassword');
    const same = await raw(
      kit,
      'adminChangePassword',
      change('admin-password-1', 'admin-password-1'),
    );
    expect(same.status).toBe(400);
    expect(JSON.stringify(same.body)).toContain('newPassword');
  });

  it('changes the password: the old one stops working at the next sign-in', async () => {
    const kit = createKit();
    await signInAdmin(kit, 'editor');
    await kit.client.call('adminChangePassword', {
      ...change('admin-password-1', 'brand-new-admin-pass'),
    });
    expect((await kit.client.call('adminMe')).admin.role).toBe('editor');
    await kit.client.call('adminLogout');
    await expectApiError(
      kit.client.call('adminLogin', { body: { ...MOCK_CREDENTIALS.admins.editor } }),
      'unauthenticated',
      401,
    );
    await kit.client.call('adminLogin', {
      body: { email: MOCK_CREDENTIALS.admins.editor.email, password: 'brand-new-admin-pass' },
    });
  });

  it("revokes the administrator's OTHER sessions and keeps the current one", async () => {
    const kit = createKit();
    await signInAdmin(kit, 'owner');
    const other = kit.db.adminSession;
    await signInAdmin(kit, 'owner');
    const current = kit.db.adminSession;
    expect(other?.id).not.toBe(current?.id);
    await signInAdmin(kit, 'editor');
    const editorSession = kit.db.adminSession;
    await signInAdmin(kit, 'owner');
    const ownerNow = kit.db.adminSession;

    await kit.client.call(
      'adminChangePassword',
      change('admin-password-1', 'brand-new-admin-pass'),
    );

    expect(other?.revokedAt).not.toBeNull();
    expect(current?.revokedAt).not.toBeNull();
    expect(ownerNow?.revokedAt).toBeNull();
    // Another administrator's session is unaffected.
    expect(editorSession?.revokedAt).toBeNull();
    expect((await kit.client.call('adminMe')).admin.id).toBe(MOCK_IDS.owner);

    // Simulate the other browser presenting its (now revoked) cookie.
    if (other) kit.db.adminSession = other;
    await expectApiError(kit.client.call('adminMe'), 'unauthenticated', 401);
  });

  it('is open to every role and needs a session', async () => {
    const kit = createKit();
    await expectApiError(
      kit.client.call('adminChangePassword', change('admin-password-1', 'brand-new-admin-pass')),
      'unauthenticated',
      401,
    );
    await signInAdmin(kit, 'analyst');
    await kit.client.call(
      'adminChangePassword',
      change('admin-password-1', 'brand-new-admin-pass'),
    );
  });
});

describe('contract update 1 fields and legacyShapes', () => {
  const asDetail = (value: unknown): PatternDetail => PatternDetailSchema.parse(value);

  it('adds MediaRef.licenseStatus and Category.cover by default', async () => {
    const kit = createKit();
    const cats = await kit.client.call('listCategories');
    for (const c of cats.items) {
      expect(c.cover?.id).toBe(c.coverMediaId);
      expect(MediaRefSchema.parse(c.cover).licenseStatus).toBeDefined();
    }
    const detail = await kit.client.call('getPattern', { params: { id: ELLIE } });
    expect(detail.cover?.licenseStatus).toBe('pending-confirmation');
    expect(Object.values(detail.media).every((m) => m.licenseStatus !== undefined)).toBe(true);
    const home = await kit.client.call('getHomeFeed', { query: {} });
    expect(home.categories.every((c) => c.cover !== undefined)).toBe(true);
    const turtles = kit.db.patterns.get(idOf('little-turtle-heroes', 'en'));
    const cover = await kit.client.call('getPattern', { params: { id: turtles?.id ?? '' } });
    expect(cover.cover?.licenseStatus).toBe('licence-check');
  });

  it('PatternDetail.favorited is present for a signed-in reader and omitted for anonymous callers', async () => {
    const kit = createKit();
    await signInDemo(kit);
    const token = kit.client.tokens.get()?.accessToken;
    const mine = await raw(kit, 'getPattern', { params: { id: ELLIE }, accessToken: token });
    expect(asDetail(mine.body).favorited).toBe(true);
    const notMine = await raw(kit, 'getPattern', {
      params: { id: idOf('little-turtle-heroes', 'ar') },
      accessToken: token,
    });
    expect(asDetail(notMine.body).favorited).toBe(false);
    const anonymous = await raw(kit, 'getPattern', { params: { id: ELLIE } });
    expect('favorited' in (anonymous.body as object)).toBe(false);
    const badToken = await raw(kit, 'getPattern', {
      params: { id: ELLIE },
      accessToken: 'mock.x.1',
    });
    expect(badToken.status).toBe(200);
    expect('favorited' in (badToken.body as object)).toBe(false);

    // Saving flips it.
    await kit.client.call('removeFavorite', { params: { patternId: ELLIE } });
    const after = await raw(kit, 'getPattern', { params: { id: ELLIE }, accessToken: token });
    expect(asDetail(after.body).favorited).toBe(false);
  });

  it('legacyShapes leaves the optional fields out and responses still satisfy the contract', async () => {
    const kit = createKit({ legacyShapes: true });
    await signInDemo(kit);
    const token = kit.client.tokens.get()?.accessToken;

    const cats = await kit.client.call('listCategories');
    expect(cats.items.every((c) => !('cover' in c))).toBe(true);
    const home = await kit.client.call('getHomeFeed', { query: {} });
    expect(home.categories.every((c) => !('cover' in c))).toBe(true);
    expect(home.featured.every((p) => p.cover !== null && !('licenseStatus' in p.cover))).toBe(
      true,
    );

    const res = await raw(kit, 'getPattern', { params: { id: ELLIE }, accessToken: token });
    const detail = asDetail(res.body);
    expect(detail.favorited).toBeUndefined();
    expect('favorited' in (res.body as object)).toBe(false);
    expect(detail.cover && 'licenseStatus' in detail.cover).toBe(false);
    expect(Object.values(detail.media).every((m) => !('licenseStatus' in m))).toBe(true);
    expect('cover' in detail.category).toBe(false);
    expect(CategorySchema.safeParse(detail.category).success).toBe(true);

    // Library lists and the dashboard see the same legacy shape.
    const favs = await kit.client.call('listFavorites', { query: {} });
    expect(favs.items.every((i) => i.pattern.cover && !('licenseStatus' in i.pattern.cover))).toBe(
      true,
    );
    await signInAdmin(kit, 'editor');
    const adminView = await kit.client.call('adminGetPattern', { params: { id: ELLIE } });
    expect(adminView.cover && 'licenseStatus' in adminView.cover).toBe(false);
  });

  it('the default mode keeps the new fields in admin responses too', async () => {
    const kit = createKit();
    await signInAdmin(kit, 'editor');
    const adminView = await kit.client.call('adminGetPattern', { params: { id: ELLIE } });
    expect(adminView.cover?.licenseStatus).toBe('pending-confirmation');
  });
});

describe('adminListMedia unused filter', () => {
  it('lists only assets no pattern or category uses', async () => {
    const kit = createKit();
    await signInAdmin(kit, 'analyst');
    const unused = await kit.client.call('adminListMedia', {
      query: { unused: 'true', pageSize: 100 },
    });
    expect(unused.total).toBeGreaterThanOrEqual(1);
    expect(unused.items.every((m) => m.usageCount === 0)).toBe(true);
    expect(unused.items.some((m) => m.license.status === 'blocked')).toBe(true);
    const all = await kit.client.call('adminListMedia', { query: { pageSize: 100 } });
    expect(all.total).toBeGreaterThan(unused.total);
    expect(all.items.filter((m) => m.usageCount === 0)).toHaveLength(unused.total);

    const refused = await raw(kit, 'adminListMedia', { query: { unused: 'false' } });
    expect(refused.status).toBe(400);
  });

  it('combines with the licence filter', async () => {
    const kit = createKit();
    await signInAdmin(kit, 'analyst');
    const blocked = await kit.client.call('adminListMedia', {
      query: { unused: 'true', license: 'blocked' },
    });
    expect(blocked.total).toBe(1);
    const confirmed = await kit.client.call('adminListMedia', {
      query: { unused: 'true', license: 'confirmed' },
    });
    expect(confirmed.total).toBe(0);
  });
});
