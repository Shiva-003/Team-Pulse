import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from './app';
import * as db from './db/queries';
import { hashToken } from './services/auth.service';

vi.mock('./db/queries', async (orig) => {
  const actual = await orig<typeof import('./db/queries')>();
  const mocked: Record<string, unknown> = {};
  for (const k of Object.keys(actual)) mocked[k] = typeof (actual as never)[k] === 'function' ? vi.fn() : (actual as never)[k];
  mocked.isUniqueViolation = actual.isUniqueViolation;
  return mocked;
});

const m = vi.mocked(db);
const app = createApp();
const secret = process.env.JWT_ACCESS_SECRET as string;
const ID = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const TEAM = '33333333-3333-4333-8333-333333333333';

const token = (role: string, sub = ID, extra: object = {}) =>
  jwt.sign({ sub, role, name: 'T', teamIds: [], managedTeamIds: [], ...extra }, secret, { algorithm: 'HS256', expiresIn: '5m' });
const auth = (role: string, sub?: string, extra?: object) => ({ Authorization: `Bearer ${token(role, sub, extra)}` });

const hash = bcrypt.hashSync('CorrectHorse123', 4);
const user = (over: Partial<db.UserRow> = {}): db.UserRow => ({
  id: ID,
  email: 'a@b.co',
  password_hash: hash,
  full_name: 'Ann',
  role: 'employee',
  is_active: true,
  created_at: new Date(),
  ...over,
});

beforeEach(() => {
  vi.resetAllMocks();
  m.getUserTeams.mockResolvedValue({ memberIds: [TEAM], managedIds: [], names: { [TEAM]: 'Alpha' } });
  m.insertRefreshToken.mockResolvedValue();
});

describe('POST /api/auth/login', () => {
  it('returns an access token with team claims and sets an httpOnly refresh cookie', async () => {
    m.findUserByEmail.mockResolvedValue(user());
    const res = await request(app).post('/api/auth/login').send({ email: 'A@B.co', password: 'CorrectHorse123' });
    expect(res.status).toBe(200);
    const claims = jwt.verify(res.body.data.accessToken, secret) as jwt.JwtPayload;
    expect(claims).toMatchObject({ sub: ID, role: 'employee', name: 'Ann', teamIds: [TEAM], teamNames: { [TEAM]: 'Alpha' } });
    expect(res.body.data.user.passwordHash).toBeUndefined();
    expect(JSON.stringify(res.body)).not.toContain('password_hash');
    const cookie = String(res.headers['set-cookie']);
    expect(cookie).toMatch(/tp_refresh=/);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/Path=\/api\/auth/);
    expect(cookie).toMatch(/SameSite=Strict/i);
    expect(m.findUserByEmail).toHaveBeenCalledWith('a@b.co');
  });

  it.each([
    ['unknown email', undefined],
    ['inactive account', user({ is_active: false })],
  ])('rejects %s with the same generic 401', async (_n, found) => {
    m.findUserByEmail.mockResolvedValue(found);
    const res = await request(app).post('/api/auth/login').send({ email: 'a@b.co', password: 'CorrectHorse123' });
    expect(res.status).toBe(401);
    expect(res.body.error.message).toBe('Invalid email or password');
  });

  it('rejects a wrong password', async () => {
    m.findUserByEmail.mockResolvedValue(user());
    expect((await request(app).post('/api/auth/login').send({ email: 'a@b.co', password: 'nope' })).status).toBe(401);
  });

  it('validates the body (400)', async () => {
    expect((await request(app).post('/api/auth/login').send({ email: 'not-an-email' })).status).toBe(400);
  });
});

