import { describe, expect, it } from 'vitest';
import { BlockIdSchema } from '@amigurumi/article-schema';
import { ID_NODE_TYPES, newBlockId } from './ids.ts';
import { linkProblem, normalizeLinkInput } from './link.ts';
import {
  buildSaveRequest,
  contentSignature,
  nextRevision,
  withNextRevision,
} from './saveRequest.ts';
import { emptyForm, formToFields, validateForm } from './form.ts';
import { autosaveNote, saveIndicator } from './saveStatus.ts';
import { slugProblem, slugify } from './slug.ts';
import { sampleArticle } from '../testing/fixtures.ts';
import { editorSurfaceVars, previewCssVars } from './previewTheme.ts';
import { previewText } from './previewText.ts';

describe('block ids', () => {
  it('generates ids that satisfy the article schema and do not collide', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 2000; i += 1) {
      const id = newBlockId();
      expect(BlockIdSchema.safeParse(id).success, id).toBe(true);
      expect(id).toHaveLength(14);
      seen.add(id);
    }
    expect(seen.size).toBe(2000);
  });

  it('covers every identified node type of the schema', () => {
    expect([...ID_NODE_TYPES].sort()).toEqual(
      [
        'bulletList',
        'callout',
        'heading',
        'image',
        'listItem',
        'orderedList',
        'paragraph',
        'table',
        'tableCell',
        'tableHeader',
        'tableRow',
      ].sort(),
    );
  });
});

describe('slug', () => {
  it('slugifies English and Arabic titles to valid slugs', () => {
    expect(slugify('Badr & Anis: Step by Step!')).toBe('badr-anis-step-by-step');
    expect(slugify('  Hello   World  ')).toBe('hello-world');
    expect(slugify('باترون أميجرومي بدر وأنيس')).toBe('باترون-أميجرومي-بدر-وأنيس');
    expect(slugify('مَرْحَباً')).toBe('مرحبا');
    expect(slugify('!!!')).toBe('');
    for (const title of ['Badr & Anis', 'باترون أميجرومي', 'Dollie 2.0 (mini)']) {
      expect(slugProblem(slugify(title)), title).toBeNull();
    }
  });

  it('flags empty and malformed slugs', () => {
    expect(slugProblem('')).toBe('empty');
    expect(slugProblem('has space')).toBe('invalid');
    expect(slugProblem('double--hyphen')).toBe('invalid');
    expect(slugProblem('-leading')).toBe('invalid');
  });
});

describe('link input', () => {
  it('adds a protocol to bare domains and e-mail addresses', () => {
    expect(normalizeLinkInput('example.com/page')).toBe('https://example.com/page');
    expect(normalizeLinkInput('me@example.com')).toBe('mailto:me@example.com');
    expect(normalizeLinkInput('  https://a.example  ')).toBe('https://a.example');
  });

  it('only accepts http, https, mailto and tel', () => {
    expect(linkProblem('https://example.com')).toBeNull();
    expect(linkProblem('mailto:me@example.com')).toBeNull();
    expect(linkProblem('tel:+966500000000')).toBeNull();
    expect(linkProblem('javascript:alert(1)')).toBe('unsafe');
    expect(linkProblem('data:text/html,hi')).toBe('unsafe');
    expect(linkProblem('/relative/path')).toBe('unsafe');
    expect(linkProblem('   ')).toBe('empty');
  });
});

describe('revision handling', () => {
  it('sends expected + 1', () => {
    expect(nextRevision(7)).toBe(8);
    expect(withNextRevision(sampleArticle(3), 3).revision).toBe(4);
    expect(withNextRevision(sampleArticle(3), 3).content).toEqual(sampleArticle(3).content);
  });

  it('builds the smallest request: create, partial update, or nothing', () => {
    const article = sampleArticle(1);
    const form = emptyForm({
      title: 'T',
      slug: 't',
      categoryId: 'c',
      designerName: 'D',
    });
    const created = buildSaveRequest({
      patternId: null,
      form,
      article,
      expectedRevision: 0,
      saved: null,
    });
    expect(created.kind).toBe('create');
    if (created.kind === 'create') expect(created.body.article.revision).toBe(1);

    const saved = { fields: formToFields(form), contentSig: contentSignature(article) };
    expect(
      buildSaveRequest({ patternId: 'p', form, article, expectedRevision: 4, saved }).kind,
    ).toBe('none');

    form.summary = 'changed';
    const meta = buildSaveRequest({ patternId: 'p', form, article, expectedRevision: 4, saved });
    expect(meta).toEqual({ kind: 'update', body: { summary: 'changed', expectedRevision: 4 } });

    const forced = buildSaveRequest({
      patternId: 'p',
      form,
      article,
      expectedRevision: 4,
      saved,
      force: true,
    });
    expect(forced.kind === 'update' && forced.body.article?.revision).toBe(5);
    expect(forced.kind === 'update' && forced.body.title).toBe('T');
  });
});

