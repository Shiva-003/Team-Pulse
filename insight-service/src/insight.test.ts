import jwt from 'jsonwebtoken';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from './app';
import { deps } from './deps';
import { bucketKey, buildSeries, resolveRange, summarizeTeam, summarizeUser } from './services/analytics.service';
import { DynamoAggregateStore } from './store/dynamo.store';
import { InMemoryAggregateStore } from './store/memory.store';
import type { ActivityInput } from './store/types';

const app = createApp();
const secret = process.env.JWT_ACCESS_SECRET as string;
const INTERNAL = process.env.INTERNAL_API_KEY ?? 'dev-internal-key-change-me-0000';

const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const ME = uid(1);
const BOSS = uid(900);
const TEAM_BIG = '33333333-3333-4333-8333-333333333333'; // 6 contributors
const TEAM_SMALL = '44444444-4444-4444-8444-444444444444'; // 3 contributors
const NOW = new Date('2026-05-31T12:00:00Z');

const auth = (role: string, extra: object = {}, sub = ME) => ({
  Authorization: `Bearer ${jwt.sign({ sub, role, name: 'N', teamIds: [], managedTeamIds: [], teamNames: {}, ...extra }, secret, { algorithm: 'HS256', expiresIn: '5m' })}`,
});

let store: InMemoryAggregateStore;
let n = 0;
const act = (userNo: number, team: string, day: string, type: ActivityInput['activityType'] = 'steps'): ActivityInput => ({
  eventId: `evt-${++n}`,
  userId: uid(userNo),
  teamIds: [team],
  activityType: type,
  completedOn: day,
});

beforeEach(async () => {
  store = new InMemoryAggregateStore();
  deps.store = store;
  deps.now = () => NOW;
  n = 0;
  // Big team: users 1..6, one steps completion each on different days; users 1 also logs sleep.
  for (let u = 1; u <= 6; u++) await store.recordActivity(act(u, TEAM_BIG, `2026-05-${String(10 + u).padStart(2, '0')}`));
  await store.recordActivity(act(1, TEAM_BIG, '2026-05-20', 'sleep'));
  // Small team: users 11..13
  for (let u = 11; u <= 13; u++) await store.recordActivity(act(u, TEAM_SMALL, '2026-05-15'));
});

describe('series bucketing', () => {
  it('week buckets start on Monday, month buckets are yyyy-mm', () => {
    expect(bucketKey('2026-05-10', 'week')).toBe('2026-05-04'); // Sunday belongs to the week starting Mon 4th
    expect(bucketKey('2026-05-11', 'week')).toBe('2026-05-11'); // Monday
    expect(bucketKey('2026-05-17', 'week')).toBe('2026-05-11'); // Sunday
    expect(bucketKey('2026-05-31', 'month')).toBe('2026-05');
  });
  it('sums per bucket in chronological order', () => {
    const days = [
      { date: '2026-05-12', completions: 2, byType: {} },
      { date: '2026-05-11', completions: 1, byType: {} },
      { date: '2026-06-01', completions: 4, byType: {} },
    ];
    expect(buildSeries(days, 'week')).toEqual([{ period: '2026-05-11', completions: 3 }, { period: '2026-06-01', completions: 4 }]);
    expect(buildSeries(days, 'month')).toEqual([{ period: '2026-05', completions: 3 }, { period: '2026-06', completions: 4 }]);
  });
  it('default range is the last 30 days including today', () => {
    expect(resolveRange({}, '2026-05-31')).toEqual({ from: '2026-05-02', to: '2026-05-31' });
  });
});

