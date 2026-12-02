import * as db from '../db/queries';
import { deps } from '../deps';
import { newEvent } from '../events/publisher';
import type { ActivityCompleted, StreakMilestone } from '../events/types';
import { isStreakActive, computeStreak, milestoneReached } from '../handlers/streak.handler';
import { logger } from '../logger';
import type { AuthUser } from '../types/auth';
import { ApiError } from '../utils/ApiError';
import { addDays, toDay } from '../utils/dates';

// back-fill up to 2 days; 1 day ahead covers time zones ahead of UTC
const MAX_BACKFILL_DAYS = 2;
const MAX_FUTURE_DAYS = 1;

export interface CompletionResult {
  activity: db.ActivityRow;
  streak: { current: number; longest: number; lastCompletedOn: string };
  duplicate: boolean;
}

export function assertAllowedDay(completedOn: string, now: Date): void {
  const today = toDay(now);
  if (completedOn > addDays(today, MAX_FUTURE_DAYS)) throw ApiError.badRequest('completedOn cannot be in the future');
  if (completedOn < addDays(today, -MAX_BACKFILL_DAYS)) {
    throw ApiError.badRequest(`completedOn cannot be more than ${MAX_BACKFILL_DAYS} days in the past`);
  }
}

export async function recordCompletion(
  user: AuthUser,
  input: { habitId: string; completedOn?: string },
  ctx: { authorization: string; requestId?: string },
): Promise<CompletionResult> {
  const now = deps.now();
  const completedOn = input.completedOn ?? toDay(now);
  assertAllowedDay(completedOn, now);

  // habit-service decides if this user can see (and complete) the habit
  const habit = await deps.habits.get(input.habitId, ctx.authorization, ctx.requestId);
  if (!habit) throw ApiError.notFound('Habit not found');
  if (!habit.isActive) throw ApiError.badRequest('This habit is archived');

  const inserted = await db.insertActivity({
    userId: user.id,
    habitId: habit.id,
    activityType: habit.activityType,
    completedOn,
    teamIds: user.teamIds,
  });

  if (!inserted) {
    // same user, habit and day: no new event, no streak change
    const existing = (await db.findActivity(user.id, habit.id, completedOn))!;
    const streak = await db.getStreak(user.id, habit.id);
    return {
      activity: existing,
      streak: {
        current: streak?.current_streak ?? 0,
        longest: streak?.longest_streak ?? 0,
        lastCompletedOn: streak?.last_completed_on ?? completedOn,
      },
      duplicate: true,
    };
  }

  const previous = await db.getStreak(user.id, habit.id);
  const state = computeStreak(await db.listCompletionDays(user.id, habit.id));
  await db.upsertStreak({
    userId: user.id,
    habitId: habit.id,
    current: state.current,
    longest: state.longest,
    lastCompletedOn: state.lastCompletedOn!,
  });

  // a publish failure must not fail the request (already stored)
  try {
    await deps.publisher.publish(
      newEvent<ActivityCompleted>('ActivityCompleted', {
        userId: user.id,
        userName: user.name,
        teamIds: user.teamIds,
        habitId: habit.id,
        activityType: habit.activityType,
        completedOn,
        currentStreak: state.current,
      }),
    );
    const milestone = milestoneReached(previous?.current_streak ?? 0, state.current);
    if (milestone) {
      await deps.publisher.publish(
        newEvent<StreakMilestone>('StreakMilestone', {
          userId: user.id,
          habitId: habit.id,
          habitTitle: habit.title,
          streak: milestone,
        }),
      );
    }
  } catch (err) {
    logger.error({ err, habitId: habit.id }, 'Failed to publish activity events');
  }

  return {
    activity: inserted,
    streak: { current: state.current, longest: state.longest, lastCompletedOn: state.lastCompletedOn! },
    duplicate: false,
  };
}

export const activityView = (a: db.ActivityRow) => ({
  id: a.id,
  habitId: a.habit_id,
  activityType: a.activity_type,
  completedOn: a.completed_on,
  createdAt: a.created_at,
});

export function streakView(s: db.StreakRow, today: string) {
  const active = isStreakActive(s.last_completed_on, today);
  // a lapsed streak shows as 0
  return {
    habitId: s.habit_id,
    current: active ? s.current_streak : 0,
    longest: s.longest_streak,
    lastCompletedOn: s.last_completed_on,
    active,
  };
}
