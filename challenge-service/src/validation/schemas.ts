import { z } from 'zod';
import { activityTypeSchema } from '../types/domain';
import { dateString } from '../utils/pagination';

const title = z.string().trim().min(1).max(120);
const MAX_DAYS = 366;
const daysBetween = (a: string, b: string) => (Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000;

export const badgeRuleSchema = z.object({
  name: z.string().trim().min(1).max(60),
  metric: z.enum(['completions', 'streak']),
  threshold: z.number().int().min(1).max(10000),
});

export const createChallengeSchema = z
  .object({
    title,
    description: z.string().trim().max(2000).default(''),
    activityType: activityTypeSchema.nullable().optional(),
    startDate: dateString,
    endDate: dateString,
    teamId: z.string().uuid().nullable().optional(),
    badgeRules: z.array(badgeRuleSchema).max(10).default([]),
  })
  .refine((v) => v.endDate >= v.startDate, { message: 'endDate must be on or after startDate', path: ['endDate'] })
  .refine((v) => daysBetween(v.startDate, v.endDate) < MAX_DAYS, { message: `A challenge can last at most ${MAX_DAYS} days`, path: ['endDate'] })
  .refine((v) => new Set(v.badgeRules.map((r) => r.name.toLowerCase())).size === v.badgeRules.length, {
    message: 'Badge names must be unique',
    path: ['badgeRules'],
  });

// only title, description and end date can change after creation
export const updateChallengeSchema = z
  .object({ title: title.optional(), description: z.string().trim().max(2000).optional(), endDate: dateString.optional() })
  .strict()
  .refine((v) => Object.keys(v).length > 0, { message: 'Nothing to update' });

export const listChallengesQuery = z.object({
  status: z.enum(['upcoming', 'active', 'completed']).optional(),
  activityType: activityTypeSchema.optional(),
});

export const joinSchema = z.object({ teamId: z.string().uuid().optional() }).default({});
export const leaderboardQuery = z.object({ view: z.enum(['individual', 'team']).optional() });
export const idParam = z.object({ id: z.string().uuid() });
