<script setup lang="ts">
import { computed, watch } from 'vue';
import { MailWarning } from '@lucide/vue';
import { useApiQuery } from '@amigurumi/api-client';
import { AgButton } from '@amigurumi/ui';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';
import { useSessionStore } from '../../stores/session.ts';
import { useLocale } from './useLocale.ts';
import { useResendVerification } from './useResendVerification.ts';

/**
 * Non-blocking notice under the header while the signed-in reader's email is not verified. It re-reads the
 * profile (`getMe`) so the notice disappears once the address has been confirmed, on any device.
 */
const session = useSessionStore();
const { t, n } = useLocale();
const { resend, pending, disabled, remaining } = useResendVerification();

const me = useApiQuery('getMe', undefined, { enabled: computed(() => session.isSignedIn) });
watch(
  () => me.data.value,
  (user) => {
    if (user) session.setUser(user);
  },
);

const visible = computed(() => session.user !== null && session.user.emailVerifiedAt === null);
</script>

<template>
  <aside v-if="visible && session.user" class="mb-verify-banner" data-testid="verify-banner">
    <MailWarning
      class="mb-verify-banner__icon"
      :size="iconSizes.default"
      :stroke-width="ICON_STROKE"
      aria-hidden="true"
    />
    <div class="mb-verify-banner__text">
      <p class="mb-verify-banner__title">{{ t('auth.banner.title') }}</p>
      <p class="mb-verify-banner__body">
        {{ t('auth.banner.body', { email: session.user.email }) }}
      </p>
      <p
        v-if="remaining > 0"
        class="mb-verify-banner__hint"
        role="status"
        data-testid="verify-cooldown"
      >
        {{ t('auth.banner.cooldown', { seconds: n(remaining) }) }}
      </p>
    </div>
    <AgButton
      size="sm"
      variant="secondary"
      :loading="pending"
      :disabled="disabled"
      data-testid="verify-resend"
      @click="resend"
    >
      {{ pending ? t('auth.banner.resending') : t('auth.banner.resend') }}
    </AgButton>
  </aside>
</template>

<style>
.mb-verify-banner {
  display: flex;
  align-items: center;
  gap: 12px;
  margin: 12px var(--ag-page-margin) 0;
  padding: 12px 14px;
  border-radius: var(--ag-radius-lg);
  background: var(--ag-apr);
  color: var(--ag-apr-t);
}
.mb-verify-banner__icon {
  flex: none;
}
.mb-verify-banner__text {
  flex: 1;
  min-inline-size: 0;
}
.mb-verify-banner__title {
  margin: 0;
  font-size: 13.5px;
  font-weight: 800;
}
.mb-verify-banner__body,
.mb-verify-banner__hint {
  margin: 2px 0 0;
  font-size: 12.5px;
  line-height: 1.45;
  overflow-wrap: anywhere;
}
.mb-verify-banner .ag-btn {
  flex: none;
}
</style>
