<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { FlaskConical } from '@lucide/vue';
import { AgButton } from '@amigurumi/ui';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';
import { loadPrototypeAdminCredentials, type PrototypeCredentials } from '../mockCredentials.ts';

const emit = defineEmits<{ use: [credentials: PrototypeCredentials] }>();
const { t } = useI18n();
const credentials = ref<PrototypeCredentials | null>(null);
onMounted(async () => {
  credentials.value = await loadPrototypeAdminCredentials();
});
</script>

<template>
  <aside v-if="credentials" class="hint" aria-labelledby="mock-hint-title">
    <div class="hint__head">
      <FlaskConical :size="iconSizes.nav" :stroke-width="ICON_STROKE" aria-hidden="true" />
      <strong id="mock-hint-title">{{ t('adminMisc.login.mockTitle') }}</strong>
    </div>
    <p class="hint__body">{{ t('adminMisc.login.mockBody') }}</p>
    <dl class="hint__list" dir="ltr">
      <div>
        <dt>{{ t('adminMisc.login.mockEmail') }}</dt>
        <dd>{{ credentials.email }}</dd>
      </div>
      <div>
        <dt>{{ t('adminMisc.login.mockPassword') }}</dt>
        <dd>{{ credentials.password }}</dd>
      </div>
    </dl>
    <AgButton variant="secondary" size="sm" @click="emit('use', credentials)">
      {{ t('adminMisc.login.mockUse') }}
    </AgButton>
  </aside>
</template>

<style scoped>
.hint {
  display: grid;
  gap: var(--ag-space-2);
  padding: var(--ag-space-3) var(--ag-space-4);
  border: 1px dashed var(--ag-line2);
  border-radius: var(--ag-radius-md);
  background: var(--ag-sunk);
  font-size: 13px;
}
.hint__head {
  display: flex;
  align-items: center;
  gap: var(--ag-space-2);
  color: var(--ag-apr-t);
}
.hint__body {
  margin: 0;
  color: var(--ag-ink2);
}
.hint__list {
  display: grid;
  gap: 4px;
  margin: 0;
}
.hint__list > div {
  display: flex;
  gap: var(--ag-space-2);
}
.hint__list dt {
  min-inline-size: 64px;
  color: var(--ag-mut);
}
.hint__list dd {
  margin: 0;
  font-family: ui-monospace, Menlo, Consolas, monospace;
  font-weight: 700;
  color: var(--ag-ink);
}
.hint :deep(.ag-btn) {
  justify-self: start;
}
</style>
