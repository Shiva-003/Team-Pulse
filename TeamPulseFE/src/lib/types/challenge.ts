import type { ActivityType, DateString } from './common';

export type ChallengeStatus = 'upcoming' | 'active' | 'completed';
export type BadgeMetric = 'completions' | 'streak';
export type LeaderboardView = 'individual' | 'team';

export interface Challenge {
  id: string;
  title: string;
  description: string;
  activityType: ActivityType | null;
  startDate: DateString;
  endDate: DateString;
  teamId: string | null;
  status: ChallengeStatus;
  participantCount: number;
  joined: boolean;
  /** True for the creator and for admins: the only people allowed to edit or delete. */
  canManage: boolean;
}

export interface BadgeRule {
  id: string;
  name: string;
  metric: BadgeMetric;
  threshold: number;
}

export interface NewBadgeRule {
  name: string;
  metric: BadgeMetric;
  threshold: number;
}

export interface Winner {
  name: string;
  score: number;
}

export interface ChallengeDetail extends Challenge {
  badgeRules: BadgeRule[];
  /** Present only for participants. */
  me: { score: number; badges: string[]; checkedInToday: boolean } | null;
  winners: Winner[];
}

/** Answer to "I did it today". Safe to repeat: `alreadyCheckedIn` is then true and nothing changes. */
export interface CheckInResult {
  challengeId: string;
  checkedInToday: true;
  alreadyCheckedIn: boolean;
  score: number;
  /** Days in a row, null when today was already counted. */
  streak: number | null;
  newBadges: string[];
}

export interface NewChallenge {
  title: string;
  description?: string;
  activityType?: ActivityType | null;
  startDate: DateString;
  endDate: DateString;
  teamId?: string | null;
  badgeRules?: NewBadgeRule[];
}

export interface IndividualEntry {
  rank: number;
  userId: string;
  name: string;
  teamName: string | null;
  score: number;
}

export interface TeamEntry {
  rank: number;
  teamId: string;
  teamName: string;
  score: number;
  participants: number;
  average: number;
}

/** Individual standings are only returned to participants; everyone else gets the team board. */
export interface Leaderboard<E = IndividualEntry | TeamEntry> {
  challengeId: string;
  view: LeaderboardView;
  status: ChallengeStatus;
  entries: E[];
  winners: E[];
}
