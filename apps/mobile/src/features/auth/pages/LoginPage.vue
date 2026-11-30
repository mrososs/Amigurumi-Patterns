<script setup lang="ts">
import { KeyRound, Mail } from '@lucide/vue';
import { computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { AgButton } from '@amigurumi/ui';
import AuthLayout from '../components/AuthLayout.vue';
import TextField from '../../../shared/components/TextField.vue';
import { useLocale } from '../../../shared/components/useLocale.ts';
import { usePreferencesStore } from '../../../stores/preferences.ts';
import { SESSION_EXPIRED_REASON } from '../composables/sessionLost.ts';
import { useLoginForm } from '../composables/useLoginForm.ts';

const { t } = useLocale();
const router = useRouter();
const route = useRoute();
const sessionExpired = computed(() => route.query.reason === SESSION_EXPIRED_REASON);
const preferences = usePreferencesStore();
const { email, password, errors, formError, submitting, submit } = useLoginForm();

function message(key: string | undefined): string {
  return key ? t(key) : '';
}

/** Guests may read public patterns, so browsing without an account counts as having passed onboarding. */
async function browseAsGuest(): Promise<void> {
  preferences.markOnboardingSeen();
  await router.replace('/tabs/home');
}
</script>

<template>
  <AuthLayout :title="t('auth.login.title')" :subtitle="t('auth.login.subtitle')">
    <p v-if="sessionExpired" class="mb-form-notice" role="status" data-testid="session-expired">
      {{ t('auth.login.sessionExpired') }}
    </p>
    <form class="mb-auth__body" novalidate @submit.prevent="submit">
      <p v-if="formError" class="mb-form-alert" role="alert">{{ t(formError) }}</p>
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
        name="password"
        autocomplete="current-password"
        :error="message(errors.password)"
      />
      <div class="mb-login__forgot">
        <router-link to="/auth/forgot" class="mb-auth__link mb-login__forgot-link">
          {{ t('auth.login.forgot') }}
        </router-link>
      </div>
      <AgButton type="submit" block :loading="submitting">{{ t('auth.login.submit') }}</AgButton>
    </form>

    <div class="mb-login__or" aria-hidden="true">
      <span class="mb-login__rule" />{{ t('auth.login.or') }}<span class="mb-login__rule" />
    </div>
    <AgButton variant="secondary" block data-testid="guest" @click="browseAsGuest">
      {{ t('auth.login.guest') }}
    </AgButton>
    <p class="mb-login__hint">{{ t('auth.login.guestHint') }}</p>

    <template #footer>
      {{ t('auth.login.newHere') }}
      <router-link to="/auth/register" class="mb-auth__link">
        {{ t('auth.login.createAccount') }}
      </router-link>
    </template>
  </AuthLayout>
</template>

<style>
.mb-login__forgot {
  display: flex;
  justify-content: flex-end;
  margin-block-start: -8px;
}
.mb-login__forgot-link {
  display: inline-flex;
  align-items: center;
  min-block-size: var(--ag-target);
  padding-inline: 4px;
  font-size: 14px;
  font-weight: 700;
}
.mb-login__or {
  display: flex;
  align-items: center;
  gap: 12px;
  font-size: 13px;
  color: var(--ag-mut);
}
.mb-login__rule {
  flex: 1;
  block-size: 1px;
  background: var(--ag-line);
}
.mb-login__hint {
  margin: 0;
  text-align: center;
  font-size: 13px;
  line-height: 1.5;
  color: var(--ag-mut);
}
</style>
