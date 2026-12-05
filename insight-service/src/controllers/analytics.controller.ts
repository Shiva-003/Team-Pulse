import type { Request, Response } from 'express';
import { z } from 'zod';
import { deps } from '../deps';
import { MAX_RANGE_DAYS, rangeDays, resolveRange, summarizeTeam, summarizeUser } from '../services/analytics.service';
import { activityTypeSchema } from '../types/domain';
import { ApiError } from '../utils/ApiError';
import { ApiResponse } from '../utils/ApiResponse';
import { toDay } from '../utils/dates';
import { dateString } from '../utils/pagination';

const rangeQuery = z
  .object({
    from: dateString.optional(),
    to: dateString.optional(),
    activityType: activityTypeSchema.optional(),
    granularity: z.enum(['day', 'week', 'month']).default('day'),
  })
  .refine((v) => !v.from || !v.to || v.from <= v.to, { message: 'from must not be after to', path: ['from'] });

const teamParam = z.object({ teamId: z.string().uuid() });

export function parseRange(req: Request) {
  const q = rangeQuery.parse(req.query);
  const range = resolveRange(q, toDay(deps.now()));
  if (range.from > range.to) throw ApiError.badRequest('from must not be after to');
  if (rangeDays(range) > MAX_RANGE_DAYS) throw ApiError.badRequest(`Range cannot exceed ${MAX_RANGE_DAYS} days`);
  return { range, activityType: q.activityType, granularity: q.granularity };
}

// always the caller's own data, never taken from a parameter
export async function mySummary(req: Request, res: Response) {
  const { range, activityType, granularity } = parseRange(req);
  const agg = await deps.store.getUserAggregate(req.user!.id, range.from, range.to, activityType);
  return ApiResponse.ok(res, summarizeUser(agg, range, granularity));
}

// the team's manager and admins only; employees see their own analytics (mySummary), never a team's
export async function teamSummary(req: Request, res: Response) {
  const { teamId } = teamParam.parse(req.params);
  const u = req.user!;
  const allowed = u.role === 'admin' || (u.role === 'manager' && u.managedTeamIds.includes(teamId));
  if (!allowed) throw ApiError.forbidden('Team analytics are only available to managers and admins');
  const { range, activityType, granularity } = parseRange(req);
  const agg = await deps.store.getTeamAggregate(teamId, range.from, range.to, activityType);
  return ApiResponse.ok(res, summarizeTeam(teamId, agg, range, granularity));
}
