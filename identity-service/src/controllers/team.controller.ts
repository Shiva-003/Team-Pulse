import type { Request, Response } from 'express';
import * as db from '../db/queries';
import { ApiError } from '../utils/ApiError';
import { ApiResponse } from '../utils/ApiResponse';
import { addMemberSchema, createTeamSchema, idParam, memberParams, updateTeamSchema } from '../validation/schemas';

function view(t: db.TeamRow) {
  return {
    id: t.id,
    name: t.name,
    managerId: t.manager_id,
    memberCount: t.member_count,
    createdAt: t.created_at,
  };
}

// Name, email and role only. Never any wellness data.
function memberView(m: db.MemberRow) {
  return { id: m.id, fullName: m.full_name, email: m.email, role: m.role };
}

async function assertManagerCandidate(managerId: string | null | undefined) {
  if (!managerId) return;
  const u = await db.findUserById(managerId);
  if (!u || !u.is_active || (u.role !== 'manager' && u.role !== 'admin')) {
    throw ApiError.badRequest('managerId must be an active manager or admin');
  }
}

// Admin sees every team, others see teams they belong to or manage.
export async function listTeams(req: Request, res: Response) {
  const u = req.user!;
  if (u.role === 'admin') return ApiResponse.ok(res, (await db.listTeams()).map(view));
  const teamIds = [...new Set([...u.teamIds, ...u.managedTeamIds])];
  return ApiResponse.ok(res, (await db.listTeams(teamIds)).map(view));
}

export async function createTeam(req: Request, res: Response) {
  const input = createTeamSchema.parse(req.body);
  await assertManagerCandidate(input.managerId);
  try {
    return ApiResponse.created(res, view(await db.createTeam(input.name, input.managerId ?? null)));
  } catch (err) {
    if (db.isUniqueViolation(err)) throw ApiError.conflict('A team with this name already exists');
    throw err;
  }
}

export async function updateTeam(req: Request, res: Response) {
  const { id } = idParam.parse(req.params);
  const input = updateTeamSchema.parse(req.body);
  await assertManagerCandidate(input.managerId);
  try {
    const team = await db.updateTeam(id, input);
    if (!team) throw ApiError.notFound('Team not found');
    return ApiResponse.ok(res, view(team));
  } catch (err) {
    if (db.isUniqueViolation(err)) throw ApiError.conflict('A team with this name already exists');
    throw err;
  }
}

export async function listMembers(req: Request, res: Response) {
  const { id } = idParam.parse(req.params);
  const u = req.user!;
  const allowed = u.role === 'admin' || u.teamIds.includes(id) || u.managedTeamIds.includes(id);
  if (!allowed) throw ApiError.forbidden();
  if (!(await db.findTeam(id))) throw ApiError.notFound('Team not found');
  const members = await db.listMembers(id);
  return ApiResponse.ok(res, members.map(memberView));
}

// Admins manage any team, managers only their own.
function assertCanManageMembers(u: NonNullable<Request['user']>, teamId: string) {
  if (u.role !== 'admin' && !u.managedTeamIds.includes(teamId)) throw ApiError.forbidden('You can only manage members of your own team');
}

// Active users not yet in the team, for the member picker.
export async function listCandidates(req: Request, res: Response) {
  const { id } = idParam.parse(req.params);
  assertCanManageMembers(req.user!, id);
  if (!(await db.findTeam(id))) throw ApiError.notFound('Team not found');
  const candidates = await db.listCandidates(id);
  return ApiResponse.ok(res, candidates.map(memberView));
}

export async function addMember(req: Request, res: Response) {
  const { id } = idParam.parse(req.params);
  assertCanManageMembers(req.user!, id);
  const { userId } = addMemberSchema.parse(req.body);
  if (!(await db.findTeam(id))) throw ApiError.notFound('Team not found');
  const user = await db.findUserById(userId);
  if (!user || !user.is_active) throw ApiError.badRequest('User not found or inactive');
  if (user.role === 'admin') throw ApiError.badRequest('Admins cannot be team members');
  await db.addMember(id, userId);
  return ApiResponse.created(res, { teamId: id, userId });
}

export async function removeMember(req: Request, res: Response) {
  const { id, userId } = memberParams.parse(req.params);
  assertCanManageMembers(req.user!, id);
  if (!(await db.removeMember(id, userId))) throw ApiError.notFound('Membership not found');
  return ApiResponse.ok(res, { teamId: id, userId, removed: true });
}
