<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { RouterLink, useRoute } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { isApiClientError, useApiClient, type ApiClientError } from '@amigurumi/api-client';
import type { AdminPattern } from '@amigurumi/contracts';
import { AgButton, AgSkeleton, StatePanel } from '@amigurumi/ui';
import PatternEditor from '../components/PatternEditor.vue';
import '../editor.css';

const { t } = useI18n();
const route = useRoute();
const client = useApiClient();

type Phase = 'loading' | 'ready' | 'error';

const routeId = computed(() => {
  const id = route.params.id;
  return typeof id === 'string' && id !== '' ? id : null;
});

const phase = ref<Phase>(routeId.value ? 'loading' : 'ready');
const pattern = ref<AdminPattern | null>(null);
const error = ref<ApiClientError | null>(null);
/** Bumps to remount the workspace when another pattern is opened. */
const generation = ref(0);
/** Id of a pattern created in this page: the route changes to it, but nothing needs loading. */
let adopted: string | null = null;

async function load(id: string | null) {
  error.value = null;
  if (id === null) {
    pattern.value = null;
    phase.value = 'ready';
    generation.value += 1;
    return;
  }
  phase.value = 'loading';
  try {
    pattern.value = await client.call('adminGetPattern', { params: { id } });
    phase.value = 'ready';
    generation.value += 1;
  } catch (caught) {
    error.value = isApiClientError(caught) ? caught : null;
    phase.value = 'error';
  }
}

watch(
  routeId,
  (id) => {
    if (id !== null && id === adopted) return;
    adopted = null;
    void load(id);
  },
  { immediate: true },
);
</script>

<template>
  <div v-if="phase === 'loading'" class="ed-loading" role="status" :aria-label="t('state.loading')">
    <AgSkeleton style="block-size: 64px" />
    <AgSkeleton style="block-size: 420px" />
  </div>

  <StatePanel
    v-else-if="phase === 'error'"
    :title="error?.code === 'not_found' ? t('adminEditor.page.notFound') : t('state.errorTitle')"
    :body="error ? t(error.messageKey) : t('state.errorBody')"
  >
    <AgButton v-if="error?.code !== 'not_found'" variant="secondary" @click="load(routeId)">
      {{ t('actions.retry') }}
    </AgButton>
    <RouterLink to="/patterns" class="ag-btn ag-btn--secondary ag-btn--md">
      {{ t('adminEditor.header.back') }}
    </RouterLink>
  </StatePanel>

  <PatternEditor v-else :key="generation" :pattern="pattern" @created="(id) => (adopted = id)" />
</template>
