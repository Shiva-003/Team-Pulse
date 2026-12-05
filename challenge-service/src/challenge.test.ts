import jwt from 'jsonwebtoken';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from './app';
import * as db from './db/queries';
import { deps } from './deps';
import { InMemoryPublisher } from './events/publisher';
import type { ActivityCompleted } from './events/types';
import { handleActivityCompleted } from './services/progress.service';

vi.mock('./db/queries');
const m = vi.mocked(db);
const app = createApp();
const secret = process.env.JWT_ACCESS_SECRET as string;
const INTERNAL = process.env.INTERNAL_API_KEY ?? 'dev-internal-key-change-me-0000';

const ME = '11111111-1111-4111-8111-111111111111';
const BOSS = '22222222-2222-4222-8222-222222222222';
const TEAM = '33333333-3333-4333-8333-333333333333';
const TEAM2 = '44444444-4444-4444-8444-444444444444';
const CID = '55555555-5555-4555-8555-555555555555';
const NOW = new Date('2026-05-10T12:00:00Z');

const auth = (role: string, extra: object = {}, sub = ME) => ({
  Authorization: `Bearer ${jwt.sign({ sub, role, name: 'Ann', teamIds: [TEAM], managedTeamIds: [], teamNames: { [TEAM]: 'Alpha' }, ...extra }, secret, { algorithm: 'HS256', expiresIn: '5m' })}`,
});

const challenge = (over: Partial<db.ChallengeRow> = {}): db.ChallengeRow => ({
  id: CID,
  title: 'May Steps',
  description: '',
  activity_type: 'steps',
  start_date: '2026-05-01',
  end_date: '2026-05-31',
  team_id: null,
  created_by: BOSS,
  created_at: new Date(),
  participant_count: 0,
  joined: false,
  ...over,
});
const part = (user_id: string, name: string, score: number, team_id: string | null = TEAM): db.ParticipantRow => ({
  user_id,
  user_name: name,
  team_id,
  team_name: team_id ? 'Alpha' : null,
  score,
  last_scored_at: null,
});

let publisher: InMemoryPublisher;
beforeEach(() => {
  vi.resetAllMocks();
  publisher = new InMemoryPublisher();
  deps.publisher = publisher;
  deps.now = () => NOW;
  m.isUniqueViolation.mockImplementation((e) => (e as { code?: string })?.code === '23505');
  m.listBadgeRules.mockResolvedValue([]);
  m.listParticipants.mockResolvedValue([]);
});

describe('visibility', () => {
  it('requires authentication', async () => {
    expect((await request(app).get('/api/challenges')).status).toBe(401);
  });

  it('lists only org-wide and own/managed team challenges (admin sees all)', async () => {
    m.listChallenges.mockResolvedValue({ rows: [challenge()], total: 1 });
    await request(app).get('/api/challenges?status=active').set(auth('employee'));
    expect(m.listChallenges.mock.calls[0]![0]).toMatchObject({ viewerId: ME, teamIds: [TEAM], all: false, status: 'active', today: '2026-05-10' });
    await request(app).get('/api/challenges').set(auth('admin'));
    expect(m.listChallenges.mock.calls[1]![0].all).toBe(true);
  });

  it('returns 404 for another team\'s challenge', async () => {
    m.findChallenge.mockResolvedValue(challenge({ team_id: TEAM2 }));
    expect((await request(app).get(`/api/challenges/${CID}`).set(auth('employee'))).status).toBe(404);
    expect((await request(app).get(`/api/challenges/${CID}/leaderboard`).set(auth('employee'))).status).toBe(404);
    expect((await request(app).post(`/api/challenges/${CID}/join`).set(auth('employee'))).status).toBe(404);
  });

  it('detail includes derived status, badge rules and my score/badges when joined', async () => {
    m.findChallenge.mockResolvedValue(challenge({ joined: true, participant_count: 2 }));
    m.listBadgeRules.mockResolvedValue([{ id: 'r1', challenge_id: CID, name: 'Starter', metric: 'completions', threshold: 5 }]);
    m.listParticipants.mockResolvedValue([part(ME, 'Ann', 6), part('u2', 'Bob', 3)]);
    m.listBadgesForUser.mockResolvedValue(['Starter']);
    const res = await request(app).get(`/api/challenges/${CID}`).set(auth('employee'));
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ status: 'active', me: { score: 6, badges: ['Starter'] }, winners: [] });
    expect(res.body.data.badgeRules).toHaveLength(1);
  });

  it('tells the frontend whether the caller may edit or delete (creator or admin only)', async () => {
    m.findChallenge.mockResolvedValue(challenge({ created_by: BOSS }));
    const as = async (role: string, sub: string) =>
      (await request(app).get(`/api/challenges/${CID}`).set(auth(role, {}, sub))).body.data.canManage;
    expect(await as('manager', BOSS)).toBe(true);
    expect(await as('admin', ME)).toBe(true);
    expect(await as('manager', ME)).toBe(false);
    expect(await as('employee', ME)).toBe(false);
  });

  it('a non-participant never sees individual scores in the detail view', async () => {
    deps.now = () => new Date('2026-06-05T00:00:00Z'); // challenge ended
    m.findChallenge.mockResolvedValue(challenge());
    m.listParticipants.mockResolvedValue([part('u1', 'Secret Sam', 9), part('u2', 'Bob', 3, TEAM2)]);
    const res = await request(app).get(`/api/challenges/${CID}`).set(auth('manager', { managedTeamIds: [TEAM] }, BOSS));
    expect(res.body.data.winners).toEqual([{ name: 'Alpha', score: 9 }]);
    expect(JSON.stringify(res.body)).not.toContain('Secret Sam');
    expect(res.body.data.me).toBeNull();
  });
});

