import { describe, expect, it } from 'vitest';
import {
  article,
  createAnchor,
  estimateReadingMinutes,
  extractToc,
  heading,
  isSafeUrl,
  listTextBlocks,
  orderedList,
  paragraph,
  parseArticle,
  resolveAnchor,
  safeParseArticle,
  text,
} from './index.ts';

const instructions = article([
  heading('materials', 2, 'Materials and tools'),
  paragraph('intro', 'Cotton yarn, a 2.5 mm hook and safety eyes.'),
  heading('head', 2, 'الرأس'),
  orderedList('rounds', [
    ['r1', 'R1: 6 sc in a magic ring (6)'],
    ['r2', 'R2: inc in every stitch (12)'],
    ['r3', 'R3: (sc, inc) x6 (18)'],
  ]),
]);

describe('article schema', () => {
  it('accepts a well-formed document', () => {
    expect(() => parseArticle(instructions)).not.toThrow();
  });

  it('rejects unknown node types and attributes (no raw HTML, no scripts)', () => {
    const withScript = structuredClone(instructions) as unknown as {
      content: { content: unknown[] };
    };
    withScript.content.content.push({ type: 'rawHtml', html: '<script>alert(1)</script>' });
    expect(safeParseArticle(withScript).success).toBe(false);

    const withExtraAttr = structuredClone(instructions) as unknown as {
      content: { content: { attrs: Record<string, unknown> }[] };
    };
    const first = withExtraAttr.content.content[0];
    if (first) first.attrs.onclick = 'alert(1)';
    expect(safeParseArticle(withExtraAttr).success).toBe(false);
  });

  it.each(['javascript:alert(1)', 'data:text/html,<script>1</script>', 'vbscript:x', '/relative'])(
    'rejects unsafe link %s',
    (href) => {
      expect(isSafeUrl(href)).toBe(false);
      const doc = article([
        paragraph('link', [
          { type: 'text', text: 'click', marks: [{ type: 'link', attrs: { href } }] },
        ]),
      ]);
      expect(safeParseArticle(doc).success).toBe(false);
    },
  );

  it('accepts https and mailto links', () => {
    expect(isSafeUrl('https://www.arabamigurumi.com/')).toBe(true);
    expect(isSafeUrl('mailto:hello@example.com')).toBe(true);
  });

  it('rejects duplicate block ids', () => {
    const dup = article([paragraph('same', 'one'), paragraph('same', 'two')]);
    expect(safeParseArticle(dup).success).toBe(false);
  });

  it('requires alt text on images', () => {
    const doc = article([
      {
        type: 'image',
        attrs: { id: 'b_image001', mediaId: '0197a1f0-0000-7000-8000-000000000001', alt: '' },
      },
    ]);
    expect(safeParseArticle(doc).success).toBe(false);
  });

  it('builds a table of contents and reading time from mixed Arabic and English text', () => {
    expect(extractToc(instructions).map((t) => t.text)).toEqual(['Materials and tools', 'الرأس']);
    expect(estimateReadingMinutes(instructions)).toBe(1);
  });

  it('keeps stitch counts as plain text so offsets stay stable', () => {
    const doc = article([paragraph('p1', [text('R2: '), text('inc', ['stitch']), text(' (12)')])]);
    expect(listTextBlocks(doc)[0]?.text).toBe('R2: inc (12)');
  });
});

describe('annotation anchors', () => {
  function must<T>(value: T | null | undefined): T {
    if (value === null || value === undefined) throw new Error('expected a value');
    return value;
  }
  const blockStartingWith = (prefix: string) =>
    must(listTextBlocks(instructions).find((b) => b.text.startsWith(prefix)));

  it('resolves an unchanged document exactly', () => {
    const block = blockStartingWith('R2');
    const anchor = must(createAnchor(instructions, block.id, 4, 23));
    expect(anchor.quote).toBe('inc in every stitch');
    expect(resolveAnchor(instructions, anchor)).toMatchObject({ status: 'exact' });
  });

  it('follows the quote when text before it is edited in the same block', () => {
    const block = blockStartingWith('R2');
    const anchor = must(createAnchor(instructions, block.id, 4, 23));
    const edited = article(
      [
        heading('materials', 2, 'Materials and tools'),
        paragraph('intro', 'Cotton yarn, a 2.5 mm hook and safety eyes.'),
        heading('head', 2, 'الرأس'),
        orderedList('rounds', [
          ['r1', 'R1: 6 sc in a magic ring (6)'],
          ['r2', 'Round 2: inc in every stitch (12)'],
          ['r3', 'R3: (sc, inc) x6 (18)'],
        ]),
      ],
      2,
    );
    const resolved = resolveAnchor(edited, anchor);
    expect(resolved.status).toBe('relocated');
    if (resolved.status === 'relocated') {
      const edit = must(listTextBlocks(edited).find((b) => b.id === resolved.blockId));
      expect(edit.text.slice(resolved.start, resolved.end)).toBe('inc in every stitch');
    }
  });

  it('follows a quote that moved to another block when context still agrees', () => {
    const block = blockStartingWith('R3');
    const anchor = must(createAnchor(instructions, block.id, 0, block.text.length));
    const moved = article([
      heading('materials', 2, 'Materials and tools'),
      orderedList('rounds', [
        ['r1', 'R1: 6 sc in a magic ring (6)'],
        ['r2', 'R2: inc in every stitch (12)'],
      ]),
      paragraph('r3moved', block.text),
    ]);
    const resolved = resolveAnchor(moved, anchor);
    expect(resolved).toMatchObject({ status: 'relocated' });
  });

  it('orphans an annotation when its text is deleted instead of guessing', () => {
    const block = blockStartingWith('R2');
    const anchor = must(createAnchor(instructions, block.id, 4, 23));
    const deleted = article([
      heading('materials', 2, 'Materials and tools'),
      orderedList('rounds', [
        ['r1', 'R1: 6 sc in a magic ring (6)'],
        ['r2', 'R2: dec evenly (6)'],
      ]),
    ]);
    expect(resolveAnchor(deleted, anchor)).toEqual({ status: 'orphaned', reason: 'quote-missing' });
  });

  it('refuses to attach to a repeated phrase it cannot disambiguate', () => {
    const base = article([
      paragraph('a', 'Repeat from * to end of round.'),
      paragraph('b', 'Fasten off. Repeat from * to end of round.'),
    ]);
    const anchor = must(createAnchor(base, 'b_a_______', 0, 6));
    const rewritten = article([
      paragraph('x', 'Work evenly. Repeat from * to end of round.'),
      paragraph('y', 'Then repeat from * to end of round.'),
    ]);
    const resolved = resolveAnchor(rewritten, anchor);
    expect(resolved.status).toBe('orphaned');
  });

  it('reports a missing block as block-missing', () => {
    const block = blockStartingWith('R1');
    const anchor = must(createAnchor(instructions, block.id, 0, block.text.length));
    const rewritten = article([paragraph('only', 'Completely different pattern text.')]);
    expect(resolveAnchor(rewritten, anchor)).toEqual({
      status: 'orphaned',
      reason: 'block-missing',
    });
  });

  it('works with Arabic text (UTF-16 offsets)', () => {
    const doc = article([paragraph('ar', 'تزايد في الكل (12) ثم اربطي الخيط')]);
    const anchor = must(createAnchor(doc, 'b_ar______', 0, 14));
    expect(anchor.quote).toBe('تزايد في الكل ');
    expect(resolveAnchor(doc, anchor).status).toBe('exact');
  });
});
