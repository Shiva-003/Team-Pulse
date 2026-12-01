import bcrypt from 'bcryptjs';
import type { Request, Response } from 'express';
import * as db from '../db/queries';
import { toPublicUser } from '../services/auth.service';
import { ApiError } from '../utils/ApiError';
import { ApiResponse } from '../utils/ApiResponse';
import { paginate } from '../utils/pagination';
import { createUserSchema, idParam, listUsersQuery, updateUserSchema } from '../validation/schemas';

const view = (u: db.UserRow) => ({
  id: u.id,
  email: u.email,
  fullName: u.full_name,
  role: u.role,
  isActive: u.is_active,
  createdAt: u.created_at,
});

export async function listUsers(req: Request, res: Response) {
  const { role, q } = listUsersQuery.parse(req.query);
  const { page, pageSize, limit, offset } = paginate(req.query);
  const { rows, total } = await db.listUsers({ role, search: q, limit, offset });
  return ApiResponse.ok(res, { items: rows.map(view), page, pageSize, total });
}

export async function createUser(req: Request, res: Response) {
  const input = createUserSchema.parse(req.body);
  try {
    const user = await db.createUser({
      email: input.email,
      fullName: input.fullName,
      role: input.role,
      passwordHash: await bcrypt.hash(input.password, 10),
    });
    for (const teamId of input.teamIds ?? []) {
      if (!(await db.findTeam(teamId))) throw ApiError.badRequest(`Team not found: ${teamId}`);
      await db.addMember(teamId, user.id);
    }
    return ApiResponse.created(res, view(user));
  } catch (err) {
    if (db.isUniqueViolation(err)) throw ApiError.conflict('A user with this email already exists');
    throw err;
  }
}

export async function updateUser(req: Request, res: Response) {
  const { id } = idParam.parse(req.params);
  const input = updateUserSchema.parse(req.body);

  // an admin cannot lock themselves out or demote themselves
  if (id === req.user!.id) {
    const deactivating = input.isActive === false;
    const demoting = input.role !== undefined && input.role !== 'admin';
    if (deactivating || demoting) throw ApiError.badRequest('You cannot deactivate or demote your own account');
  }

  const patch: db.UserPatch = {
    fullName: input.fullName,
    role: input.role,
    isActive: input.isActive,
    passwordHash: input.password ? await bcrypt.hash(input.password, 10) : undefined,
  };
  const updated = await db.updateUser(id, patch);
  if (!updated) throw ApiError.notFound('User not found');

  // deactivating or resetting the password ends existing sessions
  if (input.isActive === false || input.password) await db.revokeAllRefreshTokens(id);
  return ApiResponse.ok(res, view(updated));
}

export async function getUser(req: Request, res: Response) {
  const { id } = idParam.parse(req.params);
  const user = await db.findUserById(id);
  if (!user) throw ApiError.notFound('User not found');
  return ApiResponse.ok(res, toPublicUser(user, await db.getUserTeams(id)));
}
