// Runs once a day (EventBridge Scheduler).
// Tells challenge-service to remind people whose challenge ends soon.
// Runs inside the VPC so it can reach the service by name.
//
// Environment variables:
//   INTERNAL_API_KEY, CHALLENGE_SERVICE_URL

export async function handler(_event, _context, deps = {}) {
  const env = deps.env ?? process.env;
  const fetchImpl = deps.fetch ?? fetch;

  const url = env.CHALLENGE_SERVICE_URL.replace(/\/$/, '') + '/internal/reminders/run';
  const res = await fetchImpl(url, {
    method: 'POST',
    headers: { 'x-internal-key': env.INTERNAL_API_KEY },
    signal: AbortSignal.timeout(25000),
  });

  if (!res.ok) {
    throw new Error(`${url} answered HTTP ${res.status}`);
  }

  const body = await res.json();
  console.log(JSON.stringify({ msg: 'reminders sent', ...body.data }));
  return body.data;
}
