import type { Request, Response } from 'express';
import * as db from '../db/queries';
import { canCreateInTeam, canModify, canView, habitView } from '../services/habit.service';
import { ApiError } from '../utils/ApiError';
import { ApiResponse } from '../utils/ApiResponse';
import { paginate } from '../utils/pagination';
import { createHabitSchema, idParam, listHabitsQuery, updateHabitSchema } from '../validation/schemas';

// Returns 404 (not 403) if the user may not view the habit, so it stays hidden.
async function loadVisible(req: Request) {
  const { id } = idParam.parse(req.params);
  const habit = await db.findHabit(id);
  if (!habit || !canView(habit, req.user!)) throw ApiError.notFound('Habit not found');
  return habit;
}

export async function listHabits(req: Request, res: Response) {
  const u = req.user!;
  const filter = listHabitsQuery.parse(req.query);
  const { page, pageSize, limit, offset } = paginate(req.query);
  const { rows, total } = await db.listHabits({
    viewerId: u.id,
    teamIds: [...new Set([...u.teamIds, ...u.managedTeamIds])],
    allTeams: u.role === 'admin',
    ...filter,
    limit,
    offset,
  });
  return ApiResponse.ok(res, { items: rows.map(habitView), page, pageSize, total });
}

export async function getHabit(req: Request, res: Response) {
  return ApiResponse.ok(res, habitView(await loadVisible(req)));
}

export async function createHabit(req: Request, res: Response) {
  const u = req.user!;
  const input = createHabitSchema.parse(req.body);
  if (input.scope === 'team' && !canCreateInTeam(input.teamId!, u)) {
    throw ApiError.forbidden('You are not a member of that team');
  }
  const habit = await db.createHabit({
    ownerId: u.id,
    title: input.title,
    description: input.description,
    activityType: input.activityType,
    scope: input.scope,
    teamId: input.scope === 'team' ? input.teamId! : null,
  });
  return ApiResponse.created(res, habitView(habit));
}

export async function updateHabit(req: Request, res: Response) {
  const habit = await loadVisible(req);
  if (!canModify(habit, req.user!)) throw ApiError.forbidden('Only the owner can change this habit');
  const patch = updateHabitSchema.parse(req.body);
  const updated = await db.updateHabit(habit.id, patch);
  if (!updated) throw ApiError.notFound('Habit not found');
  return ApiResponse.ok(res, habitView(updated));
}

export async function deleteHabit(req: Request, res: Response) {
  const habit = await loadVisible(req);
  if (!canModify(habit, req.user!)) throw ApiError.forbidden('Only the owner can delete this habit');
  await db.deleteHabit(habit.id);
  return ApiResponse.ok(res, { id: habit.id, deleted: true });
}
