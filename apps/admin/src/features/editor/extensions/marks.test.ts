import { afterEach, describe, expect, it } from 'vitest';
import type { Editor, JSONContent } from '@tiptap/core';
import { editorJsonToArticle } from '../model/toArticle.ts';
import { checkArticle } from '../model/issues.ts';
import { IMAGE_ID } from '../testing/fixtures.ts';
import { checkEditor, createTestEditor, docJson, idsOf, settle } from '../testing/testEditor.ts';
import { sanitizePastedHtml } from './paste.ts';
import { findStitchRanges } from './stitch.ts';

let editor: Editor | undefined;
async function make(content?: JSONContent | string): Promise<Editor> {
  editor = await createTestEditor(content);
  return editor;
}
afterEach(() => {
  editor?.destroy();
  editor = undefined;
});

const marksOf = (ed: Editor): string[][] =>
  (docJson(ed).content?.[0]?.content ?? []).map((n) => (n.marks ?? []).map((m) => m.type));

describe('stitch mark', () => {
  it('toggles on a selection, round-trips into the article and toggles off', async () => {
    const ed = await make('<p>R2: inc in every stitch</p>');
    ed.commands.setTextSelection({ from: 5, to: 8 });
    expect(ed.isActive('stitch')).toBe(false);
    ed.commands.toggleStitch();
    expect(ed.isActive('stitch')).toBe(true);
    expect(marksOf(ed)).toContainEqual(['stitch']);

    const check = checkEditor(ed);
    expect(check.valid).toBe(true);
    if (check.valid) {
      const first = check.article.content.content[0];
      expect(
        first?.type === 'paragraph' &&
          first.content?.some((n) => n.type === 'text' && n.marks?.[0]?.type === 'stitch'),
      ).toBe(true);
    }

    ed.commands.toggleStitch();
    expect(ed.isActive('stitch')).toBe(false);
    expect(marksOf(ed).flat()).not.toContain('stitch');
  });

  it('renders the editor DOM with the shared stitch class', async () => {
    const ed = await make('<p>inc</p>');
    ed.commands.selectAll();
    ed.commands.toggleStitch();
    expect(ed.view.dom.querySelector('span.ag-stitch[data-stitch]')?.textContent).toBe('inc');
  });

  it('finds abbreviations and counts in English and Arabic rows', () => {
    const text = (s: string) => findStitchRanges(s).map((r) => s.slice(r.from, r.to));
    expect(text('R1: 6 sc in a magic ring')).toEqual(['R1', '6 sc']);
    expect(text('R2: inc in every stitch (12)')).toEqual(['R2', 'inc', '(12)']);
    expect(text('(sc, inc) *6 (18)')).toEqual(['sc', 'inc', '*6', '(18)']);
    expect(text('sl st, ch 3, dec')).toEqual(['sl st', 'ch', 'dec']);
    expect(text('الصف ٣: ( حشو ، تزايد ) *6 (١٨)')).toEqual(['حشو', 'تزايد', '*6', '(١٨)']);
    // not inside ordinary words
    expect(text('crochet increase decorate scarf')).toEqual([]);
  });

  it('wraps the abbreviations in the selection, or in the whole block when collapsed', async () => {
    const ed = await make('<p>R2: inc in every stitch (12)</p><p>2 sc</p>');
    ed.commands.setTextSelection(3);
    expect(ed.commands.wrapStitches()).toBe(true);
    const first = (docJson(ed).content?.[0]?.content ?? [])
      .filter((n) => n.marks?.some((m) => m.type === 'stitch'))
      .map((n) => n.text);
    expect(first).toEqual(['R2', 'inc', '(12)']);
    const second = docJson(ed).content?.[1]?.content ?? [];
    expect(second.some((n) => n.marks?.some((m) => m.type === 'stitch'))).toBe(false);
    expect(checkEditor(ed).valid).toBe(true);
  });

  it('does nothing when there is nothing to mark', async () => {
    const ed = await make('<p>plain words only</p>');
    expect(ed.commands.wrapStitches()).toBe(false);
  });
});

