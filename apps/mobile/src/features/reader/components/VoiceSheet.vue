<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import {
  Languages,
  Pause,
  Play,
  Repeat,
  SkipBack,
  SkipForward,
  Square,
  TriangleAlert,
} from '@lucide/vue';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';
import { formatNumber, type LocaleCode } from '@amigurumi/localization';
import { TTS_RATES, TTS_SLEEP_MINUTES, type TtsState } from '../../../native/index.ts';
import { engineSegment } from '../lib/voiceLabels.ts';
import BottomSheet from './BottomSheet.vue';

/**
 * Expanded voice reader (design 22): engine line, paragraph progress, previous / repeat / next, speed and sleep timer.
 * It says which engine is really speaking (Android voice, browser preview, or a silent simulation), and when the voice
 * for the pattern's language is missing it says so with the way to install it; it never reads in another language.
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
  repeat: [];
  /** Jump to a paragraph (index). */
  seek: [index: number];
  rate: [rate: number];
  sleep: [minutes: number | null];
  stop: [];
  retry: [];
  install: [];
  close: [];
}>();
const { t } = useI18n();

const busy = computed(() => props.state.status === 'playing' || props.state.status === 'loading');
const sleepMinutes = computed(() =>
  props.state.sleepRemainingMs === null ? null : Math.ceil(props.state.sleepRemainingMs / 60_000),
);
const language = computed(() => t(`language.${props.voiceLocale}`));
const segment = computed(() => engineSegment(props.state.engine));
const voiceName = computed(() =>
  props.state.langTag
    ? t('reader.voice.voiceNameTag', { language: language.value, tag: props.state.langTag })
    : t('reader.voice.voiceName', { language: language.value }),
);

const missing = computed(() => props.state.status === 'missing-voice');
const failed = computed(() => props.state.status === 'error');

const missingTitle = computed(() => {
  switch (props.state.voiceProblem) {
    case 'not-supported':
      return t('reader.voice.missing.unsupportedTitle', { language: language.value });
    case 'no-engine':
      return t('reader.voice.missing.noEngineTitle');
    default:
      return t('reader.voice.missing.dataTitle', { language: language.value });
  }
});
const missingBody = computed(() => {
  if (!props.state.canInstallVoice) {
    return t('reader.voice.missing.webHint', { language: language.value });
  }
  switch (props.state.voiceProblem) {
    case 'not-supported':
      return t('reader.voice.missing.unsupportedBody', { language: language.value });
    case 'no-engine':
      return t('reader.voice.missing.noEngineBody');
    default:
      return t('reader.voice.missing.dataBody', { language: language.value });
  }
});
const errorBody = computed(() => {
  switch (props.state.failure) {
    case 'network':
      return t('reader.voice.error.network');
    case 'audio-focus':
      return t('reader.voice.error.audioFocus');
    case 'timeout':
      return t('reader.voice.error.timeout');
    default:
      return t('reader.voice.error.engine');
  }
});

function onSeek(event: Event): void {
  const input = event.target;
  if (input instanceof HTMLInputElement) emit('seek', Number(input.value));
}
const fill = computed(() => `${props.state.progress * 100}%`);
const paragraphText = computed(() =>
  t('reader.voice.nowSpeaking', {
    current: formatNumber(Math.max(props.state.index, 0) + 1, props.locale),
    total: formatNumber(props.state.count, props.locale),
  }),
);
</script>

