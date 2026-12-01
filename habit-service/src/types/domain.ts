import { z } from 'zod';

export const ACTIVITY_TYPES = ['exercise', 'hydration', 'sleep', 'nutrition', 'mindfulness', 'steps', 'other'] as const;
export type ActivityType = (typeof ACTIVITY_TYPES)[number];
export const activityTypeSchema = z.enum(ACTIVITY_TYPES);

// Fewer contributors than this and team aggregates stay hidden (privacy)
export const MIN_GROUP_SIZE = 5;

export const STREAK_MILESTONES = [3, 7, 14, 30, 60, 100] as const;