describe('POST /api/auth/refresh', () => {
  const rt = 'a-refresh-token';
  const row = (over: Partial<db.RefreshTokenRow> = {}): db.RefreshTokenRow => ({
    id: 'rt1',
    user_id: ID,
    expires_at: new Date(Date.now() + 3600_000),
    revoked_at: null,
    ...over,
  });
  const call = () => request(app).post('/api/auth/refresh').set('Cookie', `tp_refresh=${rt}`);

  it('rotates: revokes the old token and issues a new session', async () => {
    m.findRefreshToken.mockResolvedValue(row());
    m.findUserById.mockResolvedValue(user());
    m.revokeRefreshToken.mockResolvedValue(true);
    const res = await call();
    expect(res.status).toBe(200);
    expect(m.findRefreshToken).toHaveBeenCalledWith(hashToken(rt));
    expect(m.revokeRefreshToken).toHaveBeenCalledWith('rt1');
    expect(m.insertRefreshToken).toHaveBeenCalledTimes(1);
    expect(res.body.data.accessToken).toBeTruthy();
  });

  it('requires the cookie (401)', async () => {
    expect((await request(app).post('/api/auth/refresh')).status).toBe(401);
  });

  it('detects reuse of a revoked token and revokes every session of the user', async () => {
    m.findRefreshToken.mockResolvedValue(row({ revoked_at: new Date() }));
    const res = await call();
    expect(res.status).toBe(401);
    expect(m.revokeAllRefreshTokens).toHaveBeenCalledWith(ID);
    expect(m.insertRefreshToken).not.toHaveBeenCalled();
  });

  it('rejects expired, unknown, and deactivated-user tokens', async () => {
    m.findRefreshToken.mockResolvedValue(row({ expires_at: new Date(Date.now() - 1000) }));
    expect((await call()).status).toBe(401);
    m.findRefreshToken.mockResolvedValue(undefined);
    expect((await call()).status).toBe(401);
    m.findRefreshToken.mockResolvedValue(row());
    m.findUserById.mockResolvedValue(user({ is_active: false }));
    expect((await call()).status).toBe(401);
  });

  it('loses a rotation race cleanly (401)', async () => {
    m.findRefreshToken.mockResolvedValue(row());
    m.findUserById.mockResolvedValue(user());
    m.revokeRefreshToken.mockResolvedValue(false);
    expect((await call()).status).toBe(401);
  });
});

describe('logout, me, profile', () => {
  it('logout revokes the presented token and clears the cookie', async () => {
    m.findRefreshToken.mockResolvedValue({ id: 'rt1', user_id: ID, expires_at: new Date(), revoked_at: null });
    const res = await request(app).post('/api/auth/logout').set('Cookie', 'tp_refresh=x');
    expect(res.status).toBe(200);
    expect(m.revokeRefreshToken).toHaveBeenCalledWith('rt1');
    expect(String(res.headers['set-cookie'])).toMatch(/tp_refresh=;/);
  });

  it('GET /me requires auth and returns fresh data', async () => {
    expect((await request(app).get('/api/auth/me')).status).toBe(401);
    m.findUserById.mockResolvedValue(user());
    const res = await request(app).get('/api/auth/me').set(auth('employee'));
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ id: ID, email: 'a@b.co', teamIds: [TEAM] });
  });

  it('GET /me rejects a token whose account was deactivated', async () => {
    m.findUserById.mockResolvedValue(user({ is_active: false }));
    expect((await request(app).get('/api/auth/me').set(auth('employee'))).status).toBe(401);
  });

  it('PATCH /profile updates the name', async () => {
    m.findUserById.mockResolvedValue(user());
    m.updateUser.mockResolvedValue(user({ full_name: 'New Name' }));
    const res = await request(app).patch('/api/auth/profile').set(auth('employee')).send({ fullName: 'New Name' });
    expect(res.status).toBe(200);
    expect(m.updateUser).toHaveBeenCalledWith(ID, { fullName: 'New Name' });
  });

  it('PATCH /profile password change needs the right current password and revokes sessions', async () => {
    m.findUserById.mockResolvedValue(user());
    const bad = await request(app)
      .patch('/api/auth/profile')
      .set(auth('employee'))
      .send({ currentPassword: 'wrong', newPassword: 'AnotherLongPass1' });
    expect(bad.status).toBe(400);

    m.updateUser.mockResolvedValue(user());
    const ok = await request(app)
      .patch('/api/auth/profile')
      .set(auth('employee'))
      .send({ currentPassword: 'CorrectHorse123', newPassword: 'AnotherLongPass1' });
    expect(ok.status).toBe(200);
    expect(m.revokeAllRefreshTokens).toHaveBeenCalledWith(ID);
    expect(ok.body.data.accessToken).toBeTruthy();
  });

  it('PATCH /profile validates: short new password, unpaired fields, empty body', async () => {
    const send = (b: object) => request(app).patch('/api/auth/profile').set(auth('employee')).send(b);
    expect((await send({ currentPassword: 'x', newPassword: 'short' })).status).toBe(400);
    expect((await send({ newPassword: 'AnotherLongPass1' })).status).toBe(400);
    expect((await send({})).status).toBe(400);
  });
});

describe('authorization matrix', () => {
  const routes: Array<[string, string, string[]]> = [
    ['get', '/api/users', ['admin']],
    ['post', '/api/users', ['admin']],
    ['patch', `/api/users/${OTHER}`, ['admin']],
    ['get', `/api/users/${OTHER}`, ['admin']],
    ['post', '/api/teams', ['admin']],
    ['patch', `/api/teams/${TEAM}`, ['admin']],
    ['post', `/api/teams/${TEAM}/members`, ['admin']],
    ['delete', `/api/teams/${TEAM}/members/${OTHER}`, ['admin']],
  ];

  it.each(routes)('%s %s is limited to %j', async (method, path, allowed) => {
    const send = (headers?: Record<string, string>) => {
      const r = (request(app) as never as Record<string, (p: string) => request.Test>)[method]!(path);
      return headers ? r.set(headers) : r;
    };
    expect((await send()).status).toBe(401);
    for (const role of ['employee', 'manager', 'admin']) {
      m.findUserById.mockResolvedValue(user({ id: OTHER }));
      const status = (await send(auth(role))).status;
      if (allowed.includes(role)) expect(status, role).not.toBe(403);
      else expect(status, role).toBe(403);
    }
  });
});

