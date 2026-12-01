<script setup lang="ts">
import { IonHeader, IonToolbar } from '@ionic/vue';
import { ArrowLeft, ALargeSmall, Bookmark, BookmarkCheck, Headphones, List } from '@lucide/vue';
import { useI18n } from 'vue-i18n';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';
import { ProgressBar } from '@amigurumi/ui';
import IconButton from './IconButton.vue';

/**
 * Reader top bar (design 13-15): back, the title once the reader scrolled past the cover (with the percentage read),
 * bookmark (favourite), listen, appearance and contents, and a 3px reading-progress line.
 */
defineProps<{
  title: string;
  percentLabel: string;
  /** 0-1 */
  ratio: number;
  showTitle: boolean;
  saved: boolean;
  listening: boolean;
}>();
const emit = defineEmits<{
  back: [];
  save: [];
  listen: [];
  appearance: [];
  contents: [];
}>();
const { t } = useI18n();
</script>

<template>
  <ion-header class="ag-topbar-header" :translucent="false">
    <ion-toolbar class="ag-topbar-toolbar">
      <div class="ag-topbar">
        <IconButton :label="t('reader.topbar.back')" @click="emit('back')">
          <ArrowLeft
            class="ag-mirror"
            :size="iconSizes.default"
            :stroke-width="ICON_STROKE"
            aria-hidden="true"
          />
        </IconButton>
        <div
          class="ag-topbar__title"
          :class="{ 'is-visible': showTitle }"
          :aria-hidden="!showTitle"
        >
          <span class="ag-topbar__name">{{ title }}</span>
          <span class="ag-topbar__pct">{{ percentLabel }}</span>
        </div>
        <IconButton
          :label="saved ? t('reader.topbar.saved') : t('reader.topbar.save')"
          :pressed="saved"
          :tone="saved ? 'accent' : 'default'"
          @click="emit('save')"
        >
          <BookmarkCheck
            v-if="saved"
            :size="iconSizes.default"
            :stroke-width="ICON_STROKE"
            aria-hidden="true"
          />
          <Bookmark
            v-else
            :size="iconSizes.default"
            :stroke-width="ICON_STROKE"
            aria-hidden="true"
          />
        </IconButton>
        <IconButton
          :label="t('reader.topbar.listen')"
          :pressed="listening"
          :tone="listening ? 'accent' : 'default'"
          @click="emit('listen')"
        >
          <Headphones :size="iconSizes.default" :stroke-width="ICON_STROKE" aria-hidden="true" />
        </IconButton>
        <IconButton :label="t('reader.topbar.appearance')" @click="emit('appearance')">
          <ALargeSmall :size="iconSizes.default" :stroke-width="ICON_STROKE" aria-hidden="true" />
        </IconButton>
        <IconButton :label="t('reader.topbar.contents')" @click="emit('contents')">
          <List :size="iconSizes.default" :stroke-width="ICON_STROKE" aria-hidden="true" />
        </IconButton>
      </div>
    </ion-toolbar>
    <ProgressBar :value="ratio" :label="t('reader.topbar.progress')" />
  </ion-header>
</template>

<style scoped>
.ag-topbar-header {
  box-shadow: none;
}
.ag-topbar-header::after {
  display: none;
}
.ag-topbar-toolbar {
  --background: var(--ag-bg);
  --border-width: 0;
  --padding-start: 0;
  --padding-end: 0;
  --padding-top: 0;
  --padding-bottom: 0;
  --min-height: 52px;
}
.ag-topbar {
  display: flex;
  align-items: center;
  min-block-size: 52px;
  padding-inline: 6px;
}
.ag-topbar__title {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-inline-size: 0;
  line-height: 1.2;
  text-align: center;
  opacity: 0;
  transition: opacity 160ms;
}
.ag-topbar__title.is-visible {
  opacity: 1;
}
.ag-topbar__name {
  overflow: hidden;
  color: var(--ag-ink);
  font-family: var(--ag-font-ui);
  font-size: 12.5px;
  font-weight: 700;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.ag-topbar__pct {
  color: var(--ag-mut);
  font-family: var(--ag-font-ui);
  font-size: 11px;
}
@media (prefers-reduced-motion: reduce) {
  .ag-topbar__title {
    transition: none;
  }
}
</style>
