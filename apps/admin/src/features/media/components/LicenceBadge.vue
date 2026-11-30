<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import type { LicenseStatus } from '@amigurumi/contracts';
import { AgBadge } from '@amigurumi/ui';
import { licenceKey, licenceTone } from '../model.ts';

defineProps<{ status: LicenseStatus }>();
const { t } = useI18n();
</script>

<template>
  <AgBadge
    :tone="licenceTone(status)"
    :title="t(`adminMedia.licence.meaning.${licenceKey(status)}`)"
  >
    {{ t(`adminMedia.licence.${licenceKey(status)}`) }}
  </AgBadge>
</template>
