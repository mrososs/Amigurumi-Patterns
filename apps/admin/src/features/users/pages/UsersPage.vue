<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useAdminSessionStore } from '../../../stores/session.ts';
import { useFormat } from '../../../shared/composables/useFormat.ts';
import PageHeader from '../../../shared/ui/PageHeader.vue';
import AdminsTab from '../components/AdminsTab.vue';
import ReadersTab from '../components/ReadersTab.vue';

const { t } = useI18n();
const fmt = useFormat();
const session = useAdminSessionStore();

type Tab = 'readers' | 'admins';
const tab = ref<Tab>('readers');
const readerCount = ref(0);

// Only owners can see the admin team (the API refuses everyone else).
const tabs = computed<Tab[]>(() => (session.isOwner ? ['readers', 'admins'] : ['readers']));
</script>

<template>
  <section class="adm-page">
    <PageHeader
      :title="t('adminMisc.users.title')"
      :subtitle="t('adminMisc.users.subtitle', { count: fmt.number(readerCount) })"
    />

    <div
      v-if="tabs.length > 1"
      class="adm-tabs"
      role="group"
      :aria-label="t('adminMisc.users.tabs.label')"
    >
      <button
        v-for="item in tabs"
        :key="item"
        type="button"
        class="adm-tab"
        :class="{ 'is-active': tab === item }"
        :aria-pressed="tab === item"
        @click="tab = item"
      >
        {{ t(`adminMisc.users.tabs.${item}`) }}
      </button>
    </div>

    <ReadersTab v-show="tab === 'readers'" @total="readerCount = $event" />
    <AdminsTab v-if="session.isOwner && tab === 'admins'" />
  </section>
</template>
