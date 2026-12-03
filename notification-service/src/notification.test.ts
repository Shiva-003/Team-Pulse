import jwt from 'jsonwebtoken';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from './app';
import * as db from './db/queries';
import type { DomainEvent } from './events/types';
import { logger } from './logger';
import { handleEvent, toNotification } from './services/notify.service';

vi.mock('./db/queries');
const m = vi.mocked(db);
const app = createApp();
const secret = process.env.JWT_ACCESS_SECRET as string;
const INTERNAL = process.env.INTERNAL_API_KEY ?? 'dev-internal-key-change-me-0000';

const ME = '11111111-1111-4111-8111-111111111111';
const TEAM = '33333333-3333-4333-8333-333333333333';
const MANAGED = '44444444-4444-4444-8444-444444444444';
const NID = '55555555-5555-4555-8555-555555555555';
const HID = '66666666-6666-4666-8666-666666666666';

const auth = (role = 'employee', extra: object = {}) => ({
  Authorization: `Bearer ${jwt.sign({ sub: ME, role, name: 'Ann', teamIds: [TEAM], managedTeamIds: [], ...extra }, secret, { algorithm: 'HS256', expiresIn: '5m' })}`,
});

const streak: DomainEvent = { id: 'e1', type: 'StreakMilestone', occurredAt: 'now', data: { userId: ME, habitId: HID, habitTitle: 'Walk', streak: 7 } };
const badge: DomainEvent = { id: 'e2', type: 'BadgeAwarded', occurredAt: 'now', data: { userId: ME, challengeId: HID, challengeTitle: 'May Steps', badgeName: 'Starter' } };
const announce = (teamId: string | null): DomainEvent => ({
  id: 'e3',
  type: 'ChallengeCreated',
  occurredAt: 'now',
  data: { challengeId: HID, title: 'May Steps', teamId, startDate: '2026-05-01', endDate: '2026-05-31' },
});
const row = (over: Partial<db.NotificationRow> = {}): db.NotificationRow => ({
  id: NID,
  user_id: ME,
  team_id: null,
  type: 'badge_awarded',
  title: 'T',
  body: 'B',
  data: {},
  created_at: new Date(),
  read: false,
  ...over,
});

beforeEach(() => vi.resetAllMocks());

describe('event -> notification mapping', () => {
  it('streak milestones and badges address the user', () => {
    expect(toNotification(streak)).toMatchObject({ userId: ME, teamId: null, type: 'streak_milestone', title: '7-day streak!', sourceEventId: 'e1' });
    expect(toNotification(badge)).toMatchObject({ userId: ME, type: 'badge_awarded', title: 'Badge earned: Starter' });
  });
  it('challenge announcements go to a team, or to everyone when org-wide', () => {
    expect(toNotification(announce(TEAM))).toMatchObject({ userId: null, teamId: TEAM, type: 'challenge_announced' });
    expect(toNotification(announce(null))).toMatchObject({ userId: null, teamId: null });
  });
  it('challenge reminders address the participant', () => {
    const ev = (daysLeft: number): DomainEvent => ({
      id: 'ending:c:u',
      type: 'ChallengeEndingSoon',
      occurredAt: 'now',
      data: { userId: ME, challengeId: ME, challengeTitle: 'May Steps', endDate: '2026-05-11', daysLeft },
    });
    expect(toNotification(ev(1))).toMatchObject({ userId: ME, teamId: null, type: 'challenge_reminder', title: '"May Steps" ends tomorrow', sourceEventId: 'ending:c:u' });
    expect(toNotification(ev(0))?.title).toBe('"May Steps" ends today');
    expect(toNotification(ev(2))?.title).toBe('"May Steps" ends in 2 days');
  });
  it('does not notify for events it does not handle', () => {
    expect(toNotification({ id: 'x', type: 'ActivityCompleted', occurredAt: 'now', data: {} as never })).toBeNull();
  });
});

