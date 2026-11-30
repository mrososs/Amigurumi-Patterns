import { afterEach, describe, expect, it } from 'vitest';
import { flushPromises } from '@vue/test-utils';
import { createHarness, failure, ok, settle } from '../../shared/testing/harness.ts';
import { completionRate, rangeKey } from './composables/useAnalytics.ts';
import AnalyticsPage from './pages/AnalyticsPage.vue';

function overview(isSampleData: boolean, range = '30d') {
  return {
    range,
    isSampleData,
    totals: {
      activeUsers: 1184,
      newUsers: 186,
      patternOpens: 48200,
      completions: 19800,
      averageCompletionRate: 0.41,
    },
    daily: [
      { date: '2026-11-28', activeUsers: 40, patternOpens: 300, completions: 120 },
      { date: '2026-11-29', activeUsers: 42, patternOpens: 320, completions: 130 },
    ],
    topPatterns: [
      {
        patternId: '0198f0a0-0000-7000-8000-000000000001',
        title: 'Ellie the Elephant',
        opens: 4210,
        completions: 2020,
      },
    ],
    languageSplit: { ar: 0.62, en: 0.38 },
  };
}

afterEach(() => {
  document.body.innerHTML = '';
});

describe('AnalyticsPage', () => {
  it('always shows a visible sample-data notice when the numbers are fixtures', async () => {
    const h = createHarness({
      role: 'analyst',
      handlers: { adminAnalyticsOverview: () => ok(overview(true)) },
    });
    const wrapper = h.mountPage(AnalyticsPage);
    await flushPromises();
    await settle();

    const notice = wrapper.find('[data-testid="sample-notice"]');
    expect(notice.exists()).toBe(true);
    expect(notice.text()).toContain('Sample data');
    expect(notice.text()).toContain('not from real readers');
    // Every figure and chart is labelled too, so a screenshot of a card cannot pass as real.
    expect(wrapper.findAll('.sample-badge').length).toBeGreaterThanOrEqual(6);
  });

  it('shows no sample notice for real data', async () => {
    const h = createHarness({
      role: 'owner',
      handlers: { adminAnalyticsOverview: () => ok(overview(false)) },
    });
    const wrapper = h.mountPage(AnalyticsPage);
    await flushPromises();
    await settle();
    expect(wrapper.find('[data-testid="sample-notice"]').exists()).toBe(false);
    expect(wrapper.find('.sample-badge').exists()).toBe(false);
  });

  it('renders the totals, language split and top patterns table', async () => {
    const h = createHarness({
      role: 'owner',
      handlers: { adminAnalyticsOverview: () => ok(overview(true)) },
    });
    const wrapper = h.mountPage(AnalyticsPage);
    await flushPromises();
    await settle();
    expect(wrapper.text()).toContain('41%');
    expect(wrapper.text()).toContain('1,184');
    expect(wrapper.text()).toContain('62%');
    const table = wrapper.findAll('table').find((t) => t.text().includes('Ellie the Elephant'));
    expect(table?.find('caption').text()).toBe('Top patterns');
    expect(table?.text()).toContain('48%');
    // The chart has a text alternative and a data table.
    expect(wrapper.find('canvas[role="img"]').exists()).toBe(true);
    expect(wrapper.text()).toContain('View the chart data as a table');
  });

  it('asks the API for the chosen range', async () => {
    const h = createHarness({
      role: 'owner',
      handlers: {
        adminAnalyticsOverview: (request) =>
          ok(overview(true, (request.query as { range: string }).range)),
      },
    });
    const wrapper = h.mountPage(AnalyticsPage);
    await flushPromises();
    await settle();
    await wrapper.find('select').setValue('7d');
    await flushPromises();
    await settle();
    const ranges = h.calls
      .filter((c) => c.operationId === 'adminAnalyticsOverview')
      .map((c) => (c.query as { range: string }).range);
    expect(ranges).toEqual(['30d', '7d']);
  });

  it('shows an access message when the API refuses the role', async () => {
    const h = createHarness({
      role: 'editor',
      handlers: { adminAnalyticsOverview: () => failure('forbidden', 403) },
    });
    const wrapper = h.mountPage(AnalyticsPage);
    await flushPromises();
    await settle();
    expect(wrapper.text()).toContain('Analytics are available to owners and analysts.');
  });
});

describe('analytics helpers', () => {
  it('maps ranges to message keys', () => {
    expect(rangeKey('7d')).toBe('d7');
    expect(rangeKey('90d')).toBe('d90');
  });
  it('computes a safe completion rate', () => {
    expect(completionRate(0, 0)).toBe(0);
    expect(completionRate(200, 50)).toBe(0.25);
    expect(completionRate(10, 20)).toBe(1);
  });
});
