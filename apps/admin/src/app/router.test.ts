import { beforeEach, describe, expect, it } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { createMemoryHistory } from 'vue-router';
import { createApiClient } from '@amigurumi/api-client';
import type { AdminRole } from '@amigurumi/contracts';
import { adminFixture, failure, fakeTransport, ok } from '../shared/testing/harness.ts';
import { useAdminSessionStore } from '../stores/session.ts';
import { createAppRouter } from './router.ts';

function routerFor(role: AdminRole | null) {
  setActivePinia(createPinia());
  const { transport } = fakeTransport({
    adminMe: () =>
      role
        ? ok({
            admin: adminFixture(role),
            session: {
              id: '0198f0a0-0000-7000-8000-00000000b001',
              kind: 'admin',
              deviceLabel: null,
              createdAt: '2026-01-01T00:00:00.000Z',
              lastUsedAt: '2026-01-01T00:00:00.000Z',
              expiresAt: '2026-01-02T00:00:00.000Z',
              current: true,
            },
          })
        : failure('unauthenticated', 401),
  });
  const client = createApiClient({ transport });
  return createAppRouter(client, createMemoryHistory());
}

describe('route guard', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('sends signed-out visitors to the login page and remembers where they were going', async () => {
    const router = routerFor(null);
    await router.push('/patterns');
    expect(router.currentRoute.value.path).toBe('/login');
    expect(router.currentRoute.value.query.redirect).toBe('/patterns');
  });

  it('lets a signed-in admin reach the dashboard and bounces them away from the login page', async () => {
    const router = routerFor('editor');
    await router.push('/patterns');
    expect(router.currentRoute.value.path).toBe('/patterns');
    await router.push('/login');
    expect(router.currentRoute.value.path).toBe('/overview');
    expect(useAdminSessionStore().role).toBe('editor');
  });

  it.each([
    ['editor', '/overview'],
    ['analyst', '/analytics'],
    ['owner', '/analytics'],
  ] as const)('%s opening /analytics lands on %s', async (role, expected) => {
    const router = routerFor(role);
    await router.push('/analytics');
    expect(router.currentRoute.value.path).toBe(expected);
  });

  it('keeps analysts out of the editor routes', async () => {
    const router = routerFor('analyst');
    await router.push('/patterns/new');
    expect(router.currentRoute.value.path).toBe('/overview');
  });

  it('lets editors open the editor routes', async () => {
    const router = routerFor('editor');
    await router.push('/patterns/new');
    expect(router.currentRoute.value.path).toBe('/patterns/new');
  });
});
