import type { ActivityType, DateString } from './common';

export type HabitScope = 'private' | 'team';

export interface Habit {
  id: string;
  ownerId: string;
  title: string;
  description: string;
  activityType: ActivityType;
  scope: HabitScope;
  teamId: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface NewHabit {
  title: string;
  description?: string;
  activityType: ActivityType;
  scope: HabitScope;
  teamId?: string;
}

export interface Goal {
  id: string;
  title: string;
  activityType: ActivityType | null;
  targetCount: number;
  startDate: DateString;
  endDate: DateString;
  createdAt: string;
  updatedAt: string;
}

export interface NewGoal {
  title: string;
  activityType?: ActivityType | null;
  targetCount: number;
  startDate: DateString;
  endDate: DateString;
}

export interface Activity {
  id: string;
  habitId: string;
  activityType: ActivityType;
  completedOn: DateString;
  createdAt: string;
}

export interface Streak {
  habitId: string;
  current: number;
  longest: number;
  lastCompletedOn: DateString;
  active: boolean;
}

/** Result of `POST /events/activity`. */
export interface CompletionResult {
  activity: Activity;
  streak: Streak;
  duplicate: boolean;
}
