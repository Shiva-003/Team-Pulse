import { z } from 'zod';
import { ACTIVITY_TYPES } from '$lib/types/common';
import { daysBetween, isValidDay } from '$lib/utils/date';

const MAX_DAYS = 366;
const day = z.string().refine(isValidDay, 'Pick a valid date');

export const badgeRuleSchema = z.object({
  name: z.string().trim().min(1, 'Name the badge').max(60, 'Keep the name under 60 characters'),
  metric: z.enum(['completions', 'streak']),
  threshold: z
    .number({ message: 'Enter a number' })
    .int('Use a whole number')
    .min(1, 'At least 1')
    .max(10000, 'At most 10000'),
});

export const challengeSchema = z
  .object({
    title: z.string().trim().min(1, 'Enter a title').max(120, 'Keep the title under 120 characters'),
    description: z.string().trim().max(2000, 'Keep the description under 2000 characters').default(''),
    activityType: z.enum(ACTIVITY_TYPES).nullable().optional(),
    startDate: day,
    endDate: day,
    teamId: z.string().uuid().nullable().optional(),
    badgeRules: z.array(badgeRuleSchema).max(10, 'At most 10 badges').default([]),
  })
  .refine((v) => v.endDate >= v.startDate, {
    message: 'End date must be on or after the start date',
    path: ['endDate'],
  })
  .refine((v) => daysBetween(v.startDate, v.endDate) < MAX_DAYS, {
    message: `A challenge can last at most ${MAX_DAYS} days`,
    path: ['endDate'],
  })
  .refine((v) => new Set(v.badgeRules.map((r) => r.name.toLowerCase())).size === v.badgeRules.length, {
    message: 'Badge names must be unique',
    path: ['badgeRules'],
  });

/** Only presentation fields and the end date can change once a challenge exists. */
export const challengeEditSchema = z.object({
  title: z.string().trim().min(1, 'Enter a title').max(120, 'Keep the title under 120 characters'),
  description: z.string().trim().max(2000, 'Keep the description under 2000 characters'),
  endDate: day,
});

export type ChallengeInput = z.infer<typeof challengeSchema>;
