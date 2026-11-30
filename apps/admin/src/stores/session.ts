import { computed, ref } from 'vue';
import { defineStore } from 'pinia';
import type { AdminRole, AdminUser } from '@amigurumi/contracts';
import type { ApiClient } from '@amigurumi/api-client';

/** Who is signed in to the dashboard. Restored from the server cookie on every page load; never persisted client-side. */
export const useAdminSessionStore = defineStore('adminSession', () => {
  const admin = ref<AdminUser | null>(null);
  const restored = ref(false);

  const isSignedIn = computed(() => admin.value !== null);
  const role = computed<AdminRole | null>(() => admin.value?.role ?? null);
  const canEdit = computed(() => role.value === 'owner' || role.value === 'editor');
  const isOwner = computed(() => role.value === 'owner');

  async function restore(client: ApiClient): Promise<void> {
    try {
      admin.value = (await client.call('adminMe')).admin;
    } catch {
      admin.value = null;
    } finally {
      restored.value = true;
    }
  }

  function setAdmin(next: AdminUser | null) {
    admin.value = next;
    restored.value = true;
  }

  return { admin, restored, isSignedIn, role, canEdit, isOwner, restore, setAdmin };
});
