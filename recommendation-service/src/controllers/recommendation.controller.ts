import type { Request, Response } from 'express';
import { z } from 'zod';
import * as service from '../services/recommend.service';
import { ApiResponse } from '../utils/ApiResponse';

// getTimezoneOffset() of the browser: UTC minus local time, in minutes
const tz = z.coerce.number().int().min(-840).max(840).multipleOf(15).default(0);
const habitParam = z.object({ habitId: z.string().uuid() });

export async function list(req: Request, res: Response) {
  const { tzOffsetMinutes } = z.object({ tzOffsetMinutes: tz }).parse(req.query);
  return ApiResponse.ok(res, await service.recommendationsFor(req.user!.id, tzOffsetMinutes));
}

export async function accept(req: Request, res: Response) {
  const { habitId } = habitParam.parse(req.params);
  const { tzOffsetMinutes } = z.object({ tzOffsetMinutes: tz }).parse(req.body ?? {});
  return ApiResponse.ok(res, await service.accept(req.user!.id, habitId, tzOffsetMinutes));
}

export async function dismiss(req: Request, res: Response) {
  const { habitId } = habitParam.parse(req.params);
  await service.dismiss(req.user!.id, habitId);
  return ApiResponse.ok(res, { habitId, dismissed: true });
}
