<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { ChevronUp, Pause, Play } from '@lucide/vue';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';
import { formatNumber, type LocaleCode } from '@amigurumi/localization';
import type { TtsState } from '../../../native/index.ts';

/**
 * Voice mini player (design 21), docked above the safe area, 64px tall. Play/pause is its own button; the rest of the
 * bar opens the expanded player. It says "prototype voice" because the engine is a simulation in the web build.
 */
const props = defineProps<{
  state: TtsState;
  /** What is being read now (the current paragraph, shortened). */
  label: string;
  locale: LocaleCode;
}>();
const emit = defineEmits<{ toggle: []; expand: [] }>();
const { t } = useI18n();

const playing = computed(() => props.state.status === 'playing');
const progress = computed(() =>
  props.state.durationMs > 0 ? Math.min(1, props.state.positionMs / props.state.durationMs) : 0,
);
const status = computed(() => {
  const rate = formatNumber(props.state.rate, props.locale);
  return playing.value ? t('reader.voice.listening', { rate }) : t('reader.voice.paused', { rate });
});
</script>

<template>
  <section class="ag-mini" :aria-label="t('reader.voice.title')">
    <button
      type="button"
      class="ag-mini__play"
      :aria-label="playing ? t('reader.voice.pause') : t('reader.voice.play')"
      @click="emit('toggle')"
    >
      <Pause
        v-if="playing"
        :size="iconSizes.default"
        :stroke-width="ICON_STROKE"
        aria-hidden="true"
      />
      <Play
        v-else
        class="ag-mini__play-icon"
        :size="iconSizes.default"
        :stroke-width="ICON_STROKE"
        aria-hidden="true"
      />
    </button>
    <button
      type="button"
      class="ag-mini__body"
      :aria-label="t('reader.voice.expand')"
      @click="emit('expand')"
    >
      <span class="ag-mini__status">{{ status }} · {{ t('reader.voice.prototypeShort') }}</span>
      <span class="ag-mini__label">{{ label }}</span>
      <span
        class="ag-mini__track"
        role="progressbar"
        :aria-label="t('reader.voice.progress')"
        aria-valuemin="0"
        aria-valuemax="100"
        :aria-valuenow="Math.round(progress * 100)"
      >
        <span class="ag-mini__fill" :style="{ inlineSize: `${progress * 100}%` }" />
      </span>
    </button>
    <span class="ag-mini__chevron" aria-hidden="true">
      <ChevronUp :size="iconSizes.default" :stroke-width="ICON_STROKE" />
    </span>
  </section>
</template>

<style scoped>
.ag-mini {
  position: absolute;
  inset-inline: 14px;
  inset-block-end: calc(var(--ag-safe-bottom) + 12px);
  z-index: 15;
  display: flex;
  align-items: center;
  gap: 10px;
  block-size: var(--ag-mini-player);
  padding-inline: 8px;
  border-radius: 32px;
  background: var(--ag-ink);
  color: var(--ag-bg);
  box-shadow: var(--ag-e2);
}
.ag-mini__play {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  inline-size: 48px;
  block-size: 48px;
  border: 0;
  border-radius: 50%;
  background: var(--ag-pri);
  color: var(--ag-onpri);
  cursor: pointer;
}
.ag-mini__play-icon {
  /* optical centring of the triangle */
  margin-inline-start: 2px;
}
.ag-mini__body {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-inline-size: 0;
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  font-family: var(--ag-font-ui);
  text-align: start;
  cursor: pointer;
}
.ag-mini__status {
  font-size: 11px;
  font-weight: 700;
  opacity: 0.72;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.ag-mini__label {
  font-size: 13.5px;
  font-weight: 700;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.ag-mini__track {
  display: block;
  margin-block-start: 5px;
  block-size: 3px;
  border-radius: 2px;
  background: color-mix(in srgb, var(--ag-bg) 24%, transparent);
  overflow: hidden;
}
.ag-mini__fill {
  display: block;
  block-size: 100%;
  background: var(--ag-hl-pink);
  transition: inline-size 200ms linear;
}
.ag-mini__chevron {
  display: inline-flex;
  flex: none;
  inline-size: 40px;
  justify-content: center;
  opacity: 0.85;
}
.ag-mini__play:focus-visible,
.ag-mini__body:focus-visible {
  outline: 3px solid var(--ag-hl-pink);
  outline-offset: 2px;
  border-radius: 8px;
}
@media (prefers-reduced-motion: reduce) {
  .ag-mini__fill {
    transition: none;
  }
}
</style>
