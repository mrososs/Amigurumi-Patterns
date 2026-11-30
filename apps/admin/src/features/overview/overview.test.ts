import { afterEach, describe, expect, it } from 'vitest';
import { flushPromises } from '@vue/test-utils';
import type { AdminRole } from '@amigurumi/contracts';
import { createHarness, failure, ok, settle, type Handlers } from '../../shared/testing/harness.ts';
import OverviewPage from './pages/OverviewPage.vue';

const page = (total: number) => ({ items: [], page: 1, pageSize: 1, total, hasMore: false });

function handlers(sample: boolean): Handlers {
  return {
    adminListPatterns: (request) => {
      const q = request.query as {
        status?: string;
        locale?: string;
        sort?: string;
        pageSize: number;
      };
      if (q.pageSize === 4)
        return ok({
          items: [
            {
              id: '0198f0a0-0000-7000-8000-000000000001',
              slug: 'ellie',
              locale: 'en',
              title: 'Ellie the Elephant',
              summary: '',
              coverMediaId: null,
              categoryId: '0198f0a0-0000-7000-8000-00000000c001',
              tagIds: [],
              difficulty: 'easy',
              readingMinutes: 10,
              designer: { name: 'D', url: null },
              credits: [],
              protected: false,
              status: 'published',
              publishedAt: '2026-11-29T10:00:00.000Z',
              updatedAt: '2026-11-29T10:00:00.000Z',
              cover: null,
              scheduledFor: null,
              views: 4210,
              completions: 100,
            },
          ],
          page: 1,
          pageSize: 4,
          total: 1,
          hasMore: false,
        });
      return ok(page(q.status === 'published' ? 28 : q.locale === 'ar' ? 16 : 32));
    },
    adminListUsers: () => ok({ items: [], page: 1, pageSize: 1, total: 26, hasMore: false }),
    adminAnalyticsOverview: () =>
      ok({
        range: '30d',
        isSampleData: sample,
        totals: {
          activeUsers: 10,
          newUsers: 2,
          patternOpens: 30500,
          completions: 5,
          averageCompletionRate: 0.3,
        },
        daily: [{ date: '2026-11-29', activeUsers: 1, patternOpens: 2, completions: 1 }],
        topPatterns: [
          {
            patternId: '0198f0a0-0000-7000-8000-000000000001',
            title: 'Sample top',
            opens: 99,
            completions: 9,
          },
        ],
        languageSplit: { ar: 0.5, en: 0.5 },
      }),
  };
}

afterEach(() => {
  document.body.innerHTML = '';
});

async function mountOverview(role: AdminRole, sample = true) {
  const h = createHarness({ role, handlers: handlers(sample) });
  const wrapper = h.mountPage(OverviewPage);
  await flushPromises();
  await settle();
  return { h, wrapper };
}

describe('OverviewPage', () => {
  it('labels every analytics-based block as sample data', async () => {
    const { wrapper } = await mountOverview('owner', true);
    expect(wrapper.text()).toContain('Sample top');
    // opens card + engagement chart + popular patterns
    expect(wrapper.findAll('.sample-badge')).toHaveLength(3);
  });

  it('does not label real analytics as sample', async () => {
    const { wrapper } = await mountOverview('owner', false);
    expect(wrapper.find('.sample-badge').exists()).toBe(false);
  });

  it('never reads analytics for editors and explains why the chart is missing', async () => {
    const { h, wrapper } = await mountOverview('editor');
    expect(h.calls.some((c) => c.operationId === 'adminAnalyticsOverview')).toBe(false);
    expect(wrapper.text()).toContain('Engagement charts are available to owners and analysts.');
    // Popular patterns still come from the pattern list.
    expect(wrapper.text()).toContain('Ellie the Elephant');
    expect(wrapper.text()).toContain('Create pattern');
  });

  it('hides the create shortcuts from analysts', async () => {
    const { wrapper } = await mountOverview('analyst');
    expect(wrapper.text()).not.toContain('Create pattern');
  });

  it('shows pattern and reader totals', async () => {
    const { wrapper } = await mountOverview('owner');
    const cards = wrapper.findAll('.stat').map((c) => c.text());
    expect(cards.some((c) => c.includes('Published') && c.includes('28'))).toBe(true);
    expect(cards.some((c) => c.includes('Registered readers') && c.includes('26'))).toBe(true);
  });
});

describe('OverviewPage: featured patterns and honest states', () => {
  async function mountWith(extra: Handlers, role: AdminRole = 'owner') {
    const h = createHarness({ role, handlers: { ...handlers(false), ...extra } });
    const wrapper = h.mountPage(OverviewPage);
    await flushPromises();
    await settle();
    return { h, wrapper };
  }

  it('lists the patterns featured on Home, in order', async () => {
    const base = handlers(false).adminListPatterns;
    const { wrapper } = await mountWith({
      // The featured card resolves titles from the 100 published patterns, which here is the same sample row.
      adminListPatterns: (request) =>
        base ? base({ ...request, query: { ...request.query, pageSize: 4 } }) : ok({}),
      adminGetSettings: () =>
        ok({
          featuredPatternIds: ['0198f0a0-0000-7000-8000-000000000001'],
          minSupportedAppVersion: '1.0.0',
          voiceReaderEnabled: true,
          updatedAt: null,
        }),
    });
    const list = wrapper.find('[data-testid="overview-featured"]');
    expect(list.exists()).toBe(true);
    expect(list.text()).toContain('Ellie the Elephant');
  });

  it('explains the fallback when nothing is featured', async () => {
    const { wrapper } = await mountWith({
      adminGetSettings: () =>
        ok({
          featuredPatternIds: [],
          minSupportedAppVersion: '1.0.0',
          voiceReaderEnabled: true,
          updatedAt: null,
        }),
    });
    expect(wrapper.text()).toContain('Nothing is featured: Home shows the most popular patterns.');
  });

  it('shows real zeros and no sample badge when the API reports no activity', async () => {
    const { wrapper } = await mountWith({
      adminAnalyticsOverview: () =>
        ok({
          range: '30d',
          isSampleData: false,
          totals: {
            activeUsers: 0,
            newUsers: 0,
            patternOpens: 0,
            completions: 0,
            averageCompletionRate: 0,
          },
          daily: [],
          topPatterns: [],
          languageSplit: { ar: 0, en: 0 },
        }),
    });
    expect(wrapper.find('.sample-badge').exists()).toBe(false);
    const opens = wrapper.findAll('.stat').find((c) => c.text().includes('Pattern opens'));
    expect(opens?.text()).toContain('0');
  });

  it('offers a retry when the headline numbers cannot be loaded', async () => {
    const { wrapper } = await mountWith({
      adminListPatterns: () => failure('unavailable', 503),
      adminListUsers: () => failure('unavailable', 503),
    });
    expect(wrapper.text()).toContain('Try again');
  });
});
