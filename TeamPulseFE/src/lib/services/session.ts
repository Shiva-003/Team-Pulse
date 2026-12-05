import axios, { isAxiosError } from 'axios';
import { API_BASE } from '$lib/config';
import type { AuthSession } from '$lib/types/auth';
import type { ApiSuccess } from '$lib/types/common';
import type { User } from '$lib/types/user';

// The access token is only kept in memory, never in localStorage, so injected scripts cannot read it.
// After a reload the refresh cookie gets a new one.
// Refresh is single-flight, and uses a web lock so two tabs never rotate the same cookie at once
// (the server would see that as token theft and sign the user out everywhere).

let accessToken: string | null = null;

export const getAccessToken = (): string | null => accessToken;
export const setSession = (s: Pick<AuthSession, 'accessToken'>): void => {
  accessToken = s.accessToken;
};
export const clearSession = (): void => {
  accessToken = null;
};

export type SessionEvent = { type: 'refreshed'; user: User } | { type: 'expired' };
type Listener = (e: SessionEvent) => void;
const listeners = new Set<Listener>();

export function onSessionEvent(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
const emit = (e: SessionEvent) => listeners.forEach((l) => l(e));

// No interceptors here, so a failing refresh cannot trigger another refresh. Exported for tests.
export const bare = axios.create({ baseURL: API_BASE, withCredentials: true, timeout: 15_000 });

async function requestRefresh(): Promise<AuthSession | null> {
  try {
    const res = await bare.post<ApiSuccess<AuthSession>>('/auth/refresh');
    setSession(res.data.data);
    emit({ type: 'refreshed', user: res.data.data.user });
    return res.data.data;
  } catch (err) {
    // 401/403 means no valid session. Offline or 5xx does not, so keep the session and rethrow.
    if (isAxiosError(err) && (err.response?.status === 401 || err.response?.status === 403)) {
      clearSession();
      emit({ type: 'expired' });
      return null;
    }
    throw err;
  }
}

let inflight: Promise<AuthSession | null> | null = null;

/** Resolves `null` when there is no valid session. */
export function refreshSession(): Promise<AuthSession | null> {
  if (!inflight) {
    const run = () => requestRefresh();
    const locked =
      typeof navigator !== 'undefined' && navigator.locks
        ? navigator.locks.request('teampulse-refresh', run)
        : run();
    inflight = Promise.resolve(locked).finally(() => {
      inflight = null;
    });
  }
  return inflight;
}
