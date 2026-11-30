<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { AgButton, AgSkeleton } from '@amigurumi/ui';
import { useFormat } from '../../../shared/composables/useFormat.ts';
import ErrorState from '../../../shared/ui/ErrorState.vue';
import FormField from '../../../shared/ui/FormField.vue';
import SwitchToggle from '../../../shared/ui/SwitchToggle.vue';
import { useAppSettings } from '../composables/useAppSettings.ts';

const { t } = useI18n();
const fmt = useFormat();
const settings = useAppSettings();

const failed = computed(() => settings.query.isError.value && !settings.query.data.value);
const savedAt = computed(() => settings.query.data.value?.updatedAt ?? null);
</script>

<template>
  <section class="adm-card" aria-labelledby="app-title">
    <div class="adm-card__head">
      <div>
        <h2 id="app-title" class="adm-card__title">{{ t('adminMisc.settings.app.title') }}</h2>
        <p class="adm-card__sub">{{ t('adminMisc.settings.app.subtitle') }}</p>
      </div>
    </div>

    <ErrorState
      v-if="failed"
      :error="settings.query.error.value"
      :title="t('adminMisc.settings.app.loadFailed')"
      @retry="settings.query.refetch()"
    />
    <AgSkeleton v-else-if="settings.query.isPending.value" height="140px" />
    <form v-else class="adm-stack" novalidate @submit.prevent="settings.save()">
      <p v-if="!settings.canEdit.value" class="adm-banner adm-banner--info" role="note">
        {{ t('adminMisc.settings.app.ownerOnly') }}
      </p>

      <FormField
        :label="t('adminMisc.settings.app.minVersion')"
        :hint="t('adminMisc.settings.app.minVersionHint')"
        :error="
          settings.versionInvalid.value ? t('adminMisc.settings.app.minVersionInvalid') : null
        "
      >
        <template #default="{ id, describedby, invalid }">
          <input
            :id="id"
            v-model="settings.form.minSupportedAppVersion"
            class="adm-input adm-input--ltr"
            dir="ltr"
            inputmode="decimal"
            maxlength="20"
            spellcheck="false"
            :disabled="!settings.canEdit.value"
            :aria-describedby="describedby"
            :aria-invalid="invalid"
          />
        </template>
      </FormField>

      <div class="line">
        <div>
          <div class="line__label">{{ t('adminMisc.settings.app.voice') }}</div>
          <div class="adm-hint">{{ t('adminMisc.settings.app.voiceHint') }}</div>
        </div>
        <SwitchToggle
          v-model="settings.form.voiceReaderEnabled"
          :label="t('adminMisc.settings.app.voice')"
          :disabled="!settings.canEdit.value"
        />
      </div>

      <p v-if="settings.formError.value" class="adm-error" role="alert">
        {{ settings.formError.value }}
      </p>

      <div class="adm-row">
        <AgButton
          v-if="settings.canEdit.value"
          type="submit"
          class="adm-btn"
          :disabled="!settings.dirty.value"
          :loading="settings.saving.value"
        >
          {{ t('adminMisc.settings.app.save') }}
        </AgButton>
        <span class="adm-hint">
          {{
            savedAt
              ? t('adminMisc.settings.app.lastSaved', { when: fmt.dateTime(savedAt) })
              : t('adminMisc.settings.app.neverSaved')
          }}
        </span>
      </div>
    </form>
  </section>
</template>

<style scoped>
.line {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--ag-space-3);
}
.line__label {
  font-size: 14px;
  font-weight: 700;
}
</style>
