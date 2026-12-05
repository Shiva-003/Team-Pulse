import { describe, expect, it } from 'vitest';
import { goal, habit, TEAM_A, TEAM_B, user } from '../../test-utils/fixtures';
import { canCompleteHabit, canEditHabit, goalProgress } from './habits';

describe('habit permissions (hide what the API would reject)', () => {
  it('you can complete your own habits and your own team habits, not paused or foreign ones', () => {
    const me = user();
    expect(canCompleteHabit(habit(), me)).toBe(true);
    expect(canCompleteHabit(habit({ isActive: false }), me)).toBe(false);
    expect(canCompleteHabit(habit({ ownerId: 'other' }), me)).toBe(false);
    expect(canCompleteHabit(habit({ ownerId: 'other', scope: 'team', teamId: TEAM_A }), me)).toBe(true);
    expect(canCompleteHabit(habit({ ownerId: 'other', scope: 'team', teamId: TEAM_B }), me)).toBe(false);
  });

  it('managers observe team habits of teams they only manage', () => {
    const boss = user({ role: 'manager', teamIds: [], managedTeamIds: [TEAM_A] });
    expect(canCompleteHabit(habit({ ownerId: 'other', scope: 'team', teamId: TEAM_A }), boss)).toBe(false);
  });

  it('owners edit; admins edit team habits but never private ones', () => {
    expect(canEditHabit(habit(), user())).toBe(true);
    expect(canEditHabit(habit({ ownerId: 'other', scope: 'team', teamId: TEAM_A }), user())).toBe(false);
    const admin = user({ id: 'admin', role: 'admin' });
    expect(canEditHabit(habit({ ownerId: 'other', scope: 'team', teamId: TEAM_A }), admin)).toBe(true);
    expect(canEditHabit(habit({ ownerId: 'other' }), admin)).toBe(false);
  });
});

describe('goalProgress', () => {
  const g = goal({ targetCount: 10, startDate: '2026-03-01', endDate: '2026-03-10' });

  it('is in progress inside the dates, with whole days left counting today', () => {
    expect(goalProgress(g, 4, '2026-03-08')).toMatchObject({
      state: 'active',
      ratio: 0.4,
      remaining: 6,
      daysLeft: 3,
    });
    expect(goalProgress(g, 0, '2026-03-10').daysLeft).toBe(1);
  });

  it('is achieved as soon as the target is met, even early or late', () => {
    expect(goalProgress(g, 10, '2026-03-02').state).toBe('achieved');
    expect(goalProgress(g, 12, '2026-04-01')).toMatchObject({ state: 'achieved', ratio: 1, remaining: 0 });
  });

  it('is upcoming before the start and missed after the end', () => {
    expect(goalProgress(g, 0, '2026-02-20')).toMatchObject({ state: 'upcoming', daysLeft: 10 });
    expect(goalProgress(g, 3, '2026-03-11')).toMatchObject({ state: 'missed', daysLeft: 0 });
  });
});
