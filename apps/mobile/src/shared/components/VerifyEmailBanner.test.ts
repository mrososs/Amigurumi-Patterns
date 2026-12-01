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
import source from './VerifyEmailBanner.vue?raw';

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

describe('VerifyEmailBanner layout', () => {
  const longEmail = `${'reader.with.a.very.long.name'.repeat(2)}@${'subdomain.'.repeat(1)}example.test`;

  it('is compact: icon and title on one row, one short line with the address, the button below', async () => {
    const { wrapper } = await mountWithApp(VerifyEmailBanner, {
      transport: backend(() => reply(200, { ok: true })),
      routes,
      signedIn: { emailVerifiedAt: null },
    });
    await settle();
    const card = wrapper.get('.mb-verify-banner__card');
    expect(Array.from(card.element.children, (child) => child.classList[0])).toEqual([
      'mb-verify-banner__head',
      'mb-verify-banner__body',
      'mb-verify-banner__actions',
    ]);
    const head = card.get('.mb-verify-banner__head');
    expect(head.find('svg').exists()).toBe(true);
    expect(head.get('.mb-verify-banner__title').text()).toBe('Confirm your email');
    // the button is a descendant of the actions row, which comes after the description
    expect(
      card.get('.mb-verify-banner__actions').find('[data-testid="verify-resend"]').exists(),
    ).toBe(true);
    // no cooldown line before anything was sent
    expect(card.find('[data-testid="verify-cooldown"]').exists()).toBe(false);
    expect(wrapper.get('[data-testid="verify-banner"]').attributes('aria-label')).toBe(
      'Confirm your email',
    );
  });

  it('shows the address in its own left-to-right island inside right-to-left text', async () => {
    const transport: Transport = (request) =>
      request.operationId === 'getMe'
        ? reply(200, { ...fakeUser, email: longEmail, emailVerifiedAt: null })
        : reply(503, errorBody('unavailable'));
    const { wrapper } = await mountWithApp(VerifyEmailBanner, {
      transport,
      routes,
      signedIn: { emailVerifiedAt: null, email: longEmail },
      locale: 'ar',
    });
    await settle();
    expect(longEmail.length).toBeGreaterThanOrEqual(60);
    const email = wrapper.get('bdi.mb-verify-banner__email');
    expect(email.attributes('dir')).toBe('ltr');
    expect(email.text()).toBe(longEmail);
    // the Arabic copy is short, has no {email} placeholder and sits in the text node before the address
    const body = wrapper.get('.mb-verify-banner__body');
    expect(body.text()).toContain('أرسلنا رابطاً إلى');
    expect(body.text()).not.toContain('{');
    expect(wrapper.get('.mb-verify-banner__title').text()).toBe('أكّدي بريدك الإلكتروني');
    expect(wrapper.get('[data-testid="verify-resend"]').text()).toBe('إعادة إرسال الرسالة');
  });

  it('has CSS that cannot overflow at 320px: long addresses wrap, children may shrink, the layout is container-driven', () => {
    const css = source.slice(source.indexOf('<style>'));
    const rule = (selector: string): string => {
      const match = new RegExp(`${selector.replace('.', '\\.')}\\s*\\{([^}]*)\\}`).exec(css);
      return match?.[1] ?? '';
    };
    const email = rule('.mb-verify-banner__email');
    expect(email).toContain('overflow-wrap: anywhere');
    expect(email).toContain('unicode-bidi: isolate');
    expect(email).toContain('max-inline-size: 100%');
    expect(rule('.mb-verify-banner__body')).toContain('overflow-wrap: anywhere');
    for (const part of [
      '.mb-verify-banner__card',
      '.mb-verify-banner__head',
      '.mb-verify-banner__body',
      '.mb-verify-banner__actions',
    ]) {
      expect(rule(part), part).toContain('min-inline-size: 0');
    }
    // narrow screens: the button is full width under the text; room is decided by the card (container query)
    expect(rule('.mb-verify-banner .ag-btn')).toContain('inline-size: 100%');
    expect(css).toMatch(/@container mb-verify \(min-width: \d+px\)/);
    expect(css).not.toMatch(/@media/);
    // physical left/right properties would break the right-to-left layout
    expect(css).not.toMatch(/\b(margin|padding)-(left|right)\b|\b(left|right)\s*:/);
  });

  it('shows the loading state while the request is running and the cooldown note afterwards', async () => {
    let release: () => void = () => undefined;
    const slow = backend(
      () =>
        new Promise((resolve) => {
          release = () => {
            resolve({ status: 200, body: { ok: true } });
          };
        }),
    );
    const { wrapper } = await mountWithApp(VerifyEmailBanner, {
      transport: slow,
      routes,
      signedIn: { emailVerifiedAt: null },
    });
    await settle();
    expect(button(wrapper).text()).toBe('Resend email');
    await button(wrapper).trigger('click');
    await settle();
    expect(button(wrapper).attributes('aria-busy')).toBe('true');
    expect(button(wrapper).text()).toContain('Sending');
    release();
    await settle();
    expect(button(wrapper).attributes('aria-busy')).toBeUndefined();
    expect(wrapper.get('[role="status"]').text()).toContain(String(RESEND_COOLDOWN_SECONDS));
  });

  it('disappears once the profile says the address is verified', async () => {
    const verifiedLater: Transport = (request) =>
      request.operationId === 'getMe'
        ? reply(200, { ...fakeUser, emailVerifiedAt: '2026-12-01T10:00:00.000Z' })
        : reply(503, errorBody('unavailable'));
    const { wrapper } = await mountWithApp(VerifyEmailBanner, {
      transport: verifiedLater,
      routes,
      signedIn: { emailVerifiedAt: null },
    });
    await settle();
    expect(wrapper.find('[data-testid="verify-banner"]').exists()).toBe(false);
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
