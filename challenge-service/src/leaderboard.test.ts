import { describe, expect, it } from 'vitest';
import type { BadgeRuleRow, ParticipantRow } from './db/queries';
import { challengeStatus, checkInStreak, evaluateBadges, individualBoard, teamBoard, winners } from './services/leaderboard.service';

const p = (name: string, score: number, team: string | null, at?: string): ParticipantRow => ({
  user_id: `id-${name}`,
  user_name: name,
  team_id: team,
  team_name: team ? `Team ${team}` : null,
  score,
  last_scored_at: at ? new Date(at) : null,
});

describe('challengeStatus', () => {
  it('upcoming / active / completed, inclusive of both end dates', () => {
    expect(challengeStatus('2026-05-10', '2026-05-20', '2026-05-09')).toBe('upcoming');
    expect(challengeStatus('2026-05-10', '2026-05-20', '2026-05-10')).toBe('active');
    expect(challengeStatus('2026-05-10', '2026-05-20', '2026-05-20')).toBe('active');
    expect(challengeStatus('2026-05-10', '2026-05-20', '2026-05-21')).toBe('completed');
  });
  it('a one-day challenge is active that day', () => {
    expect(challengeStatus('2026-05-10', '2026-05-10', '2026-05-10')).toBe('active');
  });
});

describe('individualBoard', () => {
  it('orders by score descending', () => {
    const b = individualBoard([p('A', 2, 't1'), p('B', 5, 't1'), p('C', 3, 't2')]);
    expect(b.map((e) => [e.name, e.rank])).toEqual([['B', 1], ['C', 2], ['A', 3]]);
  });

  it('ties share a rank and the next rank is skipped (1, 1, 3)', () => {
    const b = individualBoard([p('A', 5, 't1', '2026-05-02'), p('B', 5, 't1', '2026-05-01'), p('C', 2, 't1', '2026-05-01')]);
    expect(b.map((e) => e.rank)).toEqual([1, 1, 3]);
  });

  it('within a tie, whoever reached the score first is listed first, then by name', () => {
    const b = individualBoard([p('Zed', 4, 't1', '2026-05-01'), p('Amy', 4, 't1', '2026-05-03'), p('Bob', 4, 't1', '2026-05-03')]);
    expect(b.map((e) => e.name)).toEqual(['Zed', 'Amy', 'Bob']);
  });

  it('handles zero scores and an empty board', () => {
    expect(individualBoard([])).toEqual([]);
    expect(individualBoard([p('A', 0, null), p('B', 0, null)]).map((e) => e.rank)).toEqual([1, 1]);
  });
});

describe('teamBoard', () => {
  it('sums member scores per team and ranks teams', () => {
    const b = teamBoard([p('A', 3, 't1'), p('B', 4, 't1'), p('C', 5, 't2'), p('D', 1, 't3')]);
    expect(b.map((e) => [e.teamId, e.score, e.rank])).toEqual([['t1', 7, 1], ['t2', 5, 2], ['t3', 1, 3]]);
    expect(b[0]).toMatchObject({ participants: 2, average: 3.5 });
  });

  it('ignores participants without a team and never exposes individual names', () => {
    const b = teamBoard([p('A', 9, null), p('B', 2, 't1')]);
    expect(b).toHaveLength(1);
    expect(JSON.stringify(b)).not.toMatch(/"A"|"B"|id-/);
  });

  it('breaks ties by whichever team scored first', () => {
    const b = teamBoard([p('A', 3, 't2', '2026-05-05'), p('B', 3, 't1', '2026-05-01')]);
    expect(b.map((e) => e.teamId)).toEqual(['t1', 't2']);
    expect(b.map((e) => e.rank)).toEqual([1, 1]);
  });
});

describe('winners', () => {
  const board = [{ rank: 1, score: 5 }, { rank: 1, score: 5 }, { rank: 3, score: 2 }];
  it('only exist once the challenge is completed', () => {
    expect(winners(board, 'active')).toEqual([]);
    expect(winners(board, 'upcoming')).toEqual([]);
    expect(winners(board, 'completed')).toHaveLength(2);
  });
  it('requires a non-zero score', () => {
    expect(winners([{ rank: 1, score: 0 }], 'completed')).toEqual([]);
  });
});

describe('checkInStreak', () => {
  it('counts consecutive days ending today', () => {
    expect(checkInStreak(['2026-05-10', '2026-05-09', '2026-05-08'], '2026-05-10')).toBe(3);
  });
  it('stops at the first gap', () => {
    expect(checkInStreak(['2026-05-10', '2026-05-08'], '2026-05-10')).toBe(1);
  });
  it('is 0 when today is missing and works across a month end', () => {
    expect(checkInStreak(['2026-05-09'], '2026-05-10')).toBe(0);
    expect(checkInStreak(['2026-06-01', '2026-05-31', '2026-05-30'], '2026-06-01')).toBe(3);
    expect(checkInStreak([], '2026-05-10')).toBe(0);
  });
});

describe('evaluateBadges', () => {
  const rule = (name: string, metric: 'completions' | 'streak', threshold: number): BadgeRuleRow => ({ id: name, challenge_id: 'c', name, metric, threshold });
  const rules = [rule('Starter', 'completions', 5), rule('Champion', 'completions', 20), rule('Streaker', 'streak', 7)];

  it('awards completion badges by score and streak badges by habit streak', () => {
    expect(evaluateBadges(rules, { score: 5, streak: 1 }).map((r) => r.name)).toEqual(['Starter']);
    expect(evaluateBadges(rules, { score: 4, streak: 7 }).map((r) => r.name)).toEqual(['Streaker']);
    expect(evaluateBadges(rules, { score: 25, streak: 9 }).map((r) => r.name)).toEqual(['Starter', 'Champion', 'Streaker']);
  });
  it('awards nothing below every threshold', () => {
    expect(evaluateBadges(rules, { score: 1, streak: 1 })).toEqual([]);
  });
});
