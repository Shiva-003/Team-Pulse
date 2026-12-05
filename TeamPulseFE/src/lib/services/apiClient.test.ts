import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fail, fakeAdapter, ok } from '../../test-utils/adapter';
import { ApiError, api, http } from './apiClient';
import { bare, clearSession, getAccessToken, onSessionEvent, setSession, type SessionEvent } from './session';

const user = {
  id: 'u1',
  email: 'a@b.c',
  fullName: 'A',
  role: 'employee',
  isActive: true,
  teamIds: [],
  managedTeamIds: [],
  teamNames: {},
};
const session = (token: string) => ({ accessToken: token, expiresIn: 900, user });

beforeEach(() => {
  clearSession();
});

describe('apiClient', () => {
  it('unwraps the success envelope and sends the in-memory token as a Bearer header', async () => {
    setSession({ accessToken: 'tok-1' });
    const seen: Array<string | undefined> = [];
    http.defaults.adapter = fakeAdapter((c) => {
      seen.push(c.headers.get('Authorization') as string | undefined);
      return ok({ hello: 'world' });
    });
    expect(await api.get('/x')).toEqual({ hello: 'world' });
    expect(seen).toEqual(['Bearer tok-1']);
  });

  it('sends no Authorization header when signed out', async () => {
    const seen: unknown[] = [];
    http.defaults.adapter = fakeAdapter((c) => {
      seen.push(c.headers.get('Authorization'));
      return ok(1);
    });
    await api.get('/x');
    expect(seen).toEqual([undefined]);
  });

  it('drops empty query parameters', async () => {
    let params: unknown;
    http.defaults.adapter = fakeAdapter((c) => {
      params = c.params;
      return ok([]);
    });
    await api.get('/x', { a: 'keep', b: '', c: undefined, d: 0, e: false });
    expect(params).toEqual({ a: 'keep', d: 0, e: false });
  });

  it('turns the error envelope into an ApiError with a stable code', async () => {
    http.defaults.adapter = fakeAdapter(() => fail(403, 'FORBIDDEN', 'Only employees can join challenges'));
    const err = await api.post('/x').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({
      status: 403,
      code: 'FORBIDDEN',
      message: 'Only employees can join challenges',
      isForbidden: true,
    });
  });

  it('reports an unreachable server as NETWORK_ERROR', async () => {
    http.defaults.adapter = fakeAdapter(() => 'network-error');
    await expect(api.get('/x')).rejects.toMatchObject({ code: 'NETWORK_ERROR', status: 0 });
  });

  it('on 401 refreshes once and retries the request with the new token', async () => {
    setSession({ accessToken: 'old' });
    const refresh = vi.fn(() => ok(session('new')));
    bare.defaults.adapter = fakeAdapter(refresh);
    const tokens: Array<string | undefined> = [];
    http.defaults.adapter = fakeAdapter((c) => {
      const t = c.headers.get('Authorization') as string | undefined;
      tokens.push(t);
      return t === 'Bearer new' ? ok({ done: true }) : fail(401, 'UNAUTHORIZED', 'Token expired');
    });

    expect(await api.get('/x')).toEqual({ done: true });
    expect(tokens).toEqual(['Bearer old', 'Bearer new']);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(getAccessToken()).toBe('new');
  });

  it('shares one refresh between simultaneous 401s (the server revokes reused refresh tokens)', async () => {
    setSession({ accessToken: 'old' });
    const refresh = vi.fn(async () => {
      await new Promise((r) => setTimeout(r, 10));
      return ok(session('new'));
    });
    bare.defaults.adapter = fakeAdapter(refresh);
    http.defaults.adapter = fakeAdapter((c) =>
      c.headers.get('Authorization') === 'Bearer new' ? ok('fine') : fail(401, 'UNAUTHORIZED', 'expired'),
    );

    const results = await Promise.all([api.get('/a'), api.get('/b'), api.get('/c')]);
    expect(results).toEqual(['fine', 'fine', 'fine']);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('when the refresh is rejected, clears the session, announces expiry and surfaces the 401', async () => {
    setSession({ accessToken: 'old' });
    bare.defaults.adapter = fakeAdapter(() => fail(401, 'UNAUTHORIZED', 'Refresh token expired'));
    http.defaults.adapter = fakeAdapter(() => fail(401, 'UNAUTHORIZED', 'Token expired'));
    const events: SessionEvent[] = [];
    const off = onSessionEvent((e) => events.push(e));

    await expect(api.get('/x')).rejects.toMatchObject({ status: 401 });
    expect(getAccessToken()).toBeNull();
    expect(events).toEqual([{ type: 'expired' }]);
    off();
  });

  it('does not sign the user out when the refresh fails for a non-auth reason (server down)', async () => {
    setSession({ accessToken: 'old' });
    bare.defaults.adapter = fakeAdapter(() => 'network-error');
    http.defaults.adapter = fakeAdapter(() => fail(401, 'UNAUTHORIZED', 'expired'));
    await expect(api.get('/x')).rejects.toMatchObject({ status: 401 });
    expect(getAccessToken()).toBe('old');
  });

  it('never retries more than once per request', async () => {
    setSession({ accessToken: 'old' });
    const refresh = vi.fn(() => ok(session('still-rejected')));
    bare.defaults.adapter = fakeAdapter(refresh);
    const calls = vi.fn(() => fail(401, 'UNAUTHORIZED', 'nope'));
    http.defaults.adapter = fakeAdapter(calls);
    await expect(api.get('/x')).rejects.toMatchObject({ status: 401 });
    expect(calls).toHaveBeenCalledTimes(2);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('skipAuthRefresh leaves a 401 alone (wrong password must not trigger a refresh)', async () => {
    const refresh = vi.fn(() => ok(session('x')));
    bare.defaults.adapter = fakeAdapter(refresh);
    http.defaults.adapter = fakeAdapter(() => fail(401, 'UNAUTHORIZED', 'Invalid email or password'));
    await expect(api.post('/auth/login', {}, { skipAuthRefresh: true })).rejects.toMatchObject({
      message: 'Invalid email or password',
    });
    expect(refresh).not.toHaveBeenCalled();
  });
});
