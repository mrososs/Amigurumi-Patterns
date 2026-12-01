<script setup lang="ts">
import { computed } from 'vue';
import { AgBadge } from '@amigurumi/ui';
import type { ApiMode } from '@amigurumi/contracts';
import { env } from '../../../app/env.ts';
import { useNative } from '../../../native/index.ts';
import { useLocale } from '../../../shared/components/useLocale.ts';

/**
 * Says plainly what is simulated in THIS build, so nobody mistakes it for production.
 * - `mock` mode: everything (data, accounts, voice, ads, push, analytics) is simulated.
 * - `local` / `staging`: data is live from the API; only the native device features are simulated.
 */
const props = withDefaults(defineProps<{ mode?: ApiMode }>(), { mode: undefined });
const { t } = useLocale();

const live = computed(() => (props.mode ?? env.apiMode) !== 'mock');
const MOCK_KEYS = ['data', 'account', 'voice', 'ads', 'push', 'analytics'] as const;
/** The last live item depends on what this device really offers: Keystore-backed storage, or memory only. */
const liveKeys = (persistent: boolean) =>
  ['voice', 'ads', 'push', persistent ? 'secureStorage' : 'secureStorageMemory'] as const;
const base = computed(() =>
  live.value ? 'profile.settings.prototype.live' : 'profile.settings.prototype',
);
// `persistent` is only true after the Android Keystore passed its probe at start-up; it is never assumed.
const keys = computed<readonly string[]>(() =>
  live.value ? liveKeys(useNative().secureSession.persistent) : MOCK_KEYS,
);
</script>

<template>
  <section
    class="mb-proto"
    :data-mode="live ? 'live' : 'mock'"
    data-testid="prototype-section"
    aria-labelledby="mb-proto-title"
  >
    <div class="mb-proto__head">
      <AgBadge :tone="live ? 'sage' : 'apricot'">
        {{ live ? t('profile.settings.prototype.live.badge') : t('state.prototype') }}
      </AgBadge>
      <h2 id="mb-proto-title" class="mb-proto__title">{{ t(`${base}.title`) }}</h2>
    </div>
    <p class="mb-proto__intro">{{ t(`${base}.intro`) }}</p>
    <ul class="mb-proto__list">
      <li v-for="key in keys" :key="key">{{ t(`${base}.${key}`) }}</li>
    </ul>
  </section>
</template>

<style>
.mb-proto {
  margin: 18px var(--ag-page-margin) 0;
  padding: 14px 16px;
  border: 1px dashed var(--ag-line2);
  border-radius: var(--ag-radius-lg);
  background: var(--ag-sunk);
}
.mb-proto__head {
  display: flex;
  align-items: center;
  gap: 10px;
}
.mb-proto__title {
  margin: 0;
  font-size: 15px;
  font-weight: 700;
  color: var(--ag-ink);
}
.mb-proto__intro {
  margin: 10px 0 6px;
  font-size: 13px;
  color: var(--ag-ink2);
}
.mb-proto__list {
  margin: 0;
  padding-inline-start: 18px;
  font-size: 13px;
  line-height: 1.6;
  color: var(--ag-ink2);
}
</style>
