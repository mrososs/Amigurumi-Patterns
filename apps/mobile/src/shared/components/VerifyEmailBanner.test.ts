/* eslint-disable vue/one-component-per-file -- small host components drive the composables under test */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h } from 'vue';
import { mount } from '@vue/test-utils';
import type { Transport } from '@amigurumi/api-client';
import { fakeUser } from './testing.ts';
import { errorBody, mountWithApp, presentedToasts, reply, settle } from './testing.ts';
import {
  RESEND_COOLDOWN_SECONDS,
  RESEND_RATE_LIMIT_SECONDS,
  useCooldown,
} from './useResendVerification.ts';
import VerifyEmailBanner from './VerifyEmailBanner.vue';

vi.mock('@ionic/vue', async (original) =>
  (await import('./testing.ts')).withIonicMocks(await original()),
);

const Blank = defineComponent({ render: () => h('div') });
const routes = [{ path: '/:rest(.*)*', component: Blank }];

afterEach(() => {
  vi.useRealTimers();
});

function backend(resend: () => ReturnType<typeof reply>): Transport {
  return (request) => {
    if (request.operationId === 'resendVerification') return resend();
    if (request.operationId === 'getMe') return reply(200, { ...fakeUser, emailVerifiedAt: null });
    return reply(503, errorBody('unavailable'));
  };
}

const button = (wrapper: Awaited<ReturnType<typeof mountWithApp>>['wrapper']) =>
  wrapper.get('[data-testid="verify-resend"]');

describe('VerifyEmailBanner', () => {
  it('shows for a signed-in reader whose email is not verified, with the address', async () => {
    const { wrapper } = await mountWithApp(VerifyEmailBanner, {
      transport: backend(() => reply(200, { ok: true })),
      routes,
      signedIn: { emailVerifiedAt: null },
    });
    await settle();
    expect(wrapper.get('[data-testid="verify-banner"]').text()).toContain('demo@amigurumi.test');
  });

  it('stays hidden for verified readers and for guests', async () => {
    const verified = await mountWithApp(VerifyEmailBanner, {
      transport: backend(() => reply(200, { ok: true })),
      routes,
      signedIn: { emailVerifiedAt: '2026-12-01T10:00:00.000Z' },
    });
    expect(verified.wrapper.find('[data-testid="verify-banner"]').exists()).toBe(false);

    const guest = await mountWithApp(VerifyEmailBanner, {
      transport: backend(() => reply(200, { ok: true })),
      routes,
    });
    expect(guest.wrapper.find('[data-testid="verify-banner"]').exists()).toBe(false);
    expect(guest.harness.calls).toHaveLength(0);
  });

  it('resends once, says "check your email" without promising speed, and pauses the button', async () => {
    const { wrapper, harness } = await mountWithApp(VerifyEmailBanner, {
      transport: backend(() => reply(200, { ok: true })),
      routes,
      signedIn: { emailVerifiedAt: null },
    });
    await settle();
    await button(wrapper).trigger('click');
    await settle();

    expect(harness.calls.filter((call) => call.operationId === 'resendVerification')).toHaveLength(
      1,
    );
    const message = presentedToasts.at(-1)?.message ?? '';
    expect(message).toBe('Verification email requested. Check your inbox and your spam folder.');
    expect(message).not.toMatch(/minute|second|instant|immediately|within/i);
    expect(button(wrapper).attributes('disabled')).toBeDefined();
    expect(wrapper.get('[data-testid="verify-cooldown"]').text()).toContain(
      String(RESEND_COOLDOWN_SECONDS),
    );

    // a click on the disabled button (or a second call) sends nothing
    await button(wrapper).trigger('click');
    await settle();
    expect(harness.calls.filter((call) => call.operationId === 'resendVerification')).toHaveLength(
      1,
    );
  });

  it('ignores a double tap that arrives before the first request finished', async () => {
    let release: () => void = () => undefined;
    const slow = backend(
      () =>
        new Promise((resolve) => {
          release = () => {
            resolve({ status: 200, body: { ok: true } });
          };
        }),
    );
    const { wrapper, harness } = await mountWithApp(VerifyEmailBanner, {
      transport: slow,
      routes,
      signedIn: { emailVerifiedAt: null },
    });
    await settle();
    await button(wrapper).trigger('click');
    await button(wrapper).trigger('click');
    await settle();
    expect(button(wrapper).attributes('disabled')).toBeDefined();
    release();
    await settle();
    expect(harness.calls.filter((call) => call.operationId === 'resendVerification')).toHaveLength(
      1,
    );
  });

  it('on 429 shows the translated rate-limit message and keeps the button disabled for a long while', async () => {
    const { wrapper, harness } = await mountWithApp(VerifyEmailBanner, {
      transport: backend(() => reply(429, errorBody('rate_limited'))),
      routes,
      signedIn: { emailVerifiedAt: null },
      locale: 'ar',
    });
    await settle();
    await button(wrapper).trigger('click');
    await settle();

    expect(presentedToasts.at(-1)?.message).toBe('محاولات كثيرة. انتظري قليلًا.');
    expect(button(wrapper).attributes('disabled')).toBeDefined();
    expect(wrapper.get('[data-testid="verify-cooldown"]').text()).toContain('٣٠٠');
    expect(RESEND_RATE_LIMIT_SECONDS).toBeGreaterThan(RESEND_COOLDOWN_SECONDS);
    await button(wrapper).trigger('click');
    await settle();
    expect(harness.calls.filter((call) => call.operationId === 'resendVerification')).toHaveLength(
      1,
    );
  });

  it('keeps the button usable after another kind of failure and explains it', async () => {
    const { wrapper } = await mountWithApp(VerifyEmailBanner, {
      transport: backend(() => reply(500, errorBody('internal_error'))),
      routes,
      signedIn: { emailVerifiedAt: null },
    });
    await settle();
    await button(wrapper).trigger('click');
    await settle();
    expect(presentedToasts.at(-1)?.message).toBe('Something went wrong on our side.');
    expect(button(wrapper).attributes('disabled')).toBeUndefined();
  });
});

describe('useCooldown', () => {
  it('counts down once per second, then enables again', async () => {
    vi.useFakeTimers();
    let cooldown: ReturnType<typeof useCooldown> | undefined;
    const Host = defineComponent({
      setup() {
        cooldown = useCooldown();
        return () => h('span');
      },
    });
    const wrapper = mount(Host);
    const vm = { cooldown: cooldown as ReturnType<typeof useCooldown> };
    vm.cooldown.start(3);
    await vi.advanceTimersByTimeAsync(1000);
    expect(vm.cooldown.remaining.value).toBe(2);
    expect(vm.cooldown.active.value).toBe(true);
    await vi.advanceTimersByTimeAsync(2000);
    expect(vm.cooldown.remaining.value).toBe(0);
    expect(vm.cooldown.active.value).toBe(false);
    wrapper.unmount();
  });
});
