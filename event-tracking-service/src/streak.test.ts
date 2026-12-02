import { describe, expect, it } from 'vitest';
import { computeStreak, isStreakActive, milestoneReached } from './handlers/streak.handler';
import { addDays, daysBetween } from './utils/dates';

describe('date helpers', () => {
  it('add days across month, year and leap boundaries', () => {
    expect(addDays('2026-01-31', 1)).toBe('2026-02-01');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('daysBetween is exact (no DST drift)', () => {
    expect(daysBetween('2026-03-07', '2026-03-09')).toBe(2); // US DST change weekend
    expect(daysBetween('2026-10-24', '2026-10-26')).toBe(2); // EU DST change weekend
    expect(daysBetween('2026-05-02', '2026-05-01')).toBe(-1);
  });
});

describe('computeStreak', () => {
  it('empty history has no streak', () => {
    expect(computeStreak([])).toEqual({ current: 0, longest: 0, lastCompletedOn: null });
  });

  it('a single day is a streak of 1', () => {
    expect(computeStreak(['2026-05-01'])).toEqual({ current: 1, longest: 1, lastCompletedOn: '2026-05-01' });
  });

  it('consecutive days extend the streak', () => {
    expect(computeStreak(['2026-05-01', '2026-05-02', '2026-05-03'])).toMatchObject({ current: 3, longest: 3 });
  });

  it('a gap resets the current streak but keeps the longest', () => {
    const s = computeStreak(['2026-05-01', '2026-05-02', '2026-05-03', '2026-05-05', '2026-05-06']);
    expect(s).toMatchObject({ current: 2, longest: 3, lastCompletedOn: '2026-05-06' });
  });

  it('ignores duplicates and input order', () => {
    expect(computeStreak(['2026-05-03', '2026-05-01', '2026-05-02', '2026-05-02'])).toMatchObject({ current: 3, longest: 3 });
  });

  it('a back-filled day that closes a gap merges two runs', () => {
    const before = computeStreak(['2026-05-01', '2026-05-02', '2026-05-04', '2026-05-05']);
    expect(before.current).toBe(2);
    const after = computeStreak(['2026-05-01', '2026-05-02', '2026-05-03', '2026-05-04', '2026-05-05']);
    expect(after).toMatchObject({ current: 5, longest: 5 });
  });

  it('works across month and year boundaries', () => {
    expect(computeStreak(['2026-12-30', '2026-12-31', '2027-01-01'])).toMatchObject({ current: 3, longest: 3 });
  });

  it('longest can come from an earlier run than the current one', () => {
    const days = ['2026-01-01', '2026-01-02', '2026-01-03', '2026-01-04', '2026-02-01'];
    expect(computeStreak(days)).toMatchObject({ current: 1, longest: 4 });
  });
});

describe('isStreakActive', () => {
  it('active when the last completion is today or yesterday', () => {
    expect(isStreakActive('2026-05-10', '2026-05-10')).toBe(true);
    expect(isStreakActive('2026-05-09', '2026-05-10')).toBe(true);
  });
  it('lapsed after a missed day, and with no history', () => {
    expect(isStreakActive('2026-05-08', '2026-05-10')).toBe(false);
    expect(isStreakActive(null, '2026-05-10')).toBe(false);
  });
});

describe('milestoneReached', () => {
  it('fires exactly when a milestone is reached', () => {
    expect(milestoneReached(2, 3)).toBe(3);
    expect(milestoneReached(6, 7)).toBe(7);
    expect(milestoneReached(29, 30)).toBe(30);
  });
  it('does not fire between milestones or when the streak did not grow', () => {
    expect(milestoneReached(3, 4)).toBeNull();
    expect(milestoneReached(5, 5)).toBeNull();
    expect(milestoneReached(0, 1)).toBeNull();
  });
  it('does not re-fire a milestone already passed', () => {
    expect(milestoneReached(3, 3)).toBeNull();
    expect(milestoneReached(7, 8)).toBeNull();
  });
  it('reports the highest milestone when a back-fill jumps over several', () => {
    expect(milestoneReached(2, 8)).toBe(7);
  });
});
