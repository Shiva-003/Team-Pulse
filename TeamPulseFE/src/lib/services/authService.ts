import type { AuthSession, LoginCredentials } from '$lib/types/auth';
import type { User } from '$lib/types/user';
import { api } from './apiClient';
import { clearSession, refreshSession, setSession } from './session';

export const authService = {
  async login(credentials: LoginCredentials): Promise<AuthSession> {
    const session = await api.post<AuthSession>('/auth/login', credentials, { skipAuthRefresh: true });
    setSession(session);
    return session;
  },

  // The local session is dropped even if the server cannot be reached.
  async logout(): Promise<void> {
    try {
      await api.post('/auth/logout', undefined, { skipAuthRefresh: true });
    } finally {
      clearSession();
    }
  },

  // `null` means signed out.
  restore(): Promise<AuthSession | null> {
    return refreshSession();
  },

  me: () => api.get<User>('/auth/me'),

  // A password change returns a new session, so its token must replace the old one.
  async updateProfile(body: {
    fullName?: string;
    currentPassword?: string;
    newPassword?: string;
  }): Promise<User> {
    const result = await api.patch<User | AuthSession>('/auth/profile', body);
    if ('accessToken' in result) {
      setSession(result);
      return result.user;
    }
    return result;
  },
};
