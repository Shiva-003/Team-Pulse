import { query } from './pool';
import type { ActivityType } from '../types/domain';

export interface HabitRow {
  id: string;
  owner_id: string;
  title: string;
  description: string;
  activity_type: ActivityType;
  scope: 'private' | 'team';
  team_id: string | null;
  is_active: boolean;
  created_at: Date;
  updated_at: Date;
}

export interface GoalRow {
  id: string;
  owner_id: string;
  title: string;
  activity_type: ActivityType | null;
  target_count: number;
  start_date: string;
  end_date: string;
  created_at: Date;
  updated_at: Date;
}

const HABIT_COLS = `id, owner_id, title, description, activity_type, scope, team_id, is_active, created_at, updated_at`;
// Dates come back as yyyy-mm-dd strings to avoid time zone shifts.
const GOAL_COLS = `id, owner_id, title, activity_type, target_count, to_char(start_date, 'YYYY-MM-DD') AS start_date,
  to_char(end_date, 'YYYY-MM-DD') AS end_date, created_at, updated_at`;

export interface HabitFilter {
  viewerId: string;
  teamIds: string[]; // teams the viewer can see habits for
  allTeams: boolean; // admin: all team habits, never private ones
  activityType?: ActivityType;
  scope?: 'private' | 'team';
  isActive?: boolean;
  limit: number;
  offset: number;
}

export async function listHabits(f: HabitFilter): Promise<{ rows: HabitRow[]; total: number }> {
  const params: unknown[] = [f.viewerId];
  let visibility = `(owner_id = $1 OR scope = 'team')`;
  if (!f.allTeams) {
    params.push(f.teamIds);
    visibility = `(owner_id = $1 OR (scope = 'team' AND team_id = ANY($2::uuid[])))`;
  }
  const where = [visibility];
  if (f.activityType) {
    params.push(f.activityType);
    where.push(`activity_type = $${params.length}`);
  }
  if (f.scope) {
    params.push(f.scope);
    where.push(`scope = $${params.length}`);
  }
  if (f.isActive !== undefined) {
    params.push(f.isActive);
    where.push(`is_active = $${params.length}`);
  }
  const clause = `WHERE ${where.join(' AND ')}`;
  const total = await query<{ count: string }>(`SELECT count(*) FROM habits ${clause}`, params);
  const rows = await query<HabitRow>(
    `SELECT ${HABIT_COLS} FROM habits ${clause} ORDER BY created_at DESC, id LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, f.limit, f.offset],
  );
  return { rows: rows.rows, total: Number(total.rows[0]?.count ?? 0) };
}

export async function findHabit(id: string): Promise<HabitRow | undefined> {
  const { rows } = await query<HabitRow>(`SELECT ${HABIT_COLS} FROM habits WHERE id = $1`, [id]);
  return rows[0];
}

export async function createHabit(h: {
  ownerId: string;
  title: string;
  description: string;
  activityType: ActivityType;
  scope: 'private' | 'team';
  teamId: string | null;
}): Promise<HabitRow> {
  const { rows } = await query<HabitRow>(
    `INSERT INTO habits (owner_id, title, description, activity_type, scope, team_id)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING ${HABIT_COLS}`,
    [h.ownerId, h.title, h.description, h.activityType, h.scope, h.teamId],
  );
  return rows[0]!;
}

export interface HabitPatch {
  title?: string;
  description?: string;
  activityType?: ActivityType;
  isActive?: boolean;
}

export async function updateHabit(id: string, p: HabitPatch): Promise<HabitRow | undefined> {
  const sets: string[] = [];
  const params: unknown[] = [];
  const add = (col: string, v: unknown) => {
    params.push(v);
    sets.push(`${col} = $${params.length}`);
  };
  if (p.title !== undefined) add('title', p.title);
  if (p.description !== undefined) add('description', p.description);
  if (p.activityType !== undefined) add('activity_type', p.activityType);
  if (p.isActive !== undefined) add('is_active', p.isActive);
  if (sets.length === 0) return findHabit(id);
  sets.push('updated_at = now()');
  params.push(id);
  const { rows } = await query<HabitRow>(
    `UPDATE habits SET ${sets.join(', ')} WHERE id = $${params.length} RETURNING ${HABIT_COLS}`,
    params,
  );
  return rows[0];
}

export async function deleteHabit(id: string): Promise<boolean> {
  const res = await query(`DELETE FROM habits WHERE id = $1`, [id]);
  return (res.rowCount ?? 0) > 0;
}

export async function listGoals(ownerId: string, limit: number, offset: number): Promise<{ rows: GoalRow[]; total: number }> {
  const total = await query<{ count: string }>(`SELECT count(*) FROM goals WHERE owner_id = $1`, [ownerId]);
  const rows = await query<GoalRow>(
    `SELECT ${GOAL_COLS} FROM goals WHERE owner_id = $1 ORDER BY end_date DESC, id LIMIT $2 OFFSET $3`,
    [ownerId, limit, offset],
  );
  return { rows: rows.rows, total: Number(total.rows[0]?.count ?? 0) };
}

export async function findGoal(id: string): Promise<GoalRow | undefined> {
  const { rows } = await query<GoalRow>(`SELECT ${GOAL_COLS} FROM goals WHERE id = $1`, [id]);
  return rows[0];
}

export async function createGoal(g: {
  ownerId: string;
  title: string;
  activityType: ActivityType | null;
  targetCount: number;
  startDate: string;
  endDate: string;
}): Promise<GoalRow> {
  const { rows } = await query<{ id: string }>(
    `INSERT INTO goals (owner_id, title, activity_type, target_count, start_date, end_date)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
    [g.ownerId, g.title, g.activityType, g.targetCount, g.startDate, g.endDate],
  );
  return (await findGoal(rows[0]!.id))!;
}

export interface GoalPatch {
  title?: string;
  activityType?: ActivityType | null;
  targetCount?: number;
  startDate?: string;
  endDate?: string;
}

export async function updateGoal(id: string, p: GoalPatch): Promise<GoalRow | undefined> {
  const sets: string[] = [];
  const params: unknown[] = [];
  const add = (col: string, v: unknown) => {
    params.push(v);
    sets.push(`${col} = $${params.length}`);
  };
  if (p.title !== undefined) add('title', p.title);
  if (p.activityType !== undefined) add('activity_type', p.activityType);
  if (p.targetCount !== undefined) add('target_count', p.targetCount);
  if (p.startDate !== undefined) add('start_date', p.startDate);
  if (p.endDate !== undefined) add('end_date', p.endDate);
  if (sets.length === 0) return findGoal(id);
  sets.push('updated_at = now()');
  params.push(id);
  const res = await query(`UPDATE goals SET ${sets.join(', ')} WHERE id = $${params.length}`, params);
  return res.rowCount ? findGoal(id) : undefined;
}

export async function deleteGoal(id: string): Promise<boolean> {
  const res = await query(`DELETE FROM goals WHERE id = $1`, [id]);
  return (res.rowCount ?? 0) > 0;
}
