import jwt from 'jsonwebtoken';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpHabitClient, type HabitClient, type HabitInfo } from './clients/habit.client';
import { createApp } from './app';
import * as db from './db/queries';
import { deps } from './deps';
import { InMemoryPublisher, LocalHttpPublisher } from './events/publisher';
import type { ActivityCompleted, DomainEvent } from './events/types';
import { assertAllowedDay } from './services/tracker.service';

vi.mock('./db/queries');
const m = vi.mocked(db);
const app = createApp();
const secret = process.env.JWT_ACCESS_SECRET as string;

const ME = '11111111-1111-4111-8111-111111111111';
const HID = '55555555-5555-4555-8555-555555555555';
const TEAM = '33333333-3333-4333-8333-333333333333';
const NOW = new Date('2026-05-10T12:00:00Z');

const auth = (sub = ME) => ({
  Authorization: `Bearer ${jwt.sign({ sub, role: 'employee', name: 'Ann', teamIds: [TEAM] }, secret, { algorithm: 'HS256', expiresIn: '5m' })}`,
});
const habitInfo: HabitInfo = { id: HID, title: 'Walk', activityType: 'steps', isActive: true };
const activity = (over: Partial<db.ActivityRow> = {}): db.ActivityRow => ({
  id: 'a1',
  user_id: ME,
  habit_id: HID,
  activity_type: 'steps',
  completed_on: '2026-05-10',
  team_ids: [TEAM],
  created_at: new Date(),
  ...over,
});

let publisher: InMemoryPublisher;
let habits: { get: ReturnType<typeof vi.fn> };

beforeEach(() => {
  vi.resetAllMocks();
  publisher = new InMemoryPublisher();
  habits = { get: vi.fn().mockResolvedValue(habitInfo) };
  deps.publisher = publisher;
  deps.habits = habits as unknown as HabitClient;
  deps.now = () => NOW;
});

const post = (body: object, headers = auth()) => request(app).post('/api/events/activity').set(headers).send(body);

describe('allowed completion window', () => {
  it('allows today, yesterday, two days back, and one day ahead (time zones)', () => {
    for (const d of ['2026-05-08', '2026-05-09', '2026-05-10', '2026-05-11']) expect(() => assertAllowedDay(d, NOW)).not.toThrow();
  });
  it('rejects older back-fills and further future dates', () => {
    expect(() => assertAllowedDay('2026-05-07', NOW)).toThrow(/days in the past/);
    expect(() => assertAllowedDay('2026-05-12', NOW)).toThrow(/future/);
  });
});