// These tests run with MIN_GROUP_SIZE=5 (set in vitest.config.ts); the app's own default is 1.
describe('team summary privacy', () => {
  const range = { from: '2026-05-01', to: '2026-05-31' };

  it('releases aggregates for a team with at least 5 contributors, with counts only', async () => {
    const s = summarizeTeam(TEAM_BIG, await store.getTeamAggregate(TEAM_BIG, range.from, range.to), range, 'day');
    expect(s).toMatchObject({ suppressed: false, contributors: 6, totalCompletions: 7, averageCompletionsPerContributor: 1.17 });
    expect(JSON.stringify(s)).not.toMatch(new RegExp(`${uid(1)}|userId|user_id`));
  });

  it('suppresses a team with fewer than 5 contributors: no totals, no series, no counts', async () => {
    const s = summarizeTeam(TEAM_SMALL, await store.getTeamAggregate(TEAM_SMALL, range.from, range.to), range, 'day');
    expect(s).toEqual({ teamId: TEAM_SMALL, range, suppressed: true, reason: 'below_minimum_group_size', minGroupSize: 5 });
  });

  it('the threshold is on distinct people: many completions by few people stay suppressed', async () => {
    for (let i = 0; i < 20; i++) await store.recordActivity(act(11, TEAM_SMALL, '2026-05-16'));
    const s = summarizeTeam(TEAM_SMALL, await store.getTeamAggregate(TEAM_SMALL, range.from, range.to), range, 'day');
    expect(s.suppressed).toBe(true);
  });

  it('a type filter re-applies the threshold to that type, so a single person\'s habit cannot be isolated', async () => {
    const sleep = summarizeTeam(TEAM_BIG, await store.getTeamAggregate(TEAM_BIG, range.from, range.to, 'sleep'), range, 'day');
    expect(sleep.suppressed).toBe(true); // only user 1 logs sleep
    const steps = summarizeTeam(TEAM_BIG, await store.getTeamAggregate(TEAM_BIG, range.from, range.to, 'steps'), range, 'day');
    expect(steps).toMatchObject({ suppressed: false, totalCompletions: 6, contributors: 6 });
  });

  it('a narrow date range that drops below 5 contributors is suppressed', async () => {
    const one = { from: '2026-05-11', to: '2026-05-12' };
    const s = summarizeTeam(TEAM_BIG, await store.getTeamAggregate(TEAM_BIG, one.from, one.to), one, 'day');
    expect(s.suppressed).toBe(true);
  });
});

describe('own summary', () => {
  it('computes totals, active days and consistency for one user', async () => {
    const range = { from: '2026-05-01', to: '2026-05-31' };
    const s = summarizeUser(await store.getUserAggregate(uid(1), range.from, range.to), range, 'week');
    expect(s).toMatchObject({ totalCompletions: 2, activeDays: 2, byType: { steps: 1, sleep: 1 } });
    expect(s.consistency).toBe(0.06); // 2 of 31 days
  });
});

describe('insight API: authorization and privacy', () => {
  it('requires authentication', async () => {
    for (const p of ['/api/insights/dashboard', '/api/insights/me/summary', `/api/insights/teams/${TEAM_BIG}/summary`]) {
      expect((await request(app).get(p)).status, p).toBe(401);
    }
  });

  it('team summary: the managing manager and admins only, never an employee', async () => {
    const url = `/api/insights/teams/${TEAM_BIG}/summary`;
    expect((await request(app).get(url).set(auth('employee'))).status).toBe(403);
    // being a member of the team is not enough for an employee
    expect((await request(app).get(url).set(auth('employee', { teamIds: [TEAM_BIG] }))).status).toBe(403);
    expect((await request(app).get(url).set(auth('manager', { managedTeamIds: [TEAM_SMALL] }, BOSS))).status).toBe(403);
    expect((await request(app).get(url).set(auth('manager', { managedTeamIds: [TEAM_BIG] }, BOSS))).status).toBe(200);
    expect((await request(app).get(url).set(auth('admin', {}, BOSS))).status).toBe(200);
  });

  it('PRIVACY: no manager/admin response for a team ever contains a user id or per-user data', async () => {
    const url = `/api/insights/teams/${TEAM_BIG}/summary?granularity=day`;
    const variants = [auth('manager', { managedTeamIds: [TEAM_BIG] }, BOSS), auth('admin', {}, BOSS)];
    for (const headers of variants) {
      const res = await request(app).get(url).set(headers);
      const text = JSON.stringify(res.body);
      for (let u = 1; u <= 6; u++) expect(text).not.toContain(uid(u));
      expect(text).not.toMatch(/userId|user_id|members|users/);
    }
  });

  it('PRIVACY: a manager cannot read another person\'s data; /me always returns the caller\'s own data', async () => {
    // the only per-user endpoint takes no user parameter
    const res = await request(app).get(`/api/insights/me/summary?userId=${uid(1)}&user=${uid(1)}`).set(auth('manager', { managedTeamIds: [TEAM_BIG] }, BOSS));
    expect(res.status).toBe(200);
    expect(res.body.data.totalCompletions).toBe(0); // the manager's own (empty) data, not user 1's
    const mine = await request(app).get('/api/insights/me/summary').set(auth('employee', {}, uid(1)));
    expect(mine.body.data.totalCompletions).toBe(2);
    expect((await request(app).get(`/api/insights/users/${uid(1)}/summary`).set(auth('admin'))).status).toBe(404);
  });

  it('small teams return a suppressed body through the API', async () => {
    const res = await request(app).get(`/api/insights/teams/${TEAM_SMALL}/summary`).set(auth('manager', { managedTeamIds: [TEAM_SMALL] }, BOSS));
    expect(res.body.data).toMatchObject({ suppressed: true, minGroupSize: 5 });
    expect(res.body.data.totalCompletions).toBeUndefined();
    expect(res.body.data.series).toBeUndefined();
  });

  it('dashboard is role-aware: manager gets own data plus team aggregates, employee own data only, admin team aggregates only', async () => {
    const mgr = await request(app).get('/api/insights/dashboard').set(auth('manager', { managedTeamIds: [TEAM_BIG, TEAM_SMALL], teamNames: { [TEAM_BIG]: 'Alpha' } }, BOSS));
    expect(mgr.body.data.me).toMatchObject({ totalCompletions: expect.any(Number) });
    expect(mgr.body.data.teams).toHaveLength(2);
    expect(mgr.body.data.teams[0]).toMatchObject({ teamName: 'Alpha', suppressed: false });
    expect(mgr.body.data.teams[1]).toMatchObject({ suppressed: true });
    const emp = await request(app).get('/api/insights/dashboard').set(auth('employee', { teamIds: [TEAM_BIG] }, uid(1)));
    expect(emp.body.data.me.totalCompletions).toBe(2);
    expect(emp.body.data.teams).toEqual([]); // employees never receive team analytics
    const adm = await request(app).get('/api/insights/dashboard').set(auth('admin', { teamIds: [TEAM_BIG] }, uid(2)));
    expect(adm.body.data.me).toBeUndefined();
  });

  it('validates the date range, filters and granularity', async () => {
    const get = (q: string) => request(app).get(`/api/insights/me/summary?${q}`).set(auth('employee'));
    expect((await get('from=2026-06-01&to=2026-05-01')).status).toBe(400);
    expect((await get('from=2024-01-01&to=2026-05-01')).status).toBe(400); // > 366 days
    expect((await get('from=bad')).status).toBe(400);
    expect((await get('activityType=flying')).status).toBe(400);
    expect((await get('granularity=hour')).status).toBe(400);
    expect((await get('granularity=month&activityType=steps')).status).toBe(200);
  });
});

