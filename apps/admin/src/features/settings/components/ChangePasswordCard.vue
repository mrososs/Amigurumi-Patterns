<script setup lang="ts">
import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { CircleCheck } from '@lucide/vue';
import { AgButton } from '@amigurumi/ui';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';
import FormField from '../../../shared/ui/FormField.vue';
import { useChangePassword } from '../composables/useChangePassword.ts';
import type { PasswordField } from '../model.ts';

const { t } = useI18n();
const password = useChangePassword();
const reveal = ref(false);

function message(field: PasswordField): string | null {
  const code = password.errors.value[field];
  return code ? t(`adminMisc.settings.password.${code}`) : null;
}
</script>

<template>
  <section class="adm-card" aria-labelledby="password-title">
    <div class="adm-card__head">
      <div>
        <h2 id="password-title" class="adm-card__title">
          {{ t('adminMisc.settings.password.title') }}
        </h2>
        <p class="adm-card__sub">{{ t('adminMisc.settings.password.subtitle') }}</p>
      </div>
    </div>

    <div
      v-if="password.succeeded.value"
      class="adm-banner adm-banner--info"
      role="status"
      data-testid="password-success"
    >
      <CircleCheck
        class="adm-banner__icon"
        :size="iconSizes.nav"
        :stroke-width="ICON_STROKE"
        aria-hidden="true"
      />
      <div>
        <span class="adm-banner__title">{{ t('adminMisc.settings.password.success') }}</span>
        {{ t('adminMisc.settings.password.successBody') }}
      </div>
    </div>

    <form class="adm-stack" novalidate @submit.prevent="password.submit()">
      <p v-if="password.formError.value" class="adm-error" role="alert">
        {{ password.formError.value }}
      </p>

      <FormField :label="t('adminMisc.settings.password.current')" :error="message('current')">
        <template #default="{ id, describedby, invalid }">
          <input
            :id="id"
            v-model="password.form.current"
            class="adm-input adm-input--ltr"
            :type="reveal ? 'text' : 'password'"
            name="current-password"
            autocomplete="current-password"
            maxlength="128"
            :aria-describedby="describedby"
            :aria-invalid="invalid"
          />
        </template>
      </FormField>

      <FormField
        :label="t('adminMisc.settings.password.next')"
        :hint="t('adminMisc.settings.password.hint')"
        :error="message('next')"
      >
        <template #default="{ id, describedby, invalid }">
          <input
            :id="id"
            v-model="password.form.next"
            class="adm-input adm-input--ltr"
            :type="reveal ? 'text' : 'password'"
            name="new-password"
            autocomplete="new-password"
            maxlength="128"
            :aria-describedby="describedby"
            :aria-invalid="invalid"
          />
        </template>
      </FormField>

      <p class="strength" :data-level="password.strength.value" role="status">
        <span class="strength__label">{{ t('adminMisc.settings.password.strength.label') }}:</span>
        <span class="strength__bar" aria-hidden="true"><i /></span>
        <b>{{ t(`adminMisc.settings.password.strength.${password.strength.value}`) }}</b>
      </p>

      <FormField :label="t('adminMisc.settings.password.confirm')" :error="message('confirm')">
        <template #default="{ id, describedby, invalid }">
          <input
            :id="id"
            v-model="password.form.confirm"
            class="adm-input adm-input--ltr"
            :type="reveal ? 'text' : 'password'"
            name="confirm-password"
            autocomplete="new-password"
            maxlength="128"
            :aria-describedby="describedby"
            :aria-invalid="invalid"
          />
        </template>
      </FormField>

      <label class="reveal">
        <input v-model="reveal" type="checkbox" />
        {{ t('adminMisc.settings.password.show') }}
      </label>

      <AgButton type="submit" class="adm-btn" :loading="password.submitting.value">
        {{ t('adminMisc.settings.password.submit') }}
      </AgButton>
    </form>
  </section>
</template>

<style scoped>
.strength {
  display: flex;
  align-items: center;
  gap: var(--ag-space-2);
  margin: 0;
  font-size: 12.5px;
  color: var(--ag-mut);
}
.strength__bar {
  flex: 1;
  max-inline-size: 140px;
  block-size: 6px;
  border-radius: 3px;
  background: var(--ag-line);
  overflow: hidden;
}
.strength__bar i {
  display: block;
  block-size: 100%;
  inline-size: 0;
  background: var(--ag-error);
  transition: inline-size 150ms;
}
[data-level='weak'] .strength__bar i {
  inline-size: 30%;
}
[data-level='fair'] .strength__bar i {
  inline-size: 65%;
  background: var(--ag-warning);
}
[data-level='strong'] .strength__bar i {
  inline-size: 100%;
  background: var(--ag-success);
}
.reveal {
  display: flex;
  align-items: center;
  gap: var(--ag-space-2);
  font-size: 13.5px;
}
</style>
