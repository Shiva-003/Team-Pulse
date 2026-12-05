import type { User } from './user';

/** Response of `/auth/login` and `/auth/refresh`. The refresh token itself is an httpOnly cookie. */
export interface AuthSession {
  accessToken: string;
  /** access token lifetime in seconds */
  expiresIn: number;
  user: User;
}

export interface LoginCredentials {
  email: string;
  password: string;
}

export type AuthStatus = 'unknown' | 'authenticated' | 'anonymous';
