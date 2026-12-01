import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import type { ApiMode } from '@amigurumi/contracts';
import { createAppI18n, type LocaleCode } from '@amigurumi/localization';
import { setNativeServices } from '../../../native/index.ts';
import { createFakeSecureSession } from '../../../native/secureSessionFakes.ts';
import PrototypeNotice from './PrototypeNotice.vue';

function notice(mode: ApiMode, locale: LocaleCode = 'en') {
  return mount(PrototypeNotice, { props: { mode }, global: { plugins: [createAppI18n(locale)] } });
}

describe('PrototypeNotice follows the API mode', () => {
  it('mock mode: says data, accounts, voice, ads, push and analytics are simulated', () => {
    const wrapper = notice('mock');
    expect(wrapper.attributes('data-mode')).toBe('mock');
    const text = wrapper.text();
    expect(text).toContain('mock API running in the browser');
    expect(text).toContain('demo account');
    expect(text).toContain('Analytics are sample data');
    expect(wrapper.findAll('li')).toHaveLength(6);
  });

  it.each(['local', 'staging'] as const)(
    '%s mode: data is live, and only the native items are listed as simulated',
    (mode) => {
      const wrapper = notice(mode);
      expect(wrapper.attributes('data-mode')).toBe('live');
      const text = wrapper.text();
      expect(text).toContain('come live from the API');
      expect(text).not.toMatch(/mock|sample|demo/i);
      const items = wrapper.findAll('li').map((li) => li.text());
      expect(items).toHaveLength(4);
      expect(items[0]).toMatch(/voice reader/i);
      expect(items[1]).toMatch(/advertisement/i);
      expect(items[2]).toMatch(/push/i);
      expect(items[3]).toMatch(/secure storage/i);
    },
  );

  it('live mode says tokens are in memory when there is no secure storage, and never claims more than it has', () => {
    const items = notice('staging').findAll('li');
    expect(items[3]?.text()).toMatch(/No secure storage is available/);
    expect(items[3]?.text()).not.toMatch(/uses this phone/);
  });

  it('live mode describes the Keystore-backed session only when the device proved it, and says it is unverified', () => {
    setNativeServices({ secureSession: createFakeSecureSession({}, { persistent: true }) });
    try {
      const text = notice('staging').findAll('li')[3]?.text() ?? '';
      expect(text).toMatch(/secure storage/i);
      expect(text).toMatch(/not been verified on a phone/);
      expect(text).not.toMatch(/memory/i);
    } finally {
      setNativeServices(null);
    }
  });

  it('is available in Arabic for both modes', () => {
    expect(notice('mock', 'ar').text()).toContain('واجهة تجريبية');
    const live = notice('staging', 'ar').text();
    expect(live).toContain('مباشرة من الخادم');
    expect(live).toContain('تخزين آمن');
    expect(live).not.toContain('تجريبية');
  });
});
