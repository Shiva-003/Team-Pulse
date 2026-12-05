import type { Challenge, ChallengeDetail } from '$lib/types/challenge';
import type { Goal, Habit, Streak } from '$lib/types/habit';
import type { AppNotification } from '$lib/types/notification';
import type { User } from '$lib/types/user';

export const TEAM_A = '33333333-3333-4333-8333-333333333333';
export const TEAM_B = '44444444-4444-4444-8444-444444444444';

export const user = (over: Partial<User> = {}): User => ({
  id: 'u-me',
  email: 'alpha1@teampulse.local',
  fullName: 'Alpha One',
  role: 'employee',
  isActive: true,
  teamIds: [TEAM_A],
  managedTeamIds: [],
  teamNames: { [TEAM_A]: 'Team Alpha' },
  ...over,
});

export const habit = (over: Partial<Habit> = {}): Habit => ({
  id: 'h1',
  ownerId: 'u-me',
  title: 'Morning walk',
  description: '',
  activityType: 'steps',
  scope: 'private',
  teamId: null,
  isActive: true,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
  ...over,
});

export const streak = (over: Partial<Streak> = {}): Streak => ({
  habitId: 'h1',
  current: 3,
  longest: 5,
  lastCompletedOn: '2026-01-01',
  active: true,
  ...over,
});

export const goal = (over: Partial<Goal> = {}): Goal => ({
  id: 'g1',
  title: 'Walk 20 times',
  activityType: 'steps',
  targetCount: 20,
  startDate: '2026-01-01',
  endDate: '2026-12-31',
  createdAt: '',
  updatedAt: '',
  ...over,
});

export const challenge = (over: Partial<Challenge> = {}): Challenge => ({
  id: '55555555-5555-4555-8555-555555555555',
  title: 'May Steps',
  description: '',
  activityType: 'steps',
  startDate: '2026-05-01',
  endDate: '2026-05-31',
  teamId: null,
  status: 'active',
  participantCount: 2,
  joined: false,
  canManage: false,
  ...over,
});

export const challengeDetail = (over: Partial<ChallengeDetail> = {}): ChallengeDetail => ({
  ...challenge(),
  badgeRules: [],
  me: null,
  winners: [],
  ...over,
});

export const notification = (over: Partial<AppNotification> = {}): AppNotification => ({
  id: 'n1',
  type: 'streak_milestone',
  title: '7-day streak!',
  body: 'Keep going',
  data: {},
  createdAt: new Date().toISOString(),
  read: false,
  ...over,
});
