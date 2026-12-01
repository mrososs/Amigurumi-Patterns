<script setup lang="ts">
import { IonApp, IonRouterOutlet } from '@ionic/vue';
import SessionRestoreGate from './features/auth/components/SessionRestoreGate.vue';
</script>

<template>
  <ion-app>
    <ion-router-outlet />
    <SessionRestoreGate />
  </ion-app>
</template>
