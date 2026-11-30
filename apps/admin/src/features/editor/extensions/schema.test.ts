import { afterEach, describe, expect, it } from 'vitest';
import type { Editor, JSONContent } from '@tiptap/core';
import { BlockIdSchema, parseArticle, safeParseArticle } from '@amigurumi/article-schema';
import { editorJsonToArticle } from '../model/toArticle.ts';
import { checkArticle } from '../model/issues.ts';
import { checkEditor, createTestEditor, docJson, idsOf, settle } from '../testing/testEditor.ts';

const MEDIA_ID = '0194a2c0-7b1e-7c3a-9d52-3f8a1c0b2e47';

let editor: Editor | undefined;
async function make(content?: JSONContent | string): Promise<Editor> {
  editor = await createTestEditor(content);
  return editor;
}
afterEach(() => {
  editor?.destroy();
  editor = undefined;
});

function blocks(ed: Editor): JSONContent[] {
  return docJson(ed).content ?? [];
}

describe('editor output validates against the shared article schema', () => {
  it('produces a valid document for every supported node and mark', async () => {
    const ed = await make({
      type: 'doc',
      content: [
        { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'المواد' }] },
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'R2: ' },
            { type: 'text', text: 'inc', marks: [{ type: 'stitch' }] },
            { type: 'text', text: ' ' },
            { type: 'text', text: 'bold', marks: [{ type: 'bold' }, { type: 'italic' }] },
            { type: 'hardBreak' },
            {
              type: 'text',
              text: 'link',
              marks: [{ type: 'link', attrs: { href: 'https://example.com/a' } }],
            },
          ],
        },
        {
          type: 'bulletList',
          content: [
            {
              type: 'listItem',
              content: [{ type: 'paragraph', content: [{ type: 'text', text: 'one' }] }],
            },
          ],
        },
        {
          type: 'orderedList',
          content: [
            {
              type: 'listItem',
              content: [{ type: 'paragraph', content: [{ type: 'text', text: 'first' }] }],
            },
          ],
        },
        {
          type: 'table',
          content: [
            {
              type: 'tableRow',
              content: [
                {
                  type: 'tableHeader',
                  content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Round' }] }],
                },
                {
                  type: 'tableCell',
                  content: [{ type: 'paragraph', content: [{ type: 'text', text: '(12)' }] }],
                },
              ],
            },
          ],
        },
        {
          type: 'callout',
          attrs: { variant: 'warning' },
          content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Careful' }] }],
        },
        { type: 'image', attrs: { mediaId: MEDIA_ID, alt: 'Finished doll', caption: 'Badr' } },
      ],
    });
    await settle();
    const check = checkEditor(ed, 3);
    expect(check.valid, JSON.stringify(check.issues)).toBe(true);
    if (check.valid) {
      expect(check.article.schemaVersion).toBe(1);
      expect(check.article.revision).toBe(3);
      expect(() => parseArticle(check.article)).not.toThrow();
    }
  });

  it('assigns a well-formed id to every identified node', async () => {
    const ed = await make(
      '<h2>A</h2><p>b</p><ul><li><p>c</p></li></ul><table><tr><td>d</td></tr></table>',
    );
    const ids = idsOf(docJson(ed));
    expect(ids.length).toBeGreaterThanOrEqual(8);
    for (const id of ids) expect(BlockIdSchema.safeParse(id).success, id).toBe(true);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('omits attributes the schema does not know (list type, table spans, link target)', async () => {
    const ed = await make(
      '<ol start="1"><li>x</li></ol><table><tr><th colspan="1">h</th></tr></table><p><a href="https://example.com">l</a></p>',
    );
    const candidate = editorJsonToArticle(docJson(ed), 1);
    expect(JSON.stringify(candidate)).not.toMatch(/colspan|colwidth|"target"|"rel"|"type":"1"/u);
    expect(checkArticle(candidate).valid).toBe(true);
  });

  it('drops blank top-level paragraphs but keeps the document valid', async () => {
    const ed = await make('<p>text</p><p></p><p></p>');
    const candidate = editorJsonToArticle(docJson(ed), 1);
    expect(candidate.content.content).toHaveLength(1);
    expect(checkArticle(candidate).valid).toBe(true);
  });

  it('reports an empty article instead of producing an invalid one silently', async () => {
    const ed = await make();
    const check = checkEditor(ed);
    expect(check.valid).toBe(false);
    expect(check.issues[0]?.code).toBe('empty');
  });
});

