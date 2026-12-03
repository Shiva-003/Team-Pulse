import { query } from './pool';

export interface NotificationRow {
  id: string;
  user_id: string | null;
  team_id: string | null;
  type: string;
  title: string;
  body: string;
  data: Record<string, unknown>;
  created_at: Date;
  read?: boolean;
}

export interface NewNotification {
  userId: string | null;
  teamId: string | null;
  type: string;
  title: string;
  body: string;
  data: Record<string, unknown>;
  sourceEventId: string;
}

// Visible if sent to me, to one of my teams, or to everyone.
const VISIBLE = `(n.user_id = $1 OR (n.user_id IS NULL AND (n.team_id IS NULL OR n.team_id = ANY($2::uuid[]))))`;
const COLS = `n.id, n.user_id, n.team_id, n.type, n.title, n.body, n.data, n.created_at`;

// Returns undefined if this event was already saved.
export async function insertNotification(n: NewNotification): Promise<NotificationRow | undefined> {
  const { rows } = await query<NotificationRow>(
    `INSERT INTO notifications (user_id, team_id, type, title, body, data, source_event_id)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7)
     ON CONFLICT (source_event_id) DO NOTHING
     RETURNING id, user_id, team_id, type, title, body, data, created_at`,
    [n.userId, n.teamId, n.type, n.title, n.body, JSON.stringify(n.data), n.sourceEventId],
  );
  return rows[0];
}

export async function listFeed(f: {
  userId: string;
  teamIds: string[];
  unreadOnly: boolean;
  limit: number;
  offset: number;
}): Promise<{ rows: NotificationRow[]; total: number }> {
  const unread = f.unreadOnly ? ` AND r.user_id IS NULL` : '';
  const from = `FROM notifications n LEFT JOIN notification_reads r ON r.notification_id = n.id AND r.user_id = $1 WHERE ${VISIBLE}${unread}`;
  const total = await query<{ count: string }>(`SELECT count(*) ${from}`, [f.userId, f.teamIds]);
  const rows = await query<NotificationRow>(
    `SELECT ${COLS}, (r.user_id IS NOT NULL) AS read ${from} ORDER BY n.created_at DESC, n.id LIMIT $3 OFFSET $4`,
    [f.userId, f.teamIds, f.limit, f.offset],
  );
  return { rows: rows.rows, total: Number(total.rows[0]?.count ?? 0) };
}

export async function unreadCount(userId: string, teamIds: string[]): Promise<number> {
  const { rows } = await query<{ count: string }>(
    `SELECT count(*) FROM notifications n
     LEFT JOIN notification_reads r ON r.notification_id = n.id AND r.user_id = $1
     WHERE ${VISIBLE} AND r.user_id IS NULL`,
    [userId, teamIds],
  );
  return Number(rows[0]?.count ?? 0);
}

// Returns false if the notification is missing or not visible to the user.
export async function markRead(userId: string, teamIds: string[], id: string): Promise<boolean> {
  const visible = await query(`SELECT 1 FROM notifications n WHERE n.id = $3 AND ${VISIBLE}`, [userId, teamIds, id]);
  if (!visible.rowCount) return false;
  await query(`INSERT INTO notification_reads (notification_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [id, userId]);
  return true;
}

export async function markAllRead(userId: string, teamIds: string[]): Promise<number> {
  const res = await query(
    `INSERT INTO notification_reads (notification_id, user_id)
     SELECT n.id, $1 FROM notifications n
     LEFT JOIN notification_reads r ON r.notification_id = n.id AND r.user_id = $1
     WHERE ${VISIBLE} AND r.user_id IS NULL
     ON CONFLICT DO NOTHING`,
    [userId, teamIds],
  );
  return res.rowCount ?? 0;
}
