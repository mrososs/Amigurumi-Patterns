<script setup lang="ts">
import { KeyRound, Link2 } from '@lucide/vue';
import { useRouter } from 'vue-router';
import { AgButton, StatePanel } from '@amigurumi/ui';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';
import AuthLayout from '../components/AuthLayout.vue';
import PasswordStrength from '../components/PasswordStrength.vue';
import TextField from '../../../shared/components/TextField.vue';
import { useLocale } from '../../../shared/components/useLocale.ts';
import { useResetForm } from '../composables/useResetForm.ts';

const { t } = useLocale();
const router = useRouter();
const { token, password, confirm, errors, formError, submitting, strength, matches, submit } =
  useResetForm();

function message(key: string | undefined): string {
  return key ? t(key) : '';
}
</script>

<template>
  <AuthLayout
    :title="t('auth.reset.title')"
    :subtitle="token ? t('auth.reset.subtitle') : undefined"
    fallback="/auth/forgot"
  >
    <StatePanel
      v-if="!token"
      :title="t('auth.reset.missingTokenTitle')"
      :body="t('auth.reset.missingTokenBody')"
      tone="info"
      data-testid="reset-missing-token"
    >
      <template #icon><Link2 :size="iconSizes.large" :stroke-width="ICON_STROKE" /></template>
      <AgButton variant="secondary" @click="router.push('/auth/forgot')">
        {{ t('auth.reset.requestNew') }}
      </AgButton>
    </StatePanel>

    <form v-else class="mb-auth__body" novalidate @submit.prevent="submit">
      <p v-if="formError" class="mb-form-alert" role="alert">{{ t(formError) }}</p>
      <TextField
        v-model="password"
        :label="t('auth.fields.newPassword')"
        :icon="KeyRound"
        type="password"
        name="new-password"
        autocomplete="new-password"
        :placeholder="t('auth.fields.passwordPlaceholder')"
        :error="message(errors.password)"
      />
      <PasswordStrength :strength="strength" />
      <TextField
        v-model="confirm"
        :label="t('auth.fields.confirmPassword')"
        :icon="KeyRound"
        type="password"
        name="confirm-password"
        autocomplete="new-password"
        :success="matches ? t('auth.match.yes') : ''"
        :error="message(errors.confirm)"
      />
      <AgButton type="submit" block :loading="submitting">{{ t('auth.reset.submit') }}</AgButton>
    </form>
  </AuthLayout>
</template>
