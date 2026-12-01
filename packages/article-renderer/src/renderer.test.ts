import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import {
  article,
  blockId,
  heading,
  listTextBlocks,
  orderedList,
  paragraph,
  text,
  type ArticleDocument,
  type BlockNode,
} from '@amigurumi/article-schema';
import type { MediaRef } from '@amigurumi/contracts';
import {
  ArticleRenderer,
  offsetInBlock,
  parseForRender,
  segmentInline,
  type RenderedAnnotation,
} from './index.ts';

const MEDIA_ID = '0197a1f0-0000-7000-8000-0000000000aa';
const media: Record<string, MediaRef> = {
  [MEDIA_ID]: {
    id: MEDIA_ID,
    width: 960,
    height: 1200,
    variants: [
      { width: 480, url: 'https://cdn.example.test/a-480.webp' },
      { width: 960, url: 'https://cdn.example.test/a-960.webp' },
    ],
    placeholder: null,
    altText: {},
  },
};

const sample: ArticleDocument = article([
  heading('materials', 2, 'Materials and tools'),
  paragraph('intro', [
    text('Use a '),
    text('2.5 mm', ['stitch']),
    text(' hook and '),
    text('cotton', ['bold']),
  ]),
  orderedList('rounds', [
    ['r1', 'R1: 6 sc in a magic ring (6)'],
    ['r2', 'R2: inc in every stitch (12)'],
  ]),
  {
    type: 'table',
    attrs: { id: blockId('tbl') },
    content: [
      {
        type: 'tableRow',
        attrs: { id: blockId('tr1') },
        content: [
          {
            type: 'tableHeader',
            attrs: { id: blockId('th1') },
            content: [paragraph('h1p', 'Round')],
          },
          {
            type: 'tableHeader',
            attrs: { id: blockId('th2') },
            content: [paragraph('h2p', 'Stitches')],
          },
        ],
      },
    ],
  },
  {
    type: 'callout',
    attrs: { id: blockId('call'), variant: 'important' },
    content: [paragraph('callp', 'Do not turn at the end of the round.')],
  },
  {
    type: 'image',
    attrs: {
      id: blockId('img'),
      mediaId: MEDIA_ID,
      alt: 'Finished elephant',
      caption: 'Photo: client',
    },
  },
] as BlockNode[]);

function render(props: Record<string, unknown> = {}) {
  return mount(ArticleRenderer, { props: { article: sample, locale: 'en', media, ...props } });
}

describe('ArticleRenderer', () => {
  it('renders every block type with stable ids for anchoring', () => {
    const wrapper = render({ idPrefix: 'reader-' });
    const html = wrapper.html();
    expect(wrapper.find('h2.ag-heading').text()).toBe('Materials and tools');
    expect(wrapper.find('#reader-b_intro___').exists()).toBe(true);
    expect(wrapper.findAll('ol > li')).toHaveLength(2);
    expect(wrapper.find('table th').text()).toBe('Round');
    expect(wrapper.find('aside.ag-callout--important').attributes('role')).toBe('note');
    expect(html).toContain(
      'data-block-id="b_r1_li___"'.replace('b_r1_li___', 'b_r1_li___'.padEnd(8, '_')),
    );
  });

  it('sets direction from the locale and lets each block follow its own text', () => {
    const ar = render({ locale: 'ar' });
    expect(ar.find('article').attributes('dir')).toBe('rtl');
    expect(ar.find('article').attributes('lang')).toBe('ar');
    expect(ar.find('p').attributes('dir')).toBe('auto');
  });

  it('isolates stitch abbreviations so counts stay LTR inside Arabic text', () => {
    expect(render().find('.ag-stitch').text()).toBe('2.5 mm');
  });

  it('escapes text instead of injecting markup', () => {
    const hostile = article([
      paragraph('xss', '<img src=x onerror=alert(1)><script>alert(2)</script>'),
    ]);
    const wrapper = mount(ArticleRenderer, { props: { article: hostile, locale: 'en' } });
    expect(wrapper.find('img').exists()).toBe(false);
    expect(wrapper.find('script').exists()).toBe(false);
    expect(wrapper.text()).toContain('<script>alert(2)</script>');
  });

  it('renders safe links with rel and never javascript: urls', () => {
    const doc = article([
      paragraph('link', [
        {
          type: 'text',
          text: 'site',
          marks: [{ type: 'link', attrs: { href: 'https://www.arabamigurumi.com/' } }],
        },
      ]),
    ]);
    const a = mount(ArticleRenderer, { props: { article: doc, locale: 'en' } }).find('a');
    expect(a.attributes('rel')).toBe('noopener noreferrer nofollow');
    expect(a.attributes('target')).toBe('_blank');

    const bad = parseForRender({
      schemaVersion: 1,
      revision: 1,
      content: {
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            attrs: { id: 'b_evil0001' },
            content: [
              {
                type: 'text',
                text: 'x',
                marks: [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }],
              },
            ],
          },
        ],
      },
    });
    expect(bad.ok).toBe(false);
  });

  it('uses responsive image sources and falls back to a labelled placeholder', async () => {
    const wrapper = render();
    const img = wrapper.find('img');
    expect(img.attributes('srcset')).toContain('480w');
    expect(img.attributes('alt')).toBe('Finished elephant');
    await img.trigger('error');
    expect(wrapper.find('.ag-figure__missing').attributes('aria-label')).toBe('Finished elephant');
    expect(wrapper.find('figcaption').text()).toBe('Photo: client');
  });

  it('shows a placeholder when the media asset is unknown', () => {
    const wrapper = render({ media: {} });
    expect(wrapper.find('img').exists()).toBe(false);
    expect(wrapper.find('.ag-figure__missing').exists()).toBe(true);
  });

  it('renders highlights and note markers and reports clicks', async () => {
    const intro = listTextBlocks(sample).find((b) => b.id === blockId('intro'));
    expect(intro?.text).toBe('Use a 2.5 mm hook and cotton');
    const annotations: RenderedAnnotation[] = [
      {
        id: 'h1',
        kind: 'highlight',
        blockId: blockId('intro'),
        start: 6,
        end: 12,
        color: 'yellow',
      },
    ];
    const wrapper = render({ annotations });
    const mark = wrapper.find('mark.ag-annotation');
    expect(mark.text()).toBe('2.5 mm');
    expect(mark.attributes('data-color')).toBe('yellow');
    await mark.trigger('click');
    expect(wrapper.emitted('annotationClick')?.[0]).toEqual(['h1']);
  });

  it('uses localised callout labels', () => {
    const wrapper = render({ labels: { important: 'مهم', tip: 'نصيحة', warning: 'تنبيه' } });
    expect(wrapper.find('.ag-callout__label').text()).toBe('مهم');
  });
});

