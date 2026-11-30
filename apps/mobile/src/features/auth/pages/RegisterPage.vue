<script setup lang="ts">
import { BookmarkCheck, KeyRound, Mail, UserRound } from '@lucide/vue';
import { AgButton } from '@amigurumi/ui';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';
import AuthLayout from '../components/AuthLayout.vue';
import PasswordStrength from '../components/PasswordStrength.vue';
import TermsCheckbox from '../components/TermsCheckbox.vue';
import TextField from '../../../shared/components/TextField.vue';
import { useLocale } from '../../../shared/components/useLocale.ts';
import { passwordStrength } from '../composables/passwordStrength.ts';
import { useRegisterForm } from '../composables/useRegisterForm.ts';

const { t } = useLocale();
const { displayName, email, password, acceptedTerms, errors, formError, submitting, submit } =
  useRegisterForm();

function message(key: string | undefined): string {
  return key ? t(key) : '';
}
</script>

<template>
  <AuthLayout
    :title="t('auth.register.title')"
    :subtitle="t('auth.register.subtitle')"
    fallback="/auth/login"
  >
    <div class="mb-register__note">
      <BookmarkCheck :size="iconSizes.default" :stroke-width="ICON_STROKE" aria-hidden="true" />
      <span>{{ t('auth.register.syncNote') }}</span>
    </div>
    <form class="mb-auth__body" novalidate @submit.prevent="submit">
      <p v-if="formError" class="mb-form-alert" role="alert">{{ t(formError) }}</p>
      <TextField
        v-model="displayName"
        :label="t('auth.fields.name')"
        :icon="UserRound"
        name="name"
        autocomplete="name"
        :placeholder="t('auth.fields.namePlaceholder')"
        :error="message(errors.displayName)"
      />
      <TextField
        v-model="email"
        :label="t('auth.fields.email')"
        :icon="Mail"
        type="email"
        name="email"
        autocomplete="email"
        :placeholder="t('auth.fields.emailPlaceholder')"
        :error="message(errors.email)"
      />
      <TextField
        v-model="password"
        :label="t('auth.fields.password')"
        :icon="KeyRound"
        type="password"
        name="new-password"
        autocomplete="new-password"
        :placeholder="t('auth.fields.passwordPlaceholder')"
        :error="message(errors.password)"
      />
      <PasswordStrength :strength="passwordStrength(password)" />
      <TermsCheckbox
        v-model="acceptedTerms"
        :label="t('auth.register.terms')"
        :error="message(errors.acceptedTerms)"
      />
      <AgButton type="submit" block :loading="submitting">{{ t('auth.register.submit') }}</AgButton>
    </form>

    <template #footer>
      {{ t('auth.register.haveAccount') }}
      <router-link to="/auth/login" class="mb-auth__link">{{
        t('auth.register.signIn')
      }}</router-link>
    </template>
  </AuthLayout>
</template>

<style>
.mb-register__note {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 14px;
  border-radius: 14px;
  background: var(--ag-sage);
  color: var(--ag-sage-t);
  font-size: 13px;
  line-height: 1.5;
}
.mb-register__note svg {
  flex: none;
}
</style>
