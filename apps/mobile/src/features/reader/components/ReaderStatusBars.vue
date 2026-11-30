<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { CloudOff, Link2, TriangleAlert } from '@lucide/vue';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';
import { formatNumber, type LocaleCode } from '@amigurumi/localization';

/**
 * Slim status strips under the top bar. Nothing here is decoration: each one is a state the reader must know about.
 * - unsaved changes waiting in the in-memory queue (notes, highlights, reading position) with a Retry button,
 * - the saved reading place could not be read (so it is not being overwritten),
 * - re-attach mode: select the new text for an orphaned note.
 */
const props = defineProps<{
  unsaved: number;
  retrying: boolean;
  progressLoadFailed: boolean;
  /** `null` outside re-attach mode. */
  reattach: { kind: 'note' | 'highlight' } | null;
  locale: LocaleCode;
}>();
const emit = defineEmits<{ retry: []; retryProgress: []; cancelReattach: [] }>();
const { t } = useI18n();

const pendingText = computed(() =>
  t('reader.sync.pending', { n: formatNumber(props.unsaved, props.locale) }, props.unsaved),
);
</script>

<template>
  <div class="ag-status">
    <div v-if="reattach" class="ag-status__bar is-info" role="status">
      <Link2 :size="iconSizes.default" :stroke-width="ICON_STROKE" aria-hidden="true" />
      <span class="ag-status__text">
        {{
          reattach.kind === 'note'
            ? t('reader.reattach.banner')
            : t('reader.reattach.bannerHighlight')
        }}
      </span>
      <button type="button" class="ag-status__btn" @click="emit('cancelReattach')">
        {{ t('reader.reattach.cancel') }}
      </button>
    </div>
    <div v-if="unsaved > 0" class="ag-status__bar is-warn" role="status">
      <CloudOff :size="iconSizes.default" :stroke-width="ICON_STROKE" aria-hidden="true" />
      <span class="ag-status__text">{{ pendingText }}</span>
      <button type="button" class="ag-status__btn" :disabled="retrying" @click="emit('retry')">
        {{ retrying ? t('reader.sync.retrying') : t('reader.sync.retry') }}
      </button>
    </div>
    <div v-if="progressLoadFailed" class="ag-status__bar is-warn" role="status">
      <TriangleAlert :size="iconSizes.default" :stroke-width="ICON_STROKE" aria-hidden="true" />
      <span class="ag-status__text">{{ t('reader.sync.positionFailed') }}</span>
      <button type="button" class="ag-status__btn" @click="emit('retryProgress')">
        {{ t('reader.sync.retry') }}
      </button>
    </div>
  </div>
</template>

<style scoped>
.ag-status {
  display: flex;
  flex-direction: column;
}
.ag-status__bar {
  display: flex;
  align-items: center;
  gap: 10px;
  min-block-size: 44px;
  padding: 6px 12px;
  font-family: var(--ag-font-ui);
  font-size: 12.5px;
  font-weight: 600;
  line-height: 1.4;
}
.ag-status__bar.is-warn {
  background: var(--ag-apr);
  color: var(--ag-apr-t);
}
.ag-status__bar.is-info {
  background: var(--ag-soft);
  color: var(--ag-pri-d);
}
.ag-status__bar svg {
  flex: none;
}
.ag-status__text {
  flex: 1;
}
.ag-status__btn {
  min-block-size: 36px;
  padding-inline: 12px;
  border: 1px solid currentColor;
  border-radius: 18px;
  background: transparent;
  color: inherit;
  font-family: var(--ag-font-ui);
  font-size: 12.5px;
  font-weight: 800;
  cursor: pointer;
}
.ag-status__btn:disabled {
  opacity: 0.6;
}
.ag-status__btn:focus-visible {
  outline: 3px solid var(--ag-pri);
  outline-offset: 2px;
}
</style>
