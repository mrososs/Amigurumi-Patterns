/* eslint-disable vue/one-component-per-file -- tiny stand-in components for the router host */
import { defineComponent, h, type Component } from 'vue';
import { RouterView, type RouteRecordRaw } from 'vue-router';
import { ApiClientError, type ApiResponse, type Transport } from '@amigurumi/api-client';
import { MOCK_CREDENTIALS, createMockBackend, type MockBackend } from '@amigurumi/api-client/mock';
import type { LocaleCode } from '@amigurumi/localization';
import { mountWithApp, settle } from '../../shared/components/testing.ts';
import { useSessionStore } from '../../stores/session.ts';

/**
 * Test helpers for the notebook screens (used by `*.test.ts` only). They run the page against the REAL mock adapter, so
 * the screens are exercised with the exact contract semantics (ordering, search, conflicts, replay) instead of a
 * hand-written fake. Failures can be injected per operation.
 */

const Blank = defineComponent({ render: () => h('div', { 'data-testid': 'blank' }) });
/** Renders the matched route, so `onBeforeRouteLeave` and navigation work like in the app. */
const Outlet = defineComponent({ render: () => h(RouterView) });

export type Intercept = (
  request: Parameters<Transport>[0],
  next: () => Promise<ApiResponse>,
) => Promise<ApiResponse | undefined> | undefined;

export interface NotebookMount {
  /** Route the page is mounted for, e.g. `/notebook/new?type=delivery`. */
  route: string;
  /** Route record to render the page for (so route params and guards work). */
  path: string;
  component: Component;
  locale?: LocaleCode;
  /** Sign in as the demo reader (default) or stay signed out. */
  signedIn?: boolean;
  intercept?: Intercept;
  /** Extra routes (e.g. the note details page) so navigation can be asserted. */
  routes?: RouteRecordRaw[];
}

export async function mountNotebook(options: NotebookMount) {
  const backend: MockBackend = createMockBackend({ latency: 0 });
  const transport: Transport = async (request) => {
    const next = () => backend.transport(request);
    return (await options.intercept?.(request, next)) ?? next();
  };
  const routes: RouteRecordRaw[] = [
    { path: options.path, component: options.component },
    ...(options.routes ?? []),
    { path: '/:rest(.*)*', component: Blank },
  ];
  const { wrapper, harness } = await mountWithApp(Outlet, {
    transport,
    routes,
    initialRoute: options.route,
    ...(options.locale ? { locale: options.locale } : {}),
  });
  if (options.signedIn !== false) await signInDemoReader(harness.client);
  await settle(10);
  return { wrapper, harness, backend };
}

export async function signInDemoReader(
  client: Awaited<ReturnType<typeof mountWithApp>>['harness']['client'],
): Promise<void> {
  const result = await client.call('login', { body: { ...MOCK_CREDENTIALS.reader } });
  useSessionStore().setUser(result.user);
}

export const networkDown = () => new ApiClientError({ code: 'network', status: 0 });

/** A JSON error answer the way the Worker sends it. */
export function errorResponse(
  status: number,
  code: string,
  details?: { path: string; message: string }[],
): ApiResponse {
  return {
    status,
    body: {
      error: {
        code,
        message: `${code} (test)`,
        requestId: 'req_test',
        ...(details ? { details } : {}),
      },
    },
    contentType: 'application/json',
  };
}