describe('POST /api/events/activity', () => {
  it('requires authentication', async () => {
    expect((await request(app).post('/api/events/activity').send({ habitId: HID })).status).toBe(401);
  });

  it('stores the completion, updates the streak and publishes ActivityCompleted with the caller\'s teams', async () => {
    m.insertActivity.mockResolvedValue(activity());
    m.getStreak.mockResolvedValue(undefined);
    m.listCompletionDays.mockResolvedValue(['2026-05-10']);
    const res = await post({ habitId: HID });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ duplicate: false, streak: { current: 1, longest: 1 } });
    expect(m.insertActivity).toHaveBeenCalledWith({ userId: ME, habitId: HID, activityType: 'steps', completedOn: '2026-05-10', teamIds: [TEAM] });
    expect(m.upsertStreak).toHaveBeenCalledWith({ userId: ME, habitId: HID, current: 1, longest: 1, lastCompletedOn: '2026-05-10' });
    expect(publisher.events).toHaveLength(1);
    const ev = publisher.events[0] as ActivityCompleted;
    expect(ev.type).toBe('ActivityCompleted');
    expect(ev.data).toMatchObject({ userId: ME, userName: 'Ann', teamIds: [TEAM], habitId: HID, activityType: 'steps', currentStreak: 1 });
    expect(ev.id).toBeTruthy();
  });

  it('uses the habit-service as the authority and forwards the caller\'s token', async () => {
    m.insertActivity.mockResolvedValue(activity());
    m.getStreak.mockResolvedValue(undefined);
    m.listCompletionDays.mockResolvedValue(['2026-05-10']);
    const headers = auth();
    await post({ habitId: HID }, headers);
    expect(habits.get).toHaveBeenCalledWith(HID, headers.Authorization, expect.any(String));
  });

  it('404 when the habit does not exist or is not visible; nothing is stored or published', async () => {
    habits.get.mockResolvedValue(null);
    expect((await post({ habitId: HID })).status).toBe(404);
    expect(m.insertActivity).not.toHaveBeenCalled();
    expect(publisher.events).toHaveLength(0);
  });

  it('rejects archived habits', async () => {
    habits.get.mockResolvedValue({ ...habitInfo, isActive: false });
    expect((await post({ habitId: HID })).status).toBe(400);
    expect(m.insertActivity).not.toHaveBeenCalled();
  });

  it('is idempotent per user, habit and day: duplicate returns 200 and publishes nothing', async () => {
    m.insertActivity.mockResolvedValue(undefined);
    m.findActivity.mockResolvedValue(activity());
    m.getStreak.mockResolvedValue({ user_id: ME, habit_id: HID, current_streak: 4, longest_streak: 6, last_completed_on: '2026-05-10' });
    const res = await post({ habitId: HID });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ duplicate: true, streak: { current: 4, longest: 6 } });
    expect(publisher.events).toHaveLength(0);
    expect(m.upsertStreak).not.toHaveBeenCalled();
  });

  it('extends a streak and emits StreakMilestone when a milestone is reached', async () => {
    m.insertActivity.mockResolvedValue(activity());
    m.getStreak.mockResolvedValue({ user_id: ME, habit_id: HID, current_streak: 2, longest_streak: 2, last_completed_on: '2026-05-09' });
    m.listCompletionDays.mockResolvedValue(['2026-05-08', '2026-05-09', '2026-05-10']);
    const res = await post({ habitId: HID });
    expect(res.body.data.streak.current).toBe(3);
    const types = publisher.events.map((e) => e.type);
    expect(types).toEqual(['ActivityCompleted', 'StreakMilestone']);
    expect(publisher.events[1]!.data).toMatchObject({ streak: 3, habitTitle: 'Walk', userId: ME });
  });

  it('does not emit a milestone between milestones', async () => {
    m.insertActivity.mockResolvedValue(activity());
    m.getStreak.mockResolvedValue({ user_id: ME, habit_id: HID, current_streak: 3, longest_streak: 3, last_completed_on: '2026-05-09' });
    m.listCompletionDays.mockResolvedValue(['2026-05-07', '2026-05-08', '2026-05-09', '2026-05-10']);
    await post({ habitId: HID });
    expect(publisher.events.map((e) => e.type)).toEqual(['ActivityCompleted']);
  });

  it('a gap resets the current streak to 1', async () => {
    m.insertActivity.mockResolvedValue(activity());
    m.getStreak.mockResolvedValue({ user_id: ME, habit_id: HID, current_streak: 9, longest_streak: 9, last_completed_on: '2026-05-05' });
    m.listCompletionDays.mockResolvedValue(['2026-05-01', '2026-05-05', '2026-05-10']);
    const res = await post({ habitId: HID });
    expect(res.body.data.streak).toMatchObject({ current: 1 });
  });

  it('still succeeds when event publishing fails (the completion is already stored)', async () => {
    m.insertActivity.mockResolvedValue(activity());
    m.getStreak.mockResolvedValue(undefined);
    m.listCompletionDays.mockResolvedValue(['2026-05-10']);
    deps.publisher = { publish: vi.fn().mockRejectedValue(new Error('bus down')) };
    expect((await post({ habitId: HID })).status).toBe(201);
  });

  it('validates input', async () => {
    expect((await post({})).status).toBe(400);
    expect((await post({ habitId: 'nope' })).status).toBe(400);
    expect((await post({ habitId: HID, completedOn: '10/05/2026' })).status).toBe(400);
    expect((await post({ habitId: HID, completedOn: '2026-05-01' })).status).toBe(400); // too old
    expect((await post({ habitId: HID, completedOn: '2026-06-01' })).status).toBe(400); // future
  });

  it('an unexpected upstream failure returns a generic 500 and stores nothing', async () => {
    habits.get.mockRejectedValue(Object.assign(new Error('x'), { statusCode: 502 }));
    const res = await post({ habitId: HID });
    expect(res.status).toBe(500);
    expect(m.insertActivity).not.toHaveBeenCalled();
  });
});

