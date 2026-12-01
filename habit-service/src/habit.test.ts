import jwt from 'jsonwebtoken';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from './app';
import * as db from './db/queries';
import { canCreateInTeam, canModify, canView } from './services/habit.service';
import type { AuthUser } from './types/auth';

vi.mock('./db/queries');
const m = vi.mocked(db);
const app = createApp();
const secret = process.env.JWT_ACCESS_SECRET as string;

const ME = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const TEAM = '33333333-3333-4333-8333-333333333333';
const TEAM2 = '44444444-4444-4444-8444-444444444444';
const HID = '55555555-5555-4555-8555-555555555555';

const auth = (role: string, sub = ME, extra: object = {}) => ({
  Authorization: `Bearer ${jwt.sign({ sub, role, name: 'N', teamIds: [TEAM], managedTeamIds: [], ...extra }, secret, { algorithm: 'HS256', expiresIn: '5m' })}`,
});

const habit = (over: Partial<db.HabitRow> = {}): db.HabitRow => ({
  id: HID,
  owner_id: ME,
  title: 'Walk',
  description: '',
  activity_type: 'steps',
  scope: 'private',
  team_id: null,
  is_active: true,
  created_at: new Date(),
  updated_at: new Date(),
  ...over,
});
const user = (over: Partial<AuthUser> = {}): AuthUser => ({ id: ME, role: 'employee', name: 'N', teamIds: [TEAM], managedTeamIds: [], teamNames: {}, ...over });

beforeEach(() => vi.resetAllMocks());

describe('visibility rules (pure)', () => {
  it('private habits are visible to the owner only, including from admins', () => {
    const h = habit({ owner_id: OTHER });
    expect(canView(h, user())).toBe(false);
    expect(canView(h, user({ role: 'admin' }))).toBe(false);
    expect(canView(h, user({ id: OTHER }))).toBe(true);
  });

  it('team habits are visible to members, managers of the team, and admins', () => {
    const h = habit({ owner_id: OTHER, scope: 'team', team_id: TEAM });
    expect(canView(h, user())).toBe(true);
    expect(canView(h, user({ teamIds: [], managedTeamIds: [TEAM], role: 'manager' }))).toBe(true);
    expect(canView(h, user({ teamIds: [TEAM2] }))).toBe(false);
    expect(canView(h, user({ teamIds: [], role: 'admin' }))).toBe(true);
  });

  it('only owners modify; admins may modify team habits but never private ones', () => {
    expect(canModify(habit({ owner_id: OTHER, scope: 'team', team_id: TEAM }), user())).toBe(false);
    expect(canModify(habit({ owner_id: OTHER, scope: 'team', team_id: TEAM }), user({ role: 'admin' }))).toBe(true);
    expect(canModify(habit({ owner_id: OTHER }), user({ role: 'admin' }))).toBe(false);
    expect(canModify(habit(), user())).toBe(true);
  });

  it('team habit creation requires membership/management of the team', () => {
    expect(canCreateInTeam(TEAM, user())).toBe(true);
    expect(canCreateInTeam(TEAM2, user())).toBe(false);
    expect(canCreateInTeam(TEAM2, user({ role: 'admin' }))).toBe(true);
  });
});

