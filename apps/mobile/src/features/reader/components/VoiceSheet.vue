<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import {
  Languages,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  SkipBack,
  SkipForward,
  Square,
} from '@lucide/vue';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';
import { formatNumber, type LocaleCode } from '@amigurumi/localization';
import { TTS_RATES, TTS_SKIP_MS, TTS_SLEEP_MINUTES, type TtsState } from '../../../native/index.ts';
import BottomSheet from './BottomSheet.vue';

/**
 * Expanded voice reader (design 22): progress, paragraph skip, +-15 s, speed, sleep timer. It states clearly that the
 * voice is a PROTOTYPE simulation; native Android text-to-speech is a later task.
 */
const props = defineProps<{
  open: boolean;
  state: TtsState;
  /** The paragraph being read, shortened. */
  label: string;
  /** Language the voice reads in (the pattern's language). */
  voiceLocale: LocaleCode;
  locale: LocaleCode;
  /** Formats a duration in ms as mm:ss in the UI numerals. */
  clock: (ms: number) => string;
}>();
const emit = defineEmits<{
  toggle: [];
  previous: [];
  next: [];
  seek: [deltaMs: number];
  rate: [rate: number];
  sleep: [minutes: number | null];
  stop: [];
  close: [];
}>();
const { t } = useI18n();

const playing = computed(() => props.state.status === 'playing');
const sleepMinutes = computed(() =>
  props.state.sleepRemainingMs === null ? null : Math.ceil(props.state.sleepRemainingMs / 60_000),
);

function onSeek(event: Event): void {
  const input = event.target;
  if (input instanceof HTMLInputElement) emit('seek', Number(input.value) - props.state.positionMs);
}
const fill = computed(() =>
  props.state.durationMs > 0 ? `${(props.state.positionMs / props.state.durationMs) * 100}%` : '0%',
);
</script>

<template>
  <BottomSheet :open="open" :title="t('reader.voice.title')" :initial="0.8" @close="emit('close')">
    <div class="ag-voice">
      <p class="ag-voice__proto" role="note">{{ t('reader.voice.prototype') }}</p>

      <div class="ag-voice__now">
        <div class="ag-voice__eyebrow">
          {{
            t('reader.voice.nowSpeaking', {
              current: formatNumber(Math.max(state.index, 0) + 1, locale),
              total: formatNumber(state.count, locale),
            })
          }}
        </div>
        <div class="ag-voice__label" :lang="voiceLocale" dir="auto">{{ label }}</div>
      </div>

      <div>
        <input
          class="ag-voice__range"
          type="range"
          min="0"
          :max="Math.max(state.durationMs, 1)"
          step="1000"
          :value="state.positionMs"
          :style="{ '--fill': fill }"
          :aria-label="t('reader.voice.progress')"
          @change="onSeek"
        />
        <div class="ag-voice__times">
          <span>{{ clock(state.positionMs) }}</span>
          <span>{{ clock(state.durationMs) }}</span>
        </div>
      </div>

      <div class="ag-voice__controls">
        <button
          type="button"
          class="ag-voice__btn"
          :aria-label="t('reader.voice.back15')"
          @click="emit('seek', -TTS_SKIP_MS)"
        >
          <RotateCcw :size="iconSizes.default" :stroke-width="ICON_STROKE" aria-hidden="true" />
        </button>
        <button
          type="button"
          class="ag-voice__btn"
          :aria-label="t('reader.voice.previous')"
          @click="emit('previous')"
        >
          <SkipBack
            class="ag-mirror"
            :size="iconSizes.default"
            :stroke-width="ICON_STROKE"
            aria-hidden="true"
          />
        </button>
        <button
          type="button"
          class="ag-voice__btn is-main"
          :aria-label="playing ? t('reader.voice.pause') : t('reader.voice.play')"
          @click="emit('toggle')"
        >
          <Pause
            v-if="playing"
            :size="iconSizes.large"
            :stroke-width="ICON_STROKE"
            aria-hidden="true"
          />
          <Play v-else :size="iconSizes.large" :stroke-width="ICON_STROKE" aria-hidden="true" />
        </button>
        <button
          type="button"
          class="ag-voice__btn"
          :aria-label="t('reader.voice.next')"
          @click="emit('next')"
        >
          <SkipForward
            class="ag-mirror"
            :size="iconSizes.default"
            :stroke-width="ICON_STROKE"
            aria-hidden="true"
          />
        </button>
        <button
          type="button"
          class="ag-voice__btn"
          :aria-label="t('reader.voice.forward15')"
          @click="emit('seek', TTS_SKIP_MS)"
        >
          <RotateCw :size="iconSizes.default" :stroke-width="ICON_STROKE" aria-hidden="true" />
        </button>
      </div>

      <div>
        <h3 id="ag-voice-speed" class="ag-voice__label-sm">{{ t('reader.voice.speed') }}</h3>
        <div class="ag-voice__chips" role="radiogroup" aria-labelledby="ag-voice-speed">
          <button
            v-for="rate in TTS_RATES"
            :key="rate"
            type="button"
            role="radio"
            class="ag-voice__chip"
            :class="{ 'is-on': state.rate === rate }"
            :aria-checked="state.rate === rate"
            @click="emit('rate', rate)"
          >
            {{ formatNumber(rate, locale) }}×
          </button>
        </div>
      </div>

      <div>
        <h3 id="ag-voice-sleep" class="ag-voice__label-sm">{{ t('reader.voice.sleepTimer') }}</h3>
        <div class="ag-voice__chips" role="radiogroup" aria-labelledby="ag-voice-sleep">
          <button
            type="button"
            role="radio"
            class="ag-voice__chip"
            :class="{ 'is-on': sleepMinutes === null }"
            :aria-checked="sleepMinutes === null"
            @click="emit('sleep', null)"
          >
            {{ t('reader.voice.sleepOff') }}
          </button>
          <button
            v-for="minutes in TTS_SLEEP_MINUTES"
            :key="minutes"
            type="button"
            role="radio"
            class="ag-voice__chip"
            :aria-checked="false"
            @click="emit('sleep', minutes)"
          >
            {{ t('reader.voice.sleepMinutes', { n: formatNumber(minutes, locale) }) }}
          </button>
        </div>
        <p v-if="state.sleepRemainingMs !== null" class="ag-voice__sleep" role="status">
          {{ t('reader.voice.sleepRemaining', { time: clock(state.sleepRemainingMs) }) }}
        </p>
      </div>

      <div class="ag-voice__lang">
        <Languages :size="iconSizes.default" :stroke-width="ICON_STROKE" aria-hidden="true" />
        <div>
          <div class="ag-voice__lang-label">{{ t('reader.voice.voiceLanguage') }}</div>
          <div class="ag-voice__lang-name">
            {{ t('reader.voice.voiceName', { language: t(`language.${voiceLocale}`) }) }}
          </div>
        </div>
      </div>
      <p class="ag-voice__note">{{ t('reader.voice.languageNote') }}</p>

      <button type="button" class="ag-voice__stop" @click="emit('stop')">
        <Square :size="iconSizes.inline" :stroke-width="ICON_STROKE" aria-hidden="true" />
        {{ t('reader.voice.stop') }}
      </button>
    </div>
  </BottomSheet>
