import { computed, ref } from 'vue';
import { defineStore } from 'pinia';
import type { User } from '@amigurumi/contracts';

/**
 * Who is signed in. Holds the user profile only, never a token: the access token lives in the API client's token store
 * (memory) and the refresh token in native secure storage (Android Keystore) through that store. Nothing here is
 * persisted: after a restart the profile is fetched again (`app/sessionRestore.ts`).
 */
export const useSessionStore = defineStore('session', () => {
  const user = ref<User | null>(null);
  const isSignedIn = computed(() => user.value !== null);

  function setUser(next: User | null) {
    user.value = next;
  }

  return { user, isSignedIn, setUser };
});
