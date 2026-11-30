<script setup lang="ts">
import { Pencil } from '@lucide/vue';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';
import type { User } from '@amigurumi/contracts';
import UserAvatar from '../../../shared/components/UserAvatar.vue';
import { useLocale } from '../../../shared/components/useLocale.ts';

/** Avatar (photo or initials), name, email and the edit button. */
defineProps<{ user: User; avatarUrl: string | null }>();
const { t } = useLocale();
</script>

<template>
  <div class="mb-profile-head">
    <UserAvatar :url="avatarUrl" :name="user.displayName" :size="68" />
    <div class="mb-profile-head__who">
      <p class="mb-profile-head__name">{{ user.displayName }}</p>
      <p class="mb-profile-head__email">{{ user.email }}</p>
    </div>
    <router-link
      to="/profile/edit"
      class="mb-icon-btn mb-profile-head__edit"
      :aria-label="t('profile.edit')"
      data-testid="profile-edit"
    >
      <Pencil :size="iconSizes.default" :stroke-width="ICON_STROKE" aria-hidden="true" />
    </router-link>
  </div>
</template>

<style>
.mb-profile-head {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 12px var(--ag-page-margin);
}
.mb-profile-head__who {
  flex: 1;
  min-inline-size: 0;
}
.mb-profile-head__name {
  margin: 0;
  overflow: hidden;
  font-family: var(--ag-font-display);
  font-size: 21px;
  font-weight: 600;
  color: var(--ag-ink);
  text-overflow: ellipsis;
  white-space: nowrap;
}
.mb-profile-head__email {
  margin: 2px 0 0;
  overflow: hidden;
  font-size: 13px;
  color: var(--ag-mut);
  text-align: start;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.mb-profile-head__edit {
  border: 1px solid var(--ag-line);
}
</style>
