import bcrypt from 'bcryptjs';
import type { Request, Response } from 'express';
import * as db from '../db/queries';
import { clearRefreshCookie, startSession, toPublicUser } from '../services/auth.service';
import { ApiError } from '../utils/ApiError';
import { ApiResponse } from '../utils/ApiResponse';
import { profileUpdateSchema } from '../validation/schemas';

// Changing the password signs out all other sessions.
export async function updateProfile(req: Request, res: Response) {
  const input = profileUpdateSchema.parse(req.body);
  const current = await db.findUserById(req.user!.id);
  if (!current || !current.is_active) throw ApiError.unauthorized();

  const patch: db.UserPatch = {};
  if (input.fullName !== undefined) patch.fullName = input.fullName;

  const changingPassword = input.newPassword !== undefined;
  if (changingPassword) {
    if (!(await bcrypt.compare(input.currentPassword!, current.password_hash))) {
      throw ApiError.badRequest('Current password is incorrect');
    }
    patch.passwordHash = await bcrypt.hash(input.newPassword!, 10);
  }

  const updated = await db.updateUser(current.id, patch);
  if (!updated) throw ApiError.notFound('User not found');

  if (changingPassword) {
    await db.revokeAllRefreshTokens(updated.id);
    clearRefreshCookie(res);
    return ApiResponse.ok(res, await startSession(res, updated), 'Password changed');
  }

  return ApiResponse.ok(res, toPublicUser(updated, await db.getUserTeams(updated.id)));
}
