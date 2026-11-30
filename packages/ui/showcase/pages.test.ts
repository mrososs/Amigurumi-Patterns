import { mount } from '@vue/test-utils';
import { afterEach, describe, expect, it } from 'vitest';
import { nextTick } from 'vue';
import { assets } from '../src/index.ts';
import ArticlePage from './pages/ArticlePage.vue';
import AssetsPage from './pages/AssetsPage.vue';
import ColourPage from './pages/ColourPage.vue';
import ComponentsPage from './pages/ComponentsPage.vue';
import LayoutPage from './pages/LayoutPage.vue';
import TypographyPage from './pages/TypographyPage.vue';
import { state } from './state.ts';

afterEach(() => {
  state.locale = 'en';
  state.query = '';
  state.theme = 'light';
  state.fontSize = 19;
  state.lineSpacing = 'normal';
});

describe('ColourPage', () => {
  it('shows every token group in all three themes side by side', () => {
    const wrapper = mount(ColourPage);
    expect(wrapper.findAll('.sc-table-card')).toHaveLength(7);
    expect(wrapper.text()).toContain('--ag-pri-d');
    expect(wrapper.text()).toContain('#D81B60');
    expect(wrapper.text()).toContain('#F06292');
    expect(wrapper.text()).toContain('#B5294F');
  });

  it('filters tokens by name or value with the shared search', async () => {
    const wrapper = mount(ColourPage);
    state.query = 'sage';
    await nextTick();
    expect(wrapper.findAll('.sc-table-card')).toHaveLength(1);
    expect(wrapper.text()).toContain('--ag-sage-t');
    expect(wrapper.text()).not.toContain('--ag-hl-yellow');
    state.query = '#FBE38E';
    await nextTick();
    expect(wrapper.text()).toContain('--ag-hl-yellow');
    state.query = 'no-such-token';
    await nextTick();
    expect(wrapper.find('.sc-empty').exists()).toBe(true);
  });

  it('reports contrast with an AA verdict', () => {
    const wrapper = mount(ColourPage);
    expect(wrapper.text()).toMatch(/\d+\.\d\d:1/u);
    expect(wrapper.findAll('.sc-contrast-list li').length).toBeGreaterThanOrEqual(13 * 3);
    expect(wrapper.text()).toContain('AA');
  });
});

describe('TypographyPage', () => {
  it('drives the reading variables from the size and spacing controls', () => {
    state.fontSize = 24;
    state.lineSpacing = 'relaxed';
    const wrapper = mount(TypographyPage);
    const readings = wrapper.findAll<HTMLElement>('.sc-reading');
    expect(readings).toHaveLength(2);
    expect(readings[0]?.element.style.getPropertyValue('--ag-reading-size')).toBe('24px');
    // Arabic is 1.5px smaller at the same step
    expect(readings[1]?.element.style.getPropertyValue('--ag-reading-size')).toBe('22.5px');
    expect(wrapper.find('input[type="range"]').attributes('min')).toBe('15');
    expect(wrapper.find('input[type="range"]').attributes('max')).toBe('26');
  });

  it('renders both scales with real sample text', () => {
    const wrapper = mount(TypographyPage);
    expect(wrapper.text()).toContain('Badr & Anis');
    expect(wrapper.text()).toContain('بدر وأنيس');
    expect(wrapper.text()).toContain('Fraunces');
    expect(wrapper.text()).toContain('Noto Sans Arabic');
  });
});

describe('LayoutPage', () => {
  it('lists spacing, radii, elevation, breakpoints and the Lucide set', () => {
    const wrapper = mount(LayoutPage);
    expect(wrapper.findAll('.sc-bars li').length).toBeGreaterThanOrEqual(9);
    expect(wrapper.text()).toContain('bp-dashboard');
    expect(wrapper.findAll('.sc-iconset li')).toHaveLength(28);
    expect(wrapper.text()).toContain('library-big');
  });

  it('search narrows the icon set', async () => {
    const wrapper = mount(LayoutPage);
    state.query = 'chevron';
    await nextTick();
    expect(wrapper.findAll('.sc-iconset li')).toHaveLength(1);
  });
});

