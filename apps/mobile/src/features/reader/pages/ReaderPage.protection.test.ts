import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick, type App } from 'vue';
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query';
import { createPinia } from 'pinia';
import { createMemoryHistory, createRouter, RouterView } from 'vue-router';
import { createApiClient, provideApiClient, type ApiRequest } from '@amigurumi/api-client';
import { article, heading, paragraph } from '@amigurumi/article-schema';
import { createAppI18n } from '@amigurumi/localization';
import {
  createContentProtection,
  type ContentProtection,
  type ContentProtectionPlugin,
  type NativeProtectionReport,
} from '../../../native/contentProtection.ts';
import { setNativeServices } from '../../../native/index.ts';
import { createFakeApi } from '../testing.ts';
import ReaderPage from './ReaderPage.vue';

/**
 * The REAL reader page, mounted with the real service and a fake Capacitor bridge: it must render no article text until
 * native protection is confirmed, show an error with Retry when it fails, and show the exact localized notice once.
 */
const ID = '0197a1f0-0000-7000-8000-0000000007d1';
const CAT = '0197a1f0-0000-7000-8000-0000000000c1';
const NOW = '2026-12-01T10:00:00.000Z';
const FAILED_TITLE = 'Screenshot protection could not be turned on';
const SECRET = 'Round 1: 6 sc in a magic ring.';

function detail(locale: 'en' | 'ar', protectedFlag: boolean) {
  return {
    id: ID,
    slug: 'ellie',
    locale,
    title: 'Ellie',
    summary: '',
    coverMediaId: null,
    categoryId: CAT,
    tagIds: [],
    difficulty: 'easy',
    readingMinutes: 5,
    designer: { name: 'D', url: null },
    credits: [],
    protected: protectedFlag,
    status: 'published',
    publishedAt: NOW,
    updatedAt: NOW,
    cover: null,
    category: { id: CAT, slug: 'animals', name: { en: 'Animals', ar: 'حيوانات' } },
    tags: [],
    article: article([heading('intro', 2, 'Body'), paragraph('round1', SECRET)]),
    media: {},
  };
}

function fakeWindow() {
  let secure = false;
  const behavior = { enable: 'ok' as 'ok' | 'reject' | 'gate' };
  let open: (() => void) | null = null;
  const report = (): NativeProtectionReport => ({
    secure,
    sdkInt: 34,
    desired: secure,
    recentsApi: true,
  });
  const plugin: ContentProtectionPlugin = {
    async enable() {
      if (behavior.enable === 'reject') throw new Error('plugin-unavailable');
      if (behavior.enable === 'gate') {
        await new Promise<void>((resolve) => {
          open = resolve;
        });
      }
      secure = true;
      return report();
    },
    disable() {
      secure = false;
      return Promise.resolve(report());
    },
    getState: () => Promise.resolve(report()),
  };
  return {
    plugin,
    behavior,
    release: () => {
      open?.();
    },
    get secure() {
      return secure;
    },
  };
}

let mounted: { app: App; root: HTMLElement } | null = null;
let service: ContentProtection | null = null;

async function mountReader(
  svc: ContentProtection,
  locale: 'en' | 'ar' = 'en',
  protectedFlag = false,
) {
  setNativeServices({ contentProtection: svc });
  const requests: ApiRequest[] = [];
  const { transport } = createFakeApi((req) => {
    requests.push(req);
    if (req.operationId === 'getPattern')
      return { status: 200, body: detail(locale, protectedFlag) };
    return { status: 404, body: { error: { code: 'not_found', message: 'x', requestId: 'r' } } };
  });
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/pattern/:id', component: ReaderPage }],
  });
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  const app = createApp({ render: () => h(RouterView) });
  app.use(createPinia());
  app.use(VueQueryPlugin, { queryClient });
  app.use(createAppI18n(locale));
  app.use(router);
  provideApiClient(app, createApiClient({ transport }));
  app.provide('navManager', {
    canGoBack: () => false,
    goBack: () => undefined,
    goForward: () => undefined,
    handleNavigate: () => undefined,
  });
  await router.push(`/pattern/${ID}`);
  const root = document.createElement('div');
  document.body.append(root);
  app.mount(root);
  mounted = { app, root };
  return { root, requests };
}

