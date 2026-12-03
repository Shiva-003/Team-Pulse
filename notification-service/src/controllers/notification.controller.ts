import type { Request, Response } from 'express';
import { z } from 'zod';
import * as db from '../db/queries';
import { notificationView } from '../services/notify.service';
import { ApiError } from '../utils/ApiError';
import { ApiResponse } from '../utils/ApiResponse';
import { paginate } from '../utils/pagination';

const listQuery = z.object({ unread: z.enum(['true', 'false']).transform((v) => v === 'true').optional() });
const idParam = z.object({ id: z.string().uuid() });

// Team broadcasts reach members and the team manager.
const teamsOf = (req: Request) => [...new Set([...req.user!.teamIds, ...req.user!.managedTeamIds])];

export async function list(req: Request, res: Response) {
  const { unread } = listQuery.parse(req.query);
  const { page, pageSize, limit, offset } = paginate(req.query);
  const { rows, total } = await db.listFeed({
    userId: req.user!.id,
    teamIds: teamsOf(req),
    unreadOnly: unread ?? false,
    limit,
    offset,
  });
  return ApiResponse.ok(res, { items: rows.map(notificationView), page, pageSize, total });
}

// Polled by the frontend for the navbar badge.
export async function unreadCount(req: Request, res: Response) {
  return ApiResponse.ok(res, { unread: await db.unreadCount(req.user!.id, teamsOf(req)) });
}

export async function markRead(req: Request, res: Response) {
  const { id } = idParam.parse(req.params);
  if (!(await db.markRead(req.user!.id, teamsOf(req), id))) throw ApiError.notFound('Notification not found');
  return ApiResponse.ok(res, { id, read: true });
}

export async function markAllRead(req: Request, res: Response) {
  const updated = await db.markAllRead(req.user!.id, teamsOf(req));
  return ApiResponse.ok(res, { updated });
}
