import type { AnalyticsQuery, Dashboard, TeamSummary, UserSummary } from '$lib/types/analytics';
import { api } from './apiClient';

export const insightService = {
  dashboard: (query: AnalyticsQuery = {}) => api.get<Dashboard>('/insights/dashboard', { ...query }),
  mySummary: (query: AnalyticsQuery = {}) => api.get<UserSummary>('/insights/me/summary', { ...query }),
  teamSummary: (teamId: string, query: AnalyticsQuery = {}) =>
    api.get<TeamSummary>(`/insights/teams/${teamId}/summary`, { ...query }),
};
