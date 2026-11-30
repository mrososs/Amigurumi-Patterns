<script setup lang="ts">
import { computed } from 'vue';
import type { LocaleCode, ThemeName } from '@amigurumi/design-tokens';
import { localeVars, themeVars } from '../scope.ts';

/** Renders its slot under one theme (and optionally one locale's type tokens), independent of the page theme. */
const props = withDefaults(defineProps<{ theme?: ThemeName; locale?: LocaleCode }>(), {
  theme: undefined,
  locale: undefined,
});

const style = computed(() => ({
  ...(props.theme ? themeVars(props.theme) : {}),
  ...(props.locale ? localeVars(props.locale) : {}),
}));
</script>

<template>
  <div
    class="sc-scope"
    :style="style"
    :data-scope-theme="theme"
    :lang="locale"
    :dir="locale ? (locale === 'ar' ? 'rtl' : 'ltr') : undefined"
  >
    <slot />
  </div>
</template>
