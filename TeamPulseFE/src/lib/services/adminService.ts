import type { Page } from '$lib/types/common';
import type { Role, Team, TeamMember, UserSummary } from '$lib/types/user';
import { api } from './apiClient';

export interface NewUser {
  email: string;
  fullName: string;
  role: Role;
  password: string;
  teamIds?: string[];
}

export const adminService = {
  listUsers: (opts: { role?: Role; q?: string; page?: number; pageSize?: number } = {}) =>
    api.get<Page<UserSummary>>('/users', opts),
  createUser: (user: NewUser) => api.post<UserSummary>('/users', user),
  updateUser: (
    id: string,
    patch: { fullName?: string; role?: Role; isActive?: boolean; password?: string },
  ) => api.patch<UserSummary>(`/users/${id}`, patch),

  listTeams: () => api.get<Team[]>('/teams'),
  createTeam: (name: string, managerId?: string | null) => api.post<Team>('/teams', { name, managerId }),
  updateTeam: (id: string, patch: { name?: string; managerId?: string | null }) =>
    api.patch<Team>(`/teams/${id}`, patch),
  // Active users who are not in the team yet.
  listCandidates: (teamId: string) => api.get<TeamMember[]>(`/teams/${teamId}/candidates`),
  listMembers: (teamId: string) => api.get<TeamMember[]>(`/teams/${teamId}/members`),
  addMember: (teamId: string, userId: string) => api.post(`/teams/${teamId}/members`, { userId }),
  removeMember: (teamId: string, userId: string) => api.delete(`/teams/${teamId}/members/${userId}`),
};
