import type { BadgeRuleRow, ParticipantRow } from '../db/queries';
import { addDays } from '../utils/dates';

// ranking, status and badge logic (no database needed)

export type ChallengeStatus = 'upcoming' | 'active' | 'completed';

export function challengeStatus(startDate: string, endDate: string, today: string): ChallengeStatus {
  if (today < startDate) return 'upcoming';
  if (today > endDate) return 'completed';
  return 'active';
}

export interface Ranked<T> {
  rank: number;
  item: T;
}

// Equal scores share a rank and the next rank is skipped (1, 1, 3).
// In a tie, whoever reached the score first comes first, then by name.
export function rankBy<T>(
  items: T[],
  score: (t: T) => number,
  reachedAt: (t: T) => number,
  label: (t: T) => string,
): Ranked<T>[] {
  const sorted = [...items].sort(
    (a, b) => score(b) - score(a) || reachedAt(a) - reachedAt(b) || label(a).localeCompare(label(b)),
  );
  const out: Ranked<T>[] = [];
  sorted.forEach((item, i) => {
    const prev = out[i - 1];
    out.push({ rank: prev && score(prev.item) === score(item) ? prev.rank : i + 1, item });
  });
  return out;
}

const time = (d: Date | null) => (d ? d.getTime() : Number.MAX_SAFE_INTEGER);

export function individualBoard(participants: ParticipantRow[]) {
  return rankBy(participants, (p) => p.score, (p) => time(p.last_scored_at), (p) => p.user_name).map(({ rank, item }) => ({
    rank,
    userId: item.user_id,
    name: item.user_name,
    teamName: item.team_name,
    score: item.score,
  }));
}

export interface TeamEntry {
  teamId: string;
  teamName: string;
  score: number;
  participants: number;
  average: number;
  reachedAt: number;
}

// teams compete on total score, people without a team are left out
export function teamBoard(participants: ParticipantRow[]) {
  const teams = new Map<string, TeamEntry>();
  for (const p of participants) {
    if (!p.team_id) continue;
    const t = teams.get(p.team_id) ?? {
      teamId: p.team_id,
      teamName: p.team_name ?? 'Unnamed team',
      score: 0,
      participants: 0,
      average: 0,
      reachedAt: Number.MAX_SAFE_INTEGER,
    };
    t.score += p.score;
    t.participants += 1;
    if (p.last_scored_at) t.reachedAt = Math.min(t.reachedAt, time(p.last_scored_at));
    teams.set(p.team_id, t);
  }
  const entries = [...teams.values()].map((t) => ({ ...t, average: Math.round((t.score / t.participants) * 100) / 100 }));
  return rankBy(entries, (t) => t.score, (t) => t.reachedAt, (t) => t.teamName).map(({ rank, item }) => ({
    rank,
    teamId: item.teamId,
    teamName: item.teamName,
    score: item.score,
    participants: item.participants,
    average: item.average,
  }));
}

// winners: rank 1 with a score above 0, only after the challenge ended
export function winners<T extends { rank: number; score: number }>(board: T[], status: ChallengeStatus): T[] {
  if (status !== 'completed') return [];
  return board.filter((e) => e.rank === 1 && e.score > 0);
}

// consecutive check-in days ending on `today`; `daysNewestFirst` are yyyy-mm-dd strings
export function checkInStreak(daysNewestFirst: string[], today: string): number {
  let streak = 0;
  let expected = today;
  for (const day of daysNewestFirst) {
    if (day !== expected) break;
    streak += 1;
    expected = addDays(expected, -1);
  }
  return streak;
}

// rules met by the current score and streak
export function evaluateBadges(rules: BadgeRuleRow[], state: { score: number; streak: number }): BadgeRuleRow[] {
  const earned: BadgeRuleRow[] = [];
  for (const rule of rules) {
    const value = rule.metric === 'completions' ? state.score : state.streak;
    if (value >= rule.threshold) earned.push(rule);
  }
  return earned;
}
