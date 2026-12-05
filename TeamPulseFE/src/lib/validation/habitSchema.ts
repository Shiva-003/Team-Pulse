import { z } from 'zod';
import { ACTIVITY_TYPES } from '$lib/types/common';
import { isValidDay } from '$lib/utils/date';

const title = z.string().trim().min(1, 'Enter a title').max(120, 'Keep the title under 120 characters');
const day = z.string().refine(isValidDay, 'Pick a valid date');
const activityType = z.enum(ACTIVITY_TYPES, { message: 'Choose an activity type' });

export const habitSchema = z
  .object({
    title,
    description: z.string().trim().max(1000, 'Keep the description under 1000 characters').default(''),
    activityType,
    scope: z.enum(['private', 'team']).default('private'),
    teamId: z.string().uuid().optional(),
  })
  .refine((v) => (v.scope === 'team') === (v.teamId !== undefined), {
    message: 'Choose a team for a team habit',
    path: ['teamId'],
  });

export const goalSchema = z
  .object({
    title,
    activityType: activityType.nullable().optional(),
    targetCount: z
      .number({ message: 'Enter a number' })
      .int('Use a whole number')
      .min(1, 'At least 1')
      .max(10000, 'At most 10000'),
    startDate: day,
    endDate: day,
  })
  .refine((v) => v.endDate >= v.startDate, {
    message: 'End date must be on or after the start date',
    path: ['endDate'],
  });

export type HabitInput = z.infer<typeof habitSchema>;
export type GoalInput = z.infer<typeof goalSchema>;
