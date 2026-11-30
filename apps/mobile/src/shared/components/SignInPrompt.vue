<script setup lang="ts">
import { UserRound } from '@lucide/vue';
import { useRoute, useRouter } from 'vue-router';
import { AgButton } from '@amigurumi/ui';
import EmptyState from './EmptyState.vue';
import { useLocale } from './useLocale.ts';

/**
 * What a screen that needs an account shows instead of a blank page when nobody is signed in (for example after
 * the session was lost). Signing in brings the reader back to this screen (`redirect`).
 */
const { t } = useLocale();
const route = useRoute();
const router = useRouter();

async function signIn(): Promise<void> {
  await router.push({ path: '/auth/login', query: { redirect: route.fullPath } });
}
async function register(): Promise<void> {
  await router.push({ path: '/auth/register', query: { redirect: route.fullPath } });
}
</script>

<template>
  <EmptyState :title="t('profile.guest.title')" :body="t('profile.guest.body')" :icon="UserRound">
    <div class="mb-signin-prompt" data-testid="sign-in-prompt">
      <AgButton data-testid="sign-in-prompt-login" @click="signIn">{{
        t('profile.guest.signIn')
      }}</AgButton>
      <AgButton variant="ghost" @click="register">{{ t('profile.guest.createAccount') }}</AgButton>
    </div>
  </EmptyState>
</template>

<style>
.mb-signin-prompt {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--ag-space-2);
}
</style>
