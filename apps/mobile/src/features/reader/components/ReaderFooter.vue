<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { ChevronRight, CircleCheck, Link2, StickyNote } from '@lucide/vue';
import { isSafeUrl } from '@amigurumi/article-schema';
import type { PatternDetail } from '@amigurumi/contracts';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';
import { AgButton } from '@amigurumi/ui';
import { useLocaleFormat } from '../composables/useLocaleFormat.ts';

/**
 * End of the article: designer attribution and source credits, then the "Mark pattern as completed" action. There is
 * no "next step" button anywhere: the pattern is one article that simply ends here.
 */
const props = defineProps<{
  pattern: PatternDetail;
  signedIn: boolean;
  completed: boolean;
  completing: boolean;
  notesCount: number | null;
  /** Extra space so the docked mini player never covers the last content. */
  reserveForPlayer: boolean;
}>();
const emit = defineEmits<{ complete: []; undo: []; notes: []; signIn: [] }>();
const { t } = useI18n();
const fmt = useLocaleFormat();

const designerUrl = computed(() => {
  const url = props.pattern.designer.url;
  return url && isSafeUrl(url) ? url : null;
});
const designerHost = computed(() => {
  try {
    return designerUrl.value ? new URL(designerUrl.value).hostname : '';
  } catch {
    return '';
  }
});
const credits = computed(() =>
  props.pattern.credits.map((c) => ({
    label: c.label,
    url: c.url && isSafeUrl(c.url) ? c.url : null,
  })),
);
const publishedLine = computed(() =>
  props.pattern.publishedAt
    ? t('reader.end.publishedBy', {
        name: props.pattern.designer.name,
        date: fmt.date(props.pattern.publishedAt),
      })
    : t('reader.meta.by', { name: props.pattern.designer.name }),
);
</script>

<template>
  <footer class="ag-end" :class="{ 'has-player': reserveForPlayer }" :dir="fmt.dir.value">
    <section id="credits" class="ag-end__credits" aria-labelledby="ag-credits-title">
      <h2 id="ag-credits-title" class="ag-end__credits-title">
        <Link2 :size="iconSizes.default" :stroke-width="ICON_STROKE" aria-hidden="true" />
        {{ t('reader.end.sourceTitle') }}
      </h2>
      <p>
        {{ publishedLine }}
        <a
          v-if="designerUrl"
          :href="designerUrl"
          target="_blank"
          rel="noopener noreferrer nofollow"
          >{{ designerHost }}</a
        >
      </p>
      <ul v-if="credits.length > 0" class="ag-end__list">
        <li v-for="(credit, index) in credits" :key="index">
          <a
            v-if="credit.url"
            :href="credit.url"
            target="_blank"
            rel="noopener noreferrer nofollow"
            >{{ credit.label }}</a
          >
          <span v-else>{{ credit.label }}</span>
        </li>
      </ul>
      <p>{{ t('reader.end.rights') }}</p>
      <p>{{ t('reader.end.privacy') }}</p>
    </section>

    <div v-if="signedIn" class="ag-end__actions">
      <AgButton
        v-if="!completed"
        variant="ghost"
        block
        :loading="completing"
        class="ag-end__complete"
        @click="emit('complete')"
      >
        <CircleCheck :size="iconSizes.default" :stroke-width="ICON_STROKE" aria-hidden="true" />
        {{ t('reader.end.markComplete') }}
      </AgButton>
      <div v-else class="ag-end__done" role="status">
        <CircleCheck :size="iconSizes.default" :stroke-width="ICON_STROKE" aria-hidden="true" />
        <span>{{ t('reader.end.completed') }}</span>
        <button type="button" class="ag-end__undo" @click="emit('undo')">
          {{ t('reader.end.undoComplete') }}
        </button>
      </div>

      <button v-if="notesCount !== null" type="button" class="ag-end__notes" @click="emit('notes')">
        <StickyNote :size="iconSizes.default" :stroke-width="ICON_STROKE" aria-hidden="true" />
        <span>{{ t('reader.end.yourNotes') }}</span>
        <span class="ag-end__count">{{ fmt.number(notesCount) }}</span>
        <ChevronRight
          class="ag-mirror"
          :size="iconSizes.inline + 2"
          :stroke-width="ICON_STROKE"
          aria-hidden="true"
        />
      </button>
    </div>
    <div v-else class="ag-end__guest">
      <p>{{ t('reader.end.signInToTrack') }}</p>
      <AgButton size="sm" @click="emit('signIn')">{{ t('reader.end.signIn') }}</AgButton>
    </div>
  </footer>
