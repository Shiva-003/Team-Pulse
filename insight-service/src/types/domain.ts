import { z } from 'zod';

export const ACTIVITY_TYPES = ['exercise', 'hydration', 'sleep', 'nutrition', 'mindfulness', 'steps', 'other'] as const;
export type ActivityType = (typeof ACTIVITY_TYPES)[number];
export const activityTypeSchema = z.enum(ACTIVITY_TYPES);

// minimum distinct contributors before a team aggregate is shown to a manager.
// Default 1: results show as soon as one person has logged activity. Set MIN_GROUP_SIZE=5 to hide small teams.
export const MIN_GROUP_SIZE = Math.max(1, Math.floor(Number(process.env.MIN_GROUP_SIZE)) || 1);
