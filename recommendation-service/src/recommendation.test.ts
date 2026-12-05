import jwt from 'jsonwebtoken';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from './app';
import * as db from './db/queries';
import { analyse, formatSlot, slotOf, SLOTS, toLocalSlots } from './services/timing';

vi.mock('./db/queries');
const m = vi.mocked(db);
const app = createApp();
const secret = process.env.JWT_ACCESS_SECRET as string;
const INTERNAL = process.env.INTERNAL_API_KEY ?? 'dev-internal-key-change-me-0000';

const ME = '11111111-1111-4111-8111-111111111111';
const HABIT = '66666666-6666-4666-8666-666666666666';
const auth = (role = 'employee') => ({
  Authorization: `Bearer ${jwt.sign({ sub: ME, role, name: 'Ann' }, secret, { algorithm: 'HS256', expiresIn: '5m' })}`,
});

// UTC slots with `counts` completions at the given UTC "HH:MM" times
function slotsAt(...times: string[]): number[] {
  const s = new Array<number>(SLOTS).fill(0);
  for (const t of times) {
    const [h, min] = t.split(':').map(Number);
    s[slotOf(new Date(Date.UTC(2026, 0, 1, h, min)))]! += 1;
  }
  return s;
}
const timing = (buckets: number[]): db.TimingRow => ({
  user_id: ME,
  habit_id: HABIT,
  activity_type: 'exercise',
  buckets,
  total: buckets.reduce((a, b) => a + b, 0),
});

beforeEach(() => vi.resetAllMocks());

describe('timing analysis', () => {
  it('formats and wraps slots', () => {
    expect(formatSlot(0)).toBe('00:00');
    expect(formatSlot(29)).toBe('07:15');
    expect(formatSlot(96 + 4)).toBe('01:00');
    expect(formatSlot(-4)).toBe('23:00');
  });

  it('finds the busiest 2-hour window and starts it at the first real completion', () => {
    const a = analyse(slotsAt('07:10', '07:40', '08:05', '08:30', '19:00'), 0)!;
    expect(a).toMatchObject({ windowStart: '07:00', windowEnd: '09:00', suggestedTime: '07:00', basedOn: 4, outOf: 5, confidence: 0.8 });
  });

  it('gives a suggestion after a single completion', () => {
    expect(analyse(slotsAt('07:20'), 0)).toMatchObject({ windowStart: '07:15', suggestedTime: '07:15', basedOn: 1, outOf: 1, confidence: 1 });
  });

  it('says nothing when there are no completions at all', () => {
    expect(analyse(slotsAt(), 0)).toBeNull();
  });

  it('says nothing when the times are all over the day (no clear pattern)', () => {
    expect(analyse(slotsAt('01:00', '05:00', '09:00', '13:00', '17:00', '21:00'), 0)).toBeNull();
  });

  it('converts to the local time zone (UTC 01:30 is 07:00 in India, offset -330)', () => {
    const a = analyse(slotsAt('01:30', '01:35', '02:10'), -330)!;
    expect(a.windowStart).toBe('07:00');
    expect(a.windowEnd).toBe('09:00');
  });

  it('works across midnight', () => {
    const a = analyse(slotsAt('23:30', '23:50', '00:20', '00:40'), 0)!;
    expect(a.windowStart).toBe('23:30');
    expect(a.windowEnd).toBe('01:30');
    expect(a.basedOn).toBe(4);
  });

  it('shifting keeps the total', () => {
    const s = slotsAt('01:30', '14:00', '22:45');
    expect(toLocalSlots(s, 300).reduce((x, y) => x + y, 0)).toBe(3);
  });
});

describe('GET /api/recommendations', () => {
  it('requires a token', async () => {
    expect((await request(app).get('/api/recommendations')).status).toBe(401);
  });

  it('returns a pending recommendation in local time, scoped to the caller', async () => {
    m.listTimings.mockResolvedValue([timing(slotsAt('01:30', '01:35', '02:10', '02:20'))]);
    m.listDecisions.mockResolvedValue([]);
    const res = await request(app).get('/api/recommendations?tzOffsetMinutes=-330').set(auth());
    expect(res.status).toBe(200);
    expect(m.listTimings).toHaveBeenCalledWith(ME);
    expect(res.body.data.items).toHaveLength(1);
    expect(res.body.data.items[0]).toMatchObject({
      habitId: HABIT,
      status: 'pending',
      windowStart: '07:00',
      suggestedTime: '07:00',
      basedOn: 4,
      outOf: 4,
      reminderTime: null,
    });
    expect(res.body.data.items[0].reason).toContain('07:00');
  });

  it('recommends a time after one completion, so nothing is left under "learning"', async () => {
    m.listTimings.mockResolvedValue([timing(slotsAt('07:00'))]);
    m.listDecisions.mockResolvedValue([]);
    const res = await request(app).get('/api/recommendations').set(auth());
    expect(res.body.data.items).toHaveLength(1);
    expect(res.body.data.items[0]).toMatchObject({ habitId: HABIT, status: 'pending', suggestedTime: '07:00', basedOn: 1, outOf: 1 });
    expect(res.body.data.learning).toEqual([]);
  });

  it('shows an accepted recommendation with the saved reminder time', async () => {
    m.listTimings.mockResolvedValue([timing(slotsAt('07:00', '07:10', '07:20'))]);
    m.listDecisions.mockResolvedValue([
      { user_id: ME, habit_id: HABIT, status: 'accepted', reminder_time: '06:45', decided_at: new Date() },
    ]);
    const res = await request(app).get('/api/recommendations').set(auth());
    expect(res.body.data.items[0]).toMatchObject({ status: 'accepted', reminderTime: '06:45' });
  });

  it('hides a recently dismissed recommendation, and shows it again after 14 days', async () => {
    m.listTimings.mockResolvedValue([timing(slotsAt('07:00', '07:10', '07:20'))]);
    m.listDecisions.mockResolvedValue([
      { user_id: ME, habit_id: HABIT, status: 'dismissed', reminder_time: null, decided_at: new Date() },
    ]);
    expect((await request(app).get('/api/recommendations').set(auth())).body.data.items).toEqual([]);
    m.listDecisions.mockResolvedValue([
      { user_id: ME, habit_id: HABIT, status: 'dismissed', reminder_time: null, decided_at: new Date(Date.now() - 15 * 86_400_000) },
    ]);
    const later = await request(app).get('/api/recommendations').set(auth());
    expect(later.body.data.items[0].status).toBe('pending');
  });

  it('rejects a bad time zone offset', async () => {
    for (const bad of ['abc', '7', '9999']) {
      expect((await request(app).get(`/api/recommendations?tzOffsetMinutes=${bad}`).set(auth())).status).toBe(400);
    }
  });
});