describe('creating challenges', () => {
  const body = { title: 'May Steps', activityType: 'steps', startDate: '2026-05-11', endDate: '2026-05-31', badgeRules: [{ name: 'Starter', metric: 'completions', threshold: 5 }] };

  it('employees cannot create (403)', async () => {
    expect((await request(app).post('/api/challenges').set(auth('employee')).send(body)).status).toBe(403);
  });

  it('managers can only create for teams they manage', async () => {
    m.createChallenge.mockResolvedValue(CID);
    m.findChallenge.mockResolvedValue(challenge({ team_id: TEAM }));
    const mgr = (extra: object) => auth('manager', { managedTeamIds: [TEAM], ...extra }, BOSS);
    expect((await request(app).post('/api/challenges').set(mgr({})).send({ ...body, teamId: TEAM })).status).toBe(201);
    expect((await request(app).post('/api/challenges').set(mgr({})).send({ ...body, teamId: TEAM2 })).status).toBe(403);
    expect((await request(app).post('/api/challenges').set(mgr({})).send(body)).status).toBe(403); // org-wide is admin-only
  });

  it('admins can create org-wide challenges and a ChallengeCreated event is published', async () => {
    m.createChallenge.mockResolvedValue(CID);
    m.findChallenge.mockResolvedValue(challenge());
    const res = await request(app).post('/api/challenges').set(auth('admin', {}, BOSS)).send(body);
    expect(res.status).toBe(201);
    expect(m.createChallenge.mock.calls[0]![0]).toMatchObject({ createdBy: BOSS, teamId: null, badgeRules: body.badgeRules });
    expect(publisher.events.map((e) => e.type)).toEqual(['ChallengeCreated']);
  });

  it('validates dates, duration, badge rules and past end dates', async () => {
    const send = (b: object) => request(app).post('/api/challenges').set(auth('admin')).send({ ...body, ...b });
    expect((await send({ endDate: '2026-05-01' })).status).toBe(400); // before start
    expect((await send({ startDate: '2026-05-11', endDate: '2028-01-01' })).status).toBe(400); // too long
    expect((await send({ startDate: '2026-04-01', endDate: '2026-05-01' })).status).toBe(400); // already ended
    expect((await send({ badgeRules: [{ name: 'A', metric: 'completions', threshold: 0 }] })).status).toBe(400);
    expect((await send({ badgeRules: [{ name: 'A', metric: 'completions', threshold: 1 }, { name: 'a', metric: 'streak', threshold: 2 }] })).status).toBe(400);
    expect((await send({ badgeRules: [{ name: 'A', metric: 'nope', threshold: 1 }] })).status).toBe(400);
    expect(m.createChallenge).not.toHaveBeenCalled();
  });

  it('only the creator or an admin can edit or delete', async () => {
    m.findChallenge.mockResolvedValue(challenge({ created_by: BOSS }));
    const other = auth('manager', { managedTeamIds: [TEAM2] }, 'someone-else');
    expect((await request(app).patch(`/api/challenges/${CID}`).set(other).send({ title: 'x' })).status).toBe(403);
    expect((await request(app).delete(`/api/challenges/${CID}`).set(other)).status).toBe(403);
    m.updateChallenge.mockResolvedValue(true);
    expect((await request(app).patch(`/api/challenges/${CID}`).set(auth('admin')).send({ title: 'x' })).status).toBe(200);
    m.deleteChallenge.mockResolvedValue(true);
    expect((await request(app).delete(`/api/challenges/${CID}`).set(auth('admin'))).status).toBe(200);
  });

  it('start date and activity type cannot be edited; completed challenges are frozen', async () => {
    m.findChallenge.mockResolvedValue(challenge());
    const adm = auth('admin');
    expect((await request(app).patch(`/api/challenges/${CID}`).set(adm).send({ startDate: '2026-05-02' })).status).toBe(400);
    expect((await request(app).patch(`/api/challenges/${CID}`).set(adm).send({ activityType: 'sleep' })).status).toBe(400);
    expect((await request(app).patch(`/api/challenges/${CID}`).set(adm).send({ endDate: '2026-05-05' })).status).toBe(400); // in the past
    deps.now = () => new Date('2026-07-01T00:00:00Z');
    expect((await request(app).patch(`/api/challenges/${CID}`).set(adm).send({ title: 'x' })).status).toBe(400);
  });
});

