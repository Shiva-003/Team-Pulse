// Gets an event from EventBridge and sends it to the services that need it.
// Runs inside the VPC so it can reach the services by name.
//
// Environment variables:
//   INTERNAL_API_KEY, CHALLENGE_SERVICE_URL, INSIGHT_SERVICE_URL, RECOMMENDATION_SERVICE_URL, NOTIFICATION_SERVICE_URL

// Which services want which event
export const SUBSCRIBERS = {
  ActivityCompleted: ['CHALLENGE_SERVICE_URL', 'INSIGHT_SERVICE_URL', 'RECOMMENDATION_SERVICE_URL'],
  StreakMilestone: ['NOTIFICATION_SERVICE_URL'],
  BadgeAwarded: ['NOTIFICATION_SERVICE_URL'],
  ChallengeCreated: ['NOTIFICATION_SERVICE_URL'],
  ChallengeEndingSoon: ['NOTIFICATION_SERVICE_URL'],
};

async function deliver(baseUrl, event, env, fetchImpl) {
  const url = baseUrl.replace(/\/$/, '') + '/internal/events';
  const res = await fetchImpl(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-internal-key': env.INTERNAL_API_KEY },
    body: JSON.stringify(event),
    signal: AbortSignal.timeout(5000),
  });

  if (res.ok) return;

  // 4xx: the service said no, retrying will not help
  if (res.status >= 400 && res.status < 500) {
    console.error(JSON.stringify({ msg: 'event rejected', url, status: res.status, eventId: event.id }));
    return;
  }

  // anything else: throw so Lambda retries
  throw new Error(`${url} answered HTTP ${res.status}`);
}

export async function handler(ebEvent, _context, deps = {}) {
  const env = deps.env ?? process.env;
  const fetchImpl = deps.fetch ?? fetch;
  const event = ebEvent.detail;

  const names = SUBSCRIBERS[ebEvent['detail-type']] ?? [];
  if (names.length === 0) {
    return { delivered: 0, ignored: true };
  }

  const errors = [];
  for (const name of names) {
    try {
      if (!env[name]) throw new Error(`${name} is not configured`);
      await deliver(env[name], event, env, fetchImpl);
    } catch (err) {
      errors.push(err.message);
    }
  }

  // The services ignore events they have already seen, so a retry is safe
  if (errors.length > 0) {
    throw new Error('delivery failed: ' + errors.join('; '));
  }
  return { delivered: names.length };
}
