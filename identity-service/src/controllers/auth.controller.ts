import bcrypt from 'bcryptjs';
import type { Request, Response } from 'express';
import * as db from '../db/queries';
import { clearRefreshCookie, hashToken, REFRESH_COOKIE, startSession, toPublicUser } from '../services/auth.service';
import { ApiError } from '../utils/ApiError';
import { ApiResponse } from '../utils/ApiResponse';
import { loginSchema } from '../validation/schemas';

// Used when the email is unknown, so timing does not show which emails exist.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 10);

export async function login(req: Request, res: Response) {
  const { email, password } = loginSchema.parse(req.body);
  const user = await db.findUserByEmail(email);
  const ok = await bcrypt.compare(password, user?.password_hash ?? DUMMY_HASH);
  if (!user || !ok || !user.is_active) throw ApiError.unauthorized('Invalid email or password');
  return ApiResponse.ok(res, await startSession(res, user));
}

// Rotates the refresh token. Reusing an old token revokes all of them (possible theft).
export async function refresh(req: Request, res: Response) {
  const token = req.cookies?.[REFRESH_COOKIE] as string | undefined;
  if (!token) throw ApiError.unauthorized('No refresh token');

  const row = await db.findRefreshToken(hashToken(token));
  if (!row) {
    clearRefreshCookie(res);
    throw ApiError.unauthorized('Invalid refresh token');
  }
  if (row.revoked_at) {
    await db.revokeAllRefreshTokens(row.user_id);
    clearRefreshCookie(res);
    throw ApiError.unauthorized('Refresh token reuse detected');
  }
  if (row.expires_at.getTime() <= Date.now()) {
    clearRefreshCookie(res);
    throw ApiError.unauthorized('Refresh token expired');
  }

  const user = await db.findUserById(row.user_id);
  if (!user || !user.is_active) {
    clearRefreshCookie(res);
    throw ApiError.unauthorized('Account is not active');
  }
  // two requests with the same token: only one can win
  if (!(await db.revokeRefreshToken(row.id))) throw ApiError.unauthorized('Refresh token already used');

  return ApiResponse.ok(res, await startSession(res, user));
}

export async function logout(req: Request, res: Response) {
  const token = req.cookies?.[REFRESH_COOKIE] as string | undefined;
  if (token) {
    const row = await db.findRefreshToken(hashToken(token));
    if (row) await db.revokeRefreshToken(row.id);
  }
  clearRefreshCookie(res);
  return ApiResponse.ok(res, { loggedOut: true });
}

export async function me(req: Request, res: Response) {
  const user = await db.findUserById(req.user!.id);
  if (!user || !user.is_active) throw ApiError.unauthorized('Account is not active');
  return ApiResponse.ok(res, toPublicUser(user, await db.getUserTeams(user.id)));
}