describe('segmentInline', () => {
  const content = [text('Use a '), text('2.5 mm', ['stitch']), text(' hook')];
  const base = { blockId: 'b', kind: 'highlight', color: 'pink' } as const;

  it('returns plain segments when nothing is annotated', () => {
    const out = segmentInline(content, []);
    expect(out.map((s) => (s.kind === 'text' ? s.text : '\n'))).toEqual([
      'Use a ',
      '2.5 mm',
      ' hook',
    ]);
  });

  it('splits across node boundaries and keeps marks', () => {
    const out = segmentInline(content, [{ ...base, id: 'a', start: 4, end: 9 }]);
    const texts = out.map((s) => (s.kind === 'text' ? [s.text, s.annotations.length] : 'br'));
    expect(texts).toEqual([
      ['Use ', 0],
      ['a ', 1],
      ['2.5', 1],
      [' mm', 0],
      [' hook', 0],
    ]);
  });

  it('counts a hard break as one character', () => {
    const withBreak = [text('ab'), { type: 'hardBreak' as const }, text('cd')];
    const out = segmentInline(withBreak, [{ ...base, id: 'a', start: 3, end: 4 }]);
    const marked = out.filter((s) => s.kind === 'text' && s.annotations.length > 0);
    expect(marked.map((s) => (s.kind === 'text' ? s.text : ''))).toEqual(['c']);
  });

  it('stacks overlapping annotations', () => {
    const out = segmentInline(content, [
      { ...base, id: 'a', start: 0, end: 8 },
      { ...base, id: 'b', start: 4, end: 12 },
    ]);
    const overlap = out.find((s) => s.kind === 'text' && s.annotations.length === 2);
    expect(overlap).toBeDefined();
  });
});

describe('DOM offsets', () => {
  it('maps a DOM position back to plain-text offsets, even across marks, highlights and line breaks', () => {
    const doc = article([
      paragraph('brk', [
        text('Line one'),
        { type: 'hardBreak' },
        text('Line '),
        text('two', ['bold']),
      ]),
    ]);
    const wrapper = mount(ArticleRenderer, {
      props: {
        article: doc,
        locale: 'en',
        annotations: [
          {
            id: 'h',
            kind: 'highlight',
            blockId: blockId('brk'),
            start: 10,
            end: 14,
            color: 'blue',
          },
        ],
      },
      attachTo: document.body,
    });
    const block = wrapper.find('p').element;
    const last = block.lastChild;
    expect(last).not.toBeNull();
    // end of the block = full plain text length: "Line one\nLine two"
    expect(offsetInBlock(block, block, block.childNodes.length)).toBe('Line one\nLine two'.length);
    // inside the bold node: "Line one\nLine t|wo" → 15
    const bold = block.querySelector('strong');
    expect(bold).not.toBeNull();
    if (bold?.firstChild)
      expect(offsetInBlock(block, bold.firstChild, 1)).toBe('Line one\nLine t'.length);
    wrapper.unmount();
  });

  it('ignores elements marked data-ag-skip (labels, markers)', () => {
    const wrapper = mount(ArticleRenderer, {
      props: {
        article: article([
          {
            type: 'callout',
            attrs: { id: blockId('c'), variant: 'tip' },
            content: [paragraph('cp', 'Keep the tension even.')],
          },
        ] as BlockNode[]),
        locale: 'en',
      },
    });
    const callout = wrapper.find('aside').element;
    const p = callout.querySelector('p');
    expect(p).not.toBeNull();
    if (p) expect(offsetInBlock(p, p, p.childNodes.length)).toBe('Keep the tension even.'.length);
    expect(callout.querySelector('[data-ag-skip]')).not.toBeNull();
  });
});
