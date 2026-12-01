import { describe, expect, it } from 'vitest';
import { createAnchor, resolveAnchor } from '@amigurumi/article-schema';
import { ANNOTATION_BASE, MOCK_IDS, uuid } from './ids.ts';
import {
  createKit,
  expectApiError,
  idOf,
  registerReader,
  signInAdmin,
  signInDemo,
} from './testkit.ts';

const ELLIE = idOf('ellie-elephant', 'ar');
const DEMO_NOTE = uuid(ANNOTATION_BASE + 101);

describe('annotations', () => {
  it("answers 404 when a reader asks for another reader's note", async () => {
    const kit = createKit();
    await registerReader(kit);
    await expectApiError(
      kit.client.call('deleteStickyNote', { params: { id: DEMO_NOTE } }),
      'not_found',
      404,
    );
    const demoNote = kit.db.notes.find((n) => n.id === DEMO_NOTE);
    expect(demoNote).toBeDefined();
    if (!demoNote) return;
    await expectApiError(
      kit.client.call('putStickyNote', {
        params: { id: DEMO_NOTE },
        body: {
          patternId: demoNote.patternId,
          anchor: demoNote.anchor,
          body: 'hijack',
          color: 'pink',
        },
      }),
      'not_found',
      404,
    );
    expect((await kit.client.call('listStickyNotes', { query: {} })).items).toHaveLength(0);
    // The demo reader's note is untouched.
    expect(kit.db.notes.find((n) => n.id === DEMO_NOTE)?.body).not.toBe('hijack');
  });

  it('upserts and deletes sticky notes idempotently by client id', async () => {
    const kit = createKit();
    await signInDemo(kit);
    const detail = await kit.client.call('getPattern', { params: { id: ELLIE } });
    const heading = detail.article.content.content.find((b) => b.type === 'heading');
    if (heading?.type !== 'heading') throw new Error('no heading');
    const anchor = createAnchor(detail.article, heading.attrs.id, 0, 3);
    if (!anchor) throw new Error('no anchor');
    const id = uuid(ANNOTATION_BASE + 300);
    const created = await kit.client.call('putStickyNote', {
      params: { id },
      body: { patternId: ELLIE, anchor, body: 'first', color: 'yellow' },
    });
    const replaced = await kit.client.call('putStickyNote', {
      params: { id },
      body: { patternId: ELLIE, anchor, body: 'second', color: 'pink' },
    });
    expect(replaced.createdAt).toBe(created.createdAt);
    expect(replaced.body).toBe('second');
    const mine = await kit.client.call('listStickyNotes', { query: { patternId: ELLIE } });
    expect(mine.items.filter((n) => n.id === id)).toHaveLength(1);
    await kit.client.call('deleteStickyNote', { params: { id } });
    await expectApiError(kit.client.call('deleteStickyNote', { params: { id } }), 'not_found', 404);
  });

  it('highlight anchors survive an article edit and still resolve', async () => {
    const kit = createKit();
    await signInDemo(kit);
    const highlights = await kit.client.call('listHighlights', { query: { patternId: ELLIE } });
    expect(highlights.items.length).toBeGreaterThan(0);

    const detail = await kit.client.call('getPattern', { params: { id: ELLIE } });
    for (const h of highlights.items) {
      expect(resolveAnchor(detail.article, h.anchor).status).toBe('exact');
    }

    // An editor adds a paragraph at the top (revision 2). Block ids are stable, so anchors still resolve.
    await signInAdmin(kit, 'editor');
    const edited = structuredClone(detail.article);
    const inserted = {
      type: 'paragraph' as const,
      attrs: { id: 'b_added_note_1' },
      content: [{ type: 'text' as const, text: 'An editor added this line.' }],
    };
    edited.content.content.unshift(inserted);
    edited.revision = 2;
    await kit.client.call('adminUpdatePattern', {
      params: { id: ELLIE },
      body: { expectedRevision: 1, article: edited },
    });
    const after = await kit.client.call('getPattern', { params: { id: ELLIE } });
    expect(after.article.revision).toBe(2);
    for (const h of highlights.items) {
      expect(['exact', 'relocated']).toContain(resolveAnchor(after.article, h.anchor).status);
    }
  });

  it('creates a highlight with an anchor built from the real article', async () => {
    const kit = createKit();
    await signInDemo(kit);
    const detail = await kit.client.call('getPattern', {
      params: { id: MOCK_IDS.longEnglishPattern },
    });
    const paragraph = detail.article.content.content.find((b) => b.type === 'paragraph');
    if (paragraph?.type !== 'paragraph') throw new Error('no paragraph');
    const anchor = createAnchor(detail.article, paragraph.attrs.id, 0, 5);
    if (!anchor) throw new Error('no anchor');
    const id = uuid(ANNOTATION_BASE + 400);
    await kit.client.call('putHighlight', {
      params: { id },
      body: { patternId: MOCK_IDS.longEnglishPattern, anchor, color: 'green' },
    });
    const list = await kit.client.call('listHighlights', {
      query: { patternId: MOCK_IDS.longEnglishPattern },
    });
    expect(list.items.map((h) => h.id)).toContain(id);
    await kit.client.call('deleteHighlight', { params: { id } });
    await expectApiError(kit.client.call('deleteHighlight', { params: { id } }), 'not_found');
  });
});

