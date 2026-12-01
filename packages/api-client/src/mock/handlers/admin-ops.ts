import type { Broadcast } from '../contract-types.ts';
import { buildOverview } from '../fixtures/analytics.ts';
import { fail, ok, type HandlerGroup } from '../types.ts';
import { fanOut } from './fanout.ts';
import { notFound, paginate, withAdmin } from './util.ts';

export const adminOpsHandlers: HandlerGroup<
  | 'adminListBroadcasts'
  | 'adminCreateBroadcast'
  | 'adminSendBroadcast'
  | 'adminCancelBroadcast'
  | 'adminAnalyticsOverview'
  | 'adminListAdPlacements'
  | 'adminCreateAdPlacement'
  | 'adminUpdateAdPlacement'
> = {
  adminListBroadcasts: withAdmin(({ db, input }) =>
    ok(
      paginate(
        [...db.broadcasts.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
        input.query.page,
        input.query.pageSize,
      ),
    ),
  ),

  adminCreateBroadcast: withAdmin(({ db, input, now }) => {
    const body = input.body;
    if (body.patternId && !db.patterns.has(body.patternId)) {
      return fail('validation_failed', 'Unknown pattern', [
        { path: 'patternId', message: 'Pattern does not exist' },
      ]);
    }
    if (body.scheduledFor !== null && Date.parse(body.scheduledFor) <= now.getTime()) {
      return fail('validation_failed', 'Schedule must be in the future', [
        { path: 'scheduledFor', message: 'Choose a future time' },
      ]);
    }
    const broadcast: Broadcast = {
      id: db.nextId(),
      title: body.title,
      body: body.body,
      audience: body.audience,
      patternId: body.patternId,
      status: body.scheduledFor === null ? 'draft' : 'scheduled',
      scheduledFor: body.scheduledFor,
      sentAt: null,
      createdAt: now.toISOString(),
    };
    db.broadcasts.set(broadcast.id, broadcast);
    return ok(broadcast, 201);
  }),

  adminSendBroadcast: withAdmin(({ db, input, now }) => {
    const broadcast = db.broadcasts.get(input.params.id);
    if (!broadcast) return notFound('Broadcast');
    if (broadcast.status === 'sent' || broadcast.status === 'cancelled') {
      return fail('conflict', `A ${broadcast.status} broadcast cannot be sent`);
    }
    fanOut(db, now, {
      kind: broadcast.patternId ? 'new-pattern' : 'announcement',
      title: broadcast.title,
      body: broadcast.body,
      patternId: broadcast.patternId,
      audience: broadcast.audience,
    });
    broadcast.status = 'sent';
    broadcast.sentAt = now.toISOString();
    return ok(broadcast);
  }),

  adminCancelBroadcast: withAdmin(({ db, input }) => {
    const broadcast = db.broadcasts.get(input.params.id);
    if (!broadcast) return notFound('Broadcast');
    if (broadcast.status === 'sent')
      return fail('conflict', 'A sent broadcast cannot be cancelled');
    broadcast.status = 'cancelled';
    return ok(broadcast);
  }),

  // Sample numbers only (`isSampleData: true`). Events received this session are added on top for today.
  adminAnalyticsOverview: withAdmin(({ db, input, now }) => {
    const today = now.toISOString().slice(0, 10);
    const todays = db.analyticsEvents.filter((e) => e.occurredAt.slice(0, 10) === today);
    return ok(
      buildOverview(input.query.range, now, [...db.patterns.values()], {
        opens: todays.filter((e) => e.name === 'pattern_open').length,
        completions: todays.filter((e) => e.name === 'pattern_complete').length,
      }),
    );
  }),

  adminListAdPlacements: withAdmin(({ db }) => ok({ items: [...db.adPlacements.values()] })),

  adminCreateAdPlacement: withAdmin(({ db, input, now }) => {
    if ([...db.adPlacements.values()].some((p) => p.slot === input.body.slot)) {
      return fail('conflict', 'This slot already has a placement', [
        { path: 'slot', message: 'Slot already in use' },
      ]);
    }
    const placement = { id: db.nextId(), ...input.body, updatedAt: now.toISOString() };
    db.adPlacements.set(placement.id, placement);
    return ok(placement, 201);
  }),

  adminUpdateAdPlacement: withAdmin(({ db, input, now }) => {
    const existing = db.adPlacements.get(input.params.id);
    if (!existing) return notFound('Ad placement');
    const clash = [...db.adPlacements.values()].some(
      (p) => p.slot === input.body.slot && p.id !== existing.id,
    );
    if (clash) {
      return fail('conflict', 'This slot already has a placement', [
        { path: 'slot', message: 'Slot already in use' },
      ]);
    }
    Object.assign(existing, input.body, { updatedAt: now.toISOString() });
    return ok(existing);
  }),
};
