import type { PoolClient } from "pg";
import { pool, query } from "./pool";
import type { ActivityType } from "../types/domain";

export interface ChallengeRow {
  id: string;
  title: string;
  description: string;
  activity_type: ActivityType | null;
  start_date: string;
  end_date: string;
  team_id: string | null;
  created_by: string;
  created_at: Date;
  participant_count?: number;
  joined?: boolean;
}

export interface ParticipantRow {
  user_id: string;
  user_name: string;
  team_id: string | null;
  team_name: string | null;
  score: number;
  last_scored_at: Date | null;
}

export interface BadgeRuleRow {
  id: string;
  challenge_id: string;
  name: string;
  metric: "completions" | "streak";
  threshold: number;
}

export function isUniqueViolation(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    (err as { code?: string }).code === "23505"
  );
}

const CH_COLS = `c.id, c.title, c.description, c.activity_type, to_char(c.start_date, 'YYYY-MM-DD') AS start_date,
  to_char(c.end_date, 'YYYY-MM-DD') AS end_date, c.team_id, c.created_by, c.created_at`;

export async function withTransaction<T>(
  fn: (c: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const out = await fn(client);
    await client.query("COMMIT");
    return out;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export interface ChallengeFilter {
  viewerId: string;
  teamIds: string[]; // teams the viewer can see
  all: boolean; // admin sees everything
  activityType?: ActivityType;
  status?: "upcoming" | "active" | "completed";
  today: string;
  limit: number;
  offset: number;
}

export async function listChallenges(
  f: ChallengeFilter,
): Promise<{ rows: ChallengeRow[]; total: number }> {
  const params: unknown[] = [f.viewerId, f.today];
  // typed no-op so Postgres can infer $1 and $2
  const where: string[] = ["$1::uuid IS NOT NULL AND $2::date IS NOT NULL"];
  if (!f.all) {
    params.push(f.teamIds);
    where.push(
      `(c.team_id IS NULL OR c.team_id = ANY($${params.length}::uuid[]))`,
    );
  }
  if (f.activityType) {
    params.push(f.activityType);
    where.push(`c.activity_type = $${params.length}`);
  }
  if (f.status === "upcoming") where.push(`c.start_date > $2`);
  if (f.status === "active")
    where.push(`c.start_date <= $2 AND c.end_date >= $2`);
  if (f.status === "completed") where.push(`c.end_date < $2`);
  const clause = `WHERE ${where.join(" AND ")}`;

  const total = await query<{ count: string }>(
    `SELECT count(*) FROM challenges c ${clause}`,
    params,
  );
  const rows = await query<ChallengeRow>(
    `SELECT ${CH_COLS},
       (SELECT count(*)::int FROM challenge_participants p WHERE p.challenge_id = c.id) AS participant_count,
       EXISTS (SELECT 1 FROM challenge_participants p WHERE p.challenge_id = c.id AND p.user_id = $1) AS joined
     FROM challenges c ${clause}
     ORDER BY c.start_date DESC, c.id LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, f.limit, f.offset],
  );
  return { rows: rows.rows, total: Number(total.rows[0]?.count ?? 0) };
}

export async function findChallenge(
  id: string,
  viewerId: string,
): Promise<ChallengeRow | undefined> {
  const { rows } = await query<ChallengeRow>(
    `SELECT ${CH_COLS},
       (SELECT count(*)::int FROM challenge_participants p WHERE p.challenge_id = c.id) AS participant_count,
       EXISTS (SELECT 1 FROM challenge_participants p WHERE p.challenge_id = c.id AND p.user_id = $2) AS joined
     FROM challenges c WHERE c.id = $1`,
    [id, viewerId],
  );
  return rows[0];
}

export async function createChallenge(c: {
  title: string;
  description: string;
  activityType: ActivityType | null;
  startDate: string;
  endDate: string;
  teamId: string | null;
  createdBy: string;
  badgeRules: Array<{
    name: string;
    metric: "completions" | "streak";
    threshold: number;
  }>;
}): Promise<string> {
  return withTransaction(async (client) => {
    const { rows } = await client.query<{ id: string }>(
      `INSERT INTO challenges (title, description, activity_type, start_date, end_date, team_id, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
      [
        c.title,
        c.description,
        c.activityType,
        c.startDate,
        c.endDate,
        c.teamId,
        c.createdBy,
      ],
    );
    const id = rows[0]!.id;
    for (const r of c.badgeRules) {
      await client.query(
        `INSERT INTO badge_rules (challenge_id, name, metric, threshold) VALUES ($1, $2, $3, $4)`,
        [id, r.name, r.metric, r.threshold],
      );
    }
    return id;
  });
}

export async function updateChallenge(
  id: string,
  p: { title?: string; description?: string; endDate?: string },
): Promise<boolean> {
  const sets: string[] = [];
  const params: unknown[] = [];
  const add = (col: string, v: unknown) => {
    params.push(v);
    sets.push(`${col} = $${params.length}`);
  };
  if (p.title !== undefined) add("title", p.title);
  if (p.description !== undefined) add("description", p.description);
  if (p.endDate !== undefined) add("end_date", p.endDate);
  if (sets.length === 0) return true;
  params.push(id);
  const res = await query(
    `UPDATE challenges SET ${sets.join(", ")} WHERE id = $${params.length}`,
    params,
  );
  return (res.rowCount ?? 0) > 0;
}

export async function deleteChallenge(id: string): Promise<boolean> {
  const res = await query(`DELETE FROM challenges WHERE id = $1`, [id]);
  return (res.rowCount ?? 0) > 0;
}

// participants of challenges ending between today and lastDay
export async function listEndingSoon(
  today: string,
  lastDay: string,
): Promise<Array<{ challenge_id: string; title: string; end_date: string; user_id: string }>> {
  const { rows } = await query<{ challenge_id: string; title: string; end_date: string; user_id: string }>(
    `SELECT c.id AS challenge_id, c.title, to_char(c.end_date, 'YYYY-MM-DD') AS end_date, p.user_id
       FROM challenges c JOIN challenge_participants p ON p.challenge_id = c.id
      WHERE c.start_date <= $1::date AND c.end_date >= $1::date AND c.end_date <= $2::date
      ORDER BY c.end_date, c.id`,
    [today, lastDay],
  );
  return rows;
}

export async function listBadgeRules(
  challengeId: string,
): Promise<BadgeRuleRow[]> {
  const { rows } = await query<BadgeRuleRow>(
    `SELECT id, challenge_id, name, metric, threshold FROM badge_rules WHERE challenge_id = $1 ORDER BY threshold, name`,
    [challengeId],
  );
  return rows;
}

export async function addBadgeRule(
  challengeId: string,
  r: { name: string; metric: "completions" | "streak"; threshold: number },
): Promise<BadgeRuleRow> {
  const { rows } = await query<BadgeRuleRow>(
    `INSERT INTO badge_rules (challenge_id, name, metric, threshold) VALUES ($1, $2, $3, $4)
     RETURNING id, challenge_id, name, metric, threshold`,
    [challengeId, r.name, r.metric, r.threshold],
  );
  return rows[0]!;
}

export async function addParticipant(p: {
  challengeId: string;
  userId: string;
  userName: string;
  teamId: string | null;
  teamName: string | null;
}): Promise<boolean> {
  const res = await query(
    `INSERT INTO challenge_participants (challenge_id, user_id, user_name, team_id, team_name)
     VALUES ($1, $2, $3, $4, $5) ON CONFLICT DO NOTHING`,
    [p.challengeId, p.userId, p.userName, p.teamId, p.teamName],
  );
  return (res.rowCount ?? 0) > 0;
}

export async function removeParticipant(
  challengeId: string,
  userId: string,
): Promise<boolean> {
  const res = await query(
    `DELETE FROM challenge_participants WHERE challenge_id = $1 AND user_id = $2`,
    [challengeId, userId],
  );
  return (res.rowCount ?? 0) > 0;
}

export async function listParticipants(
  challengeId: string,
): Promise<ParticipantRow[]> {
  const { rows } = await query<ParticipantRow>(
    `SELECT user_id, user_name, team_id, team_name, score, last_scored_at FROM challenge_participants WHERE challenge_id = $1`,
    [challengeId],
  );
  return rows;
}

export async function listBadgesForUser(
  challengeId: string,
  userId: string,
): Promise<string[]> {
  const { rows } = await query<{ name: string }>(
    `SELECT r.name FROM badges_awarded b JOIN badge_rules r ON r.id = b.rule_id WHERE b.challenge_id = $1 AND b.user_id = $2 ORDER BY b.awarded_at`,
    [challengeId, userId],
  );
  return rows.map((r) => r.name);
}

// event consumption: these take the transaction client

// true the first time an event id is seen
export async function markEventProcessed(
  client: PoolClient,
  eventId: string,
): Promise<boolean> {
  const res = await client.query(
    `INSERT INTO processed_events (event_id) VALUES ($1) ON CONFLICT DO NOTHING`,
    [eventId],
  );
  return (res.rowCount ?? 0) > 0;
}

// +1 in every active challenge that counts this activity
export async function applyActivity(
  client: PoolClient,
  a: { userId: string; completedOn: string; activityType: ActivityType },
): Promise<Array<{ challengeId: string; title: string; score: number }>> {
  const { rows } = await client.query<{
    challenge_id: string;
    title: string;
    score: number;
  }>(
    `UPDATE challenge_participants p
        SET score = p.score + 1, last_scored_at = now()
       FROM challenges c
      WHERE c.id = p.challenge_id AND p.user_id = $1
        AND c.start_date <= $2 AND c.end_date >= $2
        AND (c.activity_type IS NULL OR c.activity_type = $3)
      RETURNING p.challenge_id, c.title, p.score`,
    [a.userId, a.completedOn, a.activityType],
  );
  return rows.map((r) => ({
    challengeId: r.challenge_id,
    title: r.title,
    score: r.score,
  }));
}

// "Done for today" check-ins

// true the first time this person checks in to this challenge on this day
export async function recordCheckIn(
  client: PoolClient,
  challengeId: string,
  userId: string,
  day: string,
): Promise<boolean> {
  const res = await client.query(
    `INSERT INTO challenge_checkins (challenge_id, user_id, checked_on) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
    [challengeId, userId, day],
  );
  return (res.rowCount ?? 0) > 0;
}

// +1 point for the participant, returns the new score
export async function addPoint(
  client: PoolClient,
  challengeId: string,
  userId: string,
): Promise<number> {
  const { rows } = await client.query<{ score: number }>(
    `UPDATE challenge_participants SET score = score + 1, last_scored_at = now()
      WHERE challenge_id = $1 AND user_id = $2 RETURNING score`,
    [challengeId, userId],
  );
  return rows[0]!.score;
}

// the person's check-in days up to and including `day`, newest first
export async function listCheckInDays(
  client: PoolClient,
  challengeId: string,
  userId: string,
  day: string,
): Promise<string[]> {
  const { rows } = await client.query<{ d: string }>(
    `SELECT to_char(checked_on, 'YYYY-MM-DD') AS d FROM challenge_checkins
      WHERE challenge_id = $1 AND user_id = $2 AND checked_on <= $3
      ORDER BY checked_on DESC LIMIT 400`,
    [challengeId, userId, day],
  );
  return rows.map((r) => r.d);
}

export async function hasCheckedIn(
  challengeId: string,
  userId: string,
  day: string,
): Promise<boolean> {
  const { rows } = await query(
    `SELECT 1 FROM challenge_checkins WHERE challenge_id = $1 AND user_id = $2 AND checked_on = $3`,
    [challengeId, userId, day],
  );
  return rows.length > 0;
}

export async function listBadgeRulesFor(
  client: PoolClient,
  challengeIds: string[],
): Promise<BadgeRuleRow[]> {
  if (challengeIds.length === 0) return [];
  const { rows } = await client.query<BadgeRuleRow>(
    `SELECT id, challenge_id, name, metric, threshold FROM badge_rules WHERE challenge_id = ANY($1::uuid[])`,
    [challengeIds],
  );
  return rows;
}

// true if newly awarded
export async function awardBadge(
  client: PoolClient,
  challengeId: string,
  userId: string,
  ruleId: string,
): Promise<boolean> {
  const res = await client.query(
    `INSERT INTO badges_awarded (challenge_id, user_id, rule_id) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
    [challengeId, userId, ruleId],
  );
  return (res.rowCount ?? 0) > 0;
}
