import type { Request, Response } from 'express';
import { z } from 'zod';
import { EVENT_TYPES, type DomainEvent } from '../events/types';
import { handleEvent } from '../services/notify.service';
import { ApiResponse } from '../utils/ApiResponse';

const envelope = z.object({
  id: z.string().min(1).max(100),
  type: z.string(),
  occurredAt: z.string(),
  data: z.record(z.string(), z.unknown()),
});

const uuid = z.string().uuid();
const dataSchemas = {
  StreakMilestone: z.object({ userId: uuid, habitId: uuid, habitTitle: z.string().max(200), streak: z.number().int().positive() }),
  BadgeAwarded: z.object({ userId: uuid, challengeId: uuid, challengeTitle: z.string().max(200), badgeName: z.string().max(100) }),
  ChallengeCreated: z.object({
    challengeId: uuid,
    title: z.string().max(200),
    teamId: uuid.nullable(),
    startDate: z.string(),
    endDate: z.string(),
  }),
  ChallengeEndingSoon: z.object({
    userId: uuid,
    challengeId: uuid,
    challengeTitle: z.string().max(200),
    endDate: z.string(),
    daysLeft: z.number().int().min(0),
  }),
} as const;

// Event intake from other services. Needs the internal key.
export async function receiveEvent(req: Request, res: Response) {
  const ev = envelope.parse(req.body);
  const schema = dataSchemas[ev.type as keyof typeof dataSchemas];
  if (!schema || !EVENT_TYPES.includes(ev.type as DomainEvent['type'])) {
    return ApiResponse.ok(res, { ignored: true, type: ev.type }, undefined, 202);
  }
  const data = schema.parse(ev.data);
  const result = await handleEvent({ id: ev.id, type: ev.type, occurredAt: ev.occurredAt, data } as DomainEvent);
  return ApiResponse.ok(res, result);
}
