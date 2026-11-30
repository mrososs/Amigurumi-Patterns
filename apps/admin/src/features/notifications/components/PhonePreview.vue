<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { PhotoImage, assets } from '@amigurumi/ui';

defineProps<{ title: string; body: string; coverSrc: string | null }>();
const { t, locale } = useI18n();
</script>

<template>
  <section class="adm-card preview" aria-labelledby="preview-title">
    <div class="adm-card__head">
      <h2 id="preview-title" class="adm-card__title">
        {{ t('adminMisc.notifications.preview.title') }}
      </h2>
    </div>
    <div class="phone" role="img" :aria-label="t('adminMisc.notifications.preview.alt')">
      <div class="phone__time" dir="ltr">9:41</div>
      <div class="note">
        <span class="note__icon">
          <PhotoImage :src="assets.brand.mascot.src" alt="" ratio="1 / 1" />
        </span>
        <div class="note__text">
          <div class="note__meta">
            <span>{{ t('app.name') }}</span><span>{{
              t('adminMisc.notifications.preview.now')
            }}</span>
          </div>
          <div class="note__title" :lang="locale">
            {{ title || t('adminMisc.notifications.compose.notifTitle') }}
          </div>
          <div class="note__body">{{ body || t('adminMisc.notifications.compose.message') }}</div>
        </div>
        <span v-if="coverSrc" class="note__cover"
          ><PhotoImage :src="coverSrc" alt="" ratio="1 / 1"
        /></span>
      </div>
    </div>
  </section>
</template>

<style scoped>
.preview {
  inline-size: 380px;
  flex: none;
  padding: 24px;
}
.phone {
  display: grid;
  gap: 10px;
  max-inline-size: 320px;
  margin-inline: auto;
  padding: 24px 14px;
  border-radius: 30px;
  background: linear-gradient(180deg, var(--ag-soft), var(--ag-apr));
}
.phone__time {
  margin-block-start: 6px;
  text-align: center;
  font-size: 34px;
  font-weight: 300;
  letter-spacing: -1px;
  color: var(--ag-ink);
}
.note {
  display: flex;
  gap: 10px;
  align-items: flex-start;
  padding: 12px 14px;
  border-radius: 18px;
  background: color-mix(in srgb, var(--ag-surf) 96%, transparent);
}
.note__icon {
  display: block;
  flex: none;
  inline-size: 40px;
  block-size: 40px;
  border-radius: 10px;
  overflow: hidden;
  background: var(--ag-soft);
}
.note__icon :deep(.ag-photo__img) {
  object-fit: contain;
}
.note__text {
  flex: 1;
  min-inline-size: 0;
  line-height: 1.4;
}
.note__meta {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  font-size: 11.5px;
  color: var(--ag-mut);
}
.note__title {
  font-size: 14px;
  font-weight: 800;
  color: var(--ag-ink);
  overflow-wrap: anywhere;
}
.note__body {
  font-size: 13px;
  color: var(--ag-ink2);
  overflow-wrap: anywhere;
}
.note__cover {
  display: block;
  flex: none;
  inline-size: 44px;
  block-size: 44px;
  border-radius: 8px;
  overflow: hidden;
}
@media (max-width: 1179px) {
  .preview {
    inline-size: auto;
  }
}
</style>
