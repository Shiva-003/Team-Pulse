import { STREAK_MILESTONES } from '../types/domain';
import { addDays, daysBetween } from '../utils/dates';

// streak logic (pure functions)

export interface StreakState {
  current: number; // length of the run ending at lastCompletedOn
  longest: number;
  lastCompletedOn: string | null;
}

// works from all completion days, so back-filled days are fine
export function computeStreak(days: string[]): StreakState {
  const sorted = [...new Set(days)].sort();
  if (sorted.length === 0) return { current: 0, longest: 0, lastCompletedOn: null };

  let longest = 1;
  let run = 1;
  for (let i = 1; i < sorted.length; i++) {
    run = daysBetween(sorted[i - 1]!, sorted[i]!) === 1 ? run + 1 : 1;
    longest = Math.max(longest, run);
  }
  return { current: run, longest, lastCompletedOn: sorted[sorted.length - 1]! };
}

// active if the last completion was today or yesterday, otherwise it lapsed
export function isStreakActive(lastCompletedOn: string | null, today: string): boolean {
  if (!lastCompletedOn) return false;
  return lastCompletedOn >= addDays(today, -1);
}

// highest milestone newly reached by this completion, if any
export function milestoneReached(previousCurrent: number, newCurrent: number): number | null {
  let reached: number | null = null;
  for (const m of STREAK_MILESTONES) {
    if (previousCurrent < m && newCurrent >= m) reached = m;
  }
  return reached;
}
