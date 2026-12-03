import type { ActivityType } from '../types/domain';

export interface ActivityInput {
  eventId: string;
  userId: string;
  teamIds: string[];
  activityType: ActivityType;
  completedOn: string; // yyyy-mm-dd
}

export interface DayPoint {
  date: string;
  completions: number;
  byType: Partial<Record<ActivityType, number>>;
}

export interface TeamAggregate {
  days: DayPoint[];
  // distinct people in the range, never who they are
  contributors: number;
}

export interface UserAggregate {
  days: DayPoint[];
}

// Deliberately no method returns user identities for a team, only counts (privacy rule).
// Implementations: DynamoDB and in-memory (tests).
export interface AggregateStore {
  // false if this eventId was already recorded
  recordActivity(a: ActivityInput): Promise<boolean>;
  getTeamAggregate(teamId: string, from: string, to: string, activityType?: ActivityType): Promise<TeamAggregate>;
  getUserAggregate(userId: string, from: string, to: string, activityType?: ActivityType): Promise<UserAggregate>;
}