describe('joining', () => {
  beforeEach(() => m.addParticipant.mockResolvedValue(true));

  it('admins cannot join (they observe)', async () => {
    m.findChallenge.mockResolvedValue(challenge());
    expect((await request(app).post(`/api/challenges/${CID}/join`).set(auth('admin'))).status).toBe(403);
  });

  it('managers can join challenges of a team they manage, but not of another team', async () => {
    m.findChallenge.mockResolvedValue(challenge({ team_id: TEAM2 }));
    expect((await request(app).post(`/api/challenges/${CID}/join`).set(auth('manager', { teamIds: [], managedTeamIds: [TEAM2] }, BOSS))).status).toBe(200);
    expect(m.addParticipant).toHaveBeenCalledWith(expect.objectContaining({ userId: BOSS, teamId: TEAM2 }));
    expect((await request(app).post(`/api/challenges/${CID}/join`).set(auth('manager', { teamIds: [], managedTeamIds: [TEAM] }, BOSS))).status).toBe(404); // other teams' challenges are hidden
  });

  it('org-wide: joins with one of the caller\'s own teams, name and team name come from the token', async () => {
    m.findChallenge.mockResolvedValue(challenge());
    const res = await request(app).post(`/api/challenges/${CID}/join`).set(auth('employee')).send({});
    expect(res.status).toBe(200);
    expect(m.addParticipant).toHaveBeenCalledWith({ challengeId: CID, userId: ME, userName: 'Ann', teamId: TEAM, teamName: 'Alpha' });
    expect((await request(app).post(`/api/challenges/${CID}/join`).set(auth('employee')).send({ teamId: TEAM2 })).status).toBe(403);
  });

  it('team challenge: only that team\'s members, and the challenge team is used', async () => {
    m.findChallenge.mockResolvedValue(challenge({ team_id: TEAM }));
    expect((await request(app).post(`/api/challenges/${CID}/join`).set(auth('employee'))).status).toBe(200);
    expect(m.addParticipant.mock.calls[0]![0].teamId).toBe(TEAM);
  });

  it('is idempotent and refuses ended challenges', async () => {
    m.findChallenge.mockResolvedValue(challenge());
    m.addParticipant.mockResolvedValue(false);
    const res = await request(app).post(`/api/challenges/${CID}/join`).set(auth('employee'));
    expect(res.body.data).toMatchObject({ joined: true, alreadyJoined: true });
    deps.now = () => new Date('2026-07-01T00:00:00Z');
    expect((await request(app).post(`/api/challenges/${CID}/join`).set(auth('employee'))).status).toBe(400);
  });

  it('leave removes the participant, 404 if not joined', async () => {
    m.findChallenge.mockResolvedValue(challenge());
    m.removeParticipant.mockResolvedValue(true);
    expect((await request(app).delete(`/api/challenges/${CID}/join`).set(auth('employee'))).status).toBe(200);
    m.removeParticipant.mockResolvedValue(false);
    expect((await request(app).delete(`/api/challenges/${CID}/join`).set(auth('employee'))).status).toBe(404);
  });
});

