import type { Request, Response } from 'express';
import { z } from 'zod';
import * as db from '../db/queries';
import { deps } from '../deps';
import { streakView } from '../services/tracker.service';
import { ApiError } from '../utils/ApiError';
import { ApiResponse } from '../utils/ApiResponse';
import { toDay } from '../utils/dates';

const habitParam = z.object({ habitId: z.string().uuid() });

export async function listStreaks(req: Request, res: Response) {
  const today = toDay(deps.now());
  const rows = await db.listStreaks(req.user!.id);
  return ApiResponse.ok(res, rows.map((s) => streakView(s, today)));
}

export async function getStreak(req: Request, res: Response) {
  const { habitId } = habitParam.parse(req.params);
  const s = await db.getStreak(req.user!.id, habitId);
  if (!s) throw ApiError.notFound('No streak for this habit yet');
  return ApiResponse.ok(res, streakView(s, toDay(deps.now())));
}