describe('admin: users', () => {
  it('lists with pagination and never exposes password hashes', async () => {
    m.listUsers.mockResolvedValue({ rows: [user()], total: 1 });
    const res = await request(app).get('/api/users?page=1&pageSize=10&role=employee&q=ann').set(auth('admin'));
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ page: 1, pageSize: 10, total: 1 });
    expect(JSON.stringify(res.body)).not.toMatch(/password/i);
    expect(m.listUsers).toHaveBeenCalledWith({ role: 'employee', search: 'ann', limit: 10, offset: 0 });
  });

  it('rejects an oversize page size and a bad role filter', async () => {
    expect((await request(app).get('/api/users?pageSize=1000').set(auth('admin'))).status).toBe(400);
    expect((await request(app).get('/api/users?role=root').set(auth('admin'))).status).toBe(400);
  });

  it('creates a user with a hashed password and adds team memberships', async () => {
    m.createUser.mockResolvedValue(user({ id: OTHER, email: 'new@b.co' }));
    m.findTeam.mockResolvedValue({ id: TEAM, name: 'T', manager_id: null, member_count: 0, created_at: new Date() });
    const res = await request(app)
      .post('/api/users')
      .set(auth('admin'))
      .send({ email: 'New@B.co', fullName: 'New', role: 'employee', password: 'AVeryLongPassword1', teamIds: [TEAM] });
    expect(res.status).toBe(201);
    const arg = m.createUser.mock.calls[0]![0];
    expect(arg.email).toBe('new@b.co');
    expect(arg.passwordHash).not.toBe('AVeryLongPassword1');
    expect(await bcrypt.compare('AVeryLongPassword1', arg.passwordHash)).toBe(true);
    expect(m.addMember).toHaveBeenCalledWith(TEAM, OTHER);
  });

  it('returns 409 for a duplicate email', async () => {
    m.createUser.mockRejectedValue({ code: '23505' });
    const res = await request(app)
      .post('/api/users')
      .set(auth('admin'))
      .send({ email: 'dup@b.co', fullName: 'D', role: 'employee', password: 'AVeryLongPassword1' });
    expect(res.status).toBe(409);
  });

  it('validates create input (weak password, invalid role)', async () => {
    const send = (b: object) => request(app).post('/api/users').set(auth('admin')).send(b);
    expect((await send({ email: 'a@b.co', fullName: 'A', role: 'employee', password: 'short' })).status).toBe(400);
    expect((await send({ email: 'a@b.co', fullName: 'A', role: 'owner', password: 'AVeryLongPassword1' })).status).toBe(400);
  });

  it('deactivating a user revokes their sessions', async () => {
    m.updateUser.mockResolvedValue(user({ id: OTHER, is_active: false }));
    const res = await request(app).patch(`/api/users/${OTHER}`).set(auth('admin')).send({ isActive: false });
    expect(res.status).toBe(200);
    expect(m.revokeAllRefreshTokens).toHaveBeenCalledWith(OTHER);
  });

  it('prevents an admin from demoting or deactivating themselves', async () => {
    const self = (b: object) => request(app).patch(`/api/users/${ID}`).set(auth('admin', ID)).send(b);
    expect((await self({ isActive: false })).status).toBe(400);
    expect((await self({ role: 'employee' })).status).toBe(400);
    expect(m.updateUser).not.toHaveBeenCalled();
  });

  it('404 for an unknown user, 400 for a malformed id', async () => {
    m.updateUser.mockResolvedValue(undefined);
    expect((await request(app).patch(`/api/users/${OTHER}`).set(auth('admin')).send({ fullName: 'x' })).status).toBe(404);
    expect((await request(app).patch('/api/users/not-a-uuid').set(auth('admin')).send({ fullName: 'x' })).status).toBe(400);
  });
});