describe('form validation', () => {
  it('requires title, slug, category and designer, and validates urls and credits', () => {
    const issues = validateForm(emptyForm());
    expect(issues.map((i) => i.field).sort()).toEqual([
      'categoryId',
      'designerName',
      'slug',
      'title',
    ]);

    const form = emptyForm({
      title: 'T',
      slug: 't',
      categoryId: 'c',
      designerName: 'D',
      designerUrl: 'javascript:alert(1)',
      credits: [
        { key: 'a', label: '', url: '' },
        { key: 'b', label: 'Source', url: 'not a url' },
      ],
    });
    const codes = validateForm(form).map((i) => `${i.field}:${i.code}`);
    expect(codes).toContain('designerUrl:url_invalid');
    expect(codes).toContain('credits:credit_label');
    expect(codes).toContain('credits:url_invalid');
  });
});

describe('save status', () => {
  it('ranks conflicts and errors above a clean state', () => {
    expect(saveIndicator({ saveState: 'idle', dirty: true, isNew: false })).toBe('unsaved');
    expect(saveIndicator({ saveState: 'saved', dirty: false, isNew: false })).toBe('saved');
    expect(saveIndicator({ saveState: 'idle', dirty: false, isNew: true })).toBe('new');
    expect(saveIndicator({ saveState: 'saving', dirty: true, isNew: false })).toBe('saving');
    expect(saveIndicator({ saveState: 'conflict', dirty: true, isNew: false })).toBe('conflict');
    expect(saveIndicator({ saveState: 'error', dirty: true, isNew: false })).toBe('error');
    expect(saveIndicator({ saveState: 'blocked', dirty: true, isNew: false })).toBe('blocked');
  });

  it('explains why autosave is off', () => {
    const base = { enabled: false, isNew: false, status: 'draft' as const, delayMs: 2500 };
    expect(autosaveNote({ ...base, enabled: true })).toBe('on');
    expect(autosaveNote({ ...base, isNew: true })).toBe('off-new');
    expect(autosaveNote({ ...base, status: 'published' })).toBe('off-published');
  });
});

describe('preview tokens', () => {
  it('sets the reading variables the mobile reader uses and the theme colours', () => {
    const vars = previewCssVars({
      theme: 'dark',
      locale: 'ar',
      fontSize: 20,
      lineSpacing: 'normal',
    });
    expect(vars['--ag-reading-size']).toBe('18.5px');
    expect(vars['--ag-reading-lh']).toBe('1.95');
    expect(vars['--ag-bg']?.toLowerCase()).toBe('#1b1415');
    expect(vars['--ag-font-reading']).toContain('Noto Sans Arabic');
    expect(vars['color-scheme']).toBe('dark');

    const en = previewCssVars({
      theme: 'sepia',
      locale: 'en',
      fontSize: 22,
      lineSpacing: 'normal',
    });
    expect(en['--ag-reading-size']).toBe('22px');
    expect(en['--ag-bg']?.toLowerCase()).toBe('#f3e7d0');
    expect(en['--ag-font-reading']).toContain('Newsreader');
  });

  it('gives the editing surface the article language typography', () => {
    expect(editorSurfaceVars('ar')['--ag-reading-size']).toBe('17.5px');
    expect(editorSurfaceVars('en')['--ag-reading-size']).toBe('19px');
  });

  it('writes reader chrome in the preview language, not the dashboard language', () => {
    expect(previewText('en', 'minutesRead', { n: 12 })).toBe('12 min read');
    expect(previewText('ar', 'minutesRead', { n: 12 })).toBe('١٢ د قراءة');
    expect(previewText('ar', 'callout.important')).toBe('مهم');
    expect(previewText('en', 'missing.key')).toBe('missing.key');
  });
});
