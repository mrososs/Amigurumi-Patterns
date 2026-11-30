import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import { ArticleRenderer } from '@amigurumi/article-renderer';
import {
  article as buildArticle,
  heading,
  paragraph,
  text,
  type ArticleDocument,
} from '@amigurumi/article-schema';
import type { MediaRef } from '@amigurumi/contracts';
import { createI18n } from '../testing/mount.ts';
import { IMAGE_ID, mediaRef } from '../testing/fixtures.ts';
import type { ReaderView } from '../model/readerView.ts';
import type { PreviewSettings } from '../model/previewTheme.ts';
import LivePreview from './LivePreview.vue';
import ReaderPreview from './ReaderPreview.vue';

const article: ArticleDocument = buildArticle(
  [
    heading('materials', 2, 'المواد'),
    paragraph('row', [
      text('R2: '),
      text('inc', ['stitch']),
      text(' في كل غرزة '),
      text('(12)', ['stitch']),
    ]),
    {
      type: 'callout',
      attrs: { id: 'b_callout_001', variant: 'warning' },
      content: [paragraph('careful', 'Careful with the eyes')],
    },
    {
      type: 'table',
      attrs: { id: 'b_table_00001' },
      content: [
        {
          type: 'tableRow',
          attrs: { id: 'b_row_0000001' },
          content: [
            {
              type: 'tableHeader',
              attrs: { id: 'b_cell_000001' },
              content: [paragraph('h1', 'Round')],
            },
          ],
        },
      ],
    },
    {
      type: 'image',
      attrs: { id: 'b_image_00001', mediaId: IMAGE_ID, alt: 'Photo', caption: 'Badr' },
    },
  ],
  3,
);

const media: Record<string, MediaRef> = { [IMAGE_ID]: mediaRef(IMAGE_ID) };

const view: ReaderView = {
  title: 'Badr and Anis',
  summary: 'Two little friends.',
  cover: mediaRef('0197a1f0-0000-7000-8000-000000000b01'),
  categoryName: 'Miniatures',
  difficulty: 'easy',
  readingMinutes: 3,
  designer: { name: 'Hadeel', url: 'https://example.com/hadeel' },
  credits: [
    { label: 'arabamigurumi.com', url: 'https://arabamigurumi.com' },
    { label: 'Unsafe', url: 'javascript:alert(1)' },
  ],
};

function settings(overrides: Partial<PreviewSettings> = {}): PreviewSettings {
  return { theme: 'light', locale: 'ar', fontSize: 19, lineSpacing: 'normal', ...overrides };
}

