import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import { ArticleRenderer, selectionToAnchor } from '@amigurumi/article-renderer';
import {
  article,
  blockId,
  heading,
  paragraph,
  text,
  type ArticleDocument,
} from '@amigurumi/article-schema';
import type { Highlight, StickyNote } from '@amigurumi/contracts';
import { matchesAnnotation, resolveAnnotations } from './annotations.ts';
import { uuidv7 } from './uuid.ts';

const PATTERN_ID = '0197a1f0-0000-7000-8000-0000000000a1';
const NOW = '2026-11-30T10:00:00.000Z';

function build(
  rev: number,
  headText = 'R9: 10 sc, 3 inc, 18 sc, 3 inc, 8 sc (48)',
): ArticleDocument {
  return article(
    [
      heading('head', 2, 'Anis: the head'),
      paragraph('r9', [text('R9: ', ['bold']), text(headText.slice(4))]),
      paragraph(
        'eyes',
        'Place the safety eyes between rounds 11 and 12, leaving 4 stitches between them.',
      ),
    ],
    rev,
  );
}

function select(root: HTMLElement, blockSlug: string, from: number, to: number): Selection {
  const block = root.querySelector(`[data-block-id="${blockId(blockSlug)}"]`);
  if (!block) throw new Error('block missing');
  // Flatten the text nodes of the block so offsets are plain-text offsets (marks are ignored by the schema).
  const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) nodes.push(n as Text);
  const find = (offset: number): [Text, number] => {
    let seen = 0;
    for (const node of nodes) {
      const length = node.data.length;
      if (offset <= seen + length) return [node, offset - seen];
      seen += length;
    }
    throw new Error('offset out of range');
  };
  const [sn, so] = find(from);
  const [en, eo] = find(to);
  const range = document.createRange();
  range.setStart(sn, so);
  range.setEnd(en, eo);
  const selection = window.getSelection();
  if (!selection) throw new Error('no selection support');
  selection.removeAllRanges();
  selection.addRange(range);
  return selection;
}

describe('selection to anchor to annotation', () => {
  it('turns a real DOM selection into an anchor, saves it as a highlight and draws it', async () => {
    const doc = build(3);
    const wrapper = mount(ArticleRenderer, {
      props: { article: doc, locale: 'en' },
      attachTo: document.body,
    });
    const root = wrapper.element as HTMLElement;

    const anchor = selectionToAnchor(doc, select(root, 'r9', 4, 20), root);
    expect(anchor).not.toBeNull();
    if (!anchor) return;
    expect(anchor.quote).toBe('10 sc, 3 inc, 18');
    expect(anchor.articleRevision).toBe(3);

    const highlight: Highlight = {
      id: uuidv7(),
      patternId: PATTERN_ID,
      anchor,
      color: 'pink',
      createdAt: NOW,
    };
    const { rendered, entries } = resolveAnnotations(doc, [highlight], []);
    expect(entries[0]?.status).toBe('exact');
    expect(rendered).toHaveLength(1);

    await wrapper.setProps({ annotations: rendered });
    const mark = wrapper.get('mark.ag-annotation');
    expect(mark.text()).toBe('10 sc, 3 inc, 18');
    expect(mark.attributes('data-color')).toBe('pink');
    wrapper.unmount();
  });

  it('ignores a selection that spans two blocks', () => {
    const doc = build(1);
    const wrapper = mount(ArticleRenderer, {
      props: { article: doc, locale: 'en' },
      attachTo: document.body,
    });
    const root = wrapper.element as HTMLElement;
    const a = root.querySelector(`[data-block-id="${blockId('r9')}"]`)?.firstChild;
    const b = root.querySelector(`[data-block-id="${blockId('eyes')}"]`)?.firstChild;
    if (!a || !b) throw new Error('blocks missing');
    const range = document.createRange();
    range.setStart(a, 0);
    range.setEnd(b, 3);
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);
    expect(selectionToAnchor(doc, sel, root)).toBeNull();
    wrapper.unmount();
  });
});

describe('orphaned annotations', () => {
  const original = build(1);

  function anchorOf(slug: string, from: number, to: number) {
    const wrapper = mount(ArticleRenderer, {
      props: { article: original, locale: 'en' },
      attachTo: document.body,
    });
    const root = wrapper.element as HTMLElement;
    const anchor = selectionToAnchor(original, select(root, slug, from, to), root);
    wrapper.unmount();
    if (!anchor) throw new Error('no anchor');
    return anchor;
  }

  it('keeps relocated annotations on the article and never draws orphaned ones', () => {
    const kept = anchorOf('eyes', 6, 21); // "the safety eyes"
    const doomed = anchorOf('r9', 4, 20);
    const highlight: Highlight = {
      id: uuidv7(),
      patternId: PATTERN_ID,
      anchor: kept,
      color: 'yellow',
      createdAt: '2026-11-30T09:00:00.000Z',
    };
    const note: StickyNote = {
      id: uuidv7(),
      patternId: PATTERN_ID,
      anchor: doomed,
      body: 'Use a stitch marker at the first increase.',
      color: 'green',
      createdAt: NOW,
      updatedAt: NOW,
    };

    // The editor rewrites the R9 line and inserts text before the eyes sentence.
    const edited = article(
      [
        heading('head', 2, 'Anis: the head'),
        paragraph('r9', [text('R9: ', ['bold']), text('sc around, no increases (42)')]),
        paragraph(
          'eyes',
          'Important: place the safety eyes between rounds 11 and 12, leaving 4 stitches between them.',
        ),
      ],
      2,
    );

    const { entries, rendered } = resolveAnnotations(edited, [highlight], [note]);
    const byId = new Map(entries.map((e) => [e.id, e]));

    expect(byId.get(highlight.id)?.status).toBe('relocated');
    expect(rendered.map((r) => r.id)).toEqual([highlight.id]);
    expect(rendered[0]?.start).toBeGreaterThan(kept.start);

    const orphan = byId.get(note.id);
    expect(orphan?.status).toBe('orphaned');
    expect(orphan?.location).toBeNull();
    expect(orphan?.anchor.quote).toBe('10 sc, 3 inc, 18');
    expect(entries.at(-1)?.id).toBe(note.id); // orphans are listed last
  });

  it('searches quotes and note bodies', () => {
    const anchor = anchorOf('r9', 4, 20);
    const note: StickyNote = {
      id: uuidv7(),
      patternId: PATTERN_ID,
      anchor,
      body: 'Use a stitch marker',
      color: 'blue',
      createdAt: NOW,
      updatedAt: NOW,
    };
    const [entry] = resolveAnnotations(original, [], [note]).entries;
    if (!entry) throw new Error('entry missing');
    expect(matchesAnnotation(entry, 'MARKER')).toBe(true);
    expect(matchesAnnotation(entry, '3 inc')).toBe(true);
    expect(matchesAnnotation(entry, 'zzz')).toBe(false);
    expect(matchesAnnotation(entry, '  ')).toBe(true);
  });
});

describe('uuidv7', () => {
  it('produces valid, time-ordered version 7 ids', () => {
    const a = uuidv7(1_700_000_000_000);
    const b = uuidv7(1_700_000_001_000);
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(a < b).toBe(true);
    expect(uuidv7()).not.toBe(uuidv7());
  });
});
