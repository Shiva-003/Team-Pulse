import { z } from 'zod';

export const ACTIVITY_TYPES = ['exercise', 'hydration', 'sleep', 'nutrition', 'mindfulness', 'steps', 'other'] as const;
export type ActivityType = (typeof ACTIVITY_TYPES)[number];
export const activityTypeSchema = z.enum(ACTIVITY_TYPES);
