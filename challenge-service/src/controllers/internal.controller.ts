import type { Request, Response } from 'express';
import { z } from 'zod';
import * as db from '../db/queries';
import { deps } from '../deps';
import { newEvent } from '../events/publisher';
import type { ActivityCompleted, ChallengeEndingSoon } from '../events/types';
import { handleActivityCompleted } from '../services/progress.service';
import { activityTypeSchema } from '../types/domain';
import { ApiResponse } from '../utils/ApiResponse';
import { addDays, daysBetween, toDay } from '../utils/dates';
import { dateString } from '../utils/pagination';

const envelope = z.object({ id: z.string().min(1).max(100), type: z.string(), occurredAt: z.string(), data: z.unknown() });

const activityData = z.object({
  userId: z.string().uuid(),
  userName: z.string().max(200),
  teamIds: z.array(z.string().uuid()),
  habitId: z.string().uuid(),
  activityType: activityTypeSchema,
  completedOn: dateString,
  currentStreak: z.number().int().min(0),
});

// event intake from other services (needs the internal key)
export async function receiveEvent(req: Request, res: Response) {
  const ev = envelope.parse(req.body);
  if (ev.type !== 'ActivityCompleted') {
    return ApiResponse.ok(res, { ignored: true, type: ev.type }, undefined, 202);
  }
  const data = activityData.parse(ev.data);
  const result = await handleActivityCompleted({ id: ev.id, type: 'ActivityCompleted', occurredAt: ev.occurredAt, data } as ActivityCompleted);
  return ApiResponse.ok(res, result);
}

// days before the end date to remind people
const REMINDER_WINDOW_DAYS = 2;

// Daily reminder run, called by the reminder Lambda.
// The event id is fixed per challenge and person, so a re-run never notifies twice.
export async function runReminders(_req: Request, res: Response) {
  const today = toDay(deps.now());
  const rows = await db.listEndingSoon(today, addDays(today, REMINDER_WINDOW_DAYS));
  for (const r of rows) {
    const ev = newEvent<ChallengeEndingSoon>('ChallengeEndingSoon', {
      userId: r.user_id,
      challengeId: r.challenge_id,
      challengeTitle: r.title,
      endDate: r.end_date,
      daysLeft: daysBetween(today, r.end_date),
    });
    await deps.publisher.publish({ ...ev, id: `ending:${r.challenge_id}:${r.user_id}` });
  }
  return ApiResponse.ok(res, { reminders: rows.length });
}
