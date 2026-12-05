// Load test against the RUNNING stack (docker compose up + npm run seed).
//   node scripts/load.mjs                 (defaults: 20 users at once, 8 seconds per scenario)
//   CONCURRENCY=40 SECONDS=15 node scripts/load.mjs
// No extra tools needed. A k6 version of the same scenarios is in scripts/k6/load.js.
//
// The services allow 300 requests per minute per client IP. Real employees come from many IPs,
// so every request here pretends to be a different one through X-Forwarded-For.

const BASE = {
  identity: process.env.IDENTITY_URL ?? 'http://localhost:4001',
  habit: process.env.HABIT_URL ?? 'http://localhost:4002',
  challenge: process.env.CHALLENGE_URL ?? 'http://localhost:4003',
  tracking: process.env.TRACKING_URL ?? 'http://localhost:4004',
  insight: process.env.INSIGHT_URL ?? 'http://localhost:4005',
  notification: process.env.NOTIFICATION_URL ?? 'http://localhost:4006',
};
const PASSWORD = process.env.SEED_DEFAULT_PASSWORD ?? 'ChangeMe123!';
const CONCURRENCY = Number(process.env.CONCURRENCY ?? 20);
const SECONDS = Number(process.env.SECONDS ?? 8);
const P95_LIMIT_MS = Number(process.env.P95_LIMIT_MS ?? 500);

let fakeIp = 0;
const nextIp = () => `10.${(fakeIp >> 16) & 255}.${(fakeIp >> 8) & 255}.${fakeIp++ & 255}`;

async function call(service, method, path, { token, body } = {}) {
  const res = await fetch(`${BASE[service]}${path}`, {
    method,
    headers: {
      'content-type': 'application/json',
      'x-forwarded-for': nextIp(),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  let json = null;
  try {
    json = await res.json();
  } catch {}
  return { status: res.status, data: json?.data };
}

async function login(email) {
  const r = await call('identity', 'POST', '/api/auth/login', { body: { email, password: PASSWORD } });
  if (r.status !== 200) throw new Error(`login failed for ${email}: ${r.status}`);
  return r.data.accessToken;
}

const percentile = (sorted, p) => sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))];

// Run one scenario with CONCURRENCY workers for SECONDS seconds
async function scenario(name, makeRequest, limitMs = P95_LIMIT_MS) {
  const times = [];
  const statuses = {};
  const stopAt = Date.now() + SECONDS * 1000;

  async function worker(n) {
    while (Date.now() < stopAt) {
      const started = performance.now();
      let status = 0;
      try {
        status = (await makeRequest(n)).status;
      } catch {
        status = 0; // network error
      }
      times.push(performance.now() - started);
      statuses[status] = (statuses[status] ?? 0) + 1;
    }
  }
  const began = Date.now();
  await Promise.all(Array.from({ length: CONCURRENCY }, (_, n) => worker(n)));
  const seconds = (Date.now() - began) / 1000;

  times.sort((a, b) => a - b);
  const total = times.length;
  const bad = Object.entries(statuses).filter(([s]) => !/^2/.test(s)).reduce((sum, [, c]) => sum + c, 0);
  const p95 = percentile(times, 95);
  const ok = bad === 0 && p95 <= limitMs;
  console.log(
    `${ok ? '  PASS' : '  FAIL'}  ${name.padEnd(28)} ${String(total).padStart(6)} req  ${(total / seconds).toFixed(0).padStart(5)}/s  ` +
      `p50 ${percentile(times, 50).toFixed(0)}ms  p95 ${p95.toFixed(0)}ms  p99 ${percentile(times, 99).toFixed(0)}ms  errors ${bad}` +
      (bad ? `  statuses ${JSON.stringify(statuses)}` : ''),
  );
  return ok;
}

console.log(`Load test: ${CONCURRENCY} at once, ${SECONDS}s per scenario, p95 limit ${P95_LIMIT_MS}ms`);

// Tokens for several different users
const emails = ['alpha1', 'alpha2', 'alpha3', 'alpha4', 'alpha5', 'alpha6', 'beta1', 'beta2'].map((n) => `${n}@teampulse.local`);
const employeeTokens = [];
for (const email of emails) employeeTokens.push(await login(email));
const managerToken = await login('manager.alpha@teampulse.local');
const adminToken = await login('admin@teampulse.local');
const pick = (n) => employeeTokens[n % employeeTokens.length];

// Something to read: a habit per user, and one challenge with all of Team Alpha in it
const habitIds = [];
for (const [i, token] of employeeTokens.entries()) {
  const r = await call('habit', 'POST', '/api/habits', { token, body: { title: `Load habit ${i} ${Date.now().toString(36)}`, activityType: 'steps' } });
  habitIds.push(r.data.id);
}
const today = new Date().toISOString().slice(0, 10);
const end = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);
const team = (await call('identity', 'GET', '/api/teams', { token: managerToken })).data[0];
const ch = await call('challenge', 'POST', '/api/challenges', {
  token: managerToken,
  body: { title: `Load test ${Date.now().toString(36)}`, description: 'load', activityType: 'steps', startDate: today, endDate: end, teamId: team.id, scoringRule: 'completions' },
});
if (ch.status !== 201) {
  console.log(`  note  could not create a challenge (${ch.status}); leaderboard scenario will use the first listed one`);
}
const challengeId = ch.data?.id ?? (await call('challenge', 'GET', '/api/challenges', { token: managerToken })).data?.items?.[0]?.id;
for (const token of employeeTokens.slice(0, 6)) await call('challenge', 'POST', `/api/challenges/${challengeId}/join`, { token });

const results = [];
results.push(await scenario('health', () => call('habit', 'GET', '/health')));
// Login is bcrypt (cost 10, pure JavaScript): CPU-bound, about 8 per second per container. It happens once per session, so it gets a looser limit.
results.push(await scenario('login (bcrypt, CPU-bound)', (n) => call('identity', 'POST', '/api/auth/login', { body: { email: emails[n % emails.length], password: PASSWORD } }), 5000));
results.push(await scenario('list habits', (n) => call('habit', 'GET', '/api/habits', { token: pick(n) })));
results.push(await scenario('dashboard (insight)', (n) => call('insight', 'GET', '/api/insights/dashboard', { token: pick(n) })));
results.push(await scenario('manager dashboard (team)', () => call('insight', 'GET', '/api/insights/dashboard', { token: managerToken })));
results.push(await scenario('admin dashboard', () => call('insight', 'GET', '/api/insights/dashboard', { token: adminToken })));
results.push(await scenario('unread notifications', (n) => call('notification', 'GET', '/api/notifications/unread-count', { token: pick(n) })));
results.push(await scenario('list challenges', (n) => call('challenge', 'GET', '/api/challenges', { token: pick(n) })));
// only the six Team Alpha users joined the challenge
results.push(await scenario('leaderboard', (n) => call('challenge', 'GET', `/api/challenges/${challengeId}/leaderboard`, { token: employeeTokens[n % 6] })));
// Writes: completing a habit (repeat completions are idempotent, so this also tests duplicates)
results.push(await scenario('complete habit (write)', (n) => call('tracking', 'POST', '/api/events/activity', { token: pick(n), body: { habitId: habitIds[n % habitIds.length] } })));

const failed = results.filter((x) => !x).length;
console.log(`\n${results.length - failed} of ${results.length} scenarios passed`);
process.exit(failed ? 1 : 0);
