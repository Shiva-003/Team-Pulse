import type { Request, Response } from 'express';
import { z } from 'zod';
import * as db from '../db/queries';
import { activityView, recordCompletion } from '../services/tracker.service';
import { activityTypeSchema } from '../types/domain';
import { ApiResponse } from '../utils/ApiResponse';
import { dateString, paginate } from '../utils/pagination';

const completeSchema = z.object({ habitId: z.string().uuid(), completedOn: dateString.optional() });

const listQuery = z
  .object({
    from: dateString.optional(),
    to: dateString.optional(),
    activityType: activityTypeSchema.optional(),
    habitId: z.string().uuid().optional(),
  })
  .refine((v) => !v.from || !v.to || v.from <= v.to, { message: 'from must not be after to', path: ['from'] });

// 201 when new, 200 when it was already recorded
export async function complete(req: Request, res: Response) {
  const input = completeSchema.parse(req.body);
  const result = await recordCompletion(req.user!, input, {
    authorization: req.headers.authorization!,
    requestId: req.requestId,
  });
  const body = { activity: activityView(result.activity), streak: result.streak, duplicate: result.duplicate };
  if (result.duplicate) return ApiResponse.ok(res, body, 'Already recorded');
  return ApiResponse.created(res, body);
}

// the caller's own completions only
export async function list(req: Request, res: Response) {
  const filter = listQuery.parse(req.query);
  const { page, pageSize, limit, offset } = paginate(req.query);
  const { rows, total } = await db.listActivities({ userId: req.user!.id, ...filter, limit, offset });
  return ApiResponse.ok(res, { items: rows.map(activityView), page, pageSize, total });
}
