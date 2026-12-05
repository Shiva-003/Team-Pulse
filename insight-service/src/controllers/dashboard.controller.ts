import type { Request, Response } from 'express';
import { deps } from '../deps';
import { summarizeTeam, summarizeUser } from '../services/analytics.service';
import type { AuthUser } from '../types/auth';
import { ApiResponse } from '../utils/ApiResponse';
import { parseRange } from './analytics.controller';

// teams shown on the dashboard depend on the role
function dashboardTeamIds(u: AuthUser): string[] {
  // employees never get team analytics
  if (u.role === 'employee') return [];
  // admins also see the teams they belong to
  const ids = u.role === 'admin' ? [...u.managedTeamIds, ...u.teamIds] : u.managedTeamIds;
  return [...new Set(ids)];
}

// employee: own data only, manager: own data + managed teams, admin: teams only
export async function dashboard(req: Request, res: Response) {
  const u = req.user!;
  const { range, activityType, granularity } = parseRange(req);

  const teams = await Promise.all(
    dashboardTeamIds(u).map(async (teamId) => ({
      teamName: u.teamNames[teamId] ?? null,
      ...summarizeTeam(teamId, await deps.store.getTeamAggregate(teamId, range.from, range.to, activityType), range, granularity),
    })),
  );

  const body: Record<string, unknown> = { role: u.role, range, teams };
  if (u.role !== 'admin') {
    body.me = summarizeUser(await deps.store.getUserAggregate(u.id, range.from, range.to, activityType), range, granularity);
  }
  return ApiResponse.ok(res, body);
}
