<script setup lang="ts">
import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { CalendarClock, Send } from '@lucide/vue';
import { AgButton } from '@amigurumi/ui';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';
import FormField from '../../../shared/ui/FormField.vue';
import {
  BODY_LIMIT,
  TITLE_LIMIT,
  defaultScheduleValue,
  type Audience,
  type ComposeForm,
  type ComposeIntent,
} from '../model.ts';
import type { ComposeErrors } from '../composables/useBroadcasts.ts';

const props = defineProps<{
  modelValue: ComposeForm;
  errors: ComposeErrors;
  formError: string | null;
  busy: boolean;
  patterns: readonly { id: string; title: string }[];
}>();
const emit = defineEmits<{
  'update:modelValue': [form: ComposeForm];
  submit: [intent: ComposeIntent];
}>();

const { t } = useI18n();
const scheduling = ref(false);

function patch<K extends keyof ComposeForm>(key: K, value: ComposeForm[K]) {
  emit('update:modelValue', { ...props.modelValue, [key]: value });
}
const text = (e: Event) => (e.target as HTMLInputElement | HTMLTextAreaElement).value;
const AUDIENCES: readonly Audience[] = ['all', 'ar', 'en'];
const audienceLabel = (a: Audience) =>
  t(
    `adminMisc.notifications.compose.${a === 'all' ? 'audienceAll' : a === 'ar' ? 'audienceAr' : 'audienceEn'}`,
  );

function errorText(field: 'title' | 'body' | 'scheduleAt'): string | null {
  const code = props.errors[field];
  if (!code) return null;
  if (code === 'titleRequired') return t('adminMisc.notifications.compose.titleRequired');
  if (code === 'messageRequired') return t('adminMisc.notifications.compose.messageRequired');
  if (code === 'past') return t('adminMisc.notifications.compose.past');
  return t('adminShell.form.checkFields');
}

function onSchedule() {
  if (!scheduling.value) {
    scheduling.value = true;
    if (!props.modelValue.scheduleAt) patch('scheduleAt', defaultScheduleValue());
    return;
  }
  emit('submit', 'schedule');
}
</script>

<template>
  <section class="adm-card compose" aria-labelledby="compose-title">
    <div class="adm-card__head">
      <h2 id="compose-title" class="adm-card__title">
        {{ t('adminMisc.notifications.compose.title') }}
      </h2>
    </div>
    <form class="adm-stack" novalidate @submit.prevent="emit('submit', 'send')">
      <FormField
        :label="t('adminMisc.notifications.compose.notifTitle')"
        :error="errorText('title')"
        :counter="{ count: [...modelValue.title].length, max: TITLE_LIMIT }"
      >
        <template #default="{ id, describedby, invalid }">
          <input
            :id="id"
            class="adm-input"
            type="text"
            :maxlength="TITLE_LIMIT + 20"
            :value="modelValue.title"
            :aria-describedby="describedby"
            :aria-invalid="invalid"
            @input="patch('title', text($event))"
          />
        </template>
      </FormField>
      <FormField
        :label="t('adminMisc.notifications.compose.message')"
        :error="errorText('body')"
        :counter="{ count: [...modelValue.body].length, max: BODY_LIMIT }"
      >
        <template #default="{ id, describedby, invalid }">
          <textarea
            :id="id"
            class="adm-textarea"
            rows="3"
            :maxlength="BODY_LIMIT + 40"
            :value="modelValue.body"
            :aria-describedby="describedby"
            :aria-invalid="invalid"
            @input="patch('body', text($event))"
          />
        </template>
      </FormField>
      <div class="adm-grid-2">
        <FormField :label="t('adminMisc.notifications.compose.audience')">
          <template #default="{ id }">
            <select
              :id="id"
              class="adm-select-input"
              :value="modelValue.audience"
              @change="patch('audience', ($event.target as HTMLSelectElement).value as Audience)"
            >
              <option v-for="a in AUDIENCES" :key="a" :value="a">{{ audienceLabel(a) }}</option>
            </select>
          </template>
        </FormField>
        <FormField :label="t('adminMisc.notifications.compose.pattern')">
          <template #default="{ id }">
            <select
              :id="id"
              class="adm-select-input"
              :value="modelValue.patternId"
              @change="patch('patternId', ($event.target as HTMLSelectElement).value)"
            >
              <option value="">{{ t('adminMisc.notifications.compose.noPattern') }}</option>
              <option v-for="p in patterns" :key="p.id" :value="p.id">{{ p.title }}</option>
            </select>
          </template>
        </FormField>
      </div>
      <FormField
        v-if="scheduling"
        :label="t('adminMisc.notifications.compose.scheduleAt')"
        :hint="t('adminMisc.notifications.compose.scheduleHint')"
        :error="errorText('scheduleAt')"
      >
        <template #default="{ id, describedby, invalid }">
          <input
            :id="id"
            class="adm-input adm-input--ltr"
            type="datetime-local"
            :value="modelValue.scheduleAt"
            :aria-describedby="describedby"
            :aria-invalid="invalid"
            @input="patch('scheduleAt', text($event))"
          />
        </template>
      </FormField>

      <p v-if="formError" class="adm-error" role="alert">{{ formError }}</p>

      <div class="actions">
        <AgButton
          variant="secondary"
          class="adm-btn"
          :disabled="busy"
          @click="emit('submit', 'draft')"
        >
          {{ t('adminMisc.notifications.compose.saveDraft') }}
        </AgButton>
        <AgButton variant="secondary" class="adm-btn" :disabled="busy" @click="onSchedule">
          <CalendarClock :size="iconSizes.nav" :stroke-width="ICON_STROKE" aria-hidden="true" />
          {{
            scheduling
              ? t('adminMisc.notifications.compose.confirmSchedule')
              : t('adminMisc.notifications.compose.schedule')
          }}
        </AgButton>
        <AgButton type="submit" class="adm-btn grow" :loading="busy">
          <Send :size="iconSizes.nav" :stroke-width="ICON_STROKE" aria-hidden="true" />
          {{ t('adminMisc.notifications.compose.sendNow') }}
        </AgButton>
      </div>
    </form>
  </section>
</template>

<style scoped>
.compose {
  padding: 24px;
}
.actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--ag-space-3);
  margin-block-start: 6px;
}
.actions > * {
  flex: 1;
}
.grow {
  flex: 1.2;
}
</style>
