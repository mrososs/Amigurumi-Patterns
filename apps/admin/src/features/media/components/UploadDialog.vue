<script setup lang="ts">
import { computed, ref, toRef, useId } from 'vue';
import { useI18n } from 'vue-i18n';
import { CircleCheck, FlaskConical, ImagePlus, Loader } from '@lucide/vue';
import { AgButton } from '@amigurumi/ui';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';
import { useFocusTrap } from '../../../shared/composables/useFocusTrap.ts';
import { ACCEPTED_TYPES, formatBytes } from '../model.ts';
import type { useMediaUpload } from '../composables/useMediaUpload.ts';
import MediaMetaForm from './MediaMetaForm.vue';

const props = defineProps<{
  open: boolean;
  flow: ReturnType<typeof useMediaUpload>;
}>();
const emit = defineEmits<{ close: [] }>();

const { t } = useI18n();
const id = useId();
const panel = ref<HTMLElement | null>(null);
const picker = ref<HTMLInputElement | null>(null);

function close() {
  if (props.flow.step.value === 'uploading') {
    props.flow.cancel();
    return;
  }
  if (props.flow.busy.value) return;
  void props.flow.abandon();
  emit('close');
}

useFocusTrap(panel, toRef(props, 'open'), { onEscape: close });

const steps = ['choose', 'upload', 'details'] as const;
const accept = ACCEPTED_TYPES.join(',');
const dragging = ref(false);

const stepStates = computed(() => {
  const current = props.flow.stepNumber.value;
  return steps.map((key, index) => ({
    key,
    done: index + 1 < current || props.flow.step.value === 'done',
    active: index + 1 === current && props.flow.step.value !== 'done',
  }));
});

async function onFinish() {
  if (await props.flow.finish()) emit('close');
}
function onPick(event: Event) {
  const input = event.target as HTMLInputElement;
  props.flow.choose(input.files?.[0] ?? null);
  input.value = '';
}
function onDrop(event: DragEvent) {
  dragging.value = false;
  props.flow.choose(event.dataTransfer?.files[0] ?? null);
}
</script>

