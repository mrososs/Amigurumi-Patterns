<script setup lang="ts">
import { IonRefresher, IonRefresherContent, type RefresherCustomEvent } from '@ionic/vue';

/** Pull-to-refresh (`ion-refresher`). `refresh` should resolve when the data has been re-fetched. */
const props = defineProps<{ refresh: () => Promise<unknown> }>();

async function onRefresh(event: RefresherCustomEvent): Promise<void> {
  try {
    await props.refresh();
  } finally {
    await event.target.complete();
  }
}
</script>

<template>
  <ion-refresher slot="fixed" @ion-refresh="onRefresh">
    <ion-refresher-content />
  </ion-refresher>
</template>
