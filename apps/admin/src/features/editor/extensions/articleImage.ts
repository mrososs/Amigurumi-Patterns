import { Node, mergeAttributes } from '@tiptap/core';
import { VueNodeViewRenderer } from '@tiptap/vue-3';
import type { MediaRef } from '@amigurumi/contracts';
import ImageNodeView from '../components/ImageNodeView.vue';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;

export function isMediaId(value: unknown): value is string {
  return typeof value === 'string' && UUID.test(value);
}

export interface ArticleImageOptions {
  /** Resolves a media id to its delivery variants for display in the editor. Never stored in the document. */
  getMedia: (mediaId: string) => MediaRef | undefined;
}

export interface ImageAttrs {
  mediaId: string;
  alt: string;
  caption?: string;
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    articleImage: {
      /** Inserts an image block. Refused (returns false) without a valid media id or without alt text. */
      insertImage: (attrs: ImageAttrs) => ReturnType;
    };
  }
}

/**
 * Image block. It references a media asset by id and has NO `src`: delivery URLs come from the media map,
 * so a document can never carry an arbitrary URL. Alt text is required by the article schema.
 */
export const ArticleImage = Node.create<ArticleImageOptions>({
  name: 'image',
  group: 'block',
  atom: true,
  draggable: true,
  selectable: true,

  addOptions() {
    return { getMedia: () => undefined };
  },

  addAttributes() {
    return {
      mediaId: {
        default: null,
        parseHTML: (element) => {
          const value = element.getAttribute('data-media-id');
          return isMediaId(value) ? value : null;
        },
        renderHTML: (attributes) => ({ 'data-media-id': String(attributes.mediaId ?? '') }),
      },
      alt: {
        default: '',
        parseHTML: (element) => element.getAttribute('data-alt') ?? '',
        renderHTML: (attributes) => ({ 'data-alt': String(attributes.alt ?? '') }),
      },
      caption: {
        default: '',
        parseHTML: (element) => element.getAttribute('data-caption') ?? '',
        renderHTML: (attributes) => ({ 'data-caption': String(attributes.caption ?? '') }),
      },
    };
  },

  parseHTML() {
    return [
      {
        tag: 'figure[data-image]',
        getAttrs: (element) =>
          typeof element !== 'string' && isMediaId(element.getAttribute('data-media-id'))
            ? null
            : false,
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    return ['figure', mergeAttributes(HTMLAttributes, { 'data-image': '' })];
  },

  addNodeView() {
    return VueNodeViewRenderer(ImageNodeView);
  },

  addCommands() {
    return {
      insertImage:
        (attrs) =>
        ({ commands, state }) => {
          if (!isMediaId(attrs.mediaId) || attrs.alt.trim().length === 0) return false;
          const node = {
            type: this.name,
            attrs: { mediaId: attrs.mediaId, alt: attrs.alt.trim(), caption: attrs.caption ?? '' },
          };
          // Images are top-level blocks: from inside a list, table or callout, insert after that block.
          const { $from } = state.selection;
          return $from.depth > 1
            ? commands.insertContentAt($from.after(1), node)
            : commands.insertContent(node);
        },
    };
  },
});
