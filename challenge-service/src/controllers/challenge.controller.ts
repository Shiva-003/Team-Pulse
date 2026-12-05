import type { Request, Response } from 'express';
import * as db from '../db/queries';
import { deps } from '../deps';
import { newEvent } from '../events/publisher';
import type { ChallengeCreated } from '../events/types';
import { logger } from '../logger';
import { challengeStatus, individualBoard, teamBoard, winners } from '../services/leaderboard.service';
import { checkInToday } from '../services/progress.service';
import type { AuthUser } from '../types/auth';
import { ApiError } from '../utils/ApiError';
import { ApiResponse } from '../utils/ApiResponse';
import { toDay } from '../utils/dates';
import { paginate } from '../utils/pagination';
import {
  badgeRuleSchema,
  createChallengeSchema,
  idParam,
  joinSchema,
  leaderboardQuery,
  listChallengesQuery,
  updateChallengeSchema,
} from '../validation/schemas';

const userTeams = (u: AuthUser) => [...new Set([...u.teamIds, ...u.managedTeamIds])];
const visibleTo = (c: db.ChallengeRow, u: AuthUser) => u.role === 'admin' || c.team_id === null || userTeams(u).includes(c.team_id);
const canManage = (c: db.ChallengeRow, u: AuthUser) => u.role === 'admin' || c.created_by === u.id;

const view = (c: db.ChallengeRow, today: string, u: AuthUser) => ({
  id: c.id,
  title: c.title,
  description: c.description,
  activityType: c.activity_type,
  startDate: c.start_date,
  endDate: c.end_date,
  teamId: c.team_id,
  status: challengeStatus(c.start_date, c.end_date, today),
  participantCount: c.participant_count ?? 0,
  joined: c.joined ?? false,
  // lets the frontend hide edit/delete from people who cannot use them
  canManage: canManage(c, u),
});

async function load(req: Request): Promise<db.ChallengeRow> {
  const { id } = idParam.parse(req.params);
  const c = await db.findChallenge(id, req.user!.id);
  if (!c || !visibleTo(c, req.user!)) throw ApiError.notFound('Challenge not found');
  return c;
}

export async function listChallenges(req: Request, res: Response) {
  const u = req.user!;
  const filter = listChallengesQuery.parse(req.query);
  const { page, pageSize, limit, offset } = paginate(req.query);
  const today = toDay(deps.now());
  const { rows, total } = await db.listChallenges({
    viewerId: u.id,
    teamIds: userTeams(u),
    all: u.role === 'admin',
    ...filter,
    today,
    limit,
    offset,
  });
  return ApiResponse.ok(res, { items: rows.map((c) => view(c, today, u)), page, pageSize, total });
}

export async function getChallenge(req: Request, res: Response) {
  const u = req.user!;
  const c = await load(req);
  const today = toDay(deps.now());
  const status = challengeStatus(c.start_date, c.end_date, today);
  const [rules, participants] = await Promise.all([db.listBadgeRules(c.id), db.listParticipants(c.id)]);
  const mine = participants.find((p) => p.user_id === u.id);

  // participants see individual winners, everyone else sees teams only
  let winnerList: Array<{ name: string; score: number }>;
  if (mine) {
    winnerList = winners(individualBoard(participants), status).map((w) => ({ name: w.name, score: w.score }));
  } else {
    winnerList = winners(teamBoard(participants), status).map((w) => ({ name: w.teamName, score: w.score }));
  }

  return ApiResponse.ok(res, {
    ...view(c, today, u),
    badgeRules: rules.map((r) => ({ id: r.id, name: r.name, metric: r.metric, threshold: r.threshold })),
    me: mine
      ? {
          score: mine.score,
          badges: await db.listBadgesForUser(c.id, u.id),
          // lets the frontend show "Done for today" instead of the check-in button
          checkedInToday: await db.hasCheckedIn(c.id, u.id, today),
        }
      : null,
    winners: winnerList,
  });
}

export async function createChallenge(req: Request, res: Response) {
  const u = req.user!;
  const input = createChallengeSchema.parse(req.body);
  const today = toDay(deps.now());
  if (input.endDate < today) throw ApiError.badRequest('endDate cannot be in the past');

  const teamId = input.teamId ?? null;
  if (u.role === 'manager' && (!teamId || !u.managedTeamIds.includes(teamId))) {
    throw ApiError.forbidden('Managers can only create challenges for teams they manage');
  }

  const id = await db.createChallenge({
    title: input.title,
    description: input.description,
    activityType: input.activityType ?? null,
    startDate: input.startDate,
    endDate: input.endDate,
    teamId,
    createdBy: u.id,
    badgeRules: input.badgeRules,
  });

  try {
    await deps.publisher.publish(
      newEvent<ChallengeCreated>('ChallengeCreated', {
        challengeId: id,
        title: input.title,
        teamId,
        startDate: input.startDate,
        endDate: input.endDate,
      }),
    );
  } catch (err) {
    logger.error({ err, challengeId: id }, 'Failed to publish ChallengeCreated');
  }

  const created = await db.findChallenge(id, u.id);
  return ApiResponse.created(res, view(created!, today, u));
}

