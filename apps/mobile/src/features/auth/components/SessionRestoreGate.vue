<script setup lang="ts">
import { computed } from 'vue';
import { assets } from '@amigurumi/ui';
import { useSessionRestore } from '../../../app/sessionRestore.ts';
import AssetImage from '../../../shared/components/AssetImage.vue';
import ErrorState from '../../../shared/components/ErrorState.vue';
import { useLocale } from '../../../shared/components/useLocale.ts';
import { useRestoreStore } from '../../../stores/sessionRestore.ts';

/**
 * Covers the app while a stored session is being verified at start-up, so the reader sees the splash instead of a flash of the
 * sign-in screen. If the server cannot be reached the session is kept and the reader gets the usual error state with Retry;
 * nothing here signs anyone out.
 */
const restore = useRestoreStore();
const flow = useSessionRestore();
const { t } = useLocale();
const visible = computed(() => restore.phase !== 'ready');

function retry(): void {
  void flow?.retry();
}
</script>

<template>
  <div v-if="visible" class="mb-restore" data-testid="session-restore">
    <ErrorState v-if="restore.phase === 'failed'" :error="restore.error" @retry="retry" />
    <div
      v-else
      class="mb-restore__wait"
      role="status"
      :aria-label="t('onboarding.splash.loading')"
      data-testid="session-restoring"
    >
      <span class="mb-restore__mascot"><AssetImage :asset="assets.brand.mascot" contain /></span>
      <span class="mb-restore__dots" aria-hidden="true">
        <span class="mb-restore__dot" style="animation-delay: 0s" />
        <span class="mb-restore__dot" style="animation-delay: 0.2s" />
        <span class="mb-restore__dot" style="animation-delay: 0.4s" />
      </span>
    </div>
  </div>
</template>

<style>
.mb-restore {
  position: absolute;
  inset: 0;
  z-index: 10000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: var(--ag-space-6);
  background: var(--ag-bg);
}
.mb-restore__wait {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 28px;
}
.mb-restore__mascot {
  display: block;
  inline-size: 140px;
}
.mb-restore__dots {
  display: flex;
  gap: 8px;
}
.mb-restore__dot {
  inline-size: 7px;
  block-size: 7px;
  border-radius: 4px;
  background: var(--ag-pri);
  animation: mb-restore-dot 1.2s infinite;
}
@keyframes mb-restore-dot {
  0%,
  100% {
    opacity: 0.25;
  }
  50% {
    opacity: 1;
  }
}
@media (prefers-reduced-motion: reduce) {
  .mb-restore__dot {
    animation: none;
  }
}
</style>