describe('live preview uses the shared renderer and reading tokens', () => {
  it('renders exactly the same article DOM as the mobile renderer for the same document', () => {
    const preview = mount(ReaderPreview, { props: { article, view, media, settings: settings() } });
    const direct = mount(ArticleRenderer, {
      props: {
        article,
        locale: 'ar',
        media,
        idPrefix: 'preview-',
        labels: { important: 'مهم', tip: 'نصيحة', warning: 'تنبيه' },
      },
    });
    const fromPreview = preview.get('article.ag-article').html();
    expect(fromPreview).toBe(direct.html());
    expect(fromPreview).toContain('class="ag-stitch"');
    expect(fromPreview).toContain('ag-callout--warning');
    expect(fromPreview).toContain('id="preview-b_callout_001"');
  });

  it('follows the preview language for direction and chrome, not the dashboard language', () => {
    const ar = mount(ReaderPreview, {
      props: { article, view, media, settings: settings({ locale: 'ar' }) },
    });
    expect(ar.get('.ed-reader').attributes('dir')).toBe('rtl');
    expect(ar.get('article').attributes('dir')).toBe('rtl');
    expect(ar.text()).toContain('٣ د قراءة');
    expect(ar.text()).toContain('المصدر والنسب');

    const en = mount(ReaderPreview, {
      props: { article, view, media, settings: settings({ locale: 'en' }) },
    });
    expect(en.get('.ed-reader').attributes('dir')).toBe('ltr');
    expect(en.text()).toContain('3 min read');
    expect(en.text()).toContain('Sources and credits');
  });

  it('applies the reading variables and the theme colours to the frame only', () => {
    const wrapper = mount(ReaderPreview, {
      props: {
        article,
        view,
        media,
        settings: settings({ theme: 'sepia', locale: 'en', fontSize: 23 }),
      },
    });
    const style = wrapper.get('.ed-reader').attributes('style') ?? '';
    expect(style).toContain('--ag-reading-size: 23px');
    expect(style).toContain('--ag-reading-lh: 1.65');
    expect(style).toMatch(/--ag-bg: #f3e7d0/iu);
    expect(style).toContain('Newsreader');
  });

  it('only links safe addresses in the attribution and credits', () => {
    const wrapper = mount(ReaderPreview, { props: { article, view, media, settings: settings() } });
    const hrefs = wrapper
      .findAll('.ed-reader__head a, .ed-reader__sources a')
      .map((a) => a.attributes('href'));
    expect(hrefs).toContain('https://example.com/hadeel');
    expect(hrefs).toContain('https://arabamigurumi.com');
    expect(hrefs.join(' ')).not.toContain('javascript');
    for (const a of wrapper.findAll('.ed-reader a[target="_blank"]')) {
      expect(a.attributes('rel')).toContain('noopener');
    }
  });

  it('never injects article text as markup', () => {
    const hostile = buildArticle([
      paragraph('x', '<img src=x onerror=alert(1)><script>alert(1)</script>'),
    ]);
    const wrapper = mount(ReaderPreview, {
      props: { article: hostile, view, media, settings: settings() },
    });
    expect(wrapper.find('img[onerror]').exists()).toBe(false);
    expect(wrapper.find('script').exists()).toBe(false);
    expect(wrapper.get('article').text()).toContain('<img src=x onerror=alert(1)>');
  });
});

describe('live preview panel', () => {
  const global = { plugins: [createI18n('en')] };

  it('shows the last valid render with a banner while the draft is invalid', () => {
    const wrapper = mount(LivePreview, {
      props: { article, issueCount: 2, view, media, locale: 'ar' },
      global,
    });
    expect(wrapper.get('.ed-live__banner').text()).toContain('2');
    expect(wrapper.find('article.ag-article').exists()).toBe(true);
  });

  it('shows nothing partial when there has never been a valid document', () => {
    const wrapper = mount(LivePreview, {
      props: { article: null, issueCount: 1, view, media, locale: 'en' },
      global,
    });
    expect(wrapper.find('article.ag-article').exists()).toBe(false);
    expect(wrapper.get('.ed-live__banner').classes()).toContain('is-empty');
    expect(wrapper.find('.ed-reader__empty').exists()).toBe(true);
  });

  it('switches theme, language and size from its controls', async () => {
    const wrapper = mount(LivePreview, {
      props: { article, issueCount: 0, view, media, locale: 'ar' },
      global,
    });
    expect(wrapper.find('.ed-live__banner').exists()).toBe(false);
    const root = () => wrapper.get('.ed-reader');
    expect(root().attributes('dir')).toBe('rtl');

    const buttons = wrapper.findAll('.ed-seg__btn');
    await buttons.find((b) => b.text() === 'English')?.trigger('click');
    expect(root().attributes('dir')).toBe('ltr');
    await buttons.find((b) => b.text() === 'Dark')?.trigger('click');
    expect(root().attributes('style')).toMatch(/--ag-bg: #1b1415/iu);

    const slider = wrapper.get('input[type="range"]');
    await slider.setValue('24');
    expect(root().attributes('style')).toContain('--ag-reading-size: 24px');
    expect(buttons.filter((b) => b.attributes('aria-pressed') === 'true')).toHaveLength(2);
  });
});