export async function updateChallenge(req: Request, res: Response) {
  const c = await load(req);
  if (!canManage(c, req.user!)) throw ApiError.forbidden('Only the creator or an admin can change this challenge');
  const today = toDay(deps.now());
  if (challengeStatus(c.start_date, c.end_date, today) === 'completed') throw ApiError.badRequest('A completed challenge cannot be changed');

  const patch = updateChallengeSchema.parse(req.body);
  if (patch.endDate && (patch.endDate < c.start_date || patch.endDate < today)) {
    throw ApiError.badRequest('endDate must be on or after the start date and not in the past');
  }
  await db.updateChallenge(c.id, patch);
  return ApiResponse.ok(res, view((await db.findChallenge(c.id, req.user!.id))!, today, req.user!));
}

export async function deleteChallenge(req: Request, res: Response) {
  const c = await load(req);
  if (!canManage(c, req.user!)) throw ApiError.forbidden('Only the creator or an admin can delete this challenge');
  await db.deleteChallenge(c.id);
  return ApiResponse.ok(res, { id: c.id, deleted: true });
}

export async function addBadgeRule(req: Request, res: Response) {
  const c = await load(req);
  if (!canManage(c, req.user!)) throw ApiError.forbidden('Only the creator or an admin can change badge rules');
  if (challengeStatus(c.start_date, c.end_date, toDay(deps.now())) === 'completed') throw ApiError.badRequest('A completed challenge cannot be changed');
  const rule = badgeRuleSchema.parse(req.body);
  try {
    const row = await db.addBadgeRule(c.id, rule);
    return ApiResponse.created(res, { id: row.id, name: row.name, metric: row.metric, threshold: row.threshold });
  } catch (err) {
    if (db.isUniqueViolation(err)) throw ApiError.conflict('A badge with this name already exists');
    throw err;
  }
}

// admins cannot join, so they never see individual scores
export async function join(req: Request, res: Response) {
  const u = req.user!;
  if (u.role === 'admin') throw ApiError.forbidden('Admins cannot join challenges');
  const myTeams = userTeams(u);
  const c = await load(req);
  const today = toDay(deps.now());
  if (challengeStatus(c.start_date, c.end_date, today) === 'completed') throw ApiError.badRequest('This challenge has ended');

  const { teamId: requested } = joinSchema.parse(req.body);
  let teamId: string | null;
  if (c.team_id) {
    if (!myTeams.includes(c.team_id)) throw ApiError.forbidden('This challenge is for another team');
    teamId = c.team_id;
  } else {
    if (requested && !myTeams.includes(requested)) throw ApiError.forbidden('You are not a member of that team');
    teamId = requested ?? myTeams[0] ?? null;
  }

  const added = await db.addParticipant({
    challengeId: c.id,
    userId: u.id,
    userName: u.name || 'Unknown',
    teamId,
    teamName: teamId ? (u.teamNames[teamId] ?? null) : null,
  });
  return ApiResponse.ok(res, { challengeId: c.id, joined: true, alreadyJoined: !added, teamId });
}

// "I did it today": joining only enrols you, points come from checking in (or from habit completions)
export async function checkIn(req: Request, res: Response) {
  const u = req.user!;
  if (u.role === 'admin') throw ApiError.forbidden('Admins cannot take part in challenges');
  const c = await load(req);
  const today = toDay(deps.now());
  const status = challengeStatus(c.start_date, c.end_date, today);
  if (status === 'upcoming') throw ApiError.badRequest('This challenge has not started yet');
  if (status === 'completed') throw ApiError.badRequest('This challenge has ended');

  const mine = (await db.listParticipants(c.id)).find((p) => p.user_id === u.id);
  if (!mine) throw ApiError.conflict('Join this challenge before checking in');

  const result = await checkInToday({ id: c.id, title: c.title }, u.id, today);
  return ApiResponse.ok(res, {
    challengeId: c.id,
    checkedInToday: true,
    alreadyCheckedIn: !result.recorded,
    score: result.score ?? mine.score,
    streak: result.streak,
    newBadges: result.newBadges,
  });
}

export async function leave(req: Request, res: Response) {
  const c = await load(req);
  if (challengeStatus(c.start_date, c.end_date, toDay(deps.now())) === 'completed') throw ApiError.badRequest('This challenge has ended');
  if (!(await db.removeParticipant(c.id, req.user!.id))) throw ApiError.notFound('You have not joined this challenge');
  return ApiResponse.ok(res, { challengeId: c.id, joined: false });
}

export async function leaderboard(req: Request, res: Response) {
  const u = req.user!;
  const c = await load(req);
  const { view: requested } = leaderboardQuery.parse(req.query);
  const participants = await db.listParticipants(c.id);
  const isParticipant = participants.some((p) => p.user_id === u.id);

  const mode = requested ?? (isParticipant ? 'individual' : 'team');
  if (mode === 'individual' && !isParticipant) {
    throw ApiError.forbidden('Individual standings are only visible to participants');
  }

  const status = challengeStatus(c.start_date, c.end_date, toDay(deps.now()));
  const entries = mode === 'individual' ? individualBoard(participants) : teamBoard(participants);
  return ApiResponse.ok(res, {
    challengeId: c.id,
    view: mode,
    status,
    entries,
    winners: winners(entries as Array<{ rank: number; score: number }>, status),
  });
}