describe('image node', () => {
  it('has no src and requires alt text', async () => {
    const ed = await make('<p>Intro</p>');
    expect(ed.commands.insertImage({ mediaId: IMAGE_ID, alt: '' })).toBe(false);
    expect(ed.commands.insertImage({ mediaId: IMAGE_ID, alt: '   ' })).toBe(false);
    expect(ed.commands.insertImage({ mediaId: 'not-a-uuid', alt: 'Photo' })).toBe(false);
    expect(JSON.stringify(docJson(ed))).not.toContain('"image"');

    expect(
      ed.commands.insertImage({ mediaId: IMAGE_ID, alt: ' Finished doll ', caption: 'Badr' }),
    ).toBe(true);
    const image = docJson(ed).content?.find((n) => n.type === 'image');
    expect(image?.attrs).toMatchObject({
      mediaId: IMAGE_ID,
      alt: 'Finished doll',
      caption: 'Badr',
    });
    expect(image?.attrs).not.toHaveProperty('src');
    expect(JSON.stringify(docJson(ed))).not.toContain('src');
    expect(checkEditor(ed).valid).toBe(true);
  });

  it('turns an image whose alt text was cleared into a reported problem', async () => {
    const ed = await make('<p>Intro</p>');
    ed.commands.insertImage({ mediaId: IMAGE_ID, alt: 'Photo' });
    let pos = -1;
    ed.state.doc.descendants((node, p) => {
      if (node.type.name === 'image') pos = p;
    });
    ed.view.dispatch(
      ed.state.tr.setNodeMarkup(pos, undefined, { ...ed.state.doc.nodeAt(pos)?.attrs, alt: '' }),
    );
    const check = checkEditor(ed);
    expect(check.valid).toBe(false);
    expect(check.issues[0]).toMatchObject({ code: 'image_alt' });
    expect(check.issues[0]?.blockId).toMatch(/^b_/u);
  });

  it('does not accept images from pasted HTML (no remote src can enter)', async () => {
    const ed = await make('<p>Intro</p>');
    ed.commands.focus('end');
    ed.view.pasteHTML('<p><img src="https://evil.example/x.png" alt="x"></p>');
    await settle();
    expect(JSON.stringify(docJson(ed))).not.toContain('evil.example');
    expect(docJson(ed).content?.some((n) => n.type === 'image')).toBe(false);
  });

  it('inserts after the enclosing block when the caret is inside a table cell', async () => {
    const ed = await make('<table><tr><td>cell</td></tr></table>');
    ed.commands.setTextSelection(4);
    expect(ed.isActive('table')).toBe(true);
    expect(ed.commands.insertImage({ mediaId: IMAGE_ID, alt: 'Photo' })).toBe(true);
    const types = (docJson(ed).content ?? []).map((n) => n.type);
    expect(types[0]).toBe('table');
    expect(types).toContain('image');
    expect(checkEditor(ed).valid).toBe(true);
  });
});

describe('callout node', () => {
  it('wraps, switches variant and unwraps', async () => {
    const ed = await make('<p>Place the eyes between rounds 11 and 12.</p>');
    ed.commands.setTextSelection(3);
    ed.commands.toggleCallout('warning');
    expect(ed.isActive('callout', { variant: 'warning' })).toBe(true);
    ed.commands.toggleCallout('tip');
    expect(ed.isActive('callout', { variant: 'tip' })).toBe(true);
    expect(ed.view.dom.querySelector('aside.ag-callout--tip')).not.toBeNull();
    expect(checkEditor(ed).valid).toBe(true);
    ed.commands.toggleCallout('tip');
    expect(ed.isActive('callout')).toBe(false);
  });

  it('adds a callout after the table when the caret is in a cell', async () => {
    const ed = await make('<table><tr><td>cell</td></tr></table>');
    ed.commands.setTextSelection(4);
    expect(ed.commands.toggleCallout('important')).toBe(true);
    const types = (docJson(ed).content ?? []).map((n) => n.type);
    expect(types).toContain('callout');
    expect(types.indexOf('callout')).toBeGreaterThan(types.indexOf('table'));
    expect(checkEditor(ed).valid).toBe(true);
  });
});