describe('ComponentsPage', () => {
  it('mounts every shared component demo', () => {
    const wrapper = mount(ComponentsPage);
    for (const id of ['comp-buttons', 'comp-chips', 'comp-forms', 'comp-media', 'comp-feedback']) {
      expect(wrapper.find(`#${id}`).exists(), id).toBe(true);
    }
    expect(wrapper.findAll('.ag-btn').length).toBeGreaterThan(20);
    expect(wrapper.find('input[role="switch"]').exists()).toBe(true);
    expect(wrapper.find('[role="radiogroup"]').exists()).toBe(true);
  });

  it('forces hover, focus and pressed through data-state in the matrix', () => {
    const wrapper = mount(ComponentsPage);
    const forced = new Set(
      wrapper.findAll('.ag-btn[data-state]').map((b) => b.attributes('data-state')),
    );
    expect(forced).toEqual(new Set(['hover', 'focus', 'pressed']));
  });

  it('shows the working photo and the labelled fallback side by side', async () => {
    const wrapper = mount(ComponentsPage);
    const images = wrapper.findAll('.sc-duo img.ag-photo__img');
    expect(images).toHaveLength(2);
    await images[1]?.trigger('error');
    expect(wrapper.find('.sc-duo .ag-photo__missing .ag-photo__label').exists()).toBe(true);
  });
});

describe('ArticlePage', () => {
  it('renders the schema-valid sample with all five annotation colours', () => {
    const wrapper = mount(ArticlePage);
    expect(wrapper.text()).toContain('Passes the article schema');
    const colours = new Set(wrapper.findAll('mark').map((m) => m.attributes('data-color')));
    expect(colours).toEqual(new Set(['yellow', 'pink', 'green', 'blue', 'lilac']));
    expect(wrapper.findAll('.ag-callout')).toHaveLength(3);
    expect(wrapper.find('table.ag-table').exists()).toBe(true);
    expect(wrapper.findAll('.ag-stitch').length).toBeGreaterThan(5);
    expect(wrapper.findAll('figure.ag-figure')).toHaveLength(2);
  });

  it('switches the whole article to Arabic RTL', async () => {
    const wrapper = mount(ArticlePage);
    state.locale = 'ar';
    await nextTick();
    const article = wrapper.get('article.ag-article');
    expect(article.attributes('dir')).toBe('rtl');
    expect(article.attributes('lang')).toBe('ar');
    expect(wrapper.text()).toContain('المواد والأدوات');
  });

  it('selecting an annotation reports it', async () => {
    const wrapper = mount(ArticlePage);
    await wrapper.get('mark[data-color="pink"]').trigger('click');
    expect(wrapper.text()).toContain('Safety eyes');
  });

  it('turns annotations off and shows the fallback for missing photos', async () => {
    const wrapper = mount(ArticlePage);
    const switches = wrapper.findAll<HTMLInputElement>('input[role="switch"]');
    await switches[0]?.setValue(false);
    expect(wrapper.findAll('mark')).toHaveLength(0);
    await switches[1]?.setValue(true);
    for (const img of wrapper.findAll('img.ag-figure__img')) await img.trigger('error');
    expect(wrapper.findAll('.ag-figure__missing')).toHaveLength(2);
  });
});

describe('AssetsPage', () => {
  it('lists every register entry with its licence badge and never the blocked file as an image', () => {
    const wrapper = mount(AssetsPage);
    const count = Object.values(assets).reduce((sum, group) => sum + Object.keys(group).length, 0);
    expect(wrapper.findAll('.sc-asset')).toHaveLength(count);
    expect(wrapper.text()).toContain('pending-confirmation');
    expect(wrapper.text()).toContain('licence-check');
    expect(wrapper.text()).toContain('BLOCKED-badr-anis-hero-watermarked.jpg');
    for (const img of wrapper.findAll('img'))
      expect(img.attributes('src')).not.toContain('BLOCKED');
  });

  it('filters by licence status and by search', async () => {
    const wrapper = mount(AssetsPage);
    const chips = wrapper.findAll('.sc-chip-row')[1]?.findAll('button') ?? [];
    const licence = chips.find((chip) => chip.text() === 'licence-check');
    await licence?.trigger('click');
    expect(wrapper.findAll('.sc-asset')).toHaveLength(3);
    state.query = 'turtles';
    await nextTick();
    expect(wrapper.findAll('.sc-asset')).toHaveLength(1);
  });

  it('simulating a fresh clone swaps in the missing-file fallback', async () => {
    const wrapper = mount(AssetsPage);
    await wrapper.get('input[role="switch"]').setValue(true);
    for (const img of wrapper.findAll('img.ag-photo__img')) await img.trigger('error');
    expect(wrapper.findAll('.sc-asset .ag-photo__missing').length).toBeGreaterThan(20);
  });
});