describe('habits API', () => {
  it('requires authentication on every route', async () => {
    for (const [method, path] of [
      ['get', '/api/habits'],
      ['post', '/api/habits'],
      ['get', `/api/habits/${HID}`],
      ['patch', `/api/habits/${HID}`],
      ['delete', `/api/habits/${HID}`],
      ['get', '/api/goals'],
      ['post', '/api/goals'],
    ] as const) {
      expect((await request(app)[method](path)).status, `${method} ${path}`).toBe(401);
    }
  });

  it('lists own + team habits with filters and pagination', async () => {
    m.listHabits.mockResolvedValue({ rows: [habit()], total: 1 });
    const res = await request(app).get('/api/habits?activityType=steps&scope=private&isActive=true&page=2&pageSize=5').set(auth('employee'));
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ page: 2, pageSize: 5, total: 1 });
    expect(m.listHabits).toHaveBeenCalledWith({
      viewerId: ME,
      teamIds: [TEAM],
      allTeams: false,
      activityType: 'steps',
      scope: 'private',
      isActive: true,
      limit: 5,
      offset: 5,
    });
  });

  it('admin listing uses allTeams but the query layer still excludes other people\'s private habits', async () => {
    m.listHabits.mockResolvedValue({ rows: [], total: 0 });
    await request(app).get('/api/habits').set(auth('admin'));
    expect(m.listHabits.mock.calls[0]![0].allTeams).toBe(true);
  });

  it('rejects invalid filters (400)', async () => {
    expect((await request(app).get('/api/habits?activityType=bogus').set(auth('employee'))).status).toBe(400);
    expect((await request(app).get('/api/habits?pageSize=500').set(auth('employee'))).status).toBe(400);
  });

  it('creates a private habit owned by the caller (ignores any client-supplied owner)', async () => {
    m.createHabit.mockResolvedValue(habit());
    const res = await request(app)
      .post('/api/habits')
      .set(auth('employee'))
      .send({ title: ' Walk ', activityType: 'steps', ownerId: OTHER });
    expect(res.status).toBe(201);
    expect(m.createHabit.mock.calls[0]![0]).toMatchObject({ ownerId: ME, title: 'Walk', scope: 'private', teamId: null });
  });

  it('creates a team habit only for the caller\'s own teams', async () => {
    m.createHabit.mockResolvedValue(habit({ scope: 'team', team_id: TEAM }));
    const ok = await request(app).post('/api/habits').set(auth('employee')).send({ title: 'T', activityType: 'sleep', scope: 'team', teamId: TEAM });
    expect(ok.status).toBe(201);
    const denied = await request(app).post('/api/habits').set(auth('employee')).send({ title: 'T', activityType: 'sleep', scope: 'team', teamId: TEAM2 });
    expect(denied.status).toBe(403);
  });

  it('validates scope/teamId consistency and required fields', async () => {
    const send = (b: object) => request(app).post('/api/habits').set(auth('employee')).send(b);
    expect((await send({ title: 'T', activityType: 'sleep', scope: 'team' })).status).toBe(400);
    expect((await send({ title: 'T', activityType: 'sleep', scope: 'private', teamId: TEAM })).status).toBe(400);
    expect((await send({ title: '', activityType: 'sleep' })).status).toBe(400);
    expect((await send({ title: 'T', activityType: 'flying' })).status).toBe(400);
  });

  it('returns 404 (not 403) for a habit the caller cannot see', async () => {
    m.findHabit.mockResolvedValue(habit({ owner_id: OTHER }));
    expect((await request(app).get(`/api/habits/${HID}`).set(auth('employee'))).status).toBe(404);
    expect((await request(app).get(`/api/habits/${HID}`).set(auth('admin'))).status).toBe(404);
    expect((await request(app).patch(`/api/habits/${HID}`).set(auth('employee')).send({ title: 'x' })).status).toBe(404);
    expect((await request(app).delete(`/api/habits/${HID}`).set(auth('employee'))).status).toBe(404);
    expect(m.updateHabit).not.toHaveBeenCalled();
    expect(m.deleteHabit).not.toHaveBeenCalled();
  });

  it('team members can read but not modify or delete a teammate\'s team habit', async () => {
    m.findHabit.mockResolvedValue(habit({ owner_id: OTHER, scope: 'team', team_id: TEAM }));
    expect((await request(app).get(`/api/habits/${HID}`).set(auth('employee'))).status).toBe(200);
    expect((await request(app).patch(`/api/habits/${HID}`).set(auth('employee')).send({ title: 'x' })).status).toBe(403);
    expect((await request(app).delete(`/api/habits/${HID}`).set(auth('employee'))).status).toBe(403);
  });

  it('owner can update (scope/teamId are immutable) and delete', async () => {
    m.findHabit.mockResolvedValue(habit());
    m.updateHabit.mockResolvedValue(habit({ title: 'Run' }));
    expect((await request(app).patch(`/api/habits/${HID}`).set(auth('employee')).send({ title: 'Run' })).status).toBe(200);
    expect((await request(app).patch(`/api/habits/${HID}`).set(auth('employee')).send({ scope: 'team' })).status).toBe(400);
    expect((await request(app).patch(`/api/habits/${HID}`).set(auth('employee')).send({})).status).toBe(400);
    m.deleteHabit.mockResolvedValue(true);
    expect((await request(app).delete(`/api/habits/${HID}`).set(auth('employee'))).status).toBe(200);
  });

  it('400 for a malformed habit id', async () => {
    expect((await request(app).get('/api/habits/not-a-uuid').set(auth('employee'))).status).toBe(400);
  });
});

