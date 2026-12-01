import type { GoalRow, HabitRow } from '../db/queries';
import type { AuthUser } from '../types/auth';

// Visibility rules. Private habits are visible to the owner only, not even admins.

const userTeams = (u: AuthUser) => new Set([...u.teamIds, ...u.managedTeamIds]);

export function canView(h: HabitRow, u: AuthUser): boolean {
  if (h.owner_id === u.id) return true;
  if (h.scope !== 'team' || !h.team_id) return false;
  return u.role === 'admin' || userTeams(u).has(h.team_id);
}

export function canModify(h: HabitRow, u: AuthUser): boolean {
  if (h.owner_id === u.id) return true;
  return u.role === 'admin' && h.scope === 'team'; // admins can change team habits only
}

export function canCreateInTeam(teamId: string, u: AuthUser): boolean {
  return u.role === 'admin' || userTeams(u).has(teamId);
}

export const habitView = (h: HabitRow) => ({
  id: h.id,
  ownerId: h.owner_id,
  title: h.title,
  description: h.description,
  activityType: h.activity_type,
  scope: h.scope,
  teamId: h.team_id,
  isActive: h.is_active,
  createdAt: h.created_at,
  updatedAt: h.updated_at,
});

export const goalView = (g: GoalRow) => ({
  id: g.id,
  title: g.title,
  activityType: g.activity_type,
  targetCount: g.target_count,
  startDate: g.start_date,
  endDate: g.end_date,
  createdAt: g.created_at,
  updatedAt: g.updated_at,
});
