import type { Recommendation, RecommendationList } from '$lib/types/recommendation';
import { api } from './apiClient';

/** Minutes UTC is ahead of local time, like getTimezoneOffset(). Rounded to the 15 minutes the API accepts. */
export const tzOffsetMinutes = (): number => Math.round(new Date().getTimezoneOffset() / 15) * 15 + 0;

export const recommendationService = {
  list: () => api.get<RecommendationList>('/recommendations', { tzOffsetMinutes: tzOffsetMinutes() }),
  accept: (habitId: string) =>
    api.post<Recommendation>(`/recommendations/${habitId}/accept`, { tzOffsetMinutes: tzOffsetMinutes() }),
  dismiss: (habitId: string) =>
    api.post<{ habitId: string; dismissed: true }>(`/recommendations/${habitId}/dismiss`),
};
