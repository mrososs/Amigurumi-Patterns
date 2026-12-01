import { describe, expect, it } from 'vitest';
import { SessionSchema, routes, type OperationId } from '@amigurumi/contracts';
import { createSeed } from './fixtures/index.ts';
import { MOCK_CREDENTIALS } from './fixtures/readers.ts';
import { createHandlers } from './handlers/index.ts';
import { AD_BASE, ANNOTATION_BASE, BROADCAST_BASE, MOCK_IDS, USER_BASE, uuid } from './ids.ts';
import { MockMailbox } from './mailbox.ts';
import { mediaIdOf } from './fixtures/photos.ts';
import {
  createKit,
  idOf,
  imageBlob,
  registerReader,
  signInAdmin,
  signInDemo,
  uploadToTarget,
  type Kit,
} from './testkit.ts';

const ELLIE = idOf('ellie-elephant', 'ar');
const BUNNY = idOf('sweet-bunny', 'en');
const SEEDED_HIGHLIGHT = uuid(ANNOTATION_BASE + 1);
const SEEDED_NOTE = uuid(ANNOTATION_BASE + 101);
const DRAFT = idOf('colourwork-cushion', 'en');
const seed = createSeed();
const firstHighlight = seed.highlights[0];
const firstNote = seed.notes[0];
if (!firstHighlight || !firstNote) throw new Error('Seed is missing annotations');

const admin = async (k: Kit, role: 'owner' | 'editor' | 'analyst' = 'owner'): Promise<Kit> => {
  await signInAdmin(k, role);
  return k;
};
const reader = async (k: Kit): Promise<Kit> => {
  await signInDemo(k);
  return k;
};

/** Registers 'new.reader@example.test' (unverified) and stays signed in as that reader. */
const registerNew = async (k: Kit): Promise<void> => registerReader(k, 'new.reader@example.test');

const patternBody = (k: Kit) => {
  const source = k.db.patterns.get(ELLIE);
  const category = [...k.db.categories.keys()][0];
  if (!source || !category) throw new Error('fixtures missing');
  return {
    slug: 'brand-new-pattern',
    locale: 'en' as const,
    title: 'Brand new pattern',
    summary: 'Created by the operation test',
    coverMediaId: source.coverMediaId,
    categoryId: category,
    tagIds: [],
    difficulty: 'easy' as const,
    designer: { name: 'Test Designer', url: null },
    credits: [],
    protected: false,
    article: { ...source.article, revision: 1 },
  };
};

