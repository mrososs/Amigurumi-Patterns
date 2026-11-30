import { computed, defineComponent, h, type PropType, type VNode } from 'vue';
import type {
  ArticleDocument,
  BlockNode,
  HeadingNode,
  Mark,
  ParagraphNode,
} from '@amigurumi/article-schema';
import type { MediaRef } from '@amigurumi/contracts';
import { ArticleImage } from './ArticleImage.ts';
import { segmentInline, type RenderedAnnotation, type Segment } from './segments.ts';

export interface CalloutLabels {
  important: string;
  tip: string;
  warning: string;
}

const DEFAULT_LABELS: CalloutLabels = { important: 'Important', tip: 'Tip', warning: 'Warning' };

function wrapMarks(marks: readonly Mark[], child: VNode | string): VNode | string {
  let node: VNode | string = child;
  for (const mark of marks) {
    switch (mark.type) {
      case 'bold':
        node = h('strong', node);
        break;
      case 'italic':
        node = h('em', node);
        break;
      case 'stitch':
        node = h('span', { class: 'ag-stitch' }, node);
        break;
      case 'link':
        node = h(
          'a',
          {
            href: mark.attrs.href,
            rel: 'noopener noreferrer nofollow',
            target: mark.attrs.href.startsWith('http') ? '_blank' : undefined,
          },
          node,
        );
        break;
    }
  }
  return node;
}

/**
 * The one article renderer, used by the mobile reader and the dashboard preview.
 * It builds Vue vnodes from an allow-listed node set; no HTML string is ever produced or injected,
 * so text is always escaped. Input must already be validated (`parseArticle` / `safeParseArticle`).
 */
export const ArticleRenderer = defineComponent({
  name: 'ArticleRenderer',
  props: {
    article: { type: Object as PropType<ArticleDocument>, required: true },
    locale: { type: String as PropType<'ar' | 'en'>, required: true },
    /** Media assets by id (from `PatternDetail.media`). */
    media: { type: Object as PropType<Record<string, MediaRef>>, default: () => ({}) },
    /** Highlights and note markers, already resolved to the current article. */
    annotations: { type: Array as PropType<readonly RenderedAnnotation[]>, default: () => [] },
    /** Prefix for DOM ids so two renderers on one page (editor preview) never collide. */
    idPrefix: { type: String, default: '' },
    labels: { type: Object as PropType<CalloutLabels>, default: () => DEFAULT_LABELS },
  },
  emits: { annotationClick: (id: string) => typeof id === 'string' },
  setup(props, { emit }) {
    const byBlock = computed(() => {
      const map = new Map<string, RenderedAnnotation[]>();
      for (const a of props.annotations) {
        const list = map.get(a.blockId);
        if (list) list.push(a);
        else map.set(a.blockId, [a]);
      }
      return map;
    });

    function inline(block: ParagraphNode | HeadingNode): (VNode | string)[] {
      const segments: Segment[] = segmentInline(
        block.content,
        byBlock.value.get(block.attrs.id) ?? [],
      );
      return segments.map((segment) => {
        if (segment.kind === 'break') return h('br');
        const inner = wrapMarks(segment.marks, segment.text);
        const top = segment.annotations[segment.annotations.length - 1];
        if (!top) return inner;
        return h(
          'mark',
          {
            class: ['ag-annotation', `ag-annotation--${top.kind}`],
            'data-color': top.color,
            'data-annotation-id': top.id,
            onClick: () => {
              emit('annotationClick', top.id);
            },
          },
          [inner],
        );
      });
    }

    function textBlock(block: ParagraphNode, tag: 'p' | 'div' = 'p'): VNode {
      return h(
        tag,
        {
          id: props.idPrefix + block.attrs.id,
          'data-block-id': block.attrs.id,
          dir: block.attrs.dir ?? 'auto',
          class: 'ag-p',
        },
        inline(block),
      );
    }

    function renderBlock(block: BlockNode): VNode {
      switch (block.type) {
        case 'heading': {
          const tag = block.attrs.level === 2 ? 'h2' : 'h3';
          return h(
            tag,
            {
              id: props.idPrefix + block.attrs.id,
              'data-block-id': block.attrs.id,
              dir: block.attrs.dir ?? 'auto',
              class: 'ag-heading',
            },
            inline(block),
          );
        }
        case 'paragraph':
          return textBlock(block);
        case 'bulletList':
        case 'orderedList': {
          const items = block.content.map((item) =>
            h(
              'li',
              { id: props.idPrefix + item.attrs.id, 'data-block-id': item.attrs.id },
              item.content.map((p) => textBlock(p)),
            ),
          );
          return block.type === 'bulletList'
            ? h(
                'ul',
                {
                  id: props.idPrefix + block.attrs.id,
                  'data-block-id': block.attrs.id,
                  class: 'ag-list',
                },
                items,
              )
            : h(
                'ol',
                {
                  id: props.idPrefix + block.attrs.id,
                  'data-block-id': block.attrs.id,
                  class: 'ag-list',
                  start: block.attrs.start,
                },
                items,
              );
        }
        case 'table':
          return h(
            'div',
            {
              id: props.idPrefix + block.attrs.id,
              'data-block-id': block.attrs.id,
              class: 'ag-table-wrap',
            },
            h(
              'table',
              { class: 'ag-table' },
              h(
                'tbody',
                block.content.map((row) =>
                  h(
                    'tr',
                    { 'data-block-id': row.attrs.id },
                    row.content.map((cell) =>
                      h(
                        cell.type === 'tableHeader' ? 'th' : 'td',
                        {
                          'data-block-id': cell.attrs.id,
                          scope: cell.type === 'tableHeader' ? 'col' : undefined,
                        },
                        cell.content.map((p) => textBlock(p, 'div')),
                      ),
                    ),
                  ),
                ),
              ),
            ),
          );
        case 'image':
          return h(
            'div',
            { id: props.idPrefix + block.attrs.id, 'data-block-id': block.attrs.id },
            h(ArticleImage, {
              media: props.media[block.attrs.mediaId],
              alt: block.attrs.alt,
              caption: block.attrs.caption,
            }),
          );
        case 'callout':
          return h(
            'aside',
            {
              id: props.idPrefix + block.attrs.id,
              'data-block-id': block.attrs.id,
              class: ['ag-callout', `ag-callout--${block.attrs.variant}`],
              role: 'note',
            },
            [
              h(
                'div',
                { class: 'ag-callout__label', 'data-ag-skip': '' },
                props.labels[block.attrs.variant],
              ),
              ...block.content.map((p) => textBlock(p)),
            ],
          );
      }
    }

    return () =>
      h(
        'article',
        { class: 'ag-article', dir: props.locale === 'ar' ? 'rtl' : 'ltr', lang: props.locale },
        props.article.content.content.map(renderBlock),
      );
  },
});