describe('checking in for today', () => {
  const url = `/api/challenges/${CID}/check-in`;
  const fakeTx = () => m.withTransaction.mockImplementation(async (fn) => fn({} as never));

  beforeEach(() => {
    fakeTx();
    m.findChallenge.mockResolvedValue(challenge());
    m.listParticipants.mockResolvedValue([part(ME, 'Ann', 4)]);
    m.recordCheckIn.mockResolvedValue(true);
    m.addPoint.mockResolvedValue(5);
    m.listCheckInDays.mockResolvedValue(['2026-05-10', '2026-05-09', '2026-05-08']);
    m.listBadgeRulesFor.mockResolvedValue([]);
  });

  it('joining alone scores nothing and does not count as a check-in', async () => {
    m.addParticipant.mockResolvedValue(true);
    expect((await request(app).post(`/api/challenges/${CID}/join`).set(auth('employee'))).status).toBe(200);
    expect(m.addPoint).not.toHaveBeenCalled();
    expect(m.recordCheckIn).not.toHaveBeenCalled();
  });

  it('adds one point for today and reports the streak', async () => {
    const res = await request(app).post(url).set(auth('employee'));
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ challengeId: CID, checkedInToday: true, alreadyCheckedIn: false, score: 5, streak: 3, newBadges: [] });
    expect(m.recordCheckIn.mock.calls[0]!.slice(1)).toEqual([CID, ME, '2026-05-10']);
    expect(m.addPoint).toHaveBeenCalledTimes(1);
  });

  it('is safe to repeat: a second check-in on the same day adds nothing', async () => {
    m.recordCheckIn.mockResolvedValue(false);
    const res = await request(app).post(url).set(auth('employee'));
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ checkedInToday: true, alreadyCheckedIn: true, score: 4 });
    expect(m.addPoint).not.toHaveBeenCalled();
    expect(publisher.events).toHaveLength(0);
  });

  it('awards a badge the check-in earns and publishes BadgeAwarded', async () => {
    m.listBadgeRulesFor.mockResolvedValue([
      { id: 'r1', challenge_id: CID, name: 'Five points', metric: 'completions', threshold: 5 },
      { id: 'r2', challenge_id: CID, name: 'Week streak', metric: 'streak', threshold: 7 },
    ]);
    m.awardBadge.mockResolvedValue(true);
    const res = await request(app).post(url).set(auth('employee'));
    expect(res.body.data.newBadges).toEqual(['Five points']);
    expect(publisher.events[0]).toMatchObject({ type: 'BadgeAwarded', data: { userId: ME, badgeName: 'Five points' } });
  });

  it('a broken streak starts again at 1', async () => {
    m.listCheckInDays.mockResolvedValue(['2026-05-10', '2026-05-08']);
    expect((await request(app).post(url).set(auth('employee'))).body.data.streak).toBe(1);
  });

  it('you must have joined first', async () => {
    m.listParticipants.mockResolvedValue([part('someone-else', 'Bob', 2)]);
    expect((await request(app).post(url).set(auth('employee'))).status).toBe(409);
    expect(m.recordCheckIn).not.toHaveBeenCalled();
  });

  it('admins cannot check in', async () => {
    expect((await request(app).post(url).set(auth('admin'))).status).toBe(403);
  });

  it('refuses challenges that have not started or have ended', async () => {
    deps.now = () => new Date('2026-04-20T10:00:00Z');
    expect((await request(app).post(url).set(auth('employee'))).status).toBe(400);
    deps.now = () => new Date('2026-07-01T00:00:00Z');
    expect((await request(app).post(url).set(auth('employee'))).status).toBe(400);
    expect(m.recordCheckIn).not.toHaveBeenCalled();
  });

  it('hides challenges of other teams and needs a login', async () => {
    m.findChallenge.mockResolvedValue(challenge({ team_id: TEAM2 }));
    expect((await request(app).post(url).set(auth('employee'))).status).toBe(404);
    expect((await request(app).post(url)).status).toBe(401);
  });

  it('the challenge detail tells a participant whether they already checked in today', async () => {
    m.listBadgesForUser.mockResolvedValue([]);
    m.hasCheckedIn.mockResolvedValue(true);
    const res = await request(app).get(`/api/challenges/${CID}`).set(auth('employee'));
    expect(res.body.data.me).toMatchObject({ score: 4, checkedInToday: true });
    m.listParticipants.mockResolvedValue([part('someone-else', 'Bob', 2)]);
    expect((await request(app).get(`/api/challenges/${CID}`).set(auth('employee'))).body.data.me).toBeNull();
  });
});

