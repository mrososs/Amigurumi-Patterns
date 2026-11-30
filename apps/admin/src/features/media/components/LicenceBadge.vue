<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import type { LicenseStatus } from '@amigurumi/contracts';
import { AgBadge } from '@amigurumi/ui';
import { licenceKey, licenceTone } from '../model.ts';

/** `undefined` means the server did not report a licence: it is UNKNOWN, never confirmed. */
defineProps<{ status: LicenseStatus | undefined }>();
const { t } = useI18n();
</script>

<template>
  <AgBadge
    v-if="status === undefined"
    tone="neutral"
    :title="t('adminMedia.licence.meaningUnknown')"
  >
    {{ t('adminMedia.licence.unknown') }}
  </AgBadge>
  <AgBadge
    v-else
    :tone="licenceTone(status)"
    :title="t(`adminMedia.licence.meaning.${licenceKey(status)}`)"
  >
    {{ t(`adminMedia.licence.${licenceKey(status)}`) }}
  </AgBadge>
</template>
