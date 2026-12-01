import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { parseArticle, resolveAnchor } from '@amigurumi/article-schema';
import {
  AdPlacementSchema,
  AnalyticsOverviewSchema,
  CategorySchema,
  HighlightSchema,
  ManagedUserSchema,
  MediaAssetSchema,
  NotebookNoteSchema,
  NotificationSchema,
  ReadingProgressSchema,
  ReminderSchema,
  StickyNoteSchema,
  TagSchema,
  UserSchema,
  AdminUserSchema,
  BroadcastSchema,
  type Category,
  type Tag,
} from '@amigurumi/contracts';
import { createMockDb } from './db.ts';
import { buildOverview } from './fixtures/analytics.ts';
import { createSeed } from './fixtures/index.ts';
import { PHOTOS } from './fixtures/photos.ts';
import { MOCK_IDS } from './ids.ts';
import { withoutOwner } from './handlers/util.ts';
import {
  managedUser,
  toAdminPattern,
  toDetail,
  toSummary,
  userView,
  adminView,
} from './handlers/views.ts';

const seed = createSeed();
const db = createMockDb(seed);

describe('fixtures', () => {
  it('every article passes parseArticle', () => {
    for (const p of seed.patterns) {
      expect(() => parseArticle(p.article), p.slug).not.toThrow();
    }
  });

  it('has 12+ published patterns per language plus drafts, scheduled and archived', () => {
    const published = (locale: string) =>
      seed.patterns.filter((p) => p.locale === locale && p.status === 'published').length;
    expect(published('ar')).toBeGreaterThanOrEqual(12);
    expect(published('en')).toBeGreaterThanOrEqual(12);
    for (const status of ['draft', 'scheduled', 'archived']) {
      expect(
        seed.patterns.some((p) => p.status === status),
        status,
      ).toBe(true);
    }
  });

  it('has two long patterns with 40+ top-level blocks', () => {
    const long = seed.patterns.filter((p) => p.article.content.content.length >= 40);
    expect(long.length).toBeGreaterThanOrEqual(2);
    for (const id of [MOCK_IDS.longArabicPattern, MOCK_IDS.longEnglishPattern]) {
      const p = seed.patterns.find((x) => x.id === id);
      expect(p?.article.content.content.length).toBeGreaterThanOrEqual(40);
    }
  });

  it('uses authentic Arabic and English instruction rows with stitch marks', () => {
    const ar = seed.patterns.find((p) => p.id === MOCK_IDS.longArabicPattern);
    const en = seed.patterns.find((p) => p.id === MOCK_IDS.longEnglishPattern);
    const json = (p: typeof ar) => JSON.stringify(p?.article);
    expect(json(ar)).toContain('الدورة 1: ');
    expect(json(ar)).toContain('6 غرز مفردة في حلقة سحرية');
    expect(json(en)).toContain('R1: ');
    expect(json(en)).toContain('"text":"inc"');
    expect(json(en)).toContain('"type":"stitch"');
  });

  it('block types cover heading, lists, table, callout and image', () => {
    const types = new Set(
      seed.patterns.flatMap((p) => p.article.content.content.map((b) => b.type)),
    );
    for (const t of [
      'heading',
      'paragraph',
      'bulletList',
      'orderedList',
      'table',
      'image',
      'callout',
    ]) {
      expect(types.has(t as never), t).toBe(true);
    }
  });

  it('parses media, taxonomy, people, broadcasts and ads with their contract schemas', () => {
    seed.media.forEach((m) => MediaAssetSchema.parse(m));
    for (const id of db.categories.keys()) {
      const view = toCategory(id);
      CategorySchema.parse(view);
    }
    for (const t of seed.tags) TagSchema.parse({ ...t, patternCount: 0 } satisfies Tag);
    seed.users.forEach((u) => {
      UserSchema.parse(userView(u));
      ManagedUserSchema.parse(managedUser(db, u));
    });
    seed.admins.forEach((a) => AdminUserSchema.parse(adminView(a)));
    seed.broadcasts.forEach((b) => BroadcastSchema.parse(b));
    seed.adPlacements.forEach((a) => {
      AdPlacementSchema.parse(a);
      expect(a.testMode).toBe(true);
    });
  });

  it('parses pattern views (summary, detail, admin) for every pattern', () => {
    for (const p of db.patterns.values()) {
      expect(toSummary(db, p).id).toBe(p.id);
      const detail = toDetail(db, p);
      expect(detail, p.slug).not.toBeNull();
      expect(toAdminPattern(db, p).media).toBeTruthy();
    }
  });

  it('parses the demo reader library with contract schemas', () => {
    const mine = <T extends { userId: string }>(rows: T[]) =>
      rows.filter((r) => r.userId === MOCK_IDS.demoUser);
    mine(seed.progress).forEach((r) => ReadingProgressSchema.parse(withoutOwner(r)));
    mine(seed.highlights).forEach((r) => HighlightSchema.parse(withoutOwner(r)));
    mine(seed.notes).forEach((r) => StickyNoteSchema.parse(withoutOwner(r)));
    mine(seed.reminders).forEach((r) => ReminderSchema.parse(withoutOwner(r)));
    mine(seed.notebookNotes).forEach((n) => NotebookNoteSchema.parse(withoutOwner(n)));
    // Every notebook reminder row points at a note of the same reader that carries that reminder.
    for (const reminder of mine(seed.reminders).filter((r) => r.notebookNoteId)) {
      const linked = seed.notebookNotes.find((n) => n.id === reminder.notebookNoteId);
      expect(linked?.userId).toBe(MOCK_IDS.demoUser);
      expect(linked?.reminder).toMatchObject({ date: reminder.date, time: reminder.time });
      expect(reminder.repeat).toBe('once');
    }
    mine(seed.notifications).forEach((r) => NotificationSchema.parse(withoutOwner(r)));
    expect(mine(seed.favorites).length).toBeGreaterThanOrEqual(5);
    expect(mine(seed.progress).some((p) => p.completedAt !== null)).toBe(true);
    expect(mine(seed.progress).some((p) => p.completedAt === null)).toBe(true);
  });

  it('seeded highlight and note anchors resolve exactly against their article', () => {
    for (const row of [...seed.highlights, ...seed.notes]) {
      const pattern = db.patterns.get(row.patternId);
      expect(pattern).toBeDefined();
      if (!pattern) continue;
      expect(resolveAnchor(pattern.article, row.anchor).status).toBe('exact');
    }
  });

  it('references only registered photographs and never the blocked hero in a pattern', () => {
    const files = new Set<string>(Object.values(PHOTOS).map((p) => p.file));
    const blocked = seed.media.filter((m) => m.license.status === 'blocked');
    expect(blocked).toHaveLength(1);
    const blockedId = blocked[0]?.id;
    for (const m of seed.media) {
      expect(files.has(m.fileName), m.fileName).toBe(true);
      expect(m.variants.map((v) => v.width)).toEqual([480, 960, 1440]);
    }
    for (const p of seed.patterns) {
      expect(p.coverMediaId).not.toBe(blockedId);
      expect(JSON.stringify(p.article)).not.toContain(blockedId ?? 'none');
    }
  });

  it('analytics overview is sample data and deterministic for 7d, 30d and 90d', () => {
    const now = new Date('2026-11-30T12:00:00Z');
    for (const [range, days] of [
      ['7d', 7],
      ['30d', 30],
      ['90d', 90],
    ] as const) {
      const a = buildOverview(range, now, seed.patterns, { opens: 0, completions: 0 });
      const b = buildOverview(range, now, seed.patterns, { opens: 0, completions: 0 });
      expect(AnalyticsOverviewSchema.parse(a).isSampleData).toBe(true);
      expect(a.daily).toHaveLength(days);
      expect(a).toEqual(b);
    }
  });

  it('seed is deterministic and every id is a valid UUID', () => {
    expect(createSeed()).toEqual(seed);
    const idKeys =
      /^(id|patternId|categoryId|coverMediaId|mediaId|userId|createdByAdminId|uploadedByAdminId)$/;
    const walk = (value: unknown, path: string): void => {
      if (Array.isArray(value)) {
        value.forEach((v, i) => {
          walk(v, `${path}.${i}`);
        });
      } else if (typeof value === 'object' && value !== null) {
        for (const [key, v] of Object.entries(value)) {
          if (idKeys.test(key) && typeof v === 'string') {
            expect(z.uuid().safeParse(v).success, `${path}.${key}`).toBe(true);
          } else walk(v, `${path}.${key}`);
        }
      }
    };
    walk({ ...seed, patterns: seed.patterns.map((p) => ({ ...p, article: null })) }, 'seed');
  });

  it('exports the well-known pattern ids and they match the fixtures', () => {
    const find = (id: string) => seed.patterns.find((p) => p.id === id);
    expect(find(MOCK_IDS.longArabicPattern)?.slug).toBe('ellie-elephant-ar');
    expect(find(MOCK_IDS.longEnglishPattern)?.slug).toBe('ellie-elephant');
    expect(find(MOCK_IDS.longDollArabicPattern)?.slug).toBe('lumi-baby-doll-ar');
    expect(find(MOCK_IDS.longDollEnglishPattern)?.slug).toBe('lumi-baby-doll');
    expect(find(MOCK_IDS.draftPattern)?.status).toBe('draft');
    expect(find(MOCK_IDS.scheduledPattern)?.status).toBe('scheduled');
    expect(find(MOCK_IDS.archivedPattern)?.status).toBe('archived');
    expect(seed.highlights.some((h) => h.id === MOCK_IDS.demoHighlight)).toBe(true);
    expect(seed.notes.some((n) => n.id === MOCK_IDS.demoNote)).toBe(true);
  });
});

function toCategory(id: string): Category {
  const c = db.categories.get(id);
  if (!c) throw new Error('missing category');
  return { ...c, patternCount: 0 };
}
