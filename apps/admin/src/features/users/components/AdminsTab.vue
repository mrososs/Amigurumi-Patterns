<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { UserPlus } from '@lucide/vue';
import { AgBadge, AgButton } from '@amigurumi/ui';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';
import { AdminRoleSchema, type AdminRole, type AdminUser } from '@amigurumi/contracts';
import { useAdminSessionStore } from '../../../stores/session.ts';
import { useFormat } from '../../../shared/composables/useFormat.ts';
import ConfirmDialog from '../../../shared/ui/ConfirmDialog.vue';
import DataTable from '../../../shared/ui/DataTable.vue';
import ErrorState from '../../../shared/ui/ErrorState.vue';
import StatusBadge from '../../../shared/ui/StatusBadge.vue';
import { col } from '../../../shared/ui/table.ts';
import { useAdminTeam } from '../composables/useAdminTeam.ts';
import InviteDialog from './InviteDialog.vue';

const { t } = useI18n();
const fmt = useFormat();
const session = useAdminSessionStore();
const team = useAdminTeam();

const inviteOpen = ref(false);
const pending = ref<{ admin: AdminUser; next: 'active' | 'disabled' } | null>(null);
const ROLES = AdminRoleSchema.options;

const columns = computed(() => [
  col<AdminUser>('name', t('adminMisc.users.admins.columns.name'), { rowHeader: true }),
  col<AdminUser>('role', t('adminMisc.users.admins.columns.role')),
  col<AdminUser>('status', t('adminMisc.users.admins.columns.status')),
  col<AdminUser>('lastLogin', t('adminMisc.users.admins.columns.lastLogin')),
  col<AdminUser>('actions', t('adminShell.table.actions'), { end: true, hideHeader: true }),
]);

const isSelf = (admin: AdminUser) => admin.id === session.admin?.id;

function onRole(admin: AdminUser, event: Event) {
  const parsed = AdminRoleSchema.safeParse((event.target as HTMLSelectElement).value);
  if (parsed.success && parsed.data !== admin.role)
    void team.changeRole(admin, parsed.data as AdminRole);
}

async function submitInvite(form: Parameters<typeof team.sendInvite>[0]) {
  if (await team.sendInvite(form)) inviteOpen.value = false;
}

async function confirmStatus() {
  const current = pending.value;
  if (!current) return;
  if (await team.setStatus(current.admin, current.next)) pending.value = null;
}
</script>

<template>
  <section class="adm-stack" aria-labelledby="admins-title">
    <div class="adm-head">
      <div>
        <h2 id="admins-title" class="adm-card__title">{{ t('adminMisc.users.admins.title') }}</h2>
        <p class="adm-card__sub">{{ t('adminMisc.users.admins.subtitle') }}</p>
      </div>
      <AgButton class="adm-btn" @click="inviteOpen = true">
        <UserPlus :size="iconSizes.nav" :stroke-width="ICON_STROKE" aria-hidden="true" />
        {{ t('adminMisc.users.admins.invite') }}
      </AgButton>
    </div>

    <ErrorState
      v-if="team.query.isError.value && team.items.value.length === 0"
      :error="team.query.error.value"
      @retry="team.query.refetch()"
    />
    <DataTable
      v-else
      :columns="columns"
      :data="team.items.value"
      :loading="team.query.isPending.value"
      :caption="t('adminMisc.users.admins.title')"
      :get-row-id="(row: AdminUser) => row.id"
    >
      <template #cell-name="{ row }">
        <div class="adm-cell-title">
          <div class="adm-cell-title__name">
            {{ row.displayName }}
            <AgBadge v-if="isSelf(row)" tone="primary">{{
              t('adminMisc.users.admins.youBadge')
            }}</AgBadge>
          </div>
          <div class="adm-cell-title__meta">{{ row.email }}</div>
        </div>
      </template>
      <template #cell-role="{ row }">
        <select
          class="role"
          :value="row.role"
          :disabled="isSelf(row) || team.updating.value"
          :aria-label="t('adminMisc.users.admins.changeRole', { name: row.displayName })"
          @change="onRole(row, $event)"
        >
          <option v-for="role in ROLES" :key="role" :value="role">
            {{ t(`adminShell.roles.${role}`) }}
          </option>
        </select>
      </template>
      <template #cell-status="{ row }"><StatusBadge :status="row.status" /></template>
      <template #cell-lastLogin="{ row }">
        <span class="adm-muted">{{
          row.lastLoginAt ? fmt.relative(row.lastLoginAt) : t('adminMisc.users.never')
        }}</span>
      </template>
      <template #cell-actions="{ row }">
        <AgButton
          v-if="!isSelf(row)"
          variant="ghost"
          size="sm"
          @click="pending = { admin: row, next: row.status === 'active' ? 'disabled' : 'active' }"
        >
          {{
            row.status === 'active'
              ? t('adminMisc.users.admins.disable')
              : t('adminMisc.users.admins.enable')
          }}
        </AgButton>
      </template>
      <template #empty
        ><p class="adm-muted empty">{{ t('adminMisc.users.admins.empty') }}</p></template
      >
    </DataTable>

    <InviteDialog
      :open="inviteOpen"
      :errors="team.inviteErrors.value"
      :error="team.inviteError.value"
      :busy="team.inviting.value"
      @close="inviteOpen = false"
      @submit="submitInvite"
    />

    <ConfirmDialog
      :open="pending !== null"
      :title="
        pending?.next === 'disabled'
          ? t('adminMisc.users.admins.disableTitle')
          : t('adminMisc.users.admins.enableTitle')
      "
      :confirm-label="
        pending?.next === 'disabled'
          ? t('adminMisc.users.admins.disable')
          : t('adminMisc.users.admins.enable')
      "
      :tone="pending?.next === 'disabled' ? 'danger' : 'primary'"
      :busy="team.updating.value"
      @confirm="confirmStatus"
      @cancel="pending = null"
    >
      <template v-if="pending">
        {{
          t(
            pending.next === 'disabled'
              ? 'adminMisc.users.admins.disableBody'
              : 'adminMisc.users.admins.enableBody',
            { name: pending.admin.displayName },
          )
        }}
      </template>
    </ConfirmDialog>
  </section>
</template>

<style scoped>
.role {
  min-block-size: 36px;
  padding-inline: 10px;
  border: 1.5px solid var(--ag-line2);
  border-radius: var(--ag-radius-sm);
  background: var(--ag-surf);
  color: var(--ag-ink);
  font: inherit;
  font-size: 13px;
  font-weight: 600;
}
.role:disabled {
  opacity: 0.6;
}
.empty {
  padding: var(--ag-space-5);
  margin: 0;
}
</style>