<template>
  <Teleport to="body">
    <div v-if="open" class="up-scrim" @mousedown.self="close">
      <div
        ref="panel"
        class="up"
        role="dialog"
        aria-modal="true"
        :aria-labelledby="`${id}-title`"
        tabindex="-1"
      >
        <h2 :id="`${id}-title`" class="up__title">{{ t('adminMedia.uploadFlow.title') }}</h2>
        <ol class="steps">
          <li
            v-for="(s, index) in stepStates"
            :key="s.key"
            class="steps__item"
            :class="{ 'is-active': s.active, 'is-done': s.done }"
            :aria-current="s.active ? 'step' : undefined"
          >
            <span class="steps__dot">{{ index + 1 }}</span>
            {{ t(`adminMedia.uploadFlow.steps.${s.key}`) }}
          </li>
        </ol>

        <p v-if="flow.error.value" class="adm-banner adm-banner--error" role="alert">
          {{ flow.error.value }}
        </p>

        <!-- Step 1 -->
        <div v-if="flow.step.value === 'choose'" class="adm-stack">
          <div
            class="drop"
            :class="{ 'is-over': dragging }"
            @dragover.prevent="dragging = true"
            @dragleave="dragging = false"
            @drop.prevent="onDrop"
          >
            <ImagePlus :size="iconSizes.large" :stroke-width="ICON_STROKE" aria-hidden="true" />
            <strong>{{ t('adminMedia.uploadFlow.chooseFile') }}</strong>
            <span class="adm-muted">{{ t('adminMedia.uploadFlow.chooseBody') }}</span>
            <input
              ref="picker"
              class="sr-only"
              type="file"
              :accept="accept"
              :aria-label="t('adminMedia.dropzone.choose')"
              @change="onPick"
            />
            <AgButton variant="secondary" class="adm-btn" @click="picker?.click()">
              {{ t('adminMedia.dropzone.choose') }}
            </AgButton>
          </div>
          <p v-if="flow.file.value" class="chosen">
            <span class="adm-muted">{{ t('adminMedia.uploadFlow.selected') }}</span>
            <strong dir="ltr">{{ flow.file.value.name }}</strong>
            <span class="adm-muted" dir="ltr">{{ formatBytes(flow.file.value.size) }}</span>
          </p>
        </div>

        <!-- Step 2 -->
        <div v-else-if="flow.step.value === 'uploading'" class="adm-stack" aria-live="polite">
          <p class="adm-row">
            <Loader :size="iconSizes.nav" :stroke-width="ICON_STROKE" class="spin" />{{
              t('adminMedia.uploadFlow.uploading')
            }}
          </p>
          <ul class="checks">
            <li :class="{ 'is-done': flow.progress.value.requested }">
              <CircleCheck :size="iconSizes.nav" :stroke-width="ICON_STROKE" aria-hidden="true" />
              {{ t('adminMedia.uploadFlow.requestedTarget') }}
            </li>
            <li :class="{ 'is-done': flow.progress.value.sent }">
              <CircleCheck :size="iconSizes.nav" :stroke-width="ICON_STROKE" aria-hidden="true" />
              {{ t('adminMedia.uploadFlow.sentBytes') }}
            </li>
          </ul>
        </div>

        <!-- Step 3 -->
        <div v-else class="adm-stack">
          <p class="adm-muted">{{ t('adminMedia.uploadFlow.uploaded') }}</p>
          <MediaMetaForm
            :model-value="flow.meta.value"
            :errors="flow.metaErrors.value"
            @update:model-value="flow.setMeta"
          />
        </div>

        <p v-if="flow.prototype" class="adm-banner adm-banner--sample" role="note">
          <FlaskConical
            class="adm-banner__icon"
            :size="iconSizes.nav"
            :stroke-width="ICON_STROKE"
            aria-hidden="true"
          />
          <span>{{ t('adminMedia.uploadFlow.simulated') }}</span>
        </p>

        <div class="up__actions">
          <AgButton
            variant="secondary"
            class="adm-btn"
            :disabled="flow.busy.value && flow.step.value !== 'uploading'"
            @click="close"
          >
            {{
              flow.step.value === 'details' || flow.step.value === 'uploading'
                ? t('adminMedia.uploadFlow.cancel')
                : t('actions.cancel')
            }}
          </AgButton>
          <AgButton
            v-if="flow.step.value === 'choose'"
            class="adm-btn"
            :disabled="!flow.file.value"
            :loading="flow.busy.value"
            @click="flow.upload()"
          >
            {{
              flow.error.value && flow.file.value
                ? t('adminMedia.uploadFlow.retry')
                : t('adminMedia.uploadFlow.startUpload')
            }}
          </AgButton>
          <AgButton
            v-if="flow.step.value === 'details' && flow.error.value"
            variant="ghost"
            class="adm-btn"
            :disabled="flow.busy.value"
            @click="flow.chooseAnother()"
          >
            {{ t('adminMedia.uploadFlow.chooseFile') }}
          </AgButton>
          <AgButton
            v-else-if="flow.step.value === 'details'"
            class="adm-btn"
            :loading="flow.busy.value"
            @click="onFinish"
          >
            {{ t('adminMedia.uploadFlow.finish') }}
          </AgButton>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.up-scrim {
  position: fixed;
  inset: 0;
  z-index: 60;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: var(--ag-space-4);
  background: rgba(43, 31, 30, 0.45);
}
.up {
  display: grid;
  gap: var(--ag-space-4);
  inline-size: min(560px, 100%);
  max-block-size: 100%;
  overflow-y: auto;
  padding: 26px;
  border-radius: 20px;
  background: var(--ag-surf);
  color: var(--ag-ink);
  box-shadow: var(--ag-e3);
  font-family: var(--ag-font-ui);
}
.up:focus {
  outline: none;
}
.up__title {
  margin: 0;
  font-family: var(--ag-font-display);
  font-weight: 600;
  font-size: 21px;
}
.up__actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: var(--ag-space-3);
}
.steps {
  display: flex;
  gap: var(--ag-space-4);
  margin: 0;
  padding: 0;
  list-style: none;
  font-size: 13px;
  color: var(--ag-mut);
}
.steps__item {
  display: flex;
  align-items: center;
  gap: 6px;
  font-weight: 600;
}
.steps__item.is-active {
  color: var(--ag-pri-d);
  font-weight: 800;
}
.steps__item.is-done {
  color: var(--ag-sage-t);
}
.steps__dot {
  display: grid;
  place-items: center;
  inline-size: 22px;
  block-size: 22px;
  border-radius: 50%;
  background: var(--ag-sunk);
  font-size: 12px;
  font-weight: 800;
}
.is-active .steps__dot {
  background: var(--ag-pri);
  color: var(--ag-onpri);
}
.is-done .steps__dot {
  background: var(--ag-sage);
}
.drop {
  display: grid;
  justify-items: center;
  gap: var(--ag-space-2);
  padding: var(--ag-space-6);
  border: 2px dashed var(--ag-line2);
  border-radius: var(--ag-radius-lg);
  text-align: center;
  color: var(--ag-pri);
}
.drop.is-over {
  border-color: var(--ag-pri);
  background: var(--ag-soft);
}
.drop strong {
  color: var(--ag-ink);
}
.chosen {
  display: flex;
  flex-wrap: wrap;
  gap: var(--ag-space-2);
  align-items: baseline;
  margin: 0;
  font-size: 13.5px;
}
.checks {
  display: grid;
  gap: var(--ag-space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}
.checks li {
  display: flex;
  align-items: center;
  gap: var(--ag-space-2);
  color: var(--ag-mut);
}
.checks li.is-done {
  color: var(--ag-success);
  font-weight: 700;
}
.spin {
  animation: ag-spin 900ms linear infinite;
}
</style>