describe('GET /api/events/activity and streaks (own data only)', () => {
  it('lists only the caller\'s completions with filters', async () => {
    m.listActivities.mockResolvedValue({ rows: [activity()], total: 1 });
    const res = await request(app)
      .get(`/api/events/activity?from=2026-05-01&to=2026-05-31&activityType=steps&habitId=${HID}`)
      .set(auth());
    expect(res.status).toBe(200);
    expect(m.listActivities).toHaveBeenCalledWith({ userId: ME, from: '2026-05-01', to: '2026-05-31', activityType: 'steps', habitId: HID, limit: 20, offset: 0 });
    expect(res.body.data.items[0]).toMatchObject({ habitId: HID, completedOn: '2026-05-10' });
  });

  it('rejects an inverted date range and bad filters', async () => {
    expect((await request(app).get('/api/events/activity?from=2026-06-01&to=2026-05-01').set(auth())).status).toBe(400);
    expect((await request(app).get('/api/events/activity?activityType=x').set(auth())).status).toBe(400);
  });

  it('shows a lapsed streak as 0 but keeps the longest', async () => {
    m.listStreaks.mockResolvedValue([
      { user_id: ME, habit_id: HID, current_streak: 5, longest_streak: 8, last_completed_on: '2026-05-01' },
      { user_id: ME, habit_id: 'b', current_streak: 2, longest_streak: 2, last_completed_on: '2026-05-09' },
    ]);
    const res = await request(app).get('/api/streaks').set(auth());
    expect(res.body.data[0]).toMatchObject({ current: 0, longest: 8, active: false });
    expect(res.body.data[1]).toMatchObject({ current: 2, active: true });
  });

  it('404 when there is no streak for a habit', async () => {
    m.getStreak.mockResolvedValue(undefined);
    expect((await request(app).get(`/api/streaks/${HID}`).set(auth())).status).toBe(404);
    expect(m.getStreak).toHaveBeenCalledWith(ME, HID);
  });
});

describe('HttpHabitClient', () => {
  const withUrl = () => {
    // config is read at call time
    process.env.HABIT_SERVICE_URL = 'http://habit:4002';
  };
  it('maps 404/403 to null and returns data on success', async () => {
    const { config } = await import('./config');
    (config as { HABIT_SERVICE_URL?: string }).HABIT_SERVICE_URL = 'http://habit:4002';
    withUrl();
    const mk = (status: number, body: unknown = {}) => new HttpHabitClient(vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status })) as never);
    expect(await mk(404).get(HID, 'Bearer x')).toBeNull();
    expect(await mk(403).get(HID, 'Bearer x')).toBeNull();
    expect(await mk(200, { data: habitInfo }).get(HID, 'Bearer x')).toEqual(habitInfo);
    await expect(mk(500).get(HID, 'Bearer x')).rejects.toMatchObject({ statusCode: 502 });
    await expect(mk(200, {}).get(HID, 'Bearer x')).rejects.toMatchObject({ statusCode: 502 });
    const down = new HttpHabitClient(vi.fn().mockRejectedValue(new Error('ECONNREFUSED')) as never);
    await expect(down.get(HID, 'Bearer x')).rejects.toMatchObject({ statusCode: 502 });
  });
});

describe('LocalHttpPublisher', () => {
  const event: DomainEvent = {
    id: 'e1',
    type: 'StreakMilestone',
    occurredAt: new Date().toISOString(),
    data: { userId: ME, habitId: HID, habitTitle: 'Walk', streak: 3 },
  };

  it('delivers to subscribers with the internal key and retries server errors', async () => {
    const { config } = await import('./config');
    (config as { NOTIFICATION_SERVICE_URL?: string }).NOTIFICATION_SERVICE_URL = 'http://notify:4006';
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response('', { status: 503 }))
      .mockResolvedValueOnce(new Response('{}', { status: 200 }));
    await new LocalHttpPublisher(fetchMock as never, 3, 1).publish(event);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('http://notify:4006/internal/events');
    expect(init.headers['x-internal-key']).toBeTruthy();
    expect(JSON.parse(init.body).id).toBe('e1');
  });

  it('does not retry client errors and never throws when delivery keeps failing', async () => {
    const f400 = vi.fn().mockResolvedValue(new Response('', { status: 400 }));
    await new LocalHttpPublisher(f400 as never, 3, 1).publish(event);
    expect(f400).toHaveBeenCalledTimes(1);
    const fail = vi.fn().mockRejectedValue(new Error('down'));
    await expect(new LocalHttpPublisher(fail as never, 3, 1).publish(event)).resolves.toBeUndefined();
    expect(fail).toHaveBeenCalledTimes(3);
  });
});
