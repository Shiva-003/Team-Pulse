import { createHash, randomBytes } from 'node:crypto';
import type { CookieOptions, Response } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '../config';
import * as db from '../db/queries';
import type { AccessTokenPayload } from '../types/auth';

export const REFRESH_COOKIE = 'tp_refresh';

export interface PublicUser {
  id: string;
  email: string;
  fullName: string;
  role: AccessTokenPayload['role'];
  isActive: boolean;
  teamIds: string[];
  managedTeamIds: string[];
  teamNames: Record<string, string>;
}

export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

export function toPublicUser(u: db.UserRow, teams: db.UserTeams): PublicUser {
  return {
    id: u.id,
    email: u.email,
    fullName: u.full_name,
    role: u.role,
    isActive: u.is_active,
    teamIds: teams.memberIds,
    managedTeamIds: teams.managedIds,
    teamNames: teams.names,
  };
}

export function signAccessToken(user: PublicUser): string {
  const payload: AccessTokenPayload = {
    sub: user.id,
    role: user.role,
    name: user.fullName,
    teamIds: user.teamIds,
    managedTeamIds: user.managedTeamIds,
    teamNames: user.teamNames,
  };
  return jwt.sign(payload, config.JWT_ACCESS_SECRET, {
    algorithm: 'HS256',
    expiresIn: config.JWT_ACCESS_TTL_SECONDS,
  });
}

export function refreshCookieOptions(): CookieOptions {
  return {
    httpOnly: true,
    secure: config.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/api/auth', // only sent to the auth endpoints
    maxAge: config.JWT_REFRESH_TTL_DAYS * 24 * 60 * 60 * 1000,
  };
}

export function clearRefreshCookie(res: Response): void {
  const { maxAge: _maxAge, ...opts } = refreshCookieOptions();
  res.clearCookie(REFRESH_COOKIE, opts);
}

// Starts a session: new refresh token in a cookie, access token in the body.
export async function startSession(res: Response, user: db.UserRow) {
  const publicUser = toPublicUser(user, await db.getUserTeams(user.id));

  const refreshToken = randomBytes(48).toString('base64url');
  const expiresAt = new Date(Date.now() + config.JWT_REFRESH_TTL_DAYS * 24 * 60 * 60 * 1000);
  await db.insertRefreshToken(user.id, hashToken(refreshToken), expiresAt);
  res.cookie(REFRESH_COOKIE, refreshToken, refreshCookieOptions());

  return {
    accessToken: signAccessToken(publicUser),
    expiresIn: config.JWT_ACCESS_TTL_SECONDS,
    user: publicUser,
  };
}
