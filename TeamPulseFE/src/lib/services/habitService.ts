import type { ActivityType, Page } from '$lib/types/common';
import type {
  Activity,
  CompletionResult,
  Goal,
  Habit,
  HabitScope,
  NewGoal,
  NewHabit,
  Streak,
} from '$lib/types/habit';
import { api } from './apiClient';

export interface HabitFilter {
  activityType?: ActivityType;
  scope?: HabitScope;
  isActive?: boolean;
  page?: number;
  pageSize?: number;
}

export const habitService = {
  list: (filter: HabitFilter = {}) => api.get<Page<Habit>>('/habits', { ...filter }),
  get: (id: string) => api.get<Habit>(`/habits/${id}`),
  create: (habit: NewHabit) => api.post<Habit>('/habits', habit),
  update: (id: string, patch: Partial<Pick<Habit, 'title' | 'description' | 'activityType' | 'isActive'>>) =>
    api.patch<Habit>(`/habits/${id}`, patch),
  remove: (id: string) => api.delete<{ id: string; deleted: true }>(`/habits/${id}`),

  listGoals: (page = 1, pageSize = 20) => api.get<Page<Goal>>('/goals', { page, pageSize }),
  createGoal: (goal: NewGoal) => api.post<Goal>('/goals', goal),
  updateGoal: (id: string, patch: Partial<NewGoal>) => api.patch<Goal>(`/goals/${id}`, patch),
  removeGoal: (id: string) => api.delete<{ id: string; deleted: true }>(`/goals/${id}`),

  // Safe to repeat: a duplicate is reported, not an error.
  complete: (habitId: string, completedOn?: string) =>
    api.post<CompletionResult>('/events/activity', { habitId, completedOn }),
  listActivity: (
    filter: {
      from?: string;
      to?: string;
      activityType?: ActivityType;
      habitId?: string;
      page?: number;
      pageSize?: number;
    } = {},
  ) => api.get<Page<Activity>>('/events/activity', filter),
  streaks: () => api.get<Streak[]>('/streaks'),
  streak: (habitId: string) => api.get<Streak>(`/streaks/${habitId}`),
};
