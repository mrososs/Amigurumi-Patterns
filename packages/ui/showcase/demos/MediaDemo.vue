<script setup lang="ts">
import { computed, reactive, ref } from 'vue';
import {
  AgAvatar,
  AgInput,
  AgSkeleton,
  AgSwitch,
  PhotoImage,
  ProgressBar,
  assets,
} from '../../src/index.ts';
import Playground from '../components/Playground.vue';
import RangeControl from '../components/RangeControl.vue';
import SectionBlock from '../components/SectionBlock.vue';
import SelectControl from '../components/SelectControl.vue';
import { t } from '../i18n.ts';
import { state } from '../state.ts';
import { usageSnippet } from '../snippet.ts';

const PHOTO_KEYS = Object.keys(assets.photos) as (keyof typeof assets.photos)[];
const RATIOS = ['4 / 5', '1 / 1', '16 / 9', '3 / 4'] as const;

const photo = reactive<{
  key: (typeof PHOTO_KEYS)[number];
  ratio: (typeof RATIOS)[number];
  position: string;
}>({
  key: 'elephant',
  ratio: '4 / 5',
  position: '50% 45%',
});
const entry = computed(() => assets.photos[photo.key]);
const photoSnippet = computed(() =>
  usageSnippet(
    'PhotoImage',
    {
      src: entry.value.src,
      alt: entry.value.alt[state.locale],
      ratio: photo.ratio,
      position: photo.position,
    },
    { ratio: '4 / 5', position: '50% 50%' },
  ),
);

const skel = reactive({ width: 240, height: 16, radius: 8 });
const skelSnippet = computed(() =>
  usageSnippet(
    'AgSkeleton',
    { width: `${skel.width}px`, height: `${skel.height}px`, radius: `${skel.radius}px` },
    { width: '100%', height: '16px' },
  ),
);

const progress = ref(40);
const progressSnippet = computed(() =>
  usageSnippet('ProgressBar', { value: progress.value / 100, label: t('readingProgress') }),
);

const av = reactive<{
  name: string;
  size: 'sm' | 'md' | 'lg' | 'xl';
  tone: 'primary' | 'sage' | 'apricot';
  image: boolean;
}>({
  name: 'Mariam Hassan',
  size: 'lg',
  tone: 'primary',
  image: false,
});
const avSnippet = computed(() =>
  usageSnippet(
    'AgAvatar',
    {
      name: av.name,
      size: av.size,
      tone: av.tone,
      src: av.image ? assets.photos.lumi.src : undefined,
    },
    { size: 'md', tone: 'primary' },
  ),
);
</script>

<template>
  <SectionBlock id="comp-media" :title="t('media')" :lead="t('mediaLead')">
    <Playground title="PhotoImage" :snippet="photoSnippet">
      <template #controls>
        <SelectControl v-model="photo.key" :label="t('photo')" :options="PHOTO_KEYS" />
        <SelectControl v-model="photo.ratio" :label="t('ratio')" :options="RATIOS" />
        <AgInput v-model="photo.position" :label="t('position')" />
      </template>
      <div class="sc-duo">
        <figure class="sc-duo__item">
          <div class="sc-rounded">
            <PhotoImage
              :src="entry.src"
              :alt="entry.alt[state.locale]"
              :ratio="photo.ratio"
              :position="photo.position"
              :missing-label="t('photoMissing')"
            />
          </div>
          <figcaption>{{ t('photoWorking') }}</figcaption>
        </figure>
        <figure class="sc-duo__item">
          <div class="sc-rounded">
            <PhotoImage
              src="/photos/does-not-exist.jpg"
              :alt="entry.alt[state.locale]"
              :ratio="photo.ratio"
              :missing-label="t('photoMissing')"
            />
          </div>
          <figcaption>{{ t('photoFallback') }}</figcaption>
        </figure>
      </div>
    </Playground>

    <Playground title="AgSkeleton" :snippet="skelSnippet">
      <template #controls>
        <RangeControl v-model="skel.width" :label="t('width')" :min="40" :max="320" :step="10" />
        <RangeControl v-model="skel.height" :label="t('height')" :min="8" :max="120" :step="4" />
        <RangeControl v-model="skel.radius" :label="t('radius')" :min="0" :max="60" :step="2" />
      </template>
      <AgSkeleton
        :width="`${skel.width}px`"
        :height="`${skel.height}px`"
        :radius="`${skel.radius}px`"
      />
    </Playground>

    <Playground title="ProgressBar" :snippet="progressSnippet">
      <template #controls>
        <RangeControl v-model="progress" :label="t('value')" :min="0" :max="100" :step="1" />
      </template>
      <div class="sc-wide">
        <ProgressBar :value="progress / 100" :label="t('readingProgress')" />
      </div>
    </Playground>

    <Playground title="AgAvatar" :snippet="avSnippet">
      <template #controls>
        <AgInput v-model="av.name" :label="t('personName')" />
        <SelectControl v-model="av.size" :label="t('size')" :options="['sm', 'md', 'lg', 'xl']" />
        <SelectControl
          v-model="av.tone"
          :label="t('tone')"
          :options="['primary', 'sage', 'apricot']"
        />
        <AgSwitch v-model="av.image" :label="t('withImage')" />
      </template>
      <AgAvatar
        :name="av.name"
        :size="av.size"
        :tone="av.tone"
        :src="av.image ? assets.photos.lumi.src : undefined"
      />
    </Playground>
  </SectionBlock>
</template>