describe('POST /internal/events', () => {
  const ev = (id: string) => ({
    id,
    type: 'ActivityCompleted',
    occurredAt: 'now',
    data: { userId: uid(50), teamIds: [TEAM_BIG], activityType: 'steps', completedOn: '2026-05-20', userName: 'x', habitId: uid(7), currentStreak: 1 },
  });
  const post = (body: object, key: string | null = INTERNAL) => {
    const r = request(app).post('/internal/events');
    return (key ? r.set('x-internal-key', key) : r).send(body);
  };

  it('requires the internal key', async () => {
    expect((await post(ev('a'), null)).status).toBe(401);
    expect((await request(app).post('/internal/events').set(auth('admin')).send(ev('a'))).status).toBe(401);
  });

  it('records once; redelivery is a no-op (idempotent)', async () => {
    const first = await post(ev('same-id'));
    const again = await post(ev('same-id'));
    expect(first.body.data).toEqual({ duplicate: false });
    expect(again.body.data).toEqual({ duplicate: true });
    const agg = await store.getUserAggregate(uid(50), '2026-05-01', '2026-05-31');
    expect(agg.days).toEqual([{ date: '2026-05-20', completions: 1, byType: { steps: 1 } }]);
  });

  it('ignores other event types and rejects invalid payloads', async () => {
    expect((await post({ id: 'x', type: 'BadgeAwarded', occurredAt: 'now', data: {} })).status).toBe(202);
    expect((await post({ ...ev('b'), data: { ...ev('b').data, completedOn: '2026-13-45' } })).status).toBe(400);
    expect((await post({ ...ev('c'), data: { ...ev('c').data, teamIds: ['nope'] } })).status).toBe(400);
  });
});

