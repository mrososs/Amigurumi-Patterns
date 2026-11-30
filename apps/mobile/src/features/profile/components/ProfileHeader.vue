<script setup lang="ts">
import { Pencil } from '@lucide/vue';
import { assets } from '@amigurumi/ui';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';
import type { User } from '@amigurumi/contracts';
import AssetImage from '../../../shared/components/AssetImage.vue';
import { useLocale } from '../../../shared/components/useLocale.ts';

/** Avatar, name, email and the edit button. The avatar is the brand mascot until photo upload exists. */
defineProps<{ user: User }>();
const { t } = useLocale();
</script>

<template>
  <div class="mb-profile-head">
    <span class="mb-profile-head__avatar"
      ><AssetImage :asset="assets.brand.mascot" contain decorative
    /></span>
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
.mb-profile-head__avatar {
  display: flex;
  align-items: center;
  justify-content: center;
  inline-size: 68px;
  block-size: 68px;
  flex: none;
  overflow: hidden;
  border-radius: 50%;
  background: var(--ag-soft);
}
.mb-profile-head__avatar .mb-asset {
  inline-size: 60px;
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
