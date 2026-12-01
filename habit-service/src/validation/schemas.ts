import { z } from 'zod';
import { activityTypeSchema } from '../types/domain';
import { dateString } from '../utils/pagination';

const title = z.string().trim().min(1).max(120);
const bool = z.enum(['true', 'false']).transform((v) => v === 'true');

export const createHabitSchema = z
  .object({
    title,
    description: z.string().trim().max(1000).default(''),
    activityType: activityTypeSchema,
    scope: z.enum(['private', 'team']).default('private'),
    teamId: z.string().uuid().optional(),
  })
  .refine((v) => (v.scope === 'team') === (v.teamId !== undefined), {
    message: 'teamId is required for team habits and not allowed for private ones',
    path: ['teamId'],
  });

// scope and teamId cannot change after creation, that would expose or hide data
export const updateHabitSchema = z
  .object({
    title: title.optional(),
    description: z.string().trim().max(1000).optional(),
    activityType: activityTypeSchema.optional(),
    isActive: z.boolean().optional(),
  })
  .strict()
  .refine((v) => Object.keys(v).length > 0, { message: 'Nothing to update' });

export const listHabitsQuery = z.object({
  activityType: activityTypeSchema.optional(),
  scope: z.enum(['private', 'team']).optional(),
  isActive: bool.optional(),
});

const goalBase = z.object({
  title,
  activityType: activityTypeSchema.nullable().optional(),
  targetCount: z.number().int().min(1).max(10000),
  startDate: dateString,
  endDate: dateString,
});

export const createGoalSchema = goalBase.refine((v) => v.endDate >= v.startDate, {
  message: 'endDate must be on or after startDate',
  path: ['endDate'],
});

export const updateGoalSchema = goalBase
  .partial()
  .strict()
  .refine((v) => Object.keys(v).length > 0, { message: 'Nothing to update' })
  .refine((v) => !v.startDate || !v.endDate || v.endDate >= v.startDate, {
    message: 'endDate must be on or after startDate',
    path: ['endDate'],
  });

export const idParam = z.object({ id: z.string().uuid() });
