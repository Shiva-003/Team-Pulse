// k6 version of scripts/load.mjs, for when you want ramp-ups, graphs or a cloud run.
//   k6 run scripts/k6/load.js
//   k6 run -e BASE=https://your-cloudfront-domain.net scripts/k6/load.js     (against AWS: one URL, /api/* routes)
//
// Locally every service has its own port. On AWS everything is behind one URL, so set BASE.
import http from 'k6/http';
import { check } from 'k6';

const BASE = __ENV.BASE;
const url = (port, path) => (BASE ? `${BASE}${path}` : `http://localhost:${port}${path}`);
const PASSWORD = __ENV.PASSWORD || 'ChangeMe123!';
const EMAILS = ['alpha1', 'alpha2', 'alpha3', 'alpha4', 'alpha5', 'alpha6'].map((n) => `${n}@teampulse.local`);

export const options = {
  scenarios: {
    reads: { executor: 'ramping-vus', exec: 'reads', startVUs: 0, stages: [{ duration: '20s', target: 20 }, { duration: '40s', target: 20 }, { duration: '10s', target: 0 }] },
    writes: { executor: 'constant-arrival-rate', exec: 'writes', rate: 20, timeUnit: '1s', duration: '60s', preAllocatedVUs: 20 },
  },
  thresholds: {
    http_req_failed: ['rate<0.01'],
    'http_req_duration{kind:read}': ['p(95)<500'],
    'http_req_duration{kind:write}': ['p(95)<800'],
  },
};

// Runs once: log everyone in and create one habit each
export function setup() {
  const users = EMAILS.map((email) => {
    const res = http.post(url(4001, '/api/auth/login'), JSON.stringify({ email, password: PASSWORD }), { headers: { 'content-type': 'application/json' } });
    const token = res.json('data.accessToken');
    const habit = http.post(url(4002, '/api/habits'), JSON.stringify({ title: `k6 habit ${Date.now()}`, activityType: 'steps' }), {
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    });
    return { token, habitId: habit.json('data.id') };
  });
  return { users };
}

const authed = (token) => ({ headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' } });

export function reads(data) {
  const user = data.users[__VU % data.users.length];
  const tag = { tags: { kind: 'read' }, ...authed(user.token) };
  const responses = http.batch([
    ['GET', url(4002, '/api/habits'), null, tag],
    ['GET', url(4005, '/api/insights/dashboard'), null, tag],
    ['GET', url(4006, '/api/notifications/unread-count'), null, tag],
    ['GET', url(4003, '/api/challenges'), null, tag],
  ]);
  for (const r of responses) check(r, { 'status 200': (x) => x.status === 200 });
}

export function writes(data) {
  const user = data.users[__ITER % data.users.length];
  const res = http.post(url(4004, '/api/events/activity'), JSON.stringify({ habitId: user.habitId }), { tags: { kind: 'write' }, ...authed(user.token) });
  check(res, { 'status 200/201': (x) => x.status === 200 || x.status === 201 });
}
