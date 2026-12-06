import { describe, expect, it, vi } from 'vitest';
// @ts-expect-error plain JavaScript modules (the Lambdas have no build step)
import { handler as route, SUBSCRIBERS } from './event-router/index.mjs';
// @ts-expect-error plain JavaScript module
import { handler as remind } from './reminder/index.mjs';

const env = {
  INTERNAL_API_KEY: 'k'.repeat(20),
  CHALLENGE_SERVICE_URL: 'http://challenge.local:4003/',
  INSIGHT_SERVICE_URL: 'http://insight.local:4005',
  RECOMMENDATION_SERVICE_URL: 'http://recommendation.local:4007',
  NOTIFICATION_SERVICE_URL: 'http://notification.local:4006',
};
const ok = () => new Response('{}', { status: 200 });
const detail = { id: 'e1', type: 'ActivityCompleted', occurredAt: 'now', data: {} };

describe('event-router Lambda', () => {
  it('knows every event type the services publish', () => {
    expect(Object.keys(SUBSCRIBERS).sort()).toEqual([
      'ActivityCompleted',
      'BadgeAwarded',
      'ChallengeCreated',
      'ChallengeEndingSoon',
      'StreakMilestone',
    ]);
  });

  it('forwards ActivityCompleted to challenge, insight and recommendation with the internal key', async () => {
    const fetch = vi.fn().mockImplementation(async () => ok());
    const out = await route({ 'detail-type': 'ActivityCompleted', detail }, {}, { env, fetch });
    expect(out).toEqual({ delivered: 3 });
    const urls = fetch.mock.calls.map((c) => c[0]).sort();
    expect(urls).toEqual([
      'http://challenge.local:4003/internal/events',
      'http://insight.local:4005/internal/events',
      'http://recommendation.local:4007/internal/events',
    ]);
    expect(fetch.mock.calls[0]![1].headers['x-internal-key']).toBe(env.INTERNAL_API_KEY);
    expect(JSON.parse(fetch.mock.calls[0]![1].body)).toEqual(detail);
  });

  it('ignores event types nobody consumes', async () => {
    const fetch = vi.fn();
    expect(await route({ 'detail-type': 'Nope', detail }, {}, { env, fetch })).toEqual({ delivered: 0, ignored: true });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('throws on a server error or network failure so EventBridge retries', async () => {
    const fetch = vi
      .fn()
      .mockImplementation(async (url: string) => (url.includes('insight') ? new Response('', { status: 503 }) : ok()));
    await expect(route({ 'detail-type': 'ActivityCompleted', detail }, {}, { env, fetch })).rejects.toThrow(/503/);
    const down = vi.fn().mockRejectedValue(new Error('ECONNREFUSED'));
    await expect(route({ 'detail-type': 'BadgeAwarded', detail }, {}, { env, fetch: down })).rejects.toThrow(
      /ECONNREFUSED/,
    );
  });

  it('does not retry a 4xx answer (the service refused the event)', async () => {
    const fetch = vi.fn().mockImplementation(async () => new Response('', { status: 400 }));
    await expect(route({ 'detail-type': 'BadgeAwarded', detail }, {}, { env, fetch })).resolves.toEqual({
      delivered: 1,
    });
  });

  it('fails loudly when a service URL is not configured', async () => {
    await expect(
      route({ 'detail-type': 'BadgeAwarded', detail }, {}, { env: { INTERNAL_API_KEY: 'x' }, fetch: vi.fn() }),
    ).rejects.toThrow(/not configured/);
  });
});

describe('reminder Lambda', () => {
  it('calls the challenge service reminder endpoint with the internal key', async () => {
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: { reminders: 4 } }), { status: 200 }));
    expect(await remind({}, {}, { env, fetch })).toEqual({ reminders: 4 });
    expect(fetch.mock.calls[0]![0]).toBe('http://challenge.local:4003/internal/reminders/run');
    expect(fetch.mock.calls[0]![1]).toMatchObject({ method: 'POST', headers: { 'x-internal-key': env.INTERNAL_API_KEY } });
  });

  it('fails when the service answers with an error, so the schedule shows the failure', async () => {
    const fetch = vi.fn().mockResolvedValue(new Response('', { status: 500 }));
    await expect(remind({}, {}, { env, fetch })).rejects.toThrow(/500/);
  });
});
