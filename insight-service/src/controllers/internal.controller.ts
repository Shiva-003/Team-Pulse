import type { Request, Response } from 'express';
import { z } from 'zod';
import { deps } from '../deps';
import { activityTypeSchema } from '../types/domain';
import { ApiResponse } from '../utils/ApiResponse';
import { dateString } from '../utils/pagination';

const envelope = z.object({ id: z.string().min(1).max(100), type: z.string(), occurredAt: z.string(), data: z.unknown() });

const activityData = z.object({
  userId: z.string().uuid(),
  teamIds: z.array(z.string().uuid()).max(20),
  activityType: activityTypeSchema,
  completedOn: dateString,
});

// Adds ActivityCompleted events to the aggregates (deduped on the event id).
// Called by other services only, needs the internal key.
export async function receiveEvent(req: Request, res: Response) {
  const ev = envelope.parse(req.body);
  if (ev.type !== 'ActivityCompleted') {
    return ApiResponse.ok(res, { ignored: true, type: ev.type }, undefined, 202);
  }
  const data = activityData.parse(ev.data);
  const recorded = await deps.store.recordActivity({ eventId: ev.id, ...data });
  return ApiResponse.ok(res, { duplicate: !recorded });
}
