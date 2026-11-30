import { computed, ref } from 'vue';
import { defineStore } from 'pinia';
import type { User } from '@amigurumi/contracts';

/**
 * Who is signed in. Holds the user profile only: tokens live in the API client's token store (memory) and, later,
 * in native secure storage. Nothing here is persisted.
 */
export const useSessionStore = defineStore('session', () => {
  const user = ref<User | null>(null);
  const isSignedIn = computed(() => user.value !== null);

  function setUser(next: User | null) {
    user.value = next;
  }

  return { user, isSignedIn, setUser };
});
