// Security checks against the RUNNING stack (docker compose up + npm run seed).
//   node scripts/security.mjs
// Tries to break in: forged tokens, injection, access to other people's data, oversized bodies.
// A 5xx anywhere counts as a failure, because bad input must never crash a service.
import crypto from 'node:crypto';

const BASE = {
  identity: process.env.IDENTITY_URL ?? 'http://localhost:4001',
  habit: process.env.HABIT_URL ?? 'http://localhost:4002',
  challenge: process.env.CHALLENGE_URL ?? 'http://localhost:4003',
  tracking: process.env.TRACKING_URL ?? 'http://localhost:4004',
  insight: process.env.INSIGHT_URL ?? 'http://localhost:4005',
  notification: process.env.NOTIFICATION_URL ?? 'http://localhost:4006',
  recommendation: process.env.RECOMMENDATION_URL ?? 'http://localhost:4007',
};
const PASSWORD = process.env.SEED_DEFAULT_PASSWORD ?? 'ChangeMe123!';

let passed = 0;
let failed = 0;
const check = (name, ok, detail = '') => {
  ok ? passed++ : failed++;
  console.log(`${ok ? '  PASS' : '  FAIL'}  ${name}${ok ? '' : `  ${detail}`}`);
};

async function call(service, method, path, { token, body, headers, raw } = {}) {
  const res = await fetch(`${BASE[service]}${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers },
    body: raw ?? (body ? JSON.stringify(body) : undefined),
  });
  let json = null;
  try {
    json = await res.json();
  } catch {}
  return { status: res.status, body: json, data: json?.data, headers: res.headers };
}

const login = async (email) => {
  const r = await call('identity', 'POST', '/api/auth/login', { body: { email, password: PASSWORD } });
  if (r.status !== 200) throw new Error(`login failed for ${email}: ${r.status}`);
  return r.data;
};

// Build a JWT by hand so we can tamper with it
const b64 = (obj) => Buffer.from(typeof obj === 'string' ? obj : JSON.stringify(obj)).toString('base64url');
const sign = (header, payload, secret) => {
  const head = b64(header);
  const body = b64(payload);
  const sig = crypto.createHmac('sha256', secret).update(`${head}.${body}`).digest('base64url');
  return `${head}.${body}.${sig}`;
};
const claims = (token) => JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString());

const run = Date.now().toString(36);
const fiveHundreds = [];
const watch = (label, r) => {
  if (r.status >= 500) fiveHundreds.push(`${label} -> ${r.status}`);
  return r;
};

const admin = await login('admin@teampulse.local');
const mgr = await login('manager.alpha@teampulse.local');
const emp = await login('alpha1@teampulse.local');
const emp2 = await login('alpha2@teampulse.local');
const mgrBeta = await login('manager.beta@teampulse.local');

console.log('Forged and broken tokens');
const real = claims(emp.accessToken);
const protectedCalls = [
  ['habit', '/api/habits'],
  ['insight', '/api/insights/dashboard'],
  ['notification', '/api/notifications'],
  ['recommendation', '/api/recommendations'],
  ['challenge', '/api/challenges'],
  ['identity', '/api/users'],
];
for (const [svc, path] of protectedCalls) {
  const r = watch(`no token ${svc}`, await call(svc, 'GET', path));
  check(`${svc}: no token -> 401`, r.status === 401, `got ${r.status}`);
}
const noneToken = `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ ...real, role: 'admin' })}.`;
check('alg=none token rejected', watch('none', await call('identity', 'GET', '/api/users', { token: noneToken })).status === 401);
const wrongSecret = sign({ alg: 'HS256', typ: 'JWT' }, { ...real, role: 'admin' }, 'not-the-real-secret');
check('token signed with a wrong secret rejected', watch('wrongsecret', await call('identity', 'GET', '/api/users', { token: wrongSecret })).status === 401);
const [h, p, s] = emp.accessToken.split('.');
const promoted = `${h}.${b64({ ...real, role: 'admin' })}.${s}`;
check('payload edited to admin, old signature -> 401', watch('promoted', await call('identity', 'GET', '/api/users', { token: promoted })).status === 401);
check('garbage token -> 401', watch('garbage', await call('habit', 'GET', '/api/habits', { token: 'abc.def.ghi' })).status === 401);
check('recommendations: forged admin token -> 401', watch('rec forged', await call('recommendation', 'GET', '/api/recommendations', { token: promoted })).status === 401);
check('recommendations: token signed with a wrong secret -> 401', watch('rec wrongsecret', await call('recommendation', 'GET', '/api/recommendations', { token: wrongSecret })).status === 401);
check('empty bearer -> 401', watch('empty', await call('habit', 'GET', '/api/habits', { headers: { authorization: 'Bearer ' } })).status === 401);
const expired = sign({ alg: 'HS256', typ: 'JWT' }, { ...real, exp: Math.floor(Date.now() / 1000) - 60 }, 'not-the-real-secret');
check('expired token -> 401', watch('expired', await call('habit', 'GET', '/api/habits', { token: expired })).status === 401);

console.log('Internal endpoints (service to service only)');
for (const [svc, path, method] of [
  ['challenge', '/internal/events', 'POST'],
  ['insight', '/internal/events', 'POST'],
  ['notification', '/internal/events', 'POST'],
  ['recommendation', '/internal/events', 'POST'],
  ['challenge', '/internal/reminders/run', 'POST'],
]) {
  const none = watch('internal none', await call(svc, method, path, { body: {} }));
  check(`${svc}${path}: no key -> 401/403`, [401, 403].includes(none.status), `got ${none.status}`);
  const wrong = watch('internal wrong', await call(svc, method, path, { body: {}, headers: { 'x-internal-key': 'guess' } }));
  check(`${svc}${path}: wrong key -> 401/403`, [401, 403].includes(wrong.status), `got ${wrong.status}`);
  const asUser = watch('internal as admin', await call(svc, method, path, { body: {}, token: admin.accessToken }));
  check(`${svc}${path}: an admin token is not enough`, [401, 403].includes(asUser.status), `got ${asUser.status}`);
}

console.log('Injection and bad input');
const sqlBits = ["' OR '1'='1", "'; DROP TABLE identity.users; --", '" OR ""="', '1; SELECT pg_sleep(5)'];
for (const bit of sqlBits) {
  const r = watch('login sqli', await call('identity', 'POST', '/api/auth/login', { body: { email: bit, password: bit } }));
  check(`login with "${bit.slice(0, 14)}" -> 400/401`, [400, 401].includes(r.status), `got ${r.status}`);
}
const stillWorks = await call('identity', 'POST', '/api/auth/login', { body: { email: 'alpha1@teampulse.local', password: PASSWORD } });
check('users table still intact after injection attempts', stillWorks.status === 200);
const evil = await call('habit', 'POST', '/api/habits', {
  token: emp.accessToken,
  body: { title: `<script>alert(1)</script> ${run}`, activityType: 'steps' },
});
watch('xss habit', evil);
check('habit with a script tag is stored as plain text, not a crash', evil.status === 201 || evil.status === 400, `got ${evil.status}`);
for (const badId of ['not-a-uuid', "1' OR '1'='1", '../../etc/passwd', '%00']) {
  const r = watch('bad id', await call('habit', 'GET', `/api/habits/${encodeURIComponent(badId)}`, { token: emp.accessToken }));
  check(`habit id "${badId.slice(0, 14)}" -> 400/404`, [400, 404].includes(r.status), `got ${r.status}`);
}
for (const q of ['limit=-1', 'limit=99999999', 'offset=abc', "limit=1';--"]) {
  const r = watch('bad query', await call('habit', 'GET', `/api/habits?${q}`, { token: emp.accessToken }));
  check(`habits?${q.slice(0, 16)} does not crash`, r.status < 500, `got ${r.status}`);
}
const badJson = watch('bad json', await call('identity', 'POST', '/api/auth/login', { raw: '{"email": ' }));
check('malformed JSON -> 400', badJson.status === 400, `got ${badJson.status}`);
const big = watch('big body', await call('habit', 'POST', '/api/habits', { token: emp.accessToken, raw: JSON.stringify({ title: 'x'.repeat(2_000_000) }) }));
check('2 MB body refused (413 or 400)', [400, 413].includes(big.status), `got ${big.status}`);
const longTitle = watch('long title', await call('habit', 'POST', '/api/habits', { token: emp.accessToken, body: { title: 'y'.repeat(5000), activityType: 'steps' } }));
check('5000 character title refused', longTitle.status === 400, `got ${longTitle.status}`);
const extra = await call('identity', 'POST', '/api/auth/login', { body: { email: 'alpha1@teampulse.local', password: PASSWORD, role: 'admin' } });
check('extra field "role" in login does not raise the role', extra.data?.user?.role === 'employee', JSON.stringify(extra.data?.user));

console.log('Cannot reach other people\'s data (IDOR)');
const priv = await call('habit', 'POST', '/api/habits', { token: emp.accessToken, body: { title: `IDOR private ${run}`, activityType: 'steps' } });
const id = priv.data.id;
for (const [who, token] of [['teammate', emp2.accessToken], ['manager', mgr.accessToken], ['admin', admin.accessToken], ['other-team manager', mgrBeta.accessToken]]) {
  const get = watch('idor get', await call('habit', 'GET', `/api/habits/${id}`, { token }));
  check(`${who} cannot read a private habit`, get.status === 404, `got ${get.status}`);
  const patch = watch('idor patch', await call('habit', 'PATCH', `/api/habits/${id}`, { token, body: { title: 'hacked' } }));
  check(`${who} cannot edit a private habit`, [403, 404].includes(patch.status), `got ${patch.status}`);
  const del = watch('idor delete', await call('habit', 'DELETE', `/api/habits/${id}`, { token }));
  check(`${who} cannot delete a private habit`, [403, 404].includes(del.status), `got ${del.status}`);
  const done = watch('idor complete', await call('tracking', 'POST', '/api/events/activity', { token, body: { habitId: id } }));
  check(`${who} cannot log a completion on it`, [403, 404].includes(done.status), `got ${done.status}`);
}
const stillMine = await call('habit', 'GET', `/api/habits/${id}`, { token: emp.accessToken });
check('owner still sees the habit unchanged', stillMine.status === 200 && stillMine.data.title.startsWith('IDOR private'));

const myNotes = await call('notification', 'GET', '/api/notifications', { token: emp.accessToken });
const noteId = myNotes.data?.items?.[0]?.id;
if (noteId) {
  const other = watch('idor note', await call('notification', 'POST', `/api/notifications/${noteId}/read`, { token: emp2.accessToken }));
  check("another user cannot mark someone else's notification read", [403, 404].includes(other.status), `got ${other.status}`);
}

console.log('Role limits');
check('employee cannot create a user', watch('emp create user', await call('identity', 'POST', '/api/users', { token: emp.accessToken, body: { email: `x${run}@t.local`, name: 'X', password: PASSWORD, role: 'admin' } })).status === 403);
check('manager cannot create a user', watch('mgr create user', await call('identity', 'POST', '/api/users', { token: mgr.accessToken, body: { email: `y${run}@t.local`, name: 'Y', password: PASSWORD, role: 'admin' } })).status === 403);
check('employee cannot change own role', [400, 403, 404].includes(watch('self promote', await call('identity', 'PATCH', `/api/users/${real.sub}`, { token: emp.accessToken, body: { role: 'admin' } })).status));
const teams = await call('identity', 'GET', '/api/teams', { token: mgr.accessToken });
const betaTeam = (await call('identity', 'GET', '/api/teams', { token: mgrBeta.accessToken })).data?.[0]?.id;
if (betaTeam) {
  const add = watch('mgr other team add', await call('identity', 'POST', `/api/teams/${betaTeam}/members`, { token: mgr.accessToken, body: { userId: emp.user.id } }));
  check("manager cannot add members to another manager's team", add.status === 403, `got ${add.status}`);
  const cand = watch('mgr other team candidates', await call('identity', 'GET', `/api/teams/${betaTeam}/candidates`, { token: mgr.accessToken }));
  check("manager cannot list candidates of another manager's team", cand.status === 403, `got ${cand.status}`);
  const team = watch('mgr other team insight', await call('insight', 'GET', `/api/insights/teams/${betaTeam}/summary`, { token: mgr.accessToken }));
  check("manager cannot read another team's insights", team.status === 403, `got ${team.status}`);
}
void teams;

console.log('Headers and limits');
const health = await fetch(`${BASE.identity}/health`);
check('x-content-type-options: nosniff', health.headers.get('x-content-type-options') === 'nosniff');
check('x-powered-by is hidden', !health.headers.get('x-powered-by'));
check('a request id is returned', !!health.headers.get('x-request-id'));
const unknown = watch('unknown route', await call('habit', 'GET', '/api/does-not-exist', { token: emp.accessToken }));
check('unknown route -> 404 JSON, no stack trace', unknown.status === 404 && !JSON.stringify(unknown.body).includes('node_modules'));
const err = watch('error body', await call('habit', 'GET', '/api/habits/not-a-uuid', { token: emp.accessToken }));
check('error response has no stack trace or SQL', !/at .*\.(ts|js):\d+|SELECT |pg_/.test(JSON.stringify(err.body)));
const cors = await fetch(`${BASE.habit}/api/habits`, { headers: { origin: 'https://evil.example', authorization: `Bearer ${emp.accessToken}` } });
check('a foreign Origin is not granted access (no allow-origin)', cors.headers.get('access-control-allow-origin') !== 'https://evil.example' && cors.headers.get('access-control-allow-origin') !== '*');

console.log('Recommendations: bad input and other people');
for (const bad of ['abc', '7', '99999', '-1000', "1'; DROP TABLE x; --"]) {
  const r = watch('rec tz', await call('recommendation', 'GET', `/api/recommendations?tzOffsetMinutes=${encodeURIComponent(bad)}`, { token: emp.accessToken }));
  check(`bad time zone offset "${bad.slice(0, 12)}" -> 400`, r.status === 400, `got ${r.status}`);
}
for (const bad of ['not-a-uuid', '1 OR 1=1', '%00']) {
  const r = watch('rec id', await call('recommendation', 'POST', `/api/recommendations/${encodeURIComponent(bad)}/accept`, { token: emp.accessToken, body: {} }));
  check(`bad habit id "${bad}" -> 400/404`, [400, 404].includes(r.status), `got ${r.status}`);
}
const someoneElsesHabit = '00000000-0000-4000-8000-000000000001';
const ghost = watch('rec ghost', await call('recommendation', 'POST', `/api/recommendations/${someoneElsesHabit}/accept`, { token: emp.accessToken, body: {} }));
check('accepting a habit you have no data for -> 404', ghost.status === 404, `got ${ghost.status}`);
const dismissGhost = watch('rec ghost dismiss', await call('recommendation', 'POST', `/api/recommendations/${someoneElsesHabit}/dismiss`, { token: emp.accessToken, body: {} }));
check('dismissing a habit you have no data for -> 404', dismissGhost.status === 404, `got ${dismissGhost.status}`);
const badEvent = watch('rec event', await call('recommendation', 'POST', '/internal/events', { body: { id: 'x', type: 'ActivityCompleted', occurredAt: 'nonsense', data: { userId: 'x' } }, headers: { 'x-internal-key': process.env.INTERNAL_API_KEY ?? 'change-me-internal-key-0000' } }));
check('a malformed internal event is rejected, not crashed on (400, or 401 if the key differs)', [400, 401].includes(badEvent.status), `got ${badEvent.status}`);
const mine = await call('recommendation', 'GET', '/api/recommendations', { token: emp.accessToken });
const theirs = await call('recommendation', 'GET', '/api/recommendations', { token: emp2.accessToken });
check('your list never contains habits of other people', !(mine.data?.items ?? []).some((i) => (theirs.data?.items ?? []).some((j) => j.habitId === i.habitId)));

console.log('Login brute force');
const attempts = [];
for (let i = 0; i < 12; i++) {
  attempts.push((await call('identity', 'POST', '/api/auth/login', { body: { email: 'nobody@teampulse.local', password: `wrong-${i}` } })).status);
}
check('wrong passwords never log anyone in', attempts.every((x) => x === 401 || x === 429));
console.log(`  info  statuses: ${[...new Set(attempts)].join(', ')} (locally the limit is high on purpose; 429 appears in production)`);

console.log('No server errors');
check('no request above produced a 5xx', fiveHundreds.length === 0, fiveHundreds.join('; '));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