describe('leaderboard privacy', () => {
  beforeEach(() => {
    m.findChallenge.mockResolvedValue(challenge());
    m.listParticipants.mockResolvedValue([part(ME, 'Ann', 6), part('u2', 'Bob', 3, TEAM2)]);
  });

  it('participants default to the individual board', async () => {
    const res = await request(app).get(`/api/challenges/${CID}/leaderboard`).set(auth('employee'));
    expect(res.body.data.view).toBe('individual');
    expect(res.body.data.entries.map((e: { name: string }) => e.name)).toEqual(['Ann', 'Bob']);
  });

  it('participants can switch to the team board', async () => {
    const res = await request(app).get(`/api/challenges/${CID}/leaderboard?view=team`).set(auth('employee'));
    expect(res.body.data.view).toBe('team');
    expect(res.body.data.entries[0]).toMatchObject({ teamName: 'Alpha', score: 6, rank: 1 });
  });

  it('non-participants (employees, managers, admins) get the team board and are refused the individual one', async () => {
    for (const role of ['employee', 'manager', 'admin']) {
      const headers = auth(role, {}, 'not-a-participant');
      const dflt = await request(app).get(`/api/challenges/${CID}/leaderboard`).set(headers);
      expect(dflt.body.data.view, role).toBe('team');
      expect(JSON.stringify(dflt.body), role).not.toMatch(/Ann|Bob/);
      expect((await request(app).get(`/api/challenges/${CID}/leaderboard?view=individual`).set(headers)).status, role).toBe(403);
    }
  });

  it('rejects an unknown view', async () => {
    expect((await request(app).get(`/api/challenges/${CID}/leaderboard?view=all`).set(auth('employee'))).status).toBe(400);
  });
});