describe('teams', () => {
  const team = (over: Partial<db.TeamRow> = {}): db.TeamRow => ({
    id: TEAM,
    name: 'Alpha',
    manager_id: null,
    member_count: 6,
    created_at: new Date(),
    ...over,
  });

  it('admin lists every team; others only their own or managed teams', async () => {
    m.listTeams.mockResolvedValue([team()]);
    await request(app).get('/api/teams').set(auth('admin'));
    expect(m.listTeams).toHaveBeenLastCalledWith();
    await request(app).get('/api/teams').set(auth('employee', ID, { teamIds: [TEAM] }));
    expect(m.listTeams).toHaveBeenLastCalledWith([TEAM]);
    await request(app).get('/api/teams').set(auth('manager', ID, { managedTeamIds: [OTHER] }));
    expect(m.listTeams).toHaveBeenLastCalledWith([OTHER]);
  });

  it('member lists are limited to members, the manager, and admins', async () => {
    m.findTeam.mockResolvedValue(team());
    m.listMembers.mockResolvedValue([{ id: ID, full_name: 'Ann', email: 'a@b.co', role: 'employee' }]);
    expect((await request(app).get(`/api/teams/${TEAM}/members`).set(auth('employee'))).status).toBe(403);
    expect((await request(app).get(`/api/teams/${TEAM}/members`).set(auth('employee', ID, { teamIds: [TEAM] }))).status).toBe(200);
    expect((await request(app).get(`/api/teams/${TEAM}/members`).set(auth('manager', ID, { managedTeamIds: [TEAM] }))).status).toBe(200);
    expect((await request(app).get(`/api/teams/${TEAM}/members`).set(auth('admin'))).status).toBe(200);
  });

  it('create requires an active manager/admin as managerId', async () => {
    m.findUserById.mockResolvedValue(user({ role: 'employee' }));
    const bad = await request(app).post('/api/teams').set(auth('admin')).send({ name: 'X', managerId: OTHER });
    expect(bad.status).toBe(400);
    m.findUserById.mockResolvedValue(user({ role: 'manager' }));
    m.createTeam.mockResolvedValue(team({ manager_id: OTHER }));
    const ok = await request(app).post('/api/teams').set(auth('admin')).send({ name: 'X', managerId: OTHER });
    expect(ok.status).toBe(201);
  });

  it('duplicate team name returns 409', async () => {
    m.createTeam.mockRejectedValue({ code: '23505' });
    expect((await request(app).post('/api/teams').set(auth('admin')).send({ name: 'Dup' })).status).toBe(409);
  });

  it('managers can manage members of their own team only', async () => {
    m.findTeam.mockResolvedValue(team());
    m.findUserById.mockResolvedValue(user({ id: OTHER }));
    m.removeMember.mockResolvedValue(true);
    m.listCandidates.mockResolvedValue([{ id: OTHER, full_name: 'Bo', email: 'bo@b.co', role: 'employee' }]);
    const own = auth('manager', ID, { managedTeamIds: [TEAM] });
    const other = auth('manager', ID, { managedTeamIds: ['99999999-9999-4999-8999-999999999999'] });
    expect((await request(app).get(`/api/teams/${TEAM}/candidates`).set(own)).body.data).toHaveLength(1);
    expect((await request(app).post(`/api/teams/${TEAM}/members`).set(own).send({ userId: OTHER })).status).toBe(201);
    expect((await request(app).delete(`/api/teams/${TEAM}/members/${OTHER}`).set(own)).status).toBe(200);
    expect((await request(app).get(`/api/teams/${TEAM}/candidates`).set(other)).status).toBe(403);
    expect((await request(app).post(`/api/teams/${TEAM}/members`).set(other).send({ userId: OTHER })).status).toBe(403);
    expect((await request(app).delete(`/api/teams/${TEAM}/members/${OTHER}`).set(other)).status).toBe(403);
    expect((await request(app).get(`/api/teams/${TEAM}/candidates`).set(auth('employee'))).status).toBe(403);
  });

  it('admins cannot be added to a team', async () => {
    m.findTeam.mockResolvedValue(team());
    m.findUserById.mockResolvedValue(user({ id: OTHER, role: 'admin' }));
    const res = await request(app).post(`/api/teams/${TEAM}/members`).set(auth('admin')).send({ userId: OTHER });
    expect(res.status).toBe(400);
    expect(m.addMember).not.toHaveBeenCalled();
  });

  it('adds and removes members', async () => {
    m.findTeam.mockResolvedValue(team());
    m.findUserById.mockResolvedValue(user({ id: OTHER }));
    expect((await request(app).post(`/api/teams/${TEAM}/members`).set(auth('admin')).send({ userId: OTHER })).status).toBe(201);
    m.removeMember.mockResolvedValue(true);
    expect((await request(app).delete(`/api/teams/${TEAM}/members/${OTHER}`).set(auth('admin'))).status).toBe(200);
    m.removeMember.mockResolvedValue(false);
    expect((await request(app).delete(`/api/teams/${TEAM}/members/${OTHER}`).set(auth('admin'))).status).toBe(404);
  });
});
