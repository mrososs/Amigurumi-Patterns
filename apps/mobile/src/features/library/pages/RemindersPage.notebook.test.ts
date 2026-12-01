import { describe, expect, it, vi } from 'vitest';
import { defineComponent, h } from 'vue';
import { MOCK_IDS } from '@amigurumi/api-client/mock';
import { settle } from '../../../shared/components/testing.ts';
import { mountNotebook } from '../../notebook/testing.ts';
import RemindersPage from './RemindersPage.vue';

vi.mock('@ionic/vue', async (original) =>
  (await import('../../../shared/components/testing.ts')).withIonicMocks(await original()),
);

const Blank = defineComponent({ render: () => h('div') });

function openReminders(locale: 'ar' | 'en' = 'en') {
  return mountNotebook({
    route: '/reminders',
    path: '/reminders',
    component: RemindersPage,
    routes: [{ path: '/notebook/:id', component: Blank }],
    locale,
  });
}

describe('Library reminders: notebook reminders are read-only', () => {
  it('lists the reminder of a notebook note beside the reader’s own, labelled with the note title', async () => {
    const { wrapper } = await openReminders();
    const rows = wrapper.findAll('[data-testid="notebook-reminder-row"]');
    expect(rows).toHaveLength(1);
    expect(rows[0]?.text()).toContain('From My Notebook');
    expect(rows[0]?.text()).toContain('تسليم دمية لومي لسارة');
    expect(rows[0]?.text()).toContain('Change or remove this reminder in the note.');
    // the two ordinary reminders still have their switch and edit action
    expect(wrapper.findAll('[role="switch"]')).toHaveLength(2);
  });

  it('offers no switch, no edit and no delete on a notebook reminder', async () => {
    const { wrapper } = await openReminders();
    const row = wrapper.get('[data-testid="notebook-reminder-row"]');
    expect(row.find('[role="switch"]').exists()).toBe(false);
    expect(row.find('input').exists()).toBe(false);
    expect(row.findAll('button')).toHaveLength(1);
    expect(row.text()).not.toMatch(/Edit reminder|Delete reminder/u);
  });

  it('opens the note when the row is pressed, and sends no reminder write', async () => {
    const { wrapper, harness } = await openReminders();
    await wrapper.get('[data-testid="notebook-reminder-open"]').trigger('click');
    await settle(4);
    expect(harness.router.currentRoute.value.path).toBe(
      `/notebook/${MOCK_IDS.demoNotebookDelivery}`,
    );
    expect(
      harness.calls.some((c) =>
        ['updateReminder', 'deleteReminder', 'createReminder'].includes(c.operationId),
      ),
    ).toBe(false);
  });

  it('shows the Arabic label', async () => {
    const { wrapper } = await openReminders('ar');
    expect(wrapper.get('[data-testid="notebook-reminder-row"]').text()).toContain(
      'من دفتر ملاحظاتي',
    );
  });

  it('shows a paused reminder (archived note) as paused, still read-only', async () => {
    const { wrapper, backend, harness } = await openReminders();
    await harness.client.call('archiveNotebookNote', {
      params: { id: MOCK_IDS.demoNotebookDelivery },
    });
    expect(backend.db.reminders.find((r) => r.notebookNoteId)?.enabled).toBe(false);
    await harness.queryClient.invalidateQueries({ queryKey: ['listReminders'] });
    await settle(10);
    const row = wrapper.get('[data-testid="notebook-reminder-row"]');
    expect(row.text()).toContain('Paused');
    expect(row.find('[role="switch"]').exists()).toBe(false);
  });
});