describe('handleEvent', () => {
  it('stores the notification and logs it to the console', async () => {
    const spy = vi.spyOn(logger, 'info');
    m.insertNotification.mockResolvedValue(row());
    expect(await handleEvent(badge)).toEqual({ created: true, ignored: false });
    expect(spy).toHaveBeenCalledWith(expect.objectContaining({ notificationId: NID, audience: `user:${ME}`, eventId: 'e2' }), 'notification created');
  });

  it('is idempotent: a redelivered event creates nothing and logs nothing', async () => {
    const spy = vi.spyOn(logger, 'info');
    spy.mockClear();
    m.insertNotification.mockResolvedValue(undefined);
    expect(await handleEvent(badge)).toEqual({ created: false, ignored: false });
    expect(spy).not.toHaveBeenCalled();
  });
});

describe('POST /internal/events', () => {
  const post = (body: object, key: string | null = INTERNAL) => {
    const r = request(app).post('/internal/events');
    return (key ? r.set('x-internal-key', key) : r).send(body);
  };

  it('requires the internal key; a user token is not enough', async () => {
    expect((await post(streak, null)).status).toBe(401);
    expect((await request(app).post('/internal/events').set(auth('admin')).send(streak)).status).toBe(401);
    expect((await post(streak, 'wrong-key-wrong-key-1')).status).toBe(401);
  });

  it('creates a notification from a valid event', async () => {
    m.insertNotification.mockResolvedValue(row());
    const res = await post(streak);
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ created: true, ignored: false });
  });

  it('ignores unknown event types (202) and rejects malformed payloads (400)', async () => {
    expect((await post({ id: 'x', type: 'ActivityCompleted', occurredAt: 'now', data: {} })).status).toBe(202);
    expect((await post({ ...streak, data: { ...streak.data, userId: 'bad' } })).status).toBe(400);
    expect((await post({ type: 'StreakMilestone' })).status).toBe(400);
  });
});

describe('notification feed API', () => {
  it('requires authentication', async () => {
    for (const [method, path] of [['get', '/api/notifications'], ['get', '/api/notifications/unread-count'], ['post', '/api/notifications/read-all'], ['post', `/api/notifications/${NID}/read`]] as const) {
      expect((await request(app)[method](path)).status, path).toBe(401);
    }
  });

  it('lists the caller\'s feed, scoped to their own id and teams (members and managed teams)', async () => {
    m.listFeed.mockResolvedValue({ rows: [row({ read: true })], total: 1 });
    const res = await request(app).get('/api/notifications?unread=true&page=2&pageSize=5').set(auth('manager', { managedTeamIds: [MANAGED] }));
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ page: 2, pageSize: 5, total: 1 });
    expect(res.body.data.items[0]).toMatchObject({ id: NID, read: true });
    expect(m.listFeed).toHaveBeenCalledWith({ userId: ME, teamIds: [TEAM, MANAGED], unreadOnly: true, limit: 5, offset: 5 });
  });

  it('never leaks internal columns (user/team ids, source event id)', async () => {
    m.listFeed.mockResolvedValue({ rows: [row({ team_id: TEAM, user_id: null })], total: 1 });
    const body = JSON.stringify((await request(app).get('/api/notifications').set(auth())).body);
    expect(body).not.toMatch(/user_id|team_id|source_event_id|userId/);
  });

  it('returns the unread count for polling', async () => {
    m.unreadCount.mockResolvedValue(4);
    const res = await request(app).get('/api/notifications/unread-count').set(auth());
    expect(res.body.data).toEqual({ unread: 4 });
    expect(m.unreadCount).toHaveBeenCalledWith(ME, [TEAM]);
  });

  it('marks one notification read; 404 if it is not visible to the caller', async () => {
    m.markRead.mockResolvedValue(true);
    expect((await request(app).post(`/api/notifications/${NID}/read`).set(auth())).status).toBe(200);
    m.markRead.mockResolvedValue(false);
    expect((await request(app).post(`/api/notifications/${NID}/read`).set(auth())).status).toBe(404);
    expect((await request(app).post('/api/notifications/not-a-uuid/read').set(auth())).status).toBe(400);
  });

  it('marks everything read', async () => {
    m.markAllRead.mockResolvedValue(3);
    const res = await request(app).post('/api/notifications/read-all').set(auth());
    expect(res.body.data).toEqual({ updated: 3 });
  });

  it('validates query parameters', async () => {
    expect((await request(app).get('/api/notifications?unread=maybe').set(auth())).status).toBe(400);
    expect((await request(app).get('/api/notifications?pageSize=1000').set(auth())).status).toBe(400);
  });
});
