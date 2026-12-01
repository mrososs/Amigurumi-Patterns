<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { LICENSE_STATUSES, licenceKey } from '../model.ts';
import LicenceBadge from './LicenceBadge.vue';

const { t } = useI18n();
</script>

<template>
  <div class="legend">
    <p class="legend__reminder" role="note">{{ t('adminMedia.reminder') }}</p>
    <details>
      <summary>{{ t('adminMedia.licence.legend') }}</summary>
      <dl class="legend__list">
        <div v-for="status in LICENSE_STATUSES" :key="status" class="legend__row">
          <dt><LicenceBadge :status="status" /></dt>
          <dd>{{ t(`adminMedia.licence.meaning.${licenceKey(status)}`) }}</dd>
        </div>
      </dl>
    </details>
  </div>
</template>

<style scoped>
.legend {
  font-size: 13px;
  color: var(--ag-ink2);
}
.legend__reminder {
  margin: 0 0 var(--ag-space-2);
  font-weight: 600;
}
.legend summary {
  cursor: pointer;
  font-weight: 700;
}
.legend__list {
  display: grid;
  gap: 8px;
  margin: 10px 0 0;
}
.legend__row {
  display: grid;
  grid-template-columns: 170px minmax(0, 1fr);
  gap: 10px;
  align-items: center;
}
.legend__row dd {
  margin: 0;
}
@media (max-width: 599px) {
  .legend__row {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
