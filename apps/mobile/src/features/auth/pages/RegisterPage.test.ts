import { describe, expect, it, vi } from 'vitest';
import { defineComponent, h } from 'vue';
import type { Transport } from '@amigurumi/api-client';
import { useSessionStore } from '../../../stores/session.ts';
import {
  errorBody,
  fakeTokens,
  fakeUser,
  mountWithApp,
  reply,
  settle,
} from '../../../shared/components/testing.ts';
import RegisterPage from './RegisterPage.vue';

vi.mock('@ionic/vue', async (original) =>
  (await import('../../../shared/components/testing.ts')).withIonicMocks(await original()),
);

const Blank = defineComponent({ render: () => h('div') });
const routes = [{ path: '/:rest(.*)*', component: Blank }];

const created: Transport = (request) =>
  request.operationId === 'register'
    ? reply(201, { user: { ...fakeUser, displayName: 'Mariam' }, tokens: fakeTokens })
    : reply(503, errorBody('unavailable'));

describe('RegisterPage', () => {
  it('validates every field with the contract schema, including the terms checkbox', async () => {
    const { wrapper, harness } = await mountWithApp(RegisterPage, { transport: created, routes });
    const [name, email, password] = wrapper.findAll(
      'input[type="text"], input[type="email"], input[type="password"]',
    );
    await name?.setValue('Mariam');
    await email?.setValue('mariam@example.com');
    await password?.setValue('short');
    await wrapper.find('form').trigger('submit');
    await settle();

    const alerts = wrapper.findAll('[role="alert"]').map((node) => node.text());
    expect(alerts).toContain('Use at least 10 characters.');
    expect(alerts).toContain('Please accept the terms to continue.');
    expect(harness.calls).toHaveLength(0);
  });

  it('creates the account in the current language and signs the reader in', async () => {
    const { wrapper, harness } = await mountWithApp(RegisterPage, {
      transport: created,
      routes,
      locale: 'ar',
    });
    const fields = wrapper.findAll(
      'input[type="text"], input[type="email"], input[type="password"]',
    );
    await fields[0]?.setValue('Mariam');
    await fields[1]?.setValue('mariam@example.com');
    await fields[2]?.setValue('a-long-enough-password');
    await wrapper.find('input[type="checkbox"]').setValue(true);
    await wrapper.find('form').trigger('submit');
    await settle();

    expect(harness.calls[0]?.operationId).toBe('register');
    expect(harness.calls[0]?.body).toMatchObject({
      email: 'mariam@example.com',
      locale: 'ar',
      acceptedTerms: true,
    });
    expect(useSessionStore().user?.displayName).toBe('Mariam');
    expect(harness.router.currentRoute.value.path).toBe('/tabs/home');
  });

  it('reports an email that is already registered on the email field', async () => {
    const taken: Transport = () => reply(409, errorBody('conflict'));
    const { wrapper } = await mountWithApp(RegisterPage, { transport: taken, routes });
    const fields = wrapper.findAll(
      'input[type="text"], input[type="email"], input[type="password"]',
    );
    await fields[0]?.setValue('Mariam');
    await fields[1]?.setValue('mariam@example.com');
    await fields[2]?.setValue('a-long-enough-password');
    await wrapper.find('input[type="checkbox"]').setValue(true);
    await wrapper.find('form').trigger('submit');
    await settle();
    expect(wrapper.text()).toContain('An account with this email already exists.');
  });
});