describe('stable block ids', () => {
  it('keeps the first id when a block is split mid-text and issues a new one for the second half', async () => {
    const ed = await make('<p>HelloWorld</p>');
    const [original] = idsOf(docJson(ed));
    ed.commands.setTextSelection(6);
    ed.commands.splitBlock();
    await settle();
    const ids = idsOf(docJson(ed));
    expect(ids).toHaveLength(2);
    expect(ids[0]).toBe(original);
    expect(ids[1]).not.toBe(original);
    expect(BlockIdSchema.safeParse(ids[1]).success).toBe(true);
  });

  it('keeps the id when Enter is pressed at the end of a block', async () => {
    const ed = await make('<p>Hello</p>');
    const [original] = idsOf(docJson(ed));
    ed.commands.focus('end');
    ed.commands.splitBlock();
    const ids = idsOf(docJson(ed));
    expect(ids[0]).toBe(original);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('keeps exactly one block with the original id when the caret is at the start', async () => {
    const ed = await make('<p>Hello</p>');
    const [original] = idsOf(docJson(ed));
    ed.commands.setTextSelection(1);
    ed.commands.splitBlock();
    const ids = idsOf(docJson(ed));
    expect(ids.filter((id) => id === original)).toHaveLength(1);
    expect(new Set(ids).size).toBe(2);
  });

  it('keeps the first id when two blocks are merged', async () => {
    const ed = await make('<p>One</p><p>Two</p>');
    const [first] = idsOf(docJson(ed));
    ed.commands.setTextSelection(6);
    ed.commands.joinBackward();
    const json = docJson(ed);
    expect(blocks(ed)).toHaveLength(1);
    expect(idsOf(json)).toEqual([first]);
  });

  it('does not reassign ids on ordinary typing and formatting', async () => {
    const ed = await make('<h2>Title</h2><p>Body</p>');
    const before = idsOf(docJson(ed));
    ed.commands.focus('end');
    ed.commands.insertContent(' more');
    ed.commands.selectAll();
    ed.commands.toggleBold();
    ed.commands.undo();
    expect(idsOf(docJson(ed))).toEqual(before);
  });

  it('issues a fresh id to a duplicated block', async () => {
    const ed = await make('<p>Original</p>');
    const [original] = idsOf(docJson(ed));
    const copy = structuredClone(blocks(ed)[0]);
    ed.commands.insertContentAt(ed.state.doc.content.size, copy as JSONContent);
    await settle();
    const ids = idsOf(docJson(ed));
    expect(ids).toHaveLength(2);
    expect(ids[0]).toBe(original);
    expect(ids[1]).not.toBe(original);
  });

  it('gives pasted blocks fresh ids and ignores ids that arrive in pasted HTML', async () => {
    const ed = await make('<p>Existing</p>');
    const [original] = idsOf(docJson(ed));
    ed.commands.focus('end');
    ed.view.pasteHTML(
      `<p data-id="${original}">Same id</p><p data-id="b_attackerid1">Foreign id</p>`,
    );
    await settle();
    const ids = idsOf(docJson(ed));
    expect(ids.length).toBeGreaterThanOrEqual(2);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).not.toContain('b_attackerid1');
    for (const id of ids) expect(BlockIdSchema.safeParse(id).success).toBe(true);
    expect(checkEditor(ed).valid).toBe(true);
  });
});

describe('disallowed content cannot be produced', () => {
  it('turns script, javascript: links, images, nested lists, h1 and code into allowed nodes only', async () => {
    const ed = await make('<p>start</p>');
    ed.commands.focus('end');
    ed.view.pasteHTML(
      [
        '<script>alert(1)</script>',
        '<h1>Big title</h1>',
        '<h4>Small</h4>',
        '<p><a href="javascript:alert(1)" onclick="evil()">bad link</a></p>',
        '<p><a href="https://ok.example/x">good link</a></p>',
        '<p><img src="https://evil.example/x.png" onerror="evil()"></p>',
        '<object data="https://evil.example/x"></object>',
        '<pre><code>code()</code></pre>',
        '<blockquote>quote</blockquote>',
        '<p style="color:red" class="x" id="y">styled <u>under</u> <s>struck</s></p>',
        '<ul><li>outer<ul><li>inner</li></ul></li></ul>',
        '<hr>',
      ].join(''),
    );
    await settle();

    const json = JSON.stringify(docJson(ed));
    expect(json).not.toMatch(
      /alert|evil|javascript:|codeBlock|blockquote|horizontalRule|underline|"strike"/u,
    );
    expect(json).not.toContain('"level":1');
    expect(json).not.toContain('"level":4');
    expect(json).toContain('https://ok.example/x');

    // Lists never nest: no listItem contains a list.
    const nested = (n: JSONContent): boolean =>
      n.type === 'listItem'
        ? (n.content ?? []).some((c) => c.type !== 'paragraph')
        : (n.content ?? []).some(nested);
    expect(nested(docJson(ed))).toBe(false);

    const check = checkEditor(ed);
    expect(check.valid, JSON.stringify(check.issues)).toBe(true);
  });

  it('has no commands for the disabled nodes and marks', async () => {
    const ed = await make('<p>text</p>');
    const commands = ed.commands as unknown as Record<string, unknown>;
    for (const name of [
      'toggleCodeBlock',
      'toggleBlockquote',
      'setHorizontalRule',
      'toggleStrike',
      'toggleUnderline',
      'toggleCode',
    ]) {
      expect(commands[name], name).toBeUndefined();
    }
    ed.commands.selectAll();
    expect(ed.can().setHeading({ level: 1 })).toBe(false);
    expect(ed.can().setHeading({ level: 4 })).toBe(false);
    expect(ed.can().setHeading({ level: 2 })).toBe(true);
  });

  it('refuses unsafe link targets', async () => {
    const ed = await make('<p>text</p>');
    ed.commands.selectAll();
    ed.commands.setLink({ href: 'javascript:alert(1)' });
    expect(JSON.stringify(docJson(ed))).not.toContain('javascript');
    ed.commands.setLink({ href: 'data:text/html,<b>x</b>' });
    expect(JSON.stringify(docJson(ed))).not.toContain('data:');
    ed.commands.setLink({ href: 'https://example.com' });
    expect(JSON.stringify(docJson(ed))).toContain('https://example.com');
  });

  it('keeps tables to paragraph cells', async () => {
    const ed = await make(
      '<table><tr><td><ul><li>a</li></ul><h2>x</h2><aside data-callout>c</aside></td></tr></table>',
    );
    const check = checkEditor(ed);
    expect(check.valid, JSON.stringify(check.issues)).toBe(true);
  });

  it('rejects, rather than strips, hand-written documents that break the schema', () => {
    const para = (extra: object, text = 'x'): JSONContent => ({
      type: 'paragraph',
      attrs: { id: 'b_abcdefgh1234' },
      content: [{ type: 'text', text, ...extra }],
    });
    const wrap = (content: JSONContent[]): JSONContent => ({ type: 'doc', content });

    const cases: [string, JSONContent][] = [
      [
        'heading level 1',
        wrap([
          {
            type: 'heading',
            attrs: { id: 'b_abcdefgh1111', level: 1 },
            content: [{ type: 'text', text: 'T' }],
          },
        ]),
      ],
      [
        'javascript link',
        wrap([para({ marks: [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }] })]),
      ],
      ['unknown mark', wrap([para({ marks: [{ type: 'underline' }] })])],
      ['unknown node', wrap([{ type: 'codeBlock', attrs: { id: 'b_abcdefgh2222' } }])],
      [
        'nested list',
        wrap([
          {
            type: 'bulletList',
            attrs: { id: 'b_abcdefgh3333' },
            content: [
              {
                type: 'listItem',
                attrs: { id: 'b_abcdefgh4444' },
                content: [{ type: 'bulletList', attrs: { id: 'b_abcdefgh5555' } }],
              },
            ],
          },
        ]),
      ],
      ['missing id', wrap([{ type: 'paragraph', content: [{ type: 'text', text: 'x' }] }])],
    ];
    for (const [name, doc] of cases) {
      const check = checkArticle(editorJsonToArticle(doc, 1));
      expect(check.valid, name).toBe(false);
      expect(check.issues.length, name).toBeGreaterThan(0);
    }
    expect(
      checkArticle(
        editorJsonToArticle(
          wrap([para({ marks: [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }] })]),
          1,
        ),
      ).issues[0]?.code,
    ).toBe('link_unsafe');
  });

  it('never lets two nodes share an id in the output', async () => {
    const ed = await make('<p>a</p><p>b</p>');
    const json = docJson(ed);
    const [first] = idsOf(json);
    const dup = structuredClone(json);
    const second = dup.content?.[1];
    if (second?.attrs && first) second.attrs.id = first;
    expect(safeParseArticle(editorJsonToArticle(dup, 1)).success).toBe(false);
  });
});

