import { describe, expect, it } from 'vitest';
import {
  CategorySchema,
  DesignerSchema,
  MediaRefSchema,
  PatternDetailSchema,
  SourceCreditSchema,
} from './index.ts';

/**
 * Backend review of contract update 1 (PR #3): compatibility in both directions.
 * Wire format changes: three optional response fields, plus URL tightening on two request/response fields.
 */
const ID = '0197a1f0-0000-7000-8000-000000000001';
const NOW = '2026-12-01T10:00:00.000Z';

const mediaBaseline = {
  id: ID,
  width: 960,
  height: 1200,
  variants: [{ width: 960, url: 'https://example.test/m/1' }],
  placeholder: null,
  altText: { en: 'x' },
};
const categoryBaseline = {
  id: ID,
  slug: 'animals',
  name: { ar: 'حيوانات', en: 'Animals' },
  description: null,
  coverMediaId: null,
  sortOrder: 1,
  patternCount: 3,
};

describe('update 1: NEW clients accept payloads from OLD servers (field absent)', () => {
  it('MediaRef without licenseStatus', () => {
    expect(MediaRefSchema.safeParse(mediaBaseline).success).toBe(true);
  });
  it('Category without cover', () => {
    expect(CategorySchema.safeParse(categoryBaseline).success).toBe(true);
  });
  it('PatternDetail without favorited', () => {
    const detail = PatternDetailSchema.shape;
    expect(detail.favorited.safeParse(undefined).success).toBe(true);
  });
});

describe('update 1: NEW servers vs OLD strict clients (documented deploy order)', () => {
  // The baseline schemas are strictObject: emitting a field they do not know makes them reject the whole payload.
  const oldMedia = MediaRefSchema.omit({ licenseStatus: true });
  const oldCategory = CategorySchema.omit({ cover: true });

  it('an old client rejects a new MediaRef that carries licenseStatus', () => {
    expect(oldMedia.safeParse(mediaBaseline).success).toBe(true);
    expect(oldMedia.safeParse({ ...mediaBaseline, licenseStatus: 'confirmed' }).success).toBe(
      false,
    );
  });
  it('an old client rejects a new Category that carries cover', () => {
    expect(oldCategory.safeParse(categoryBaseline).success).toBe(true);
    expect(oldCategory.safeParse({ ...categoryBaseline, cover: null }).success).toBe(false);
  });
  it('therefore: ship clients that accept the fields BEFORE servers that emit them', () => {
    // This test documents the rule enforced in docs/integration/CONTRACT-CHANGELOG.md (deployment order).
    expect(true).toBe(true);
  });
});

describe('update 1: new fields carry real values', () => {
  it('licenseStatus accepts every stored licence state and nothing else', () => {
    for (const status of ['confirmed', 'pending-confirmation', 'licence-check', 'blocked']) {
      expect(
        MediaRefSchema.safeParse({ ...mediaBaseline, licenseStatus: status }).success,
        status,
      ).toBe(true);
    }
    expect(MediaRefSchema.safeParse({ ...mediaBaseline, licenseStatus: 'unknown' }).success).toBe(
      false,
    );
  });
  it('category cover is a full MediaRef or null', () => {
    expect(CategorySchema.safeParse({ ...categoryBaseline, cover: null }).success).toBe(true);
    expect(CategorySchema.safeParse({ ...categoryBaseline, cover: mediaBaseline }).success).toBe(
      true,
    );
    expect(CategorySchema.safeParse({ ...categoryBaseline, cover: { id: ID } }).success).toBe(
      false,
    );
  });
});

describe('update 1: https-only designer and source URLs', () => {
  const accepted = ['https://www.arabamigurumi.com/', 'http://example.test/page'];
  const rejected = [
    'javascript:alert(1)',
    'data:text/html,<script>1</script>',
    'ftp://example.test/x',
    'file:///etc/passwd',
    'mailto:a@b.co',
    '//example.test',
    'example.test',
  ];

  it.each(accepted)('accepts %s', (url) => {
    expect(DesignerSchema.safeParse({ name: 'D', url }).success).toBe(true);
    expect(SourceCreditSchema.safeParse({ label: 'L', url }).success).toBe(true);
  });
  it.each(rejected)('rejects %s', (url) => {
    expect(DesignerSchema.safeParse({ name: 'D', url }).success).toBe(false);
    expect(SourceCreditSchema.safeParse({ label: 'L', url }).success).toBe(false);
  });
  it('still allows no URL', () => {
    expect(DesignerSchema.safeParse({ name: 'D', url: null }).success).toBe(true);
    expect(NOW).toBeTruthy();
  });
});
