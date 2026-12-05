import type { Request, Response } from 'express';
import { z } from 'zod';
import { learnFromCompletion } from '../services/recommend.service';
import { activityTypeSchema } from '../types/domain';
import { ApiResponse } from '../utils/ApiResponse';

const envelope = z.object({
  id: z.string().min(1).max(100),
  type: z.string(),
  occurredAt: z.string().max(40),
  data: z.record(z.string(), z.unknown()),
});

const completed = z.object({
  userId: z.string().uuid(),
  habitId: z.string().uuid(),
  activityType: activityTypeSchema,
});

// Event intake from other services. Needs the internal key. Only ActivityCompleted is of interest.
export async function receiveEvent(req: Request, res: Response) {
  const ev = envelope.parse(req.body);
  if (ev.type !== 'ActivityCompleted') return ApiResponse.ok(res, { ignored: true, type: ev.type }, undefined, 202);
  const data = completed.parse(ev.data);
  const counted = await learnFromCompletion({ eventId: ev.id, occurredAt: ev.occurredAt, ...data });
  return ApiResponse.ok(res, { counted, duplicate: !counted });
}
