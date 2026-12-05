// Fills the Recommendations page with demo data, so you do not have to wait for 3 real days.
//   npm run demo:recommendations                       (uses alpha5@teampulse.local)
//   node scripts/demo-recommendations.mjs alpha2@teampulse.local
//
// What it does: signs in as the user, creates a habit "Morning run", marks it done today for real,
// then replays 4 earlier mornings (about 07:30 on THIS computer's clock) as ActivityCompleted events,
// the same events event-tracking-service sends. Open /recommendations afterwards.
//
// Needs the Docker stack and the seeded users. Safe to run again: it makes a new habit each time.

try {
  process.loadEnvFile(new URL('../.env', import.meta.url));
} catch {
  // no .env: fall back to the defaults below
}

const IDENTITY = process.env.IDENTITY_URL ?? 'http://localhost:4001';
const HABIT = process.env.HABIT_URL ?? 'http://localhost:4002';
const TRACKING = process.env.TRACKING_URL ?? 'http://localhost:4004';
const RECOMMENDATION = process.env.RECOMMENDATION_URL ?? 'http://localhost:4007';
const PASSWORD = process.env.SEED_DEFAULT_PASSWORD ?? 'ChangeMe123!';
const INTERNAL_KEY = process.env.INTERNAL_API_KEY ?? 'dev-internal-key-change-me-0000';
const email = process.argv[2] ?? 'alpha5@teampulse.local';

async function call(base, method, path, { token, body, headers } = {}) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`${method} ${base}${path} -> ${res.status} ${JSON.stringify(json)}`);
  return json?.data;
}

const session = await call(IDENTITY, 'POST', '/api/auth/login', { body: { email, password: PASSWORD } });
const token = session.accessToken;
const run = Date.now().toString(36);

const habit = await call(HABIT, 'POST', '/api/habits', {
  token,
  body: { title: `Morning run ${run}`, activityType: 'exercise', description: 'Demo habit for recommendations' },
});
await call(TRACKING, 'POST', '/api/events/activity', { token, body: { habitId: habit.id } });

// four earlier mornings, around 07:30 local time (minutes differ a little, like real life)
const minutes = [28, 35, 31, 42];
for (let i = 0; i < minutes.length; i++) {
  const day = new Date();
  day.setDate(day.getDate() - (i + 1));
  day.setHours(7, minutes[i], 0, 0); // local time of this computer
  await call(RECOMMENDATION, 'POST', '/internal/events', {
    headers: { 'x-internal-key': INTERNAL_KEY },
    body: {
      id: `demo-${run}-${i}`,
      type: 'ActivityCompleted',
      occurredAt: day.toISOString(),
      data: { userId: session.user.id, habitId: habit.id, activityType: 'exercise' },
    },
  });
}

console.log(`Done for ${email}.`);
console.log(`Habit: "${habit.title}" (done today, plus 4 earlier mornings at about 07:30).`);
console.log('Sign in as that user and open Recommendations: you should see a 7:00-9:00 style window and an Accept button.');