async function flush(): Promise<void> {
  for (let i = 0; i < 12; i += 1) {
    await vi.advanceTimersByTimeAsync(20);
    await nextTick();
  }
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
  // Ionic's custom elements are not registered under test: give <ion-content> the one method the page calls.
  Object.defineProperty(HTMLElement.prototype, 'getScrollElement', {
    configurable: true,
    value() {
      return Promise.resolve(this as HTMLElement);
    },
  });
});
afterEach(() => {
  mounted?.app.unmount();
  mounted?.root.remove();
  mounted = null;
  service?.dispose();
  service = null;
  setNativeServices(null);
  vi.useRealTimers();
  Reflect.deleteProperty(HTMLElement.prototype, 'getScrollElement');
});

function native(win: ReturnType<typeof fakeWindow>): ContentProtection {
  service = createContentProtection({
    native: true,
    platform: 'android',
    plugin: win.plugin,
    disableDelayMs: 20,
  });
  return service;
}

describe('reader page and native content protection', () => {
  it('renders no pattern text until protection is confirmed, then shows it with the English notice once', async () => {
    const win = fakeWindow();
    win.behavior.enable = 'gate';
    const { root } = await mountReader(native(win));
    await flush();
    // Protection is still being confirmed: skeleton only, no instructions anywhere in the DOM.
    expect(root.textContent).not.toContain(SECRET);
    expect(root.textContent).not.toContain('Body');
    expect(root.querySelector('.ag-protpend')).not.toBeNull();
    expect(root.querySelector('.ag-protect')).toBeNull();

    win.release();
    await flush();
    expect(win.secure).toBe(true);
    expect(root.textContent).toContain(SECRET);
    expect(root.querySelector('.ag-protpend')).toBeNull();
    const notices = root.querySelectorAll('.ag-protect');
    expect(notices).toHaveLength(1);
    expect(notices[0]?.textContent.trim()).toBe(
      'Pattern content is protected. Screenshots are disabled while reading.',
    );
  });

  it('protects every pattern, whatever the backend flag says', async () => {
    const win = fakeWindow();
    const { root } = await mountReader(native(win), 'en', false);
    await flush();
    expect(win.secure).toBe(true);
    expect(root.textContent).toContain(SECRET);
    expect(service?.state.value.owners.some((owner) => owner.startsWith('reader#'))).toBe(true);
  });

  it('shows a localized error with Retry and never the article when protection fails, then recovers', async () => {
    const win = fakeWindow();
    win.behavior.enable = 'reject';
    const { root } = await mountReader(native(win));
    await flush();
    expect(service?.state.value.status).toBe('native-failed');
    expect(root.textContent).not.toContain(SECRET);
    expect(root.textContent).toContain(FAILED_TITLE);
    const retry = Array.from(root.querySelectorAll('button')).find((b) =>
      b.textContent.includes('Try again'),
    );
    expect(retry).toBeDefined();

    win.behavior.enable = 'ok';
    retry?.click();
    await flush();
    expect(root.textContent).toContain(SECRET);
    expect(root.textContent).not.toContain(FAILED_TITLE);
  });

  it('shows the exact Arabic notice, right-to-left, when protection is enforced', async () => {
    const win = fakeWindow();
    const { root } = await mountReader(native(win), 'ar');
    await flush();
    const notice = root.querySelector('.ag-protect');
    expect(notice?.textContent.trim()).toBe(
      'محتوى هذا الباترون محمي بحقوق النشر، لذلك لا يمكن تصوير الشاشة أثناء القراءة.',
    );
    expect(notice?.getAttribute('dir')).toBe('rtl');
  });

  it('on the web shows the article with the honest "Android app only" notice, never the screenshot claim', async () => {
    service = createContentProtection({ native: false, platform: 'web' });
    const { root } = await mountReader(service);
    await flush();
    expect(root.textContent).toContain(SECRET);
    const text = root.querySelector('.ag-protect')?.textContent.trim();
    expect(text).toBe(
      'Screenshot protection works in the Android app only. In a browser this page cannot stop screenshots.',
    );
    expect(root.textContent).not.toContain('Screenshots are disabled');
  });

  it('keeps one notice and keeps the protection scope while the reader is open', async () => {
    const win = fakeWindow();
    const { root } = await mountReader(native(win));
    await flush();
    // Selecting, scrolling and re-rendering never add a second notice.
    document.dispatchEvent(new Event('selectionchange'));
    await flush();
    expect(root.querySelectorAll('.ag-protect')).toHaveLength(1);
    expect(win.secure).toBe(true);
  });
});
