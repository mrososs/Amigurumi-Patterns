<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { Clock, ChevronRight, Link2, Pencil, Trash2, TriangleAlert } from '@lucide/vue';
import type { HighlightColor } from '@amigurumi/contracts';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';
import type { AnnotationStatus } from '../lib/annotations.ts';
import IconButton from './IconButton.vue';

/**
 * One note or highlight (designs 20 and 25): colour dot, the quoted passage, the note text, date and "Go to line".
 * An ORPHANED annotation (its text was edited away) is shown with its stored quote and a "Location changed" label and
 * has no jump action, because it is never attached to a guess.
 */
defineProps<{
  kind: 'note' | 'highlight';
  color: HighlightColor;
  quote: string;
  body: string | null;
  dateLabel: string;
  status: AnnotationStatus;
  /** Language of the quoted pattern text, so it keeps its own font and direction. */
  quoteLocale: 'ar' | 'en';
  /** Hide jump/edit/delete when the card is only informational. */
  readonly?: boolean;
  /** Offer "Re-attach" on an orphaned annotation (only where the pattern can be opened). */
  canReattach?: boolean;
}>();
const emit = defineEmits<{ jump: []; edit: []; delete: []; reattach: [] }>();
const { t } = useI18n();
</script>

<template>
  <article class="ag-note" :class="{ 'is-orphaned': status === 'orphaned' }">
    <span
      class="ag-note__dot"
      :style="{ background: `var(--ag-hl-${color})` }"
      aria-hidden="true"
    />
    <div class="ag-note__main">
      <p class="ag-note__quote" :lang="quoteLocale" dir="auto">
        <span class="ag-note__mark" :style="{ background: `var(--ag-hl-${color})` }">{{
          quote
        }}</span>
      </p>
      <p v-if="body" class="ag-note__body" dir="auto">{{ body }}</p>
      <p v-if="status === 'orphaned'" class="ag-note__moved" role="note">
        <TriangleAlert :size="iconSizes.inline" :stroke-width="ICON_STROKE" aria-hidden="true" />
        <span>
          <strong>{{ t('reader.notes.locationChanged') }}.</strong>
          {{ t('reader.notes.locationChangedHint') }}
        </span>
      </p>
      <p v-else-if="status === 'relocated'" class="ag-note__relocated">
        {{ t('reader.notes.relocated') }}
      </p>
      <div class="ag-note__meta">
        <Clock :size="13" :stroke-width="ICON_STROKE" aria-hidden="true" />
        <span class="ag-note__date">{{ dateLabel }}</span>
        <button
          v-if="!readonly && status === 'orphaned' && canReattach"
          type="button"
          class="ag-note__go"
          @click="emit('reattach')"
        >
          <Link2 :size="14" :stroke-width="ICON_STROKE" aria-hidden="true" />
          {{ t('reader.notes.reattach') }}
        </button>
        <button
          v-if="!readonly && (status === 'exact' || status === 'relocated')"
          type="button"
          class="ag-note__go"
          @click="emit('jump')"
        >
          {{ t('reader.notes.goToLine') }}
          <ChevronRight
            class="ag-mirror"
            :size="14"
            :stroke-width="ICON_STROKE"
            aria-hidden="true"
          />
        </button>
      </div>
    </div>
    <div v-if="!readonly" class="ag-note__actions">
      <IconButton
        v-if="kind === 'note'"
        :label="t('reader.notes.editNote')"
        tone="muted"
        size="sm"
        @click="emit('edit')"
      >
        <Pencil :size="17" :stroke-width="ICON_STROKE" aria-hidden="true" />
      </IconButton>
      <IconButton
        :label="kind === 'note' ? t('reader.notes.deleteNote') : t('reader.notes.removeHighlight')"
        tone="muted"
        size="sm"
        @click="emit('delete')"
      >
        <Trash2 :size="17" :stroke-width="ICON_STROKE" aria-hidden="true" />
      </IconButton>
    </div>
  </article>
</template>

<style scoped>
.ag-note {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 12px 14px;
  border: 1px solid var(--ag-line);
  border-radius: 14px;
  background: var(--ag-surf);
}
.ag-note.is-orphaned {
  border-style: dashed;
  border-color: var(--ag-apr-t);
}
.ag-note__dot {
  flex: none;
  inline-size: 12px;
  block-size: 12px;
  margin-block-start: 6px;
  border-radius: 50%;
  outline: 1px solid var(--ag-line2);
}
.ag-note__main {
  flex: 1;
  min-inline-size: 0;
}
.ag-note__quote {
  margin: 0;
  font-family: var(--ag-font-reading);
  font-size: 14px;
  line-height: 1.7;
  color: var(--ag-ink2);
  overflow-wrap: anywhere;
}
.ag-note__mark {
  padding: 1px 3px;
  border-radius: 4px;
  color: var(--ag-ink);
  box-decoration-break: clone;
  -webkit-box-decoration-break: clone;
}
.is-orphaned .ag-note__mark {
  opacity: 0.75;
}
.ag-note__body {
  margin: 8px 0 0;
  font-size: 14.5px;
  font-weight: 600;
  line-height: 1.5;
  color: var(--ag-ink);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.ag-note__moved {
  display: flex;
  gap: 8px;
  margin: 8px 0 0;
  padding: 8px 10px;
  border-radius: 10px;
  background: var(--ag-apr);
  color: var(--ag-apr-t);
  font-size: 12.5px;
  line-height: 1.5;
}
.ag-note__moved svg {
  flex: none;
  margin-block-start: 2px;
}
.ag-note__relocated {
  margin: 6px 0 0;
  font-size: 12px;
  color: var(--ag-mut);
}
.ag-note__meta {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-block-start: 8px;
  font-size: 12px;
  color: var(--ag-mut);
}
.ag-note__date {
  flex: 1;
}
.ag-note__go {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-block-size: 44px;
  padding: 0 4px;
  border: 0;
  background: transparent;
  color: var(--ag-pri-d);
  font-family: var(--ag-font-ui);
  font-size: 12px;
  font-weight: 800;
  cursor: pointer;
}
.ag-note__go:focus-visible {
  outline: 3px solid var(--ag-pri);
  outline-offset: 0;
  border-radius: 8px;
}
.ag-note__actions {
  display: flex;
  flex-direction: column;
  margin-inline-end: -8px;
  margin-block-start: -6px;
}
</style>