</template>

<style scoped>
.ag-end {
  max-inline-size: var(--ag-reader-column);
  margin-inline: auto;
  padding: var(--ag-space-8) var(--ag-page-margin) calc(var(--ag-space-10) + var(--ag-safe-bottom));
  font-family: var(--ag-font-ui);
}
.ag-end.has-player {
  padding-block-end: calc(var(--ag-mini-player) + var(--ag-space-10) + var(--ag-safe-bottom));
}
.ag-end__credits {
  padding: var(--ag-space-4);
  border: 1px solid var(--ag-line);
  border-radius: var(--ag-radius-lg);
  background: var(--ag-surf);
  color: var(--ag-ink2);
  font-size: 13px;
  line-height: 1.6;
}
.ag-end__credits p {
  margin: 0 0 6px;
}
.ag-end__credits-title {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0 0 6px;
  font-family: var(--ag-font-ui);
  font-size: 13px;
  font-weight: 800;
  color: var(--ag-ink);
}
.ag-end__credits a {
  color: var(--ag-pri-d);
  text-decoration: underline;
  text-underline-offset: 0.18em;
}
.ag-end__list {
  margin: 0 0 6px;
  padding-inline-start: 1.2em;
}
.ag-end__actions {
  display: flex;
  flex-direction: column;
  gap: var(--ag-space-3);
  margin-block-start: var(--ag-space-5);
}
.ag-end__complete {
  background: var(--ag-soft);
  color: var(--ag-pri-d);
}
.ag-end__done {
  display: flex;
  align-items: center;
  gap: 8px;
  min-block-size: var(--ag-target);
  padding-inline: 16px;
  border-radius: 24px;
  background: var(--ag-sage);
  color: var(--ag-sage-t);
  font-size: 15px;
  font-weight: 700;
}
.ag-end__done span {
  flex: 1;
}
.ag-end__undo {
  min-block-size: 44px;
  padding-inline: 10px;
  border: 0;
  background: transparent;
  color: var(--ag-sage-t);
  font-family: var(--ag-font-ui);
  font-size: 13.5px;
  font-weight: 800;
  text-decoration: underline;
  cursor: pointer;
}
.ag-end__notes {
  display: flex;
  align-items: center;
  gap: 12px;
  min-block-size: var(--ag-target);
  padding-inline: 14px;
  border: 1px solid var(--ag-line2);
  border-radius: 14px;
  background: var(--ag-surf);
  color: var(--ag-ink);
  font-family: var(--ag-font-ui);
  font-size: 14.5px;
  font-weight: 700;
  cursor: pointer;
}
.ag-end__notes > span:first-of-type {
  flex: 1;
  text-align: start;
}
.ag-end__count {
  min-inline-size: 22px;
  padding-inline: 8px;
  border-radius: 11px;
  background: var(--ag-soft);
  color: var(--ag-pri-d);
  font-size: 11.5px;
  line-height: 22px;
  text-align: center;
}
.ag-end__notes:focus-visible,
.ag-end__undo:focus-visible {
  outline: 3px solid var(--ag-pri);
  outline-offset: 2px;
}
.ag-end__guest {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--ag-space-3);
  margin-block-start: var(--ag-space-5);
  padding: var(--ag-space-4);
  border-radius: var(--ag-radius-lg);
  background: var(--ag-sunk);
  color: var(--ag-ink2);
  font-size: 13.5px;
}
.ag-end__guest p {
  margin: 0;
}
</style>
