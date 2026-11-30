<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { Lock, ShieldOff, UserCheck } from '@lucide/vue';
import { AgBadge, AgButton } from '@amigurumi/ui';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';
import { useFormat } from '../../../shared/composables/useFormat.ts';
import StatusBadge from '../../../shared/ui/StatusBadge.vue';
import type { Reader } from '../composables/useReaders.ts';

defineProps<{ reader: Reader; isOwner: boolean }>();
const emit = defineEmits<{ suspend: []; reactivate: [] }>();
const { t } = useI18n();
const fmt = useFormat();
</script>

<template>
  <div class="adm-stack">
    <div class="who">
      <span class="who__avatar" aria-hidden="true">{{
        [...reader.displayName][0]?.toUpperCase()
      }}</span>
      <div>
        <div class="who__name">{{ reader.displayName }}</div>
        <div class="who__email" dir="ltr">{{ reader.email }}</div>
      </div>
    </div>

    <dl class="facts">
      <div>
        <dt>{{ t('adminMisc.users.detail.status') }}</dt>
        <dd><StatusBadge :status="reader.status" /></dd>
      </div>
      <div>
        <dt>{{ t('adminMisc.users.detail.language') }}</dt>
        <dd>
          <AgBadge>{{ reader.locale.toUpperCase() }}</AgBadge>
        </dd>
      </div>
      <div>
        <dt>{{ t('adminMisc.users.detail.registered') }}</dt>
        <dd>{{ fmt.date(reader.createdAt) }}</dd>
      </div>
      <div>
        <dt>{{ t('adminMisc.users.detail.lastActive') }}</dt>
        <dd>
          {{ reader.lastActiveAt ? fmt.relative(reader.lastActiveAt) : t('adminMisc.users.never') }}
        </dd>
      </div>
      <div>
        <dt>{{ t('adminMisc.users.detail.completed') }}</dt>
        <dd>{{ fmt.number(reader.completedPatterns) }}</dd>
      </div>
    </dl>

    <p class="adm-banner adm-banner--info" role="note">
      <Lock
        class="adm-banner__icon"
        :size="iconSizes.inline"
        :stroke-width="ICON_STROKE"
        aria-hidden="true"
      />
      <span>{{ t('adminMisc.users.privacy.short') }}</span>
    </p>

    <template v-if="reader.status !== 'deleted'">
      <AgButton
        v-if="isOwner && reader.status === 'active'"
        variant="secondary"
        class="adm-btn danger"
        @click="emit('suspend')"
      >
        <ShieldOff :size="iconSizes.nav" :stroke-width="ICON_STROKE" aria-hidden="true" />
        {{ t('adminMisc.users.detail.suspend') }}
      </AgButton>
      <AgButton
        v-else-if="isOwner && reader.status === 'suspended'"
        class="adm-btn"
        @click="emit('reactivate')"
      >
        <UserCheck :size="iconSizes.nav" :stroke-width="ICON_STROKE" aria-hidden="true" />
        {{ t('adminMisc.users.detail.reactivate') }}
      </AgButton>
      <p v-else-if="!isOwner" class="adm-hint">{{ t('adminMisc.users.ownerOnly') }}</p>
    </template>
  </div>
</template>

<style scoped>
.who {
  display: flex;
  align-items: center;
  gap: var(--ag-space-3);
}
.who__avatar {
  display: grid;
  place-items: center;
  inline-size: 48px;
  block-size: 48px;
  border-radius: 50%;
  background: var(--ag-apr);
  color: var(--ag-apr-t);
  font-size: 18px;
  font-weight: 800;
}
.who__name {
  font-weight: 800;
}
.who__email {
  font-size: 13px;
  color: var(--ag-mut);
  word-break: break-all;
}
.facts {
  display: grid;
  gap: 10px;
  margin: 0;
  font-size: 13.5px;
}
.facts > div {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: var(--ag-space-3);
}
.facts dt {
  color: var(--ag-mut);
}
.facts dd {
  margin: 0;
  font-weight: 700;
}
.danger {
  color: var(--ag-error);
}
</style>