</template>

<style scoped>
.ag-voice {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.ag-voice__proto {
  margin: 0;
  padding: 10px 12px;
  border-radius: 12px;
  background: var(--ag-apr);
  color: var(--ag-apr-t);
  font-size: 12.5px;
  font-weight: 600;
  line-height: 1.5;
}
.ag-voice__now {
  padding: 12px 14px;
  border-radius: 14px;
  background: var(--ag-soft);
}
.ag-voice__eyebrow {
  font-size: 11.5px;
  font-weight: 800;
  color: var(--ag-pri-d);
}
.ag-voice__label {
  margin-block-start: 3px;
  font-size: 15px;
  font-weight: 700;
  line-height: 1.5;
  color: var(--ag-ink);
  display: -webkit-box;
  -webkit-line-clamp: 3;
  line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.ag-voice__range {
  inline-size: 100%;
  block-size: 28px;
  margin: 0;
  accent-color: var(--ag-pri);
  cursor: pointer;
}
.ag-voice__times {
  display: flex;
  justify-content: space-between;
  margin-block-start: 4px;
  font-size: 12px;
  color: var(--ag-mut);
  font-variant-numeric: tabular-nums;
}
.ag-voice__controls {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-inline: 2px;
}
.ag-voice__btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  inline-size: 52px;
  block-size: 52px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: var(--ag-ink);
  cursor: pointer;
}
.ag-voice__btn.is-main {
  inline-size: 64px;
  block-size: 64px;
  background: var(--ag-pri);
  color: var(--ag-onpri);
}
.ag-voice__btn:focus-visible,
.ag-voice__chip:focus-visible,
.ag-voice__stop:focus-visible {
  outline: 3px solid var(--ag-pri);
  outline-offset: 2px;
}
.ag-voice__label-sm {
  margin: 0 0 8px;
  font-size: 12.5px;
  font-weight: 800;
  color: var(--ag-ink2);
}
.ag-voice__chips {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.ag-voice__chip {
  min-block-size: 44px;
  padding-inline: 14px;
  border: 1px solid var(--ag-line);
  border-radius: 22px;
  background: var(--ag-surf);
  color: var(--ag-ink2);
  font-family: var(--ag-font-ui);
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}
.ag-voice__chip.is-on {
  border-color: var(--ag-ink);
  background: var(--ag-ink);
  color: var(--ag-bg);
}
.ag-voice__sleep {
  margin: 8px 0 0;
  font-size: 12.5px;
  color: var(--ag-mut);
}
.ag-voice__lang {
  display: flex;
  align-items: center;
  gap: 12px;
  min-block-size: 56px;
  padding-inline: 14px;
  border: 1px solid var(--ag-line2);
  border-radius: 14px;
  color: var(--ag-ink2);
}
.ag-voice__lang-label {
  font-size: 11.5px;
  font-weight: 700;
  color: var(--ag-mut);
}
.ag-voice__lang-name {
  font-size: 14.5px;
  font-weight: 700;
  color: var(--ag-ink);
}
.ag-voice__note {
  margin: 0;
  font-size: 12px;
  line-height: 1.5;
  color: var(--ag-mut);
  text-align: center;
}
.ag-voice__stop {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-block-size: var(--ag-target);
  border: 1px solid var(--ag-line2);
  border-radius: 24px;
  background: var(--ag-surf);
  color: var(--ag-ink);
  font-family: var(--ag-font-ui);
  font-size: 14.5px;
  font-weight: 700;
  cursor: pointer;
}
</style>
