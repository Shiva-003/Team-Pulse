import type {
  BadgeRule,
  Challenge,
  ChallengeDetail,
  CheckInResult,
  ChallengeStatus,
  Leaderboard,
  LeaderboardView,
  NewBadgeRule,
  NewChallenge,
} from '$lib/types/challenge';
import type { ActivityType, Page } from '$lib/types/common';
import { api } from './apiClient';

export const challengeService = {
  list: (
    filter: { status?: ChallengeStatus; activityType?: ActivityType; page?: number; pageSize?: number } = {},
  ) => api.get<Page<Challenge>>('/challenges', filter),
  get: (id: string) => api.get<ChallengeDetail>(`/challenges/${id}`),
  create: (challenge: NewChallenge) => api.post<Challenge>('/challenges', challenge),
  update: (id: string, patch: { title?: string; description?: string; endDate?: string }) =>
    api.patch<Challenge>(`/challenges/${id}`, patch),
  remove: (id: string) => api.delete<{ id: string; deleted: true }>(`/challenges/${id}`),
  addBadgeRule: (id: string, rule: NewBadgeRule) =>
    api.post<BadgeRule>(`/challenges/${id}/badge-rules`, rule),

  join: (id: string, teamId?: string) =>
    api.post<{ challengeId: string; joined: true; alreadyJoined: boolean; teamId: string | null }>(
      `/challenges/${id}/join`,
      teamId ? { teamId } : {},
    ),
  // "I did it today": one point per day, joining alone scores nothing.
  checkIn: (id: string) => api.post<CheckInResult>(`/challenges/${id}/check-in`, {}),
  leave: (id: string) => api.delete<{ challengeId: string; joined: false }>(`/challenges/${id}/join`),

  // Without `view` the server picks one: individual for participants, team for everyone else.
  leaderboard: (id: string, view?: LeaderboardView) =>
    api.get<Leaderboard>(`/challenges/${id}/leaderboard`, { view }),
};