describe('direction', () => {
  it('renders dir=auto by default and stores only explicit overrides', async () => {
    const ed = await make('<p>مرحبا</p><p>Hello</p>');
    for (const p of Array.from(ed.view.dom.querySelectorAll('p'))) {
      expect(p.getAttribute('dir')).toBe('auto');
    }
    expect(JSON.stringify(editorJsonToArticle(docJson(ed), 1))).not.toContain('"dir"');

    ed.commands.setTextSelection(2);
    ed.commands.setDirection('ltr');
    const first = editorJsonToArticle(docJson(ed), 1).content.content[0];
    expect(first).toMatchObject({ attrs: { dir: 'ltr' } });
    expect(checkEditor(ed).valid).toBe(true);

    ed.commands.setDirection('auto');
    expect(JSON.stringify(editorJsonToArticle(docJson(ed), 1))).not.toContain('"dir"');
  });
});

describe('list behaviour', () => {
  it('splits a list item on Enter and never nests', async () => {
    const ed = await make('<ul><li><p>one</p></li></ul>');
    ed.commands.setTextSelection(6);
    ed.commands.splitListItem('listItem');
    const list = blocks(ed)[0];
    expect(list?.type).toBe('bulletList');
    expect(list?.content).toHaveLength(2);
    ed.commands.insertContent('<ul><li>inserted</li></ul>');
    const nested = (n: JSONContent): boolean =>
      n.type === 'listItem'
        ? (n.content ?? []).some((c) => c.type !== 'paragraph')
        : (n.content ?? []).some(nested);
    expect(nested(docJson(ed))).toBe(false);
    expect(checkEditor(ed).valid).toBe(true);
  });
});
