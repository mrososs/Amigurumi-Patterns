import { defineComponent, h, ref, type PropType } from 'vue';
import type { MediaRef } from '@amigurumi/contracts';

/**
 * Responsive image with an honest fallback. When the file cannot be loaded (for example photographs that are
 * not available in a fresh clone) it shows a labelled placeholder of the right proportions instead of a broken icon.
 */
export const ArticleImage = defineComponent({
  name: 'ArticleImage',
  props: {
    media: { type: Object as PropType<MediaRef | undefined>, default: undefined },
    alt: { type: String, required: true },
    caption: { type: String, default: undefined },
  },
  setup(props) {
    const failed = ref(false);
    return () => {
      const media = props.media;
      const variants = media ? [...media.variants].sort((a, b) => a.width - b.width) : [];
      const middle = variants[Math.floor(variants.length / 2)];

      const body =
        media && middle && !failed.value
          ? h('img', {
              class: 'ag-figure__img',
              src: middle.url,
              srcset: variants.map((v) => `${v.url} ${v.width}w`).join(', '),
              sizes: '(min-width: 700px) 640px, 100vw',
              alt: props.alt,
              width: media.width,
              height: media.height,
              loading: 'lazy',
              decoding: 'async',
              onError: () => {
                failed.value = true;
              },
            })
          : h(
              'div',
              {
                class: 'ag-figure__missing',
                role: 'img',
                'aria-label': props.alt,
                style: media ? { aspectRatio: `${media.width} / ${media.height}` } : undefined,
              },
              h('span', props.alt),
            );

      return h('figure', { class: 'ag-figure' }, [
        body,
        props.caption ? h('figcaption', { class: 'ag-figure__caption' }, props.caption) : null,
      ]);
    };
  },
});
