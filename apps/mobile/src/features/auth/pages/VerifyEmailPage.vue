<script setup lang="ts">
import { CircleCheck, Link2, MailX } from '@lucide/vue';
import { useRouter } from 'vue-router';
import { AgButton, AgSkeleton, StatePanel } from '@amigurumi/ui';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';
import ErrorState from '../../../shared/components/ErrorState.vue';
import { useLocale } from '../../../shared/components/useLocale.ts';
import AuthLayout from '../components/AuthLayout.vue';
import { useVerifyEmail } from '../composables/useVerifyEmail.ts';

const { t } = useLocale();
const router = useRouter();
const { state, error, signedIn, verify, continueOn } = useVerifyEmail();
</script>

<template>
  <AuthLayout :title="t('auth.verify.title')" fallback="/tabs/home">
    <div
      v-if="state === 'verifying'"
      class="mb-verify__wait"
      role="status"
      data-testid="verify-verifying"
    >
      <AgSkeleton width="64px" height="64px" radius="32px" />
      <p>{{ t('auth.verify.verifying') }}</p>
    </div>

    <StatePanel
      v-else-if="state === 'success'"
      :title="t('auth.verify.successTitle')"
      :body="t('auth.verify.successBody')"
      tone="success"
      data-testid="verify-success"
    >
      <template #icon><CircleCheck :size="iconSizes.large" :stroke-width="ICON_STROKE" /></template>
      <AgButton data-testid="verify-continue" @click="continueOn">
        {{ signedIn ? t('auth.verify.continueProfile') : t('auth.verify.continueHome') }}
      </AgButton>
    </StatePanel>

    <StatePanel
      v-else-if="state === 'invalid'"
      :title="t('auth.verify.invalidTitle')"
      :body="t('auth.verify.invalidBody')"
      tone="error"
      data-testid="verify-invalid"
    >
      <template #icon><MailX :size="iconSizes.large" :stroke-width="ICON_STROKE" /></template>
      <AgButton
        variant="secondary"
        @click="router.replace(signedIn ? '/tabs/profile' : '/auth/login')"
      >
        {{ signedIn ? t('auth.verify.continueProfile') : t('auth.verify.signIn') }}
      </AgButton>
    </StatePanel>

    <StatePanel
      v-else-if="state === 'missing'"
      :title="t('auth.verify.missingTitle')"
      :body="t('auth.verify.missingBody')"
      tone="info"
      data-testid="verify-missing"
    >
      <template #icon><Link2 :size="iconSizes.large" :stroke-width="ICON_STROKE" /></template>
      <AgButton
        variant="secondary"
        @click="router.replace(signedIn ? '/tabs/profile' : '/auth/login')"
      >
        {{ signedIn ? t('auth.verify.continueProfile') : t('auth.verify.signIn') }}
      </AgButton>
    </StatePanel>

    <ErrorState v-else :error="error" @retry="verify" />
  </AuthLayout>
</template>

<style>
.mb-verify__wait {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--ag-space-3);
  padding-block: var(--ag-space-8);
  color: var(--ag-ink2);
}
.mb-verify__wait p {
  margin: 0;
  font-size: 14px;
}
</style>
