// End-to-end smoke test against the RUNNING stack (docker compose up + npm run seed).
//   node scripts/smoke.mjs
// Exercises real Postgres/DynamoDB, the event flow between services, and the privacy rules.
// Not part of `npm test` (which needs no infrastructure).

const BASE = {
  identity: process.env.IDENTITY_URL ?? 'http://localhost:4001',
  habit: process.env.HABIT_URL ?? 'http://localhost:4002',
  challenge: process.env.CHALLENGE_URL ?? 'http://localhost:4003',
  tracking: process.env.TRACKING_URL ?? 'http://localhost:4004',
  insight: process.env.INSIGHT_URL ?? 'http://localhost:4005',
  notification: process.env.NOTIFICATION_URL ?? 'http://localhost:4006',
  recommendation: process.env.RECOMMENDATION_URL ?? 'http://localhost:4007',
};
try {
  process.loadEnvFile(new URL('../.env', import.meta.url)); // for INTERNAL_API_KEY
} catch {}
const INTERNAL_KEY = process.env.INTERNAL_API_KEY ?? 'dev-internal-key-change-me-0000';
const PASSWORD = process.env.SEED_DEFAULT_PASSWORD ?? 'ChangeMe123!';

let passed = 0;
let failed = 0;
const check = (name, ok, detail = '') => {
  ok ? passed++ : failed++;
  console.log(`${ok ? '  PASS' : '  FAIL'}  ${name}${ok ? '' : `  ${detail}`}`);
};

