import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createMemoryHistory, createRouter, type RouteRecordRaw } from 'vue-router';
import { defineComponent, h } from 'vue';
import { navigationGuard, routes } from '../../app/router.ts';

const here = import.meta.dirname;

/** Every non-test source file of the notebook feature (plus the Library row that shows notebook reminders). */
function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.(vue|ts|css)$/u.test(name) && !/\.test\.ts$/u.test(name) ? [path] : [];
  });
}
const files = [
  ...sources(here),
  join(here, '../library/components/NotebookReminderRow.vue'),
].filter((file) => !file.endsWith('testing.ts'));

describe('notebook source rules', () => {
  it('uses logical CSS only (no physical left / right), so Arabic RTL and English LTR both work', () => {
    const physical =
      /(^|[\s;{])(margin|padding|border)-(left|right)\b|(^|[\s;{])(left|right)\s*:|text-align\s*:\s*(left|right)|\bborder-(top|bottom)-(left|right)-radius/u;
    const offenders: string[] = [];
    for (const file of files.filter((f) => /\.(vue|css)$/u.test(f))) {
      const style = readFileSync(file, 'utf8');
      const css = file.endsWith('.css')
        ? style
        : (/<style[^>]*>([\s\S]*?)<\/style>/u.exec(style)?.[1] ?? '');
      css.split('\n').forEach((line, index) => {
        if (physical.test(line))
          offenders.push(`${relative(here, file)}:${index + 1} ${line.trim()}`);
      });
    }
    expect(offenders).toEqual([]);
  });

  it('never renders with v-html, never uses any, and never writes notes to browser storage', () => {
    const offenders: string[] = [];
    for (const file of files) {
      const text = readFileSync(file, 'utf8');
      if (/v-html/u.test(text)) offenders.push(`${relative(here, file)}: v-html`);
      if (/:\s*any\b|<any>|\bas any\b/u.test(text)) offenders.push(`${relative(here, file)}: any`);
      if (
        /\b(localStorage|sessionStorage|indexedDB)\b/u.test(
          text.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gmu, ''),
        )
      ) {
        offenders.push(`${relative(here, file)}: browser storage`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('uses only Lucide icons and the design tokens for colour (no hard-coded colours)', () => {
    const offenders: string[] = [];
    for (const file of files.filter((f) => /\.(vue|css)$/u.test(f))) {
      const text = readFileSync(file, 'utf8');
      const css = file.endsWith('.css')
        ? text
        : (/<style[^>]*>([\s\S]*?)<\/style>/u.exec(text)?.[1] ?? '');
      // rgba() is allowed only for the dialog backdrop scrim (a dark overlay, not a theme colour)
      for (const match of css.matchAll(/#[0-9a-f]{3,8}\b/giu)) {
        offenders.push(`${relative(here, file)}: ${match[0]}`);
      }
      if (/from 'ionicons|from "ionicons/u.test(text))
        offenders.push(`${relative(here, file)}: ionicons`);
    }
    expect(offenders).toEqual([]);
  });
});

const Blank = defineComponent({ render: () => h('div') });
function stubbed(list: RouteRecordRaw[]): RouteRecordRaw[] {
  return list.map((route) =>
    'redirect' in route && route.redirect
      ? route
      : ({
          ...route,
          component: Blank,
          ...(route.children ? { children: stubbed(route.children) } : {}),
        } as RouteRecordRaw),
  );
}
function routerFor(signedIn: boolean) {
  const router = createRouter({ history: createMemoryHistory(), routes: stubbed(routes) });
  router.beforeEach((to) =>
    navigationGuard(to, { isSignedIn: signedIn }, { onboardingSeen: true }),
  );
  return router;
}

describe('notebook routes', () => {
  it('require sign-in and come back after it (the Notes tab and every note screen)', async () => {
    for (const path of [
      '/tabs/notes',
      '/notebook/new?type=note',
      '/notebook/abc',
      '/notebook/abc/edit',
    ]) {
      const router = routerFor(false);
      await router.push(path);
      expect(router.currentRoute.value.path, path).toBe('/auth/login');
      expect(router.currentRoute.value.query.redirect, path).toBe(path);
    }
  });

  it('open for a signed-in reader, and "new" is the editor, not a note called new', async () => {
    const router = routerFor(true);
    await router.push('/tabs/notes');
    expect(router.currentRoute.value.path).toBe('/tabs/notes');
    await router.push('/notebook/new?type=checklist');
    expect(router.currentRoute.value.matched.at(-1)?.path).toBe('/notebook/new');
    await router.push('/notebook/0190a000-0000-7000-8000-000000000001');
    expect(router.currentRoute.value.matched.at(-1)?.path).toBe('/notebook/:id');
    await router.push('/notebook/0190a000-0000-7000-8000-000000000001/edit');
    expect(router.currentRoute.value.matched.at(-1)?.path).toBe('/notebook/:id/edit');
  });

  it('are NOT screenshot-protected: notebook screens hold the reader’s own notes, never pattern text', () => {
    const flat = (list: RouteRecordRaw[]): RouteRecordRaw[] =>
      list.flatMap((route) => [route, ...(route.children ? flat(route.children) : [])]);
    const notebookRoutes = flat(routes).filter(
      (route) => route.path === 'notes' || route.path.startsWith('/notebook'),
    );
    expect(notebookRoutes).toHaveLength(4);
    for (const route of notebookRoutes) {
      expect(route.meta?.protectContent, route.path).toBeUndefined();
      expect(route.meta?.requiresAuth, route.path).toBe(true);
    }
  });
});
