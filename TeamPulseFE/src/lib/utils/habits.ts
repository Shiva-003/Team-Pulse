import type { Goal, Habit } from '$lib/types/habit';
import type { User } from '$lib/types/user';
import { daysBetween } from './date';
import { ratio } from './formatters';

/** Your own habits, or a team habit of a team you belong to. Managers and admins only observe team habits. */
export function canCompleteHabit(habit: Habit, user: Pick<User, 'id' | 'teamIds'>): boolean {
  if (!habit.isActive) return false;
  if (habit.ownerId === user.id) return true;
  return habit.scope === 'team' && habit.teamId !== null && user.teamIds.includes(habit.teamId);
}

/** Owners edit their habits; admins may also edit team habits (never someone's private habit). */
export function canEditHabit(habit: Habit, user: Pick<User, 'id' | 'role'>): boolean {
  if (habit.ownerId === user.id) return true;
  return user.role === 'admin' && habit.scope === 'team';
}

export type GoalState = 'upcoming' | 'active' | 'achieved' | 'missed';

export interface GoalProgress {
  /** 0..1 */
  ratio: number;
  completed: number;
  remaining: number;
  state: GoalState;
  /** days left including today, 0 once the goal is over */
  daysLeft: number;
}

export function goalProgress(goal: Goal, completed: number, today: string): GoalProgress {
  const remaining = Math.max(0, goal.targetCount - completed);
  const achieved = completed >= goal.targetCount;
  let state: GoalState;
  if (achieved) state = 'achieved';
  else if (today < goal.startDate) state = 'upcoming';
  else if (today > goal.endDate) state = 'missed';
  else state = 'active';
  let daysLeft = 0;
  if (today <= goal.endDate) {
    const from = today < goal.startDate ? goal.startDate : today;
    daysLeft = daysBetween(from, goal.endDate) + 1;
  }
  return { ratio: ratio(completed, goal.targetCount), completed, remaining, state, daysLeft };
}