async function call(service, method, path, { token, body, headers } = {}) {
  const res = await fetch(`${BASE[service]}${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers },
    body: body ? JSON.stringify(body) : undefined,
  });
  let json = null;
  try {
    json = await res.json();
  } catch {}
  return { status: res.status, body: json, data: json?.data, headers: res.headers };
}

const login = async (email) => {
  const r = await call('identity', 'POST', '/api/auth/login', { body: { email, password: PASSWORD } });
  if (r.status !== 200) throw new Error(`login failed for ${email}: ${r.status} ${JSON.stringify(r.body)}`);
  return r;
};
const today = () => new Date().toISOString().slice(0, 10);
const addDays = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function eventually(fn, tries = 20, ms = 250) {
  for (let i = 0; i < tries; i++) {
    const v = await fn();
    if (v) return v;
    await sleep(ms);
  }
  return null;
}

const run = Date.now().toString(36);

console.log('Health');
for (const [name, url] of Object.entries(BASE)) {
  const r = await fetch(`${url}/health/ready`).catch(() => null);
  check(`${name} ready`, r?.status === 200, r ? `status ${r.status}` : 'unreachable');
}

console.log('Identity');
const admin = await login('admin@teampulse.local');
const mgr = await login('manager.alpha@teampulse.local');
const emp = await login('alpha1@teampulse.local');
const emp2 = await login('alpha2@teampulse.local');
check('manager token lists managed team', mgr.data.user.managedTeamIds.length === 1);
check('employee token lists member team + team name', emp.data.user.teamIds.length === 1 && Object.values(emp.data.user.teamNames).includes('Team Alpha'));
check('refresh cookie is httpOnly', /httponly/i.test(emp.headers.get('set-cookie') ?? ''));
const bad = await call('identity', 'POST', '/api/auth/login', { body: { email: 'alpha1@teampulse.local', password: 'wrong-password' } });
check('wrong password -> 401', bad.status === 401);
check('employee cannot list users', (await call('identity', 'GET', '/api/users', { token: emp.data.accessToken })).status === 403);
check('admin can list users', (await call('identity', 'GET', '/api/users', { token: admin.data.accessToken })).status === 200);
const cookie = emp.headers.get('set-cookie').split(';')[0];
const refreshed = await call('identity', 'POST', '/api/auth/refresh', { headers: { cookie } });
check('refresh rotates the token', refreshed.status === 200 && !!refreshed.data?.accessToken);
const reused = await call('identity', 'POST', '/api/auth/refresh', { headers: { cookie } });
check('reusing the old refresh token is rejected', reused.status === 401);
const teamId = emp.data.user.teamIds[0];

console.log('Habits');
const t1 = emp.data.accessToken;
const t2 = emp2.data.accessToken;
const priv = await call('habit', 'POST', '/api/habits', { token: t1, body: { title: `Private walk ${run}`, activityType: 'steps' } });
check('create private habit', priv.status === 201, JSON.stringify(priv.body));
const teamHabit = await call('habit', 'POST', '/api/habits', { token: t1, body: { title: `Team hydrate ${run}`, activityType: 'hydration', scope: 'team', teamId } });
check('create team habit', teamHabit.status === 201, JSON.stringify(teamHabit.body));
check('teammate cannot see a private habit (404)', (await call('habit', 'GET', `/api/habits/${priv.data.id}`, { token: t2 })).status === 404);
check('teammate CAN see the team habit', (await call('habit', 'GET', `/api/habits/${teamHabit.data.id}`, { token: t2 })).status === 200);
check('admin cannot see a private habit (404)', (await call('habit', 'GET', `/api/habits/${priv.data.id}`, { token: admin.data.accessToken })).status === 404);

console.log('Completions, streaks, events');
const d0 = today();
const done0 = await call('tracking', 'POST', '/api/events/activity', { token: t1, body: { habitId: priv.data.id, completedOn: addDays(d0, -2) } });
check('complete (2 days ago)', done0.status === 201, JSON.stringify(done0.body));
await call('tracking', 'POST', '/api/events/activity', { token: t1, body: { habitId: priv.data.id, completedOn: addDays(d0, -1) } });
const done2 = await call('tracking', 'POST', '/api/events/activity', { token: t1, body: { habitId: priv.data.id, completedOn: d0 } });
check('3 consecutive days -> streak 3', done2.data?.streak?.current === 3, JSON.stringify(done2.body));
const dup = await call('tracking', 'POST', '/api/events/activity', { token: t1, body: { habitId: priv.data.id, completedOn: d0 } });
check('duplicate completion is idempotent (200, duplicate)', dup.status === 200 && dup.data.duplicate === true);
check('cannot complete someone else\'s private habit (404)', (await call('tracking', 'POST', '/api/events/activity', { token: t2, body: { habitId: priv.data.id } })).status === 404);
const streaks = await call('tracking', 'GET', '/api/streaks', { token: t1 });
check('streak endpoint reports 3', streaks.data?.some((s) => s.habitId === priv.data.id && s.current === 3));

console.log('Notifications (event flow -> notification-service)');
const note = await eventually(async () => {
  const r = await call('notification', 'GET', '/api/notifications?unread=true', { token: t1 });
  return r.data?.items?.find((n) => n.type === 'streak_milestone');
});
check('3-day streak produced a milestone notification', !!note);
const unread = await call('notification', 'GET', '/api/notifications/unread-count', { token: t1 });
check('unread count > 0', unread.data?.unread > 0);
if (note) {
  check('mark read', (await call('notification', 'POST', `/api/notifications/${note.id}/read`, { token: t1 })).status === 200);
  check('another user cannot read it (404)', (await call('notification', 'POST', `/api/notifications/${note.id}/read`, { token: t2 })).status === 404);
}

console.log('Challenges, scoring, badges, leaderboard');
const ch = await call('challenge', 'POST', '/api/challenges', {
  token: mgr.data.accessToken,
  body: {
    title: `Smoke challenge ${run}`,
    activityType: 'steps',
    startDate: addDays(d0, -3),
    endDate: addDays(d0, 7),
    teamId,
    badgeRules: [{ name: 'First steps', metric: 'completions', threshold: 1 }],
  },
});
check('manager creates a team challenge', ch.status === 201, JSON.stringify(ch.body));
check('employee cannot create a challenge', (await call('challenge', 'POST', '/api/challenges', { token: t1, body: {} })).status === 403);
check('admin cannot join', (await call('challenge', 'POST', `/api/challenges/${ch.data.id}/join`, { token: admin.data.accessToken })).status === 403);
check('employee joins', (await call('challenge', 'POST', `/api/challenges/${ch.data.id}/join`, { token: t1 })).status === 200);
const scored = await call('tracking', 'POST', '/api/events/activity', { token: t1, body: { habitId: priv.data.id, completedOn: addDays(d0, 1) } });
check('another completion accepted (tomorrow slack)', scored.status === 201, JSON.stringify(scored.body));
const board = await eventually(async () => {
  const r = await call('challenge', 'GET', `/api/challenges/${ch.data.id}/leaderboard`, { token: t1 });
  return r.data?.entries?.[0]?.score >= 1 ? r : null;
});
check('event scored the participant on the leaderboard', !!board, 'no score after events');
const detail = await call('challenge', 'GET', `/api/challenges/${ch.data.id}`, { token: t1 });
check('badge awarded', detail.data?.me?.badges?.includes('First steps'), JSON.stringify(detail.body));
const mgrBoard = await call('challenge', 'GET', `/api/challenges/${ch.data.id}/leaderboard?view=individual`, { token: mgr.data.accessToken });
check('PRIVACY: manager is refused individual standings (403)', mgrBoard.status === 403);
const mgrTeamBoard = await call('challenge', 'GET', `/api/challenges/${ch.data.id}/leaderboard`, { token: mgr.data.accessToken });
check('manager gets the team board', mgrTeamBoard.data?.view === 'team' && !JSON.stringify(mgrTeamBoard.body).includes('Alpha Employee'));
check('badge notification delivered', !!(await eventually(async () => (await call('notification', 'GET', '/api/notifications', { token: t1 })).data?.items?.find((n) => n.type === 'badge_awarded'))));
check('challenge announcement reached the team', !!(await eventually(async () => (await call('notification', 'GET', '/api/notifications', { token: t2 })).data?.items?.find((n) => n.type === 'challenge_announced'))));

console.log('Insights and privacy');
const mine = await eventually(async () => {
  const r = await call('insight', 'GET', '/api/insights/me/summary', { token: t1 });
  return r.data?.totalCompletions >= 3 ? r : null;
});
check('employee sees own consistency data', !!mine);
// Make Team Alpha reach 5 contributors: alpha1..alpha6 each complete once.
for (let n = 1; n <= 6; n++) {
  const u = await login(`alpha${n}@teampulse.local`);
  const h = await call('habit', 'POST', '/api/habits', { token: u.data.accessToken, body: { title: `Smoke ${run} ${n}`, activityType: 'steps' } });
  await call('tracking', 'POST', '/api/events/activity', { token: u.data.accessToken, body: { habitId: h.data.id } });
}
const teamSummary = await eventually(async () => {
  const r = await call('insight', 'GET', `/api/insights/teams/${teamId}/summary`, { token: mgr.data.accessToken });
  return r.data?.suppressed === false ? r : null;
});
check('manager sees team aggregates (6 people contributed)', !!teamSummary);
if (teamSummary) {
  const text = JSON.stringify(teamSummary.body);
  check('PRIVACY: team summary contains no user ids or names', !/alpha\d|Alpha Employee|userId|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i.test(text.replace(teamId, '')), text.slice(0, 200));
}
const beta = await login('manager.beta@teampulse.local');
for (let n = 1; n <= 3; n++) {
  const u = await login(`beta${n}@teampulse.local`);
  const h = await call('habit', 'POST', '/api/habits', { token: u.data.accessToken, body: { title: `Beta ${run} ${n}`, activityType: 'steps' } });
  await call('tracking', 'POST', '/api/events/activity', { token: u.data.accessToken, body: { habitId: h.data.id } });
}
const betaTeam = beta.data.user.managedTeamIds[0];
// a small team is not hidden: results show as soon as one person has logged activity (counts only, no names)
const small = await eventually(async () => {
  const r = await call('insight', 'GET', `/api/insights/teams/${betaTeam}/summary`, { token: beta.data.accessToken });
  return r.data?.suppressed === false ? r : null;
});
check('a team of 3 sees its results (no minimum group size)', !!small && small.data.contributors >= 1 && small.data.totalCompletions >= 1, JSON.stringify(small?.body));
check('PRIVACY: the small team summary still has no user ids or names', !/beta\d|userId|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i.test(JSON.stringify(small?.body ?? {}).replace(betaTeam, '')));
check('manager cannot read another team (403)', (await call('insight', 'GET', `/api/insights/teams/${betaTeam}/summary`, { token: mgr.data.accessToken })).status === 403);


console.log('Recommendations (event flow -> recommendation-service)');
{
  const t = emp2.data.accessToken;
  const habit = await call('habit', 'POST', '/api/habits', { token: t, body: { title: `Timing ${run}`, activityType: 'exercise' } });
  await call('tracking', 'POST', '/api/events/activity', { token: t, body: { habitId: habit.data.id } });
  const first = await eventually(async () => {
    const r = await call('recommendation', 'GET', '/api/recommendations?tzOffsetMinutes=-330', { token: t });
    return r.data?.items?.find((i) => i.habitId === habit.data.id);
  });
  check('one real completion is enough: a recommendation appears (pending)', first?.status === 'pending' && first.basedOn === 1 && first.outOf === 1, JSON.stringify(first));
  check('recommendations need a token (401)', (await call('recommendation', 'GET', '/api/recommendations')).status === 401);
  check('accepting a habit that has no completions is refused (404)', (await call('recommendation', 'POST', `/api/recommendations/00000000-0000-4000-8000-000000000000/accept`, { token: t, body: {} })).status === 404);
  // earlier days: three completions at 02:10-02:45 UTC, which is about 07:40-08:15 in India (offset -330)
  const past = (n, hhmm) => ({ id: `smoke-${run}-${n}`, type: 'ActivityCompleted', occurredAt: `2026-01-0${n}T${hhmm}:00.000Z`, data: { userId: emp2.data.user.id, habitId: habit.data.id, activityType: 'exercise' } });
  const send = (ev, key = INTERNAL_KEY) => call('recommendation', 'POST', '/internal/events', { body: ev, headers: { 'x-internal-key': key } });
  check('internal events need the internal key (401)', (await send(past(1, '02:10'), 'wrong-key-wrong-key-wrong')).status === 401);
  for (const [n, hhmm] of [[1, '02:10'], [2, '02:30'], [3, '02:45']]) await send(past(n, hhmm));
  check('the same event twice is counted once', (await send(past(3, '02:45'))).data?.duplicate === true);
  const rec = await call('recommendation', 'GET', '/api/recommendations?tzOffsetMinutes=-330', { token: t });
  const item = rec.data?.items?.find((i) => i.habitId === habit.data.id);
  check('a timing recommendation appears (pending)', item?.status === 'pending' && item.basedOn >= 3 && item.outOf === 4, JSON.stringify(item));
  check('the window is shown in the person\'s local time', /^0[78]:/.test(item?.windowStart ?? ''), item?.windowStart);
  check('another employee cannot accept it (404)', (await call('recommendation', 'POST', `/api/recommendations/${habit.data.id}/accept`, { token: emp.data.accessToken, body: { tzOffsetMinutes: -330 } })).status === 404);
  check('another employee sees none of it', !(await call('recommendation', 'GET', '/api/recommendations', { token: emp.data.accessToken })).data?.items?.some((i) => i.habitId === habit.data.id));
  const accepted = await call('recommendation', 'POST', `/api/recommendations/${habit.data.id}/accept`, { token: t, body: { tzOffsetMinutes: -330 } });
  check('accepting saves the reminder time', accepted.data?.status === 'accepted' && accepted.data.reminderTime === item?.suggestedTime, JSON.stringify(accepted.body));
  const again = await call('recommendation', 'GET', '/api/recommendations?tzOffsetMinutes=-330', { token: t });
  check('the accepted choice is remembered', again.data?.items?.find((i) => i.habitId === habit.data.id)?.status === 'accepted');
  check('admin has no habits, so no recommendations', (await call('recommendation', 'GET', '/api/recommendations', { token: admin.data.accessToken })).data?.items?.length === 0);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
