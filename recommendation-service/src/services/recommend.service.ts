import * as db from '../db/queries';
import type { ActivityType } from '../types/domain';
import { ApiError } from '../utils/ApiError';
import { analyse, MIN_SAMPLES, slotOf, type TimingAnalysis } from './timing';

// A dismissed suggestion stays hidden for this long, then may come back with fresher data.
export const DISMISS_DAYS = 14;

export interface Recommendation extends TimingAnalysis {
  habitId: string;
  activityType: string;
  status: 'pending' | 'accepted';
  reminderTime: string | null; // the time the person accepted (accepted only)
  reason: string;
}

export interface Learning {
  habitId: string;
  activityType: string;
  have: number;
  need: number;
}

export interface Result {
  items: Recommendation[];
  learning: Learning[];
}

const reasonOf = (a: TimingAnalysis) =>
  `You complete this between ${a.windowStart} and ${a.windowEnd} in ${a.basedOn} of your ${a.outOf} logged completions, so ${a.suggestedTime} is a good time for a reminder.`;

/** Counts one completion event. Returns false for repeats. */
export async function learnFromCompletion(e: {
  eventId: string;
  occurredAt: string;
  userId: string;
  habitId: string;
  activityType: ActivityType;
}): Promise<boolean> {
  const when = new Date(e.occurredAt);
  if (Number.isNaN(when.getTime())) throw ApiError.badRequest('occurredAt is not a valid timestamp');
  return db.recordCompletion({
    eventId: e.eventId,
    userId: e.userId,
    habitId: e.habitId,
    activityType: e.activityType,
    slot: slotOf(when),
  });
}

/** Suggestions for one person. Only ever built from that person's own completions. */
export async function recommendationsFor(userId: string, tzOffsetMinutes: number): Promise<Result> {
  const [timings, decisions] = await Promise.all([db.listTimings(userId), db.listDecisions(userId)]);
  const decisionOf = new Map(decisions.map((d) => [d.habit_id, d]));
  const items: Recommendation[] = [];
  const learning: Learning[] = [];

  for (const t of timings) {
    const analysis = analyse(t.buckets, tzOffsetMinutes);
    if (!analysis) {
      if (t.total < MIN_SAMPLES) {
        learning.push({ habitId: t.habit_id, activityType: t.activity_type, have: t.total, need: MIN_SAMPLES });
      }
      continue;
    }
    const decision = decisionOf.get(t.habit_id);
    if (decision?.status === 'dismissed') {
      const ageDays = (Date.now() - new Date(decision.decided_at).getTime()) / 86_400_000;
      if (ageDays < DISMISS_DAYS) continue;
    }
    const accepted = decision?.status === 'accepted';
    items.push({
      habitId: t.habit_id,
      activityType: t.activity_type,
      ...analysis,
      status: accepted ? 'accepted' : 'pending',
      reminderTime: accepted ? (decision?.reminder_time ?? analysis.suggestedTime) : null,
      reason: reasonOf(analysis),
    });
  }
  return { items, learning };
}

export async function accept(userId: string, habitId: string, tzOffsetMinutes: number): Promise<Recommendation> {
  const timing = await db.getTiming(userId, habitId);
  const analysis = timing ? analyse(timing.buckets, tzOffsetMinutes) : null;
  if (!timing || !analysis) throw ApiError.notFound('There is no recommendation for this habit yet');
  await db.saveDecision(userId, habitId, 'accepted', analysis.suggestedTime);
  return {
    habitId,
    activityType: timing.activity_type,
    ...analysis,
    status: 'accepted',
    reminderTime: analysis.suggestedTime,
    reason: reasonOf(analysis),
  };
}

export async function dismiss(userId: string, habitId: string): Promise<void> {
  if (!(await db.getTiming(userId, habitId))) throw ApiError.notFound('There is no recommendation for this habit yet');
  await db.saveDecision(userId, habitId, 'dismissed', null);
}
