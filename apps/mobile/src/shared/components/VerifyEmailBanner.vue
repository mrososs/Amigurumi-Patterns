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
 * Compact, non-blocking notice under the header while the signed-in reader's email is not verified. It re-reads the
 * profile (`getMe`) so the notice disappears once the address has been confirmed, on any device.
 *
 * Layout: icon and title on one row, the address on one line (a screen reader hears "We sent a link to" first), the
 * resend button below. On a wide card
 * (container query, not the viewport) the button moves to the end of the row. The address is a left-to-right
 * island inside the surrounding text (`<bdi dir="ltr">`) and may break anywhere, so a very long one never overflows.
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
  <aside
    v-if="visible && session.user"
    class="mb-verify-banner"
    :aria-label="t('auth.banner.title')"
    data-testid="verify-banner"
  >
    <div class="mb-verify-banner__card">
      <div class="mb-verify-banner__head">
        <MailWarning
          class="mb-verify-banner__icon"
          :size="iconSizes.nav"
          :stroke-width="ICON_STROKE"
          aria-hidden="true"
        />
        <p class="mb-verify-banner__title">{{ t('auth.banner.title') }}</p>
      </div>
      <p class="mb-verify-banner__body">
        <span class="mb-verify-banner__lead">{{ t('auth.banner.body') }}</span>
        <bdi dir="ltr" class="mb-verify-banner__email" data-testid="verify-email">{{
          session.user.email
        }}</bdi>
      </p>
      <div class="mb-verify-banner__actions">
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
        <p
          v-if="remaining > 0"
          class="mb-verify-banner__hint"
          role="status"
          data-testid="verify-cooldown"
        >
          {{ t('auth.banner.cooldown', { seconds: n(remaining) }) }}
        </p>
      </div>
    </div>
  </aside>
</template>

<style>
.mb-verify-banner {
  container: mb-verify / inline-size;
  margin: 12px var(--ag-page-margin) 0;
  min-inline-size: 0;
}
.mb-verify-banner__card {
  display: grid;
  gap: 2px;
  min-inline-size: 0;
  padding: 8px 12px;
  border-radius: var(--ag-radius-lg);
  background: var(--ag-apr);
  color: var(--ag-apr-t);
}
.mb-verify-banner__head {
  display: flex;
  align-items: center;
  gap: 8px;
  min-inline-size: 0;
}
.mb-verify-banner__icon {
  flex: none;
}
.mb-verify-banner__title {
  margin: 0;
  min-inline-size: 0;
  font-size: 13.5px;
  font-weight: 800;
  line-height: 1.25;
  overflow-wrap: anywhere;
}
.mb-verify-banner__body {
  position: relative;
  margin: 0;
  min-inline-size: 0;
  font-size: 12.5px;
  line-height: 1.4;
  overflow-wrap: anywhere;
}
/* "We sent a link to": read by screen readers right before the address, not drawn, so the card stays two short
   lines tall whatever the language or the length of the address. */
.mb-verify-banner__lead {
  position: absolute;
  inline-size: 1px;
  block-size: 1px;
  margin: -1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
/* The address: its own left-to-right island on its own line. An address longer than the card breaks anywhere
   instead of overflowing. */
.mb-verify-banner__email {
  display: inline-block;
  max-inline-size: 100%;
  min-inline-size: 0;
  unicode-bidi: isolate;
  font-weight: 700;
  overflow-wrap: anywhere;
  vertical-align: bottom;
}
.mb-verify-banner__actions {
  display: grid;
  gap: 4px;
  min-inline-size: 0;
  margin-block-start: 4px;
}
.mb-verify-banner .ag-btn {
  inline-size: 100%;
}
.mb-verify-banner__hint {
  margin: 0;
  font-size: 11.5px;
  line-height: 1.3;
  text-align: center;
}
/* Clearly enough room: the button sits at the end of the row. */
@container mb-verify (min-width: 400px) {
  .mb-verify-banner__card {
    grid-template-columns: minmax(0, 1fr) auto;
    column-gap: 12px;
    align-items: center;
  }
  .mb-verify-banner__head,
  .mb-verify-banner__body {
    grid-column: 1;
  }
  .mb-verify-banner__actions {
    grid-column: 2;
    grid-row: 1 / span 2;
    margin-block-start: 0;
    justify-items: center;
  }
  .mb-verify-banner .ag-btn {
    inline-size: auto;
  }
}
</style>
