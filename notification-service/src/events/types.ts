import type { ActivityType } from '../types/domain';

// Domain events. Same shape over local HTTP and EventBridge.
interface Base<T extends string, D> {
  id: string;
  type: T;
  occurredAt: string; // ISO timestamp
  data: D;
}

export type ActivityCompleted = Base<
  'ActivityCompleted',
  {
    userId: string;
    userName: string;
    teamIds: string[];
    habitId: string;
    activityType: ActivityType;
    completedOn: string; // yyyy-mm-dd
    currentStreak: number;
  }
>;

export type StreakMilestone = Base<
  'StreakMilestone',
  { userId: string; habitId: string; habitTitle: string; streak: number }
>;

export type BadgeAwarded = Base<
  'BadgeAwarded',
  { userId: string; challengeId: string; challengeTitle: string; badgeName: string }
>;

export type ChallengeCreated = Base<
  'ChallengeCreated',
  { challengeId: string; title: string; teamId: string | null; startDate: string; endDate: string }
>;

export type ChallengeEndingSoon = Base<
  'ChallengeEndingSoon',
  { userId: string; challengeId: string; challengeTitle: string; endDate: string; daysLeft: number }
>;

export type DomainEvent = ActivityCompleted | StreakMilestone | BadgeAwarded | ChallengeCreated | ChallengeEndingSoon;
export type DomainEventType = DomainEvent['type'];

export const EVENT_TYPES: DomainEventType[] = ['ActivityCompleted', 'StreakMilestone', 'BadgeAwarded', 'ChallengeCreated', 'ChallengeEndingSoon'];
