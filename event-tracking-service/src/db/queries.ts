import { query } from './pool';
import type { ActivityType } from '../types/domain';

export interface ActivityRow {
  id: string;
  user_id: string;
  habit_id: string;
  activity_type: ActivityType;
  completed_on: string;
  team_ids: string[];
  created_at: Date;
}

export interface StreakRow {
  user_id: string;
  habit_id: string;
  current_streak: number;
  longest_streak: number;
  last_completed_on: string;
}

const ACT_COLS = `id, user_id, habit_id, activity_type, to_char(completed_on, 'YYYY-MM-DD') AS completed_on, team_ids, created_at`;
const STREAK_COLS = `user_id, habit_id, current_streak, longest_streak, to_char(last_completed_on, 'YYYY-MM-DD') AS last_completed_on`;

// undefined if this habit was already completed on that day
export async function insertActivity(a: {
  userId: string;
  habitId: string;
  activityType: ActivityType;
  completedOn: string;
  teamIds: string[];
}): Promise<ActivityRow | undefined> {
  const { rows } = await query<ActivityRow>(
    `INSERT INTO activity_events (user_id, habit_id, activity_type, completed_on, team_ids)
     VALUES ($1, $2, $3, $4, $5::uuid[])
     ON CONFLICT (user_id, habit_id, completed_on) DO NOTHING
     RETURNING ${ACT_COLS}`,
    [a.userId, a.habitId, a.activityType, a.completedOn, a.teamIds],
  );
  return rows[0];
}

export async function findActivity(userId: string, habitId: string, completedOn: string): Promise<ActivityRow | undefined> {
  const { rows } = await query<ActivityRow>(
    `SELECT ${ACT_COLS} FROM activity_events WHERE user_id = $1 AND habit_id = $2 AND completed_on = $3`,
    [userId, habitId, completedOn],
  );
  return rows[0];
}

export interface ActivityFilter {
  userId: string;
  from?: string;
  to?: string;
  activityType?: ActivityType;
  habitId?: string;
  limit: number;
  offset: number;
}

export async function listActivities(f: ActivityFilter): Promise<{ rows: ActivityRow[]; total: number }> {
  const params: unknown[] = [f.userId];
  const where = ['user_id = $1'];
  const add = (sql: string, v: unknown) => {
    params.push(v);
    where.push(sql.replace('?', `$${params.length}`));
  };
  if (f.from) add('completed_on >= ?', f.from);
  if (f.to) add('completed_on <= ?', f.to);
  if (f.activityType) add('activity_type = ?', f.activityType);
  if (f.habitId) add('habit_id = ?', f.habitId);
  const clause = `WHERE ${where.join(' AND ')}`;
  const total = await query<{ count: string }>(`SELECT count(*) FROM activity_events ${clause}`, params);
  const rows = await query<ActivityRow>(
    `SELECT ${ACT_COLS} FROM activity_events ${clause} ORDER BY completed_on DESC, id LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, f.limit, f.offset],
  );
  return { rows: rows.rows, total: Number(total.rows[0]?.count ?? 0) };
}

export async function listCompletionDays(userId: string, habitId: string): Promise<string[]> {
  const { rows } = await query<{ d: string }>(
    `SELECT to_char(completed_on, 'YYYY-MM-DD') AS d FROM activity_events WHERE user_id = $1 AND habit_id = $2 ORDER BY completed_on`,
    [userId, habitId],
  );
  return rows.map((r) => r.d);
}

export async function getStreak(userId: string, habitId: string): Promise<StreakRow | undefined> {
  const { rows } = await query<StreakRow>(`SELECT ${STREAK_COLS} FROM streaks WHERE user_id = $1 AND habit_id = $2`, [userId, habitId]);
  return rows[0];
}

export async function listStreaks(userId: string): Promise<StreakRow[]> {
  const { rows } = await query<StreakRow>(`SELECT ${STREAK_COLS} FROM streaks WHERE user_id = $1 ORDER BY current_streak DESC`, [userId]);
  return rows;
}

export async function upsertStreak(s: {
  userId: string;
  habitId: string;
  current: number;
  longest: number;
  lastCompletedOn: string;
}): Promise<void> {
  await query(
    `INSERT INTO streaks (user_id, habit_id, current_streak, longest_streak, last_completed_on)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (user_id, habit_id) DO UPDATE
       SET current_streak = EXCLUDED.current_streak,
           longest_streak = EXCLUDED.longest_streak,
           last_completed_on = EXCLUDED.last_completed_on,
           updated_at = now()`,
    [s.userId, s.habitId, s.current, s.longest, s.lastCompletedOn],
  );
}
