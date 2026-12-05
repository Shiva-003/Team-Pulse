import { SLOTS } from '../services/timing';
import { pool, query } from './pool';

export interface TimingRow {
  user_id: string;
  habit_id: string;
  activity_type: string;
  buckets: number[];
  total: number;
}

export interface DecisionRow {
  user_id: string;
  habit_id: string;
  status: 'accepted' | 'dismissed';
  reminder_time: string | null;
  decided_at: Date;
}

/**
 * Counts one completion. Returns false when this event was already counted (events can arrive twice).
 * The duplicate check and the count happen in one transaction.
 */
export async function recordCompletion(c: {
  eventId: string;
  userId: string;
  habitId: string;
  activityType: string;
  slot: number;
}): Promise<boolean> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const seen = await client.query(`INSERT INTO processed_events (event_id) VALUES ($1) ON CONFLICT DO NOTHING`, [
      c.eventId,
    ]);
    if (!seen.rowCount) {
      await client.query('ROLLBACK');
      return false;
    }
    await client.query(
      `INSERT INTO habit_timing (user_id, habit_id, activity_type, buckets, total)
       VALUES ($1, $2, $3, array_fill(0, ARRAY[${SLOTS}]), 0)
       ON CONFLICT (user_id, habit_id) DO NOTHING`,
      [c.userId, c.habitId, c.activityType],
    );
    await client.query(
      `UPDATE habit_timing
       SET buckets[$3::int + 1] = buckets[$3::int + 1] + 1, total = total + 1, updated_at = now()
       WHERE user_id = $1 AND habit_id = $2`,
      [c.userId, c.habitId, c.slot],
    );
    await client.query('COMMIT');
    return true;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}

export async function listTimings(userId: string): Promise<TimingRow[]> {
  const { rows } = await query<TimingRow>(
    `SELECT user_id, habit_id, activity_type, buckets, total FROM habit_timing WHERE user_id = $1 ORDER BY updated_at DESC`,
    [userId],
  );
  return rows;
}

export async function getTiming(userId: string, habitId: string): Promise<TimingRow | undefined> {
  const { rows } = await query<TimingRow>(
    `SELECT user_id, habit_id, activity_type, buckets, total FROM habit_timing WHERE user_id = $1 AND habit_id = $2`,
    [userId, habitId],
  );
  return rows[0];
}

export async function listDecisions(userId: string): Promise<DecisionRow[]> {
  const { rows } = await query<DecisionRow>(
    `SELECT user_id, habit_id, status, reminder_time, decided_at FROM decisions WHERE user_id = $1`,
    [userId],
  );
  return rows;
}

export async function saveDecision(
  userId: string,
  habitId: string,
  status: 'accepted' | 'dismissed',
  reminderTime: string | null,
): Promise<void> {
  await query(
    `INSERT INTO decisions (user_id, habit_id, status, reminder_time, decided_at)
     VALUES ($1, $2, $3, $4, now())
     ON CONFLICT (user_id, habit_id)
     DO UPDATE SET status = EXCLUDED.status, reminder_time = EXCLUDED.reminder_time, decided_at = now()`,
    [userId, habitId, status, reminderTime],
  );
}
