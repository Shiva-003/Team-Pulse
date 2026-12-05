import type { ActivityType } from './common';

/** A suggested reminder time for one habit, worked out from when the person usually completes it. */
export interface Recommendation {
  habitId: string;
  activityType: ActivityType;
  /** "HH:MM", local time */
  windowStart: string;
  windowEnd: string;
  suggestedTime: string;
  /** completions inside the window, out of all completions */
  basedOn: number;
  outOf: number;
  confidence: number;
  status: 'pending' | 'accepted';
  /** the time the person accepted, or null while pending */
  reminderTime: string | null;
  reason: string;
}

/** A habit that does not have enough completions yet. */
export interface LearningHabit {
  habitId: string;
  activityType: ActivityType;
  have: number;
  need: number;
}

export interface RecommendationList {
  items: Recommendation[];
  learning: LearningHabit[];
}
