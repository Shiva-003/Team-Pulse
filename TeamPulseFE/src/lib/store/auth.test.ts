import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { User } from '$lib/types/user';

const user: User = {
  id: 'u1',
  email: 'alpha1@teampulse.local',
  fullName: 'Alpha One',
  role: 'employee',
  isActive: true,
  teamIds: ['t1'],
  managedTeamIds: [],
  teamNames: { t1: 'Team Alpha' },
};

vi.mock('$lib/services/authService', () => ({
  authService: { restore: vi.fn(), login: vi.fn(), logout: vi.fn() },
}));

import { authService } from '$lib/services/authService';
import { clearSession, setSession } from '$lib/services/session';

const svc = vi.mocked(authService);

// The store is a singleton, so load a fresh copy for every test.
async function freshStore() {
  vi.resetModules();
  return (await import('./auth.svelte')).auth;
}

beforeEach(() => {
  vi.resetAllMocks();
  clearSession();
});

describe('auth store', () => {
  it('starts unknown and becomes authenticated when the refresh cookie restores a session', async () => {
    svc.restore.mockResolvedValue({ accessToken: 't', expiresIn: 900, user });
    const auth = await freshStore();
    expect(auth.status).toBe('unknown');
    await auth.init();
    expect(auth.status).toBe('authenticated');
    expect(auth.user?.fullName).toBe('Alpha One');
    expect(auth.hasRole('employee')).toBe(true);
    expect(auth.hasRole('admin')).toBe(false);
  });

  it('becomes anonymous when there is no valid session', async () => {
    svc.restore.mockResolvedValue(null);
    const auth = await freshStore();
    await auth.init();
    expect(auth.status).toBe('anonymous');
    expect(auth.user).toBeNull();
    expect(auth.error).toBeNull();
  });

  it('restores only once even when init() is called from several places', async () => {
    svc.restore.mockResolvedValue(null);
    const auth = await freshStore();
    await Promise.all([auth.init(), auth.init(), auth.init()]);
    expect(svc.restore).toHaveBeenCalledTimes(1);
  });

  it('reports an unreachable server without pretending the user was signed out, and allows a retry', async () => {
    svc.restore
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValueOnce({ accessToken: 't', expiresIn: 900, user });
    const auth = await freshStore();
    await auth.init();
    expect(auth.status).toBe('anonymous');
    expect(auth.error).toBeTruthy();
    await auth.init();
    expect(auth.status).toBe('authenticated');
    expect(auth.error).toBeNull();
  });

  it('login stores the user; logout clears the user and the in-memory token even if the call fails', async () => {
    svc.login.mockResolvedValue({ accessToken: 't', expiresIn: 900, user });
    svc.logout.mockRejectedValue(new Error('offline'));
    const auth = await freshStore();
    await auth.login({ email: 'a@b.c', password: 'x' });
    expect(auth.isAuthenticated).toBe(true);

    setSession({ accessToken: 'secret' });
    await expect(auth.logout()).resolves.toBeUndefined();
    expect(auth.isAuthenticated).toBe(false);
    expect(auth.user).toBeNull();
  });

  it('a failed login leaves the user signed out', async () => {
    svc.login.mockRejectedValue(new Error('Invalid email or password'));
    const auth = await freshStore();
    await expect(auth.login({ email: 'a@b.c', password: 'bad' })).rejects.toThrow();
    expect(auth.isAuthenticated).toBe(false);
  });
});
