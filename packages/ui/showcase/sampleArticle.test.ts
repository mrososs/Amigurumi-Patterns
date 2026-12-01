import { describe, expect, it } from 'vitest';
import { parseArticle, collectIdentifiedNodes, listTextBlocks } from '@amigurumi/article-schema';
import {
  ANNOTATION_SPECS,
  IMAGE_EARS_ID,
  IMAGE_STEP_ID,
  sampleAnnotations,
  sampleArticle,
  sampleMedia,
} from './data/sampleArticle.ts';

describe.each(['en', 'ar'] as const)('sample article (%s)', (locale) => {
  const doc = sampleArticle(locale);

  it('passes the strict article schema', () => {
    expect(() => parseArticle(doc)).not.toThrow();
  });

  it('exercises every block type and every callout variant', () => {
    const types = new Set(doc.content.content.map((block) => block.type));
    for (const type of [
      'heading',
      'paragraph',
      'bulletList',
      'orderedList',
      'table',
      'image',
      'callout',
    ]) {
      expect(types, type).toContain(type);
    }
    const variants = doc.content.content.flatMap((block) =>
      block.type === 'callout' ? [block.attrs.variant] : [],
    );
    expect(variants.sort()).toEqual(['important', 'tip', 'warning']);
  });

  it('uses stitch marks and both heading levels', () => {
    const json = JSON.stringify(doc);
    expect(json).toContain('"type":"stitch"');
    expect(json).toContain('"level":3');
    expect(json).toContain('"type":"link"');
  });

  it('has unique block ids', () => {
    const ids = collectIdentifiedNodes(doc.content).map((n) => n.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('resolves every annotation inside its block, in all five colours, as highlights and notes', () => {
    const annotations = sampleAnnotations(doc, locale);
    expect(annotations).toHaveLength(ANNOTATION_SPECS.length);
    const blocks = listTextBlocks(doc);
    for (const a of annotations) {
      const block = blocks.find((entry) => entry.id === a.blockId);
      expect(block, a.id).toBeDefined();
      expect(a.end).toBeGreaterThan(a.start);
      expect(a.end).toBeLessThanOrEqual(block?.text.length ?? 0);
    }
    expect(new Set(annotations.map((a) => a.color))).toEqual(
      new Set(['yellow', 'pink', 'green', 'blue', 'lilac']),
    );
    expect(new Set(annotations.map((a) => a.kind))).toEqual(new Set(['highlight', 'note']));
  });

  it('never overlaps two annotations in one block', () => {
    const annotations = sampleAnnotations(doc, locale);
    for (const a of annotations) {
      for (const b of annotations) {
        if (a.id !== b.id && a.blockId === b.blockId) {
          expect(a.end <= b.start || b.end <= a.start).toBe(true);
        }
      }
    }
  });
});

describe('sample media', () => {
  it('references both images and points at real files, or at missing ones on request', () => {
    const present = sampleMedia(false);
    for (const id of [IMAGE_STEP_ID, IMAGE_EARS_ID]) {
      expect(present[id]?.variants[0]?.url).toMatch(/^\/photos\/[\w-]+\.jpg$/u);
    }
    const missing = sampleMedia(true);
    expect(missing[IMAGE_STEP_ID]?.variants[0]?.url).toContain('missing');
    expect(missing[IMAGE_EARS_ID]?.variants[0]?.url).not.toBe(
      missing[IMAGE_STEP_ID]?.variants[0]?.url,
    );
  });

  it('only references register photos, never a blocked file', () => {
    const urls = Object.values(sampleMedia(false)).flatMap((m) => m.variants.map((v) => v.url));
    for (const url of urls) expect(url).not.toContain('BLOCKED');
  });
});