describe('reminders and notifications', () => {
  it('creates, updates and deletes reminders; foreign ids are 404', async () => {
    const kit = createKit();
    await signInDemo(kit);
    const body = {
      patternId: ELLIE,
      title: 'Check the trunk',
      time: '19:15',
      repeat: 'once' as const,
      weekdays: [],
      date: '2026-12-24',
      timezone: 'Asia/Riyadh',
      enabled: true,
    };
    const created = await kit.client.call('createReminder', { body });
    await kit.client.call('updateReminder', {
      params: { id: created.id },
      body: { ...body, enabled: false },
    });
    await registerReader(kit);
    await expectApiError(
      kit.client.call('deleteReminder', { params: { id: created.id } }),
      'not_found',
      404,
    );
    await signInDemo(kit);
    await kit.client.call('deleteReminder', { params: { id: created.id } });
  });

  it('counts unread notifications and marks them read', async () => {
    const kit = createKit();
    await signInDemo(kit);
    expect((await kit.client.call('getUnreadCount')).count).toBe(4);
    await kit.client.call('markNotificationRead', { params: { id: uuid(801) } });
    expect((await kit.client.call('getUnreadCount')).count).toBe(3);
    await kit.client.call('markNotificationRead', { params: { id: uuid(801) } });
    expect((await kit.client.call('getUnreadCount')).count).toBe(3);
    await kit.client.call('markAllNotificationsRead');
    expect((await kit.client.call('getUnreadCount')).count).toBe(0);
    const page = await kit.client.call('listNotifications', { query: { pageSize: 3 } });
    expect(page.items).toHaveLength(3);
    expect(page.hasMore).toBe(true);
    await registerReader(kit);
    expect((await kit.client.call('getUnreadCount')).count).toBe(1);
    await expectApiError(
      kit.client.call('markNotificationRead', { params: { id: uuid(802) } }),
      'not_found',
      404,
    );
  });

  it('a sent broadcast reaches matching readers and respects their toggles', async () => {
    const kit = createKit();
    await signInDemo(kit);
    await kit.client.call('updateNotificationPreferences', {
      body: { newPatterns: true, reminders: true, announcements: false },
    });
    const before = (await kit.client.call('getUnreadCount')).count;
    await signInAdmin(kit, 'editor');
    const created = await kit.client.call('adminCreateBroadcast', {
      body: {
        title: 'Hi',
        body: 'All readers',
        audience: 'ar',
        patternId: null,
        scheduledFor: null,
      },
    });
    const sent = await kit.client.call('adminSendBroadcast', { params: { id: created.id } });
    expect(sent.status).toBe('sent');
    expect((await kit.client.call('getUnreadCount')).count).toBe(before);
    await expectApiError(
      kit.client.call('adminCancelBroadcast', { params: { id: created.id } }),
      'conflict',
      409,
    );
    await kit.client.call('updateNotificationPreferences', {
      body: { newPatterns: true, reminders: true, announcements: true },
    });
    const again = await kit.client.call('adminCreateBroadcast', {
      body: { title: 'Again', body: 'Hello', audience: 'ar', patternId: null, scheduledFor: null },
    });
    await kit.client.call('adminSendBroadcast', { params: { id: again.id } });
    expect((await kit.client.call('getUnreadCount')).count).toBe(before + 1);
  });
});