<template>
  <BottomSheet
    :open="open"
    :title="t('reader.voice.title')"
    :initial="0.8"
    protect-content
    @close="emit('close')"
  >
    <div class="ag-voice">
      <p class="ag-voice__engine" role="note" :data-engine="state.engine">
        <strong>{{ t(`reader.voice.engine.${segment}.short`) }}</strong>
        <span>{{ t(`reader.voice.engine.${segment}.note`) }}</span>
      </p>

      <section v-if="missing" class="ag-voice__panel" role="alert">
        <TriangleAlert :size="iconSizes.default" :stroke-width="ICON_STROKE" aria-hidden="true" />
        <div class="ag-voice__panel-body">
          <h3 class="ag-voice__panel-title">{{ missingTitle }}</h3>
          <p>{{ missingBody }}</p>
          <p v-if="state.failure === 'install-failed'" class="ag-voice__panel-extra">
            {{ t('reader.voice.missing.installFailed') }}
          </p>
          <div class="ag-voice__panel-actions">
            <button
              v-if="state.canInstallVoice"
              type="button"
              class="ag-voice__action is-primary"
              @click="emit('install')"
            >
              {{ t('reader.voice.missing.install') }}
            </button>
            <button type="button" class="ag-voice__action" @click="emit('retry')">
              {{ t('reader.voice.missing.recheck') }}
            </button>
          </div>
        </div>
      </section>

      <section v-else-if="failed" class="ag-voice__panel is-error" role="alert">
        <TriangleAlert :size="iconSizes.default" :stroke-width="ICON_STROKE" aria-hidden="true" />
        <div class="ag-voice__panel-body">
          <h3 class="ag-voice__panel-title">{{ t('reader.voice.error.title') }}</h3>
          <p>{{ errorBody }}</p>
          <div class="ag-voice__panel-actions">
            <button type="button" class="ag-voice__action is-primary" @click="emit('retry')">
              {{ t('actions.retry') }}
            </button>
          </div>
        </div>
      </section>

      <div class="ag-voice__now">
        <div class="ag-voice__eyebrow">{{ paragraphText }}</div>
        <div class="ag-voice__label" :lang="voiceLocale" dir="auto">{{ label }}</div>
      </div>

      <div>
        <input
          class="ag-voice__range"
          type="range"
          min="0"
          :max="Math.max(state.count - 1, 0)"
          step="1"
          :value="Math.max(state.index, 0)"
          :style="{ '--fill': fill }"
          :aria-label="t('reader.voice.progress')"
          :aria-valuetext="paragraphText"
          @change="onSeek"
        />
      </div>

      <div class="ag-voice__controls">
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
          class="ag-voice__btn"
          :aria-label="t('reader.voice.repeat')"
          @click="emit('repeat')"
        >
          <Repeat :size="iconSizes.default" :stroke-width="ICON_STROKE" aria-hidden="true" />
        </button>
        <button
          type="button"
          class="ag-voice__btn is-main"
          :aria-label="busy ? t('reader.voice.pause') : t('reader.voice.play')"
          @click="emit('toggle')"
        >
          <Pause
            v-if="busy"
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
          <div class="ag-voice__lang-name">{{ voiceName }}</div>
        </div>
      </div>
      <p class="ag-voice__note">{{ t('reader.voice.languageNote') }}</p>
      <p v-if="voiceLocale === 'ar'" class="ag-voice__note">{{ t('reader.voice.digitsNote') }}</p>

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
.ag-voice__engine {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: 0;
  padding: 10px 12px;
  border-radius: 12px;
  background: var(--ag-soft);
  color: var(--ag-ink2);
  font-size: 12.5px;
  line-height: 1.5;
}
.ag-voice__engine strong {
  color: var(--ag-ink);
  font-weight: 800;
}
/* Anything that is not the real Android voice is flagged as a preview. */
.ag-voice__engine:not([data-engine='android-native']) {
  background: var(--ag-apr);
  color: var(--ag-apr-t);
}
.ag-voice__engine:not([data-engine='android-native']) strong {
  color: inherit;
}
.ag-voice__panel {
  display: flex;
  gap: 12px;
  padding: 12px 14px;
  border: 1px solid var(--ag-warning);
  border-radius: 14px;
  background: var(--ag-surf);
  color: var(--ag-ink);
}
.ag-voice__panel.is-error {
  border-color: var(--ag-error);
}
.ag-voice__panel-body {
  flex: 1;
  min-inline-size: 0;
  font-size: 13px;
  line-height: 1.55;
}
.ag-voice__panel-body p {
  margin: 0;
}
.ag-voice__panel-title {
  margin: 0 0 4px;
  font-size: 14.5px;
  font-weight: 800;
}
.ag-voice__panel-extra {
  margin-block-start: 6px;
  color: var(--ag-mut);
}
.ag-voice__panel-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-block-start: 10px;
}
.ag-voice__action {
  min-block-size: var(--ag-target);
  padding-inline: 16px;
  border: 1px solid var(--ag-line2);
  border-radius: 24px;
  background: var(--ag-surf);
  color: var(--ag-ink);
  font-family: var(--ag-font-ui);
  font-size: 13.5px;
  font-weight: 700;
  cursor: pointer;
}
.ag-voice__action.is-primary {
  border-color: var(--ag-pri);
  background: var(--ag-pri);
  color: var(--ag-onpri);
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
.ag-voice__action:focus-visible,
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