describe('tables', () => {
  it('inserts with a header row and supports row and column commands within the schema', async () => {
    const ed = await make('<p>Before</p>');
    ed.commands.focus('end');
    expect(ed.commands.insertTable({ rows: 2, cols: 2, withHeaderRow: true })).toBe(true);
    ed.commands.addRowAfter();
    ed.commands.addColumnAfter();
    ed.commands.toggleHeaderRow();
    ed.commands.deleteColumn();
    const table = docJson(ed).content?.find((n) => n.type === 'table');
    expect(table?.content?.length).toBe(3);
    expect(checkEditor(ed).valid).toBe(true);
    const ids = idsOf(docJson(ed));
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('NFC normalisation', () => {
  const decomposed = 'café'; // e + combining acute
  const composed = 'café';

  it('normalises pasted HTML text', () => {
    expect(sanitizePastedHtml(`<p>${decomposed}</p>`)).toContain(composed);
    expect(sanitizePastedHtml(`<p>${decomposed}</p>`)).not.toContain('́');
  });

  it('normalises pasted plain text and the exported article', async () => {
    const ed = await make('<p>x</p>');
    ed.commands.focus('end');
    ed.view.pasteText(decomposed);
    await settle();
    const article = editorJsonToArticle(
      {
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            attrs: { id: 'b_nfcnfcnfc01' },
            content: [{ type: 'text', text: `typed ${decomposed}` }],
          },
        ],
      },
      1,
    );
    const para = article.content.content[0] as { content: { text: string }[] };
    expect(para.content[0]?.text).toBe(`typed ${composed}`);
    expect(JSON.stringify(docJson(ed))).not.toContain('́');
    expect(checkArticle(article).valid).toBe(true);
  });

  it('keeps Arabic text, diacritics and digits unchanged by normalisation', () => {
    const arabic = 'الصف ٣: حَشْو (١٨)';
    expect(arabic.normalize('NFC')).toBe(arabic);
    expect(sanitizePastedHtml(`<p>${arabic}</p>`)).toContain(arabic);
  });
});

describe('paste sanitiser', () => {
  it('drops scripts, handlers, ids, classes, spans and colspans, keeps the allowed structure', () => {
    const html = sanitizePastedHtml(
      [
        '<div class="x" onclick="evil()" id="y" data-id="b_forged000001">',
        '<script>alert(1)</script><style>p{}</style>',
        '<h1 style="color:red">Title</h1>',
        '<p dir="rtl" lang="ar">مرحبا <a href="javascript:alert(1)">bad</a> <a href="https://ok.example" onclick="evil()" target="_blank">ok</a></p>',
        '<table><tr><td colspan="2" style="width:4px">c</td></tr></table>',
        '<ol start="3"><li>x</li></ol>',
        '</div>',
      ].join(''),
    );
    expect(html).not.toMatch(
      /script|alert|onclick|evil|class=|id=|data-id|style|colspan|<h1|target=/u,
    );
    expect(html).toContain('<h2>Title</h2>');
    expect(html).toContain('dir="rtl"');
    expect(html).toContain('<a href="https://ok.example">ok</a>');
    expect(html).toContain('<ol start="3">');
    expect(html).toContain('bad');
  });

  it('keeps bold and italic from word processors that use font styles', () => {
    const html = sanitizePastedHtml('<span style="font-weight:700;color:red">b</span>');
    expect(html).toContain('font-weight:700');
    expect(html).not.toContain('color');
  });
});