describe('accept and dismiss', () => {
  it('accept saves the suggested time', async () => {
    m.getTiming.mockResolvedValue(timing(slotsAt('07:00', '07:10', '07:20')));
    const res = await request(app).post(`/api/recommendations/${HABIT}/accept`).set(auth()).send({ tzOffsetMinutes: 0 });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ status: 'accepted', reminderTime: '07:00' });
    expect(m.saveDecision).toHaveBeenCalledWith(ME, HABIT, 'accepted', '07:00');
  });

  it('accept answers 404 when there is nothing to accept yet', async () => {
    m.getTiming.mockResolvedValue(timing(slotsAt())); // no completions recorded
    expect((await request(app).post(`/api/recommendations/${HABIT}/accept`).set(auth()).send({})).status).toBe(404);
    m.getTiming.mockResolvedValue(undefined);
    expect((await request(app).post(`/api/recommendations/${HABIT}/accept`).set(auth()).send({})).status).toBe(404);
    expect(m.saveDecision).not.toHaveBeenCalled();
  });

  it('only ever reads the caller\'s own timing (user id comes from the token)', async () => {
    m.getTiming.mockResolvedValue(undefined);
    await request(app).post(`/api/recommendations/${HABIT}/dismiss`).set(auth()).send({});
    expect(m.getTiming).toHaveBeenCalledWith(ME, HABIT);
  });

  it('dismiss saves the decision', async () => {
    m.getTiming.mockResolvedValue(timing(slotsAt('07:00', '07:10', '07:20')));
    const res = await request(app).post(`/api/recommendations/${HABIT}/dismiss`).set(auth()).send({});
    expect(res.status).toBe(200);
    expect(m.saveDecision).toHaveBeenCalledWith(ME, HABIT, 'dismissed', null);
  });

  it('rejects a bad habit id', async () => {
    expect((await request(app).post('/api/recommendations/not-a-uuid/accept').set(auth()).send({})).status).toBe(400);
  });
});

describe('POST /internal/events', () => {
  const event = (over: object = {}) => ({
    id: 'evt-1',
    type: 'ActivityCompleted',
    occurredAt: '2026-05-01T07:20:00.000Z',
    data: { userId: ME, habitId: HABIT, activityType: 'exercise' },
    ...over,
  });

  it('needs the internal key', async () => {
    expect((await request(app).post('/internal/events').send(event())).status).toBe(401);
    expect((await request(app).post('/internal/events').set('x-internal-key', 'nope-nope-nope-nope-nope').send(event())).status).toBe(401);
    expect((await request(app).post('/internal/events').set(auth()).send(event())).status).toBe(401);
  });

  it('counts a completion in the right UTC slot', async () => {
    m.recordCompletion.mockResolvedValue(true);
    const res = await request(app).post('/internal/events').set('x-internal-key', INTERNAL).send(event());
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ counted: true, duplicate: false });
    expect(m.recordCompletion).toHaveBeenCalledWith({
      eventId: 'evt-1',
      userId: ME,
      habitId: HABIT,
      activityType: 'exercise',
      slot: 29, // 07:20 UTC is slot 7*4 + 1
    });
  });

  it('a repeated event is reported as a duplicate, not an error', async () => {
    m.recordCompletion.mockResolvedValue(false);
    const res = await request(app).post('/internal/events').set('x-internal-key', INTERNAL).send(event());
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ counted: false, duplicate: true });
  });

  it('ignores other event types with 202', async () => {
    const res = await request(app).post('/internal/events').set('x-internal-key', INTERNAL).send(event({ type: 'BadgeAwarded' }));
    expect(res.status).toBe(202);
    expect(m.recordCompletion).not.toHaveBeenCalled();
  });

  it('rejects bad payloads with 400', async () => {
    const key = { 'x-internal-key': INTERNAL };
    expect((await request(app).post('/internal/events').set(key).send(event({ data: { userId: 'x' } }))).status).toBe(400);
    expect((await request(app).post('/internal/events').set(key).send(event({ occurredAt: 'yesterday-ish' }))).status).toBe(400);
    expect(m.recordCompletion).not.toHaveBeenCalled();
  });
});
