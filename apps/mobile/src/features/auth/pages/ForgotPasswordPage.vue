<script setup lang="ts">
import { Mail, MailCheck } from '@lucide/vue';
import { AgBadge, AgButton, StatePanel } from '@amigurumi/ui';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';
import AuthLayout from '../components/AuthLayout.vue';
import TextField from '../../../shared/components/TextField.vue';
import { useLocale } from '../../../shared/components/useLocale.ts';
import { env } from '../../../app/env.ts';
import { useForgotForm } from '../composables/useForgotForm.ts';

const { t } = useLocale();
const { email, errors, formError, sent, submitting, submit, openPrototypeReset } = useForgotForm();
</script>

<template>
  <AuthLayout
    :title="t('auth.forgot.title')"
    :subtitle="sent ? undefined : t('auth.forgot.subtitle')"
    fallback="/auth/login"
  >
    <form v-if="!sent" class="mb-auth__body" novalidate @submit.prevent="submit">
      <p v-if="formError" class="mb-form-alert" role="alert">{{ t(formError) }}</p>
      <TextField
        v-model="email"
        :label="t('auth.fields.email')"
        :icon="Mail"
        type="email"
        name="email"
        autocomplete="email"
        :placeholder="t('auth.fields.emailPlaceholder')"
        :hint="t('auth.forgot.hint')"
        :error="errors.email ? t(errors.email) : ''"
      />
      <AgButton type="submit" block :loading="submitting">{{ t('auth.forgot.submit') }}</AgButton>
    </form>

    <div v-else class="mb-auth__body" data-testid="forgot-sent">
      <StatePanel
        :title="t('auth.forgot.sentTitle')"
        :body="t('auth.forgot.sentBody', { email })"
        tone="success"
      >
        <template #icon>
          <MailCheck :size="iconSizes.large" :stroke-width="ICON_STROKE" />
        </template>
      </StatePanel>
      <div v-if="env.apiMode === 'mock'" class="mb-forgot__proto">
        <AgBadge tone="apricot">{{ t('state.prototype') }}</AgBadge>
        <p>{{ t('auth.forgot.prototypeNote') }}</p>
        <AgButton variant="secondary" block @click="openPrototypeReset">
          {{ t('auth.forgot.prototypeOpen') }}
        </AgButton>
      </div>
      <router-link to="/auth/login" class="mb-auth__link mb-forgot__back">
        {{ t('auth.forgot.backToLogin') }}
      </router-link>
    </div>
  </AuthLayout>
</template>

<style>
.mb-forgot__proto {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--ag-space-3);
  padding: 12px 14px;
  border: 1px dashed var(--ag-line2);
  border-radius: 14px;
  background: var(--ag-sunk);
}
.mb-forgot__proto p {
  margin: 0;
  font-size: 13px;
  color: var(--ag-ink2);
}
.mb-forgot__back {
  align-self: center;
  display: inline-flex;
  align-items: center;
  min-block-size: var(--ag-target);
}
</style>
