/* eslint-disable vue/one-component-per-file -- tiny stand-ins for Ionic's tab web components */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { defineComponent, h } from 'vue';
import { mount } from '@vue/test-utils';
import { createAppI18n, type LocaleCode } from '@amigurumi/localization';
import TabsPage from './TabsPage.vue';

const passthrough = (tag = 'div') =>
  defineComponent({
    render() {
      return h(tag, this.$slots.default?.());
    },
  });
const TabButton = defineComponent({
  props: { tab: { type: String, default: '' }, href: { type: String, default: '' } },
  render() {
    return h('a', { 'data-tab': this.tab, href: this.href }, this.$slots.default?.());
  },
});

function mountTabs(locale: LocaleCode) {
  return mount(TabsPage, {
    global: {
      plugins: [createAppI18n(locale)],
      stubs: {
        IonPage: passthrough(),
        IonTabs: passthrough(),
        IonRouterOutlet: true,
        IonTabBar: passthrough(),
        IonTabButton: TabButton,
        IonLabel: passthrough('span'),
      },
    },
  });
}

describe('bottom navigation: five tabs', () => {
  it('shows Home, Explore, My Library, My Notebook and Profile in that order', () => {
    const tabs = mountTabs('en').findAll('a');
    expect(tabs.map((tab) => tab.attributes('data-tab'))).toEqual([
      'home',
      'explore',
      'library',
      'notes',
      'profile',
    ]);
    expect(tabs.map((tab) => tab.attributes('href'))).toEqual([
      '/tabs/home',
      '/tabs/explore',
      '/tabs/library',
      '/tabs/notes',
      '/tabs/profile',
    ]);
    expect(tabs.map((tab) => tab.text())).toEqual([
      'Home',
      'Explore',
      'My Library',
      'My Notebook',
      'Profile',
    ]);
  });

  it('uses the Arabic labels in Arabic, between the library and the profile', () => {
    const labels = mountTabs('ar')
      .findAll('a')
      .map((tab) => tab.text());
    expect(labels).toEqual(['الرئيسية', 'استكشاف', 'مكتبتي', 'ملاحظاتي', 'حسابي']);
  });

  it('gives every tab an icon and never truncates a label (they wrap instead)', () => {
    const wrapper = mountTabs('ar');
    expect(wrapper.findAll('svg')).toHaveLength(5);
    // the label class allows wrapping and shows overflow: no ellipsis anywhere
    const html = wrapper.html();
    expect(html.match(/mb-tab__label/gu)).toHaveLength(5);
  });

  it('keeps the bar compact: an explicit height of the content area plus ONE inset, labels capped at two lines', () => {
    const source = readFileSync(`${import.meta.dirname}/TabsPage.vue`, 'utf8');
    const css = source.slice(source.indexOf('<style'));
    const rule = (selector: string): string => {
      const start = css.indexOf(`${selector} {`);
      return start < 0 ? '' : css.slice(start, css.indexOf('}', start));
    };
    // labels: wrap between words only, at most two lines, never an ellipsis or a cut inside a word
    expect(rule('.mb-tab__label')).toContain('-webkit-line-clamp: 2');
    expect(rule('.mb-tab__label')).toContain('word-break: keep-all');
    expect(css).not.toContain('ellipsis');
    expect(rule('ion-tab-bar.ag-tabbar ion-tab-button')).toContain('min-inline-size: 0');
    expect(css).toContain('@media (max-width: 380px)');
    // the bar: Ionic forces content-box, so the explicit height is the nav height minus the 1px border, plus ONE inset as
    // padding. Never "auto", never a min-height that already includes the inset (that counted the inset twice).
    const bar = rule('ion-tab-bar.ag-tabbar');
    expect(bar).toContain('block-size: calc(var(--ag-bottom-nav) - 1px)');
    expect(bar).toContain('padding-block-end: var(--ag-safe-bottom)');
    expect(bar).not.toContain('min-block-size: calc');
    expect(bar).not.toContain('block-size: auto');
    expect(bar).not.toContain('--ag-bottom-nav) +'); // nav + inset as a height is exactly the double count
    // every tab button fills the bar content, so five of them cannot add up to more than the bar
    expect(rule('ion-tab-bar.ag-tabbar ion-tab-button')).toContain('block-size: 100%');
  });
});