/** One realistic call per operation. `satisfies` makes a new route in the contract fail this file's build. */
const CASES = {
  getConfig: (k) => k.client.call('getConfig'),
  getAdConfig: (k) => k.client.call('getAdConfig'),

  register: (k) =>
    k.client.call('register', {
      body: {
        email: 'new.reader@example.test',
        password: 'a-long-password-1',
        displayName: 'New Reader',
        locale: 'ar',
        acceptedTerms: true,
      },
    }),
  login: (k) => k.client.call('login', { body: { ...MOCK_CREDENTIALS.reader } }),
  refresh: async (k) => {
    await signInDemo(k);
    const current = k.client.tokens.get();
    return k.client.call('refresh', {
      body: { refreshToken: current?.refreshToken ?? 'x'.repeat(30) },
    });
  },
  logout: async (k) => {
    await signInDemo(k);
    const current = k.client.tokens.get();
    return k.client.call('logout', {
      body: { refreshToken: current?.refreshToken ?? 'x'.repeat(30) },
    });
  },
  forgotPassword: (k) =>
    k.client.call('forgotPassword', { body: { email: 'nobody@example.test' } }),
  resetPassword: (k) =>
    k.client.call('resetPassword', {
      body: { token: MOCK_CREDENTIALS.resetToken, password: 'a-brand-new-password' },
    }),

  getMe: async (k) => (await reader(k)).client.call('getMe'),
  updateMe: async (k) =>
    (await reader(k)).client.call('updateMe', { body: { displayName: 'Reem', locale: 'ar' } }),
  deleteMe: async (k) => (await reader(k)).client.call('deleteMe'),
  listMySessions: async (k) => (await reader(k)).client.call('listMySessions'),
  revokeMySession: async (k) => {
    await signInDemo(k);
    await signInDemo(k);
    const list = await k.client.call('listMySessions');
    const other = SessionSchema.array()
      .parse(list.items)
      .find((s) => !s.current);
    return k.client.call('revokeMySession', { params: { id: other?.id ?? '' } });
  },

  getHomeFeed: (k) => k.client.call('getHomeFeed', { query: { locale: 'ar' } }),
  listPatterns: (k) => k.client.call('listPatterns', { query: { locale: 'en', pageSize: 5 } }),
  searchPatterns: (k) => k.client.call('searchPatterns', { query: { q: 'elephant' } }),
  getPattern: (k) => k.client.call('getPattern', { params: { id: ELLIE } }),
  listCategories: (k) => k.client.call('listCategories'),
  listTags: (k) => k.client.call('listTags'),

  listFavorites: async (k) => (await reader(k)).client.call('listFavorites'),
  addFavorite: async (k) =>
    (await reader(k)).client.call('addFavorite', { params: { patternId: BUNNY } }),
  removeFavorite: async (k) =>
    (await reader(k)).client.call('removeFavorite', { params: { patternId: ELLIE } }),
  listProgress: async (k) =>
    (await reader(k)).client.call('listProgress', { query: { state: 'completed' } }),
  getProgress: async (k) =>
    (await reader(k)).client.call('getProgress', { params: { patternId: ELLIE } }),
  putProgress: async (k) =>
    (await reader(k)).client.call('putProgress', {
      params: { patternId: BUNNY },
      body: { scrollRatio: 0.5, blockId: null, articleRevision: 1, completed: false },
    }),
  getReadingPreferences: async (k) => (await reader(k)).client.call('getReadingPreferences'),
  updateReadingPreferences: async (k) =>
    (await reader(k)).client.call('updateReadingPreferences', {
      body: { fontSize: 22, theme: 'dark' },
    }),

  listHighlights: async (k) => (await reader(k)).client.call('listHighlights', { query: {} }),
  putHighlight: async (k) =>
    (await reader(k)).client.call('putHighlight', {
      params: { id: uuid(ANNOTATION_BASE + 50) },
      body: { patternId: firstHighlight.patternId, anchor: firstHighlight.anchor, color: 'blue' },
    }),
  deleteHighlight: async (k) =>
    (await reader(k)).client.call('deleteHighlight', { params: { id: SEEDED_HIGHLIGHT } }),
  listStickyNotes: async (k) => (await reader(k)).client.call('listStickyNotes', { query: {} }),
  putStickyNote: async (k) =>
    (await reader(k)).client.call('putStickyNote', {
      params: { id: uuid(ANNOTATION_BASE + 150) },
      body: {
        patternId: firstNote.patternId,
        anchor: firstNote.anchor,
        body: 'A new note',
        color: 'green',
      },
    }),
  deleteStickyNote: async (k) =>
    (await reader(k)).client.call('deleteStickyNote', { params: { id: SEEDED_NOTE } }),
  listReminders: async (k) => (await reader(k)).client.call('listReminders'),
  createReminder: async (k) =>
    (await reader(k)).client.call('createReminder', {
      body: {
        patternId: null,
        title: 'Crochet time',
        time: '07:30',
        repeat: 'daily',
        weekdays: [],
        date: null,
        timezone: 'Asia/Riyadh',
        enabled: true,
      },
    }),
  updateReminder: async (k) =>
    (await reader(k)).client.call('updateReminder', {
      params: { id: uuid(901) },
      body: {
        patternId: null,
        title: 'Changed',
        time: '21:00',
        repeat: 'weekly',
        weekdays: [1, 3],
        date: null,
        timezone: 'Asia/Riyadh',
        enabled: false,
      },
    }),
  deleteReminder: async (k) =>
    (await reader(k)).client.call('deleteReminder', { params: { id: uuid(901) } }),

  listNotifications: async (k) => (await reader(k)).client.call('listNotifications'),
  getUnreadCount: async (k) => (await reader(k)).client.call('getUnreadCount'),
  markNotificationRead: async (k) =>
    (await reader(k)).client.call('markNotificationRead', { params: { id: uuid(801) } }),
  markAllNotificationsRead: async (k) => (await reader(k)).client.call('markAllNotificationsRead'),
  getNotificationPreferences: async (k) =>
    (await reader(k)).client.call('getNotificationPreferences'),
  updateNotificationPreferences: async (k) =>
    (await reader(k)).client.call('updateNotificationPreferences', {
      body: { newPatterns: false, reminders: true, announcements: true },
    }),
  registerDevice: async (k) =>
    (await reader(k)).client.call('registerDevice', {
      body: { platform: 'android', token: 'fcm-token-0123456789', locale: 'ar' },
    }),
  ingestAnalytics: (k) =>
    k.client.call('ingestAnalytics', {
      body: {
        events: [
          {
            name: 'app_open',
            occurredAt: '2026-11-30T10:00:00.000Z',
            anonymousId: uuid(7001),
            sessionId: uuid(7002),
            locale: 'ar',
          },
        ],
      },
    }),

  adminLogin: (k) => k.client.call('adminLogin', { body: { ...MOCK_CREDENTIALS.admins.owner } }),
  adminLogout: async (k) => (await admin(k)).client.call('adminLogout'),
  adminMe: async (k) => (await admin(k)).client.call('adminMe'),

  adminListPatterns: async (k) =>
    (await admin(k)).client.call('adminListPatterns', { query: { status: 'draft' } }),
  adminCreatePattern: async (k) =>
    (await admin(k, 'editor')).client.call('adminCreatePattern', { body: patternBody(k) }),
  adminGetPattern: async (k) =>
    (await admin(k)).client.call('adminGetPattern', { params: { id: ELLIE } }),
  adminUpdatePattern: async (k) =>
    (await admin(k, 'editor')).client.call('adminUpdatePattern', {
      params: { id: ELLIE },
      body: { expectedRevision: 1, title: 'Ellie, renamed' },
    }),
  adminPublishPattern: async (k) =>
    (await admin(k, 'editor')).client.call('adminPublishPattern', {
      params: { id: DRAFT },
      body: { expectedRevision: 1 },
    }),
  adminUnpublishPattern: async (k) =>
    (await admin(k, 'editor')).client.call('adminUnpublishPattern', { params: { id: ELLIE } }),
  adminDeletePattern: async (k) =>
    (await admin(k)).client.call('adminDeletePattern', { params: { id: ELLIE } }),
  adminValidateArticle: async (k) =>
    (await admin(k, 'editor')).client.call('adminValidateArticle', {
      body: { article: k.db.patterns.get(ELLIE)?.article },
    }),

  adminCreateCategory: async (k) =>
    (await admin(k, 'editor')).client.call('adminCreateCategory', {
      body: {
        slug: 'new-category',
        name: { ar: 'جديد', en: 'New' },
        description: null,
        coverMediaId: null,
        sortOrder: 9,
      },
    }),
  adminUpdateCategory: async (k) => {
    const [id] = [...k.db.categories.keys()];
    return (await admin(k, 'editor')).client.call('adminUpdateCategory', {
      params: { id: id ?? '' },
      body: {
        slug: 'renamed-category',
        name: { ar: 'اسم', en: 'Renamed' },
        description: null,
        coverMediaId: null,
        sortOrder: 0,
      },
    });
  },
  adminDeleteCategory: async (k) => {
    const a = await admin(k, 'editor');
    const created = await a.client.call('adminCreateCategory', {
      body: {
        slug: 'empty-category',
        name: { ar: 'فارغ', en: 'Empty' },
        description: null,
        coverMediaId: null,
        sortOrder: 9,
      },
    });
    return a.client.call('adminDeleteCategory', { params: { id: created.id } });
  },
  adminCreateTag: async (k) =>
    (await admin(k, 'editor')).client.call('adminCreateTag', {
      body: { slug: 'new-tag', name: { ar: 'وسم', en: 'Tag' } },
    }),
  adminUpdateTag: async (k) => {
    const [id] = [...k.db.tags.keys()];
    return (await admin(k, 'editor')).client.call('adminUpdateTag', {
      params: { id: id ?? '' },
      body: { slug: 'renamed-tag', name: { ar: 'وسم', en: 'Renamed' } },
    });
  },
  adminDeleteTag: async (k) => {
    const [id] = [...k.db.tags.keys()];
    return (await admin(k, 'editor')).client.call('adminDeleteTag', { params: { id: id ?? '' } });
  },

  adminListMedia: async (k) => (await admin(k)).client.call('adminListMedia', { query: {} }),
  adminCreateMediaUpload: async (k) =>
    (await admin(k, 'editor')).client.call('adminCreateMediaUpload', {
      body: { fileName: 'new.jpg', mimeType: 'image/jpeg', bytes: 1234 },
    }),
  adminCompleteMediaUpload: async (k) => {
    const a = await admin(k, 'editor');
    const { target, put } = await uploadToTarget(a, imageBlob(2048), 'new.png');
    expect(put.ok).toBe(true);
    return a.client.call('adminCompleteMediaUpload', {
      params: { id: target.mediaId },
      body: {
        altText: { en: 'New photo' },
        licenseStatus: 'pending-confirmation',
        licenseSource: 'Test',
      },
    });
  },
  adminUpdateMedia: async (k) => {
    const [id] = [...k.db.media.keys()];
    return (await admin(k, 'editor')).client.call('adminUpdateMedia', {
      params: { id: id ?? '' },
      body: { licenseStatus: 'confirmed', altText: { en: 'Edited alt', ar: 'نص بديل' } },
    });
  },
  adminDeleteMedia: async (k) => {
    const blocked = [...k.db.media.values()].find((m) => m.license.status === 'blocked');
    return (await admin(k, 'editor')).client.call('adminDeleteMedia', {
      params: { id: blocked?.id ?? '' },
    });
  },

  adminListUsers: async (k) =>
    (await admin(k)).client.call('adminListUsers', { query: { pageSize: 10 } }),
  adminUpdateUserStatus: async (k) =>
    (await admin(k)).client.call('adminUpdateUserStatus', {
      params: { id: uuid(USER_BASE + 1) },
      body: { status: 'suspended' },
    }),
  adminListAdmins: async (k) => (await admin(k)).client.call('adminListAdmins'),
  adminInviteAdmin: async (k) =>
    (await admin(k)).client.call('adminInviteAdmin', {
      body: { email: 'new.admin@amigurumi.test', displayName: 'New Admin', role: 'editor' },
    }),
  adminUpdateAdmin: async (k) =>
    (await admin(k)).client.call('adminUpdateAdmin', {
      params: { id: MOCK_IDS.editor },
      body: { role: 'analyst' },
    }),

  adminListBroadcasts: async (k) => (await admin(k)).client.call('adminListBroadcasts'),
  adminCreateBroadcast: async (k) =>
    (await admin(k, 'editor')).client.call('adminCreateBroadcast', {
      body: { title: 'Hello', body: 'World', audience: 'all', patternId: null, scheduledFor: null },
    }),
  adminSendBroadcast: async (k) =>
    (await admin(k, 'editor')).client.call('adminSendBroadcast', {
      params: { id: uuid(BROADCAST_BASE + 3) },
    }),
  adminCancelBroadcast: async (k) =>
    (await admin(k, 'editor')).client.call('adminCancelBroadcast', {
      params: { id: uuid(BROADCAST_BASE + 2) },
    }),
  adminAnalyticsOverview: async (k) =>
    (await admin(k, 'analyst')).client.call('adminAnalyticsOverview', { query: { range: '7d' } }),
  adminListAdPlacements: async (k) => (await admin(k)).client.call('adminListAdPlacements'),
  adminCreateAdPlacement: async (k) =>
    (await admin(k)).client.call('adminCreateAdPlacement', {
      body: {
        slot: 'reader-between-sections',
        provider: 'admob',
        format: 'banner',
        adUnitId: 'ca-app-pub-3940256099942544/6300978111',
        testMode: true,
        enabled: true,
        everyNth: null,
        reservedHeight: 100,
      },
    }),
  adminUpdateAdPlacement: async (k) =>
    (await admin(k)).client.call('adminUpdateAdPlacement', {
      params: { id: uuid(AD_BASE) },
      body: {
        slot: 'home-between-sections',
        provider: 'admob',
        format: 'banner',
        adUnitId: 'ca-app-pub-3940256099942544/6300978111',
        testMode: true,
        enabled: false,
        everyNth: null,
        reservedHeight: 120,
      },
    }),

  // ── Contract update 2 ────────────────────────────────────────────────
  verifyEmail: async (k) => {
    await registerNew(k);
    const mail = MockMailbox.latest('verify-email', 'new.reader@example.test');
    return k.client.call('verifyEmail', { body: { token: mail?.token ?? '' } });
  },
  resendVerification: async (k) => {
    await registerNew(k);
    return k.client.call('resendVerification');
  },
  uploadMyAvatar: async (k) =>
    (await reader(k)).client.callRaw('uploadMyAvatar', { upload: imageBlob(500, 'image/png') }),
  getMyAvatar: async (k) => {
    const r = await reader(k);
    await r.client.callRaw('uploadMyAvatar', { upload: imageBlob(500, 'image/webp') });
    return r.client.callRaw('getMyAvatar');
  },
  deleteMyAvatar: async (k) => (await reader(k)).client.call('deleteMyAvatar'),
  getMedia: (k) => k.client.callRaw('getMedia', { params: { id: mediaIdOf('elephant') } }),
  adminUploadMediaContent: async (k) => {
    const a = await admin(k, 'editor');
    const { put } = await uploadToTarget(a, imageBlob(300, 'image/jpeg'), 'x.jpg');
    expect(put.status).toBe(200);
    return put;
  },
  adminChangePassword: async (k) =>
    (await admin(k)).client.call('adminChangePassword', {
      body: { currentPassword: 'admin-password-1', newPassword: 'a-new-admin-password' },
    }),
  adminArchivePattern: async (k) =>
    (await admin(k, 'editor')).client.call('adminArchivePattern', { params: { id: ELLIE } }),
  adminGetSettings: async (k) => (await admin(k, 'analyst')).client.call('adminGetSettings'),
  adminUpdateSettings: async (k) =>
    (await admin(k)).client.call('adminUpdateSettings', {
      body: { minSupportedAppVersion: '0.2.0', voiceReaderEnabled: false },
    }),
  adminSetFeaturedPatterns: async (k) =>
    (await admin(k, 'editor')).client.call('adminSetFeaturedPatterns', {
      body: { patternIds: [BUNNY, ELLIE] },
    }),
  adminGetMedia: async (k) =>
    (await admin(k)).client.call('adminGetMedia', { params: { id: mediaIdOf('elephant') } }),

  // ── Contract update 3: My Notebook ───────────────────────────────────
  listNotebookNotes: async (k) =>
    (await reader(k)).client.call('listNotebookNotes', { query: { sort: 'due' } }),
  getNotebookSummary: async (k) => (await reader(k)).client.call('getNotebookSummary'),
  getNotebookNote: async (k) =>
    (await reader(k)).client.call('getNotebookNote', {
      params: { id: MOCK_IDS.demoNotebookDelivery },
    }),
  createNotebookNote: async (k) =>
    (await reader(k)).client.call('createNotebookNote', {
      body: { type: 'note', title: 'Hook sizes', body: '3 mm for amigurumi' },
    }),
  updateNotebookNote: async (k) => {
    const r = await reader(k);
    const note = await r.client.call('getNotebookNote', {
      params: { id: MOCK_IDS.demoNotebookDelivery },
    });
    return r.client.call('updateNotebookNote', {
      params: { id: note.id },
      body: { pinned: false, expectedUpdatedAt: note.updatedAt },
    });
  },
  archiveNotebookNote: async (k) =>
    (await reader(k)).client.call('archiveNotebookNote', {
      params: { id: MOCK_IDS.demoNotebookShopping },
    }),
  restoreNotebookNote: async (k) =>
    (await reader(k)).client.call('restoreNotebookNote', {
      params: { id: MOCK_IDS.demoNotebookArchived },
    }),
  deleteNotebookNote: async (k) =>
    (await reader(k)).client.call('deleteNotebookNote', {
      params: { id: MOCK_IDS.demoNotebookShopping },
    }),
} satisfies Record<OperationId, (kit: Kit) => Promise<unknown>>;

/** Operations that need a database without the third ad slot, so a new placement does not clash. */
function kitFor(id: OperationId): Kit {
  if (id !== 'adminCreateAdPlacement') return createKit();
  const trimmed = createSeed();
  trimmed.adPlacements = trimmed.adPlacements.filter((p) => p.slot !== 'reader-between-sections');
  return createKit({ seed: trimmed });
}

describe('mock adapter completeness', () => {
  it('implements all 101 operations of the route table', () => {
    const ids = routes.map((r) => r.operationId).sort();
    expect(ids).toHaveLength(101);
    expect(Object.keys(createHandlers()).sort()).toEqual(ids);
    expect(Object.keys(CASES).sort()).toEqual(ids);
    for (const handler of Object.values(createHandlers())) expect(typeof handler).toBe('function');
  });
});

describe('every operation answers with a contract-valid success body', () => {
  for (const route of routes) {
    it(route.operationId, async () => {
      const kit = kitFor(route.operationId);
      const run: (k: Kit) => Promise<unknown> = CASES[route.operationId];
      const body = await run(kit);
      expect(body).toBeDefined();
    });
  }
});