describe('DynamoAggregateStore (command shapes, with a fake client)', () => {
  const input: ActivityInput = { eventId: 'e1', userId: uid(1), teamIds: [TEAM_BIG, TEAM_SMALL], activityType: 'steps', completedOn: '2026-05-20' };

  it('writes the idempotency guard, user counters, and per-team counters + contributor markers in ONE transaction', async () => {
    const send = vi.fn().mockResolvedValue({});
    expect(await new DynamoAggregateStore({ send } as never, 'tbl').recordActivity(input)).toBe(true);
    expect(send).toHaveBeenCalledTimes(1);
    const items = send.mock.calls[0]![0].input.TransactItems;
    expect(items).toHaveLength(2 + 2 * 2);
    expect(items[0].Put).toMatchObject({ ConditionExpression: 'attribute_not_exists(pk)', Item: { pk: `USER#${uid(1)}`, sk: 'ACT#2026-05-20#e1' } });
    expect(items[1].Update.Key).toEqual({ pk: `USER#${uid(1)}`, sk: 'DAY#2026-05-20' });
    expect(items[2].Update.Key).toEqual({ pk: `TEAM#${TEAM_BIG}`, sk: 'DAY#2026-05-20' });
    expect(items[3].Put.Item.sk).toBe(`MEMBER#2026-05-20#steps#${uid(1)}`);
    expect(items[1].Update.ExpressionAttributeNames['#t']).toBe('t_steps');
  });

  it('treats a failed guard condition as a duplicate, and rethrows anything else', async () => {
    const dup = Object.assign(new Error('x'), { name: 'TransactionCanceledException', CancellationReasons: [{ Code: 'ConditionalCheckFailed' }, { Code: 'None' }] });
    expect(await new DynamoAggregateStore({ send: vi.fn().mockRejectedValue(dup) } as never).recordActivity(input)).toBe(false);
    const other = Object.assign(new Error('boom'), { name: 'ProvisionedThroughputExceededException' });
    await expect(new DynamoAggregateStore({ send: vi.fn().mockRejectedValue(other) } as never).recordActivity(input)).rejects.toThrow('boom');
  });

  it('team reads count distinct contributors per type and never return member identities', async () => {
    const send = vi.fn().mockImplementation(async (cmd: { input: { ExpressionAttributeValues: { ':a': string } } }) => {
      const prefix = cmd.input.ExpressionAttributeValues[':a'];
      if (prefix.startsWith('DAY#')) return { Items: [{ sk: 'DAY#2026-05-20', c: 3, t_steps: 2, t_sleep: 1 }] };
      return {
        Items: [
          { sk: `MEMBER#2026-05-20#steps#${uid(1)}` },
          { sk: `MEMBER#2026-05-21#steps#${uid(1)}` }, // same person, another day: counted once
          { sk: `MEMBER#2026-05-20#steps#${uid(2)}` },
          { sk: `MEMBER#2026-05-20#sleep#${uid(3)}` },
        ],
      };
    });
    const store2 = new DynamoAggregateStore({ send } as never);
    const all = await store2.getTeamAggregate(TEAM_BIG, '2026-05-01', '2026-05-31');
    expect(all).toEqual({ days: [{ date: '2026-05-20', completions: 3, byType: { steps: 2, sleep: 1 } }], contributors: 3 });
    const steps = await store2.getTeamAggregate(TEAM_BIG, '2026-05-01', '2026-05-31', 'steps');
    expect(steps.contributors).toBe(2);
    expect(steps.days[0]).toMatchObject({ completions: 2, byType: { steps: 2 } });
    expect(JSON.stringify([all, steps])).not.toContain(uid(1));
  });

  it('follows pagination (LastEvaluatedKey) when reading', async () => {
    const send = vi
      .fn()
      .mockResolvedValueOnce({ Items: [{ sk: 'DAY#2026-05-01', c: 1, t_steps: 1 }], LastEvaluatedKey: { pk: 'x', sk: 'y' } })
      .mockResolvedValueOnce({ Items: [{ sk: 'DAY#2026-05-02', c: 2, t_steps: 2 }] });
    const out = await new DynamoAggregateStore({ send } as never).getUserAggregate(uid(1), '2026-05-01', '2026-05-31');
    expect(out.days.map((d) => d.completions)).toEqual([1, 2]);
    expect(send).toHaveBeenCalledTimes(2);
    expect(send.mock.calls[1]![0].input.ExclusiveStartKey).toEqual({ pk: 'x', sk: 'y' });
  });
});

describe('privacy threshold setting', () => {
  it('defaults to 1 (results show once one person has logged activity) and can be raised with MIN_GROUP_SIZE', async () => {
    const saved = process.env.MIN_GROUP_SIZE;
    try {
      delete process.env.MIN_GROUP_SIZE;
      vi.resetModules();
      expect((await import('./types/domain')).MIN_GROUP_SIZE).toBe(1);
      process.env.MIN_GROUP_SIZE = '5';
      vi.resetModules();
      expect((await import('./types/domain')).MIN_GROUP_SIZE).toBe(5);
    } finally {
      if (saved === undefined) delete process.env.MIN_GROUP_SIZE;
      else process.env.MIN_GROUP_SIZE = saved;
    }
  });
});
