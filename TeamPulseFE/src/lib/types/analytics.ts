import type { ActivityType, DateString } from './common';
import type { Role } from './user';

export type Granularity = 'day' | 'week' | 'month';

export interface DateRange {
  from: DateString;
  to: DateString;
}

export interface SeriesPoint {
  /** `YYYY-MM-DD` (day), Monday of the week (week), or `YYYY-MM` (month) */
  period: string;
  completions: number;
}

export type ByType = Partial<Record<ActivityType, number>>;

export interface UserSummary {
  range: DateRange;
  granularity: Granularity;
  totalCompletions: number;
  activeDays: number;
  /** share of days with at least one completion, 0..1 */
  consistency: number;
  byType: ByType;
  series: SeriesPoint[];
}

/** Returned when fewer people than the minimum group size contributed (default 1: only when nobody did): no numbers at all. */
export interface SuppressedTeamSummary {
  teamId: string;
  teamName?: string | null;
  range: DateRange;
  suppressed: true;
  reason: 'below_minimum_group_size';
  minGroupSize: number;
}

export interface ReleasedTeamSummary {
  teamId: string;
  teamName?: string | null;
  range: DateRange;
  suppressed: false;
  granularity: Granularity;
  contributors: number;
  totalCompletions: number;
  averageCompletionsPerContributor: number;
  byType: ByType;
  series: SeriesPoint[];
}

export type TeamSummary = SuppressedTeamSummary | ReleasedTeamSummary;

export interface Dashboard {
  role: Role;
  range: DateRange;
  teams: TeamSummary[];
  /** employees only */
  me?: UserSummary;
}

export interface AnalyticsQuery {
  from?: DateString;
  to?: DateString;
  activityType?: ActivityType;
  granularity?: Granularity;
}