describe('goals API (owner-only)', () => {
  const goal = (over: Partial<db.GoalRow> = {}): db.GoalRow => ({
    id: HID,
    owner_id: ME,
    title: 'Run 20 times',
    activity_type: 'exercise',
    target_count: 20,
    start_date: '2026-01-01',
    end_date: '2026-01-31',
    created_at: new Date(),
    updated_at: new Date(),
    ...over,
  });

  it('creates a goal', async () => {
    m.createGoal.mockResolvedValue(goal());
    const res = await request(app)
      .post('/api/goals')
      .set(auth('employee'))
      .send({ title: 'Run 20 times', activityType: 'exercise', targetCount: 20, startDate: '2026-01-01', endDate: '2026-01-31' });
    expect(res.status).toBe(201);
    expect(m.createGoal.mock.calls[0]![0].ownerId).toBe(ME);
  });

  it('validates dates and targets', async () => {
    const send = (b: object) => request(app).post('/api/goals').set(auth('employee')).send({ title: 'g', targetCount: 5, startDate: '2026-01-10', endDate: '2026-01-20', ...b });
    expect((await send({ endDate: '2026-01-05' })).status).toBe(400);
    expect((await send({ startDate: '2026-02-30' })).status).toBe(400);
    expect((await send({ startDate: 'tomorrow' })).status).toBe(400);
    expect((await send({ targetCount: 0 })).status).toBe(400);
    expect((await send({ targetCount: 1.5 })).status).toBe(400);
  });

  it('other users (including admins) get 404 for someone else\'s goal', async () => {
    m.findGoal.mockResolvedValue(goal({ owner_id: OTHER }));
    for (const role of ['employee', 'manager', 'admin']) {
      expect((await request(app).get(`/api/goals/${HID}`).set(auth(role))).status, role).toBe(404);
      expect((await request(app).delete(`/api/goals/${HID}`).set(auth(role))).status, role).toBe(404);
    }
    expect(m.deleteGoal).not.toHaveBeenCalled();
  });

  it('checks date order against the stored goal when only one date is patched', async () => {
    m.findGoal.mockResolvedValue(goal());
    const res = await request(app).patch(`/api/goals/${HID}`).set(auth('employee')).send({ endDate: '2025-12-01' });
    expect(res.status).toBe(400);
    m.updateGoal.mockResolvedValue(goal({ end_date: '2026-02-15' }));
    expect((await request(app).patch(`/api/goals/${HID}`).set(auth('employee')).send({ endDate: '2026-02-15' })).status).toBe(200);
  });

  it('lists only the caller\'s goals', async () => {
    m.listGoals.mockResolvedValue({ rows: [goal()], total: 1 });
    const res = await request(app).get('/api/goals').set(auth('employee'));
    expect(res.status).toBe(200);
    expect(m.listGoals).toHaveBeenCalledWith(ME, 20, 0);
  });
});
