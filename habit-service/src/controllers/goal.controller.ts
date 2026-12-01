import type { Request, Response } from 'express';
import * as db from '../db/queries';
import { goalView } from '../services/habit.service';
import { ApiError } from '../utils/ApiError';
import { ApiResponse } from '../utils/ApiResponse';
import { paginate } from '../utils/pagination';
import { createGoalSchema, idParam, updateGoalSchema } from '../validation/schemas';

// Goals are private: owner only, not even admins.
async function loadOwned(req: Request) {
  const { id } = idParam.parse(req.params);
  const goal = await db.findGoal(id);
  if (!goal || goal.owner_id !== req.user!.id) throw ApiError.notFound('Goal not found');
  return goal;
}

export async function listGoals(req: Request, res: Response) {
  const { page, pageSize, limit, offset } = paginate(req.query);
  const { rows, total } = await db.listGoals(req.user!.id, limit, offset);
  return ApiResponse.ok(res, { items: rows.map(goalView), page, pageSize, total });
}

export async function getGoal(req: Request, res: Response) {
  return ApiResponse.ok(res, goalView(await loadOwned(req)));
}

export async function createGoal(req: Request, res: Response) {
  const input = createGoalSchema.parse(req.body);
  const goal = await db.createGoal({
    ownerId: req.user!.id,
    title: input.title,
    activityType: input.activityType ?? null,
    targetCount: input.targetCount,
    startDate: input.startDate,
    endDate: input.endDate,
  });
  return ApiResponse.created(res, goalView(goal));
}

export async function updateGoal(req: Request, res: Response) {
  const goal = await loadOwned(req);
  const patch = updateGoalSchema.parse(req.body);
  // check the dates after merging with the saved goal
  const start = patch.startDate ?? goal.start_date;
  const end = patch.endDate ?? goal.end_date;
  if (end < start) throw ApiError.badRequest('endDate must be on or after startDate');
  const updated = await db.updateGoal(goal.id, patch);
  if (!updated) throw ApiError.notFound('Goal not found');
  return ApiResponse.ok(res, goalView(updated));
}

export async function deleteGoal(req: Request, res: Response) {
  const goal = await loadOwned(req);
  await db.deleteGoal(goal.id);
  return ApiResponse.ok(res, { id: goal.id, deleted: true });
}