describe('event intake (/internal/events)', () => {
  const event = (over: Partial<ActivityCompleted['data']> = {}): ActivityCompleted => ({
    id: 'evt-1',
    type: 'ActivityCompleted',
    occurredAt: NOW.toISOString(),
    data: { userId: ME, userName: 'Ann', teamIds: [TEAM], habitId: CID, activityType: 'steps', completedOn: '2026-05-10', currentStreak: 3, ...over },
  });
  const fakeTx = () => {
    m.withTransaction.mockImplementation(async (fn) => fn({} as never));
  };

  it('rejects calls without the internal key (also bearer tokens are not enough)', async () => {
    expect((await request(app).post('/internal/events').send(event())).status).toBe(401);
    expect((await request(app).post('/internal/events').set(auth('admin')).send(event())).status).toBe(401);
    expect((await request(app).post('/internal/events').set('x-internal-key', 'wrong-key-wrong-key-1').send(event())).status).toBe(401);
  });

  it('ignores event types it does not consume', async () => {
    const res = await request(app).post('/internal/events').set('x-internal-key', INTERNAL).send({ id: 'x', type: 'BadgeAwarded', occurredAt: 'now', data: {} });
    expect(res.status).toBe(202);
  });

  it('validates the payload', async () => {
    const bad = { ...event(), data: { ...event().data, userId: 'nope' } };
    expect((await request(app).post('/internal/events').set('x-internal-key', INTERNAL).send(bad)).status).toBe(400);
  });

  it('scores matching challenges and awards each newly earned badge once, publishing BadgeAwarded', async () => {
    fakeTx();
    m.markEventProcessed.mockResolvedValue(true);
    m.applyActivity.mockResolvedValue([{ challengeId: CID, title: 'May Steps', score: 5 }]);
    m.listBadgeRulesFor.mockResolvedValue([
      { id: 'r1', challenge_id: CID, name: 'Starter', metric: 'completions', threshold: 5 },
      { id: 'r2', challenge_id: CID, name: 'Streaker', metric: 'streak', threshold: 7 },
      { id: 'r3', challenge_id: 'other', name: 'Not mine', metric: 'completions', threshold: 1 },
    ]);
    m.awardBadge.mockResolvedValue(true);
    const res = await request(app).post('/internal/events').set('x-internal-key', INTERNAL).send(event());
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ duplicate: false, scored: 1, badges: 1 });
    expect(m.awardBadge).toHaveBeenCalledTimes(1);
    expect(m.awardBadge.mock.calls[0]!.slice(1)).toEqual([CID, ME, 'r1']);
    expect(publisher.events).toHaveLength(1);
    expect(publisher.events[0]).toMatchObject({ type: 'BadgeAwarded', data: { userId: ME, badgeName: 'Starter', challengeTitle: 'May Steps' } });
  });

  it('does not re-announce a badge the user already has', async () => {
    fakeTx();
    m.markEventProcessed.mockResolvedValue(true);
    m.applyActivity.mockResolvedValue([{ challengeId: CID, title: 'T', score: 9 }]);
    m.listBadgeRulesFor.mockResolvedValue([{ id: 'r1', challenge_id: CID, name: 'Starter', metric: 'completions', threshold: 5 }]);
    m.awardBadge.mockResolvedValue(false);
    const out = await handleActivityCompleted(event());
    expect(out.badges).toBe(0);
    expect(publisher.events).toHaveLength(0);
  });

  it('is idempotent: a redelivered event id changes nothing', async () => {
    fakeTx();
    m.markEventProcessed.mockResolvedValue(false);
    const out = await handleActivityCompleted(event());
    expect(out).toEqual({ duplicate: true, scored: 0, badges: 0 });
    expect(m.applyActivity).not.toHaveBeenCalled();
    expect(publisher.events).toHaveLength(0);
  });

  it('a publish failure does not undo scoring or fail the request', async () => {
    fakeTx();
    m.markEventProcessed.mockResolvedValue(true);
    m.applyActivity.mockResolvedValue([{ challengeId: CID, title: 'T', score: 5 }]);
    m.listBadgeRulesFor.mockResolvedValue([{ id: 'r1', challenge_id: CID, name: 'Starter', metric: 'completions', threshold: 5 }]);
    m.awardBadge.mockResolvedValue(true);
    deps.publisher = { publish: vi.fn().mockRejectedValue(new Error('bus down')) };
    await expect(handleActivityCompleted(event())).resolves.toMatchObject({ duplicate: false, badges: 1 });
  });
});

describe('reminder run (/internal/reminders/run)', () => {
  it('requires the internal key', async () => {
    expect((await request(app).post('/internal/reminders/run')).status).toBe(401);
    expect((await request(app).post('/internal/reminders/run').set(auth('admin'))).status).toBe(401);
  });

  it('publishes one ChallengeEndingSoon event per participant, with a stable id so reruns never duplicate', async () => {
    deps.now = () => new Date('2026-05-10T08:00:00Z');
    m.listEndingSoon.mockResolvedValue([
      { challenge_id: CID, title: 'May Steps', end_date: '2026-05-11', user_id: ME },
      { challenge_id: CID, title: 'May Steps', end_date: '2026-05-11', user_id: BOSS },
    ]);
    const res = await request(app).post('/internal/reminders/run').set('x-internal-key', INTERNAL);
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ reminders: 2 });
    expect(m.listEndingSoon).toHaveBeenCalledWith('2026-05-10', '2026-05-12');
    expect(publisher.events.map((e) => e.type)).toEqual(['ChallengeEndingSoon', 'ChallengeEndingSoon']);
    expect(publisher.events[0]).toMatchObject({
      id: `ending:${CID}:${ME}`,
      data: { userId: ME, challengeTitle: 'May Steps', endDate: '2026-05-11', daysLeft: 1 },
    });
  });
});
