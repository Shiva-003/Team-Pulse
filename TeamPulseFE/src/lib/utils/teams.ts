import type { User } from '$lib/types/user';

export interface TeamOption {
  id: string;
  name: string;
}

const toOptions = (ids: string[], names: Record<string, string>): TeamOption[] =>
  [...new Set(ids)]
    .map((id) => ({ id, name: names[id] ?? 'Unnamed team' }))
    .sort((a, b) => a.name.localeCompare(b.name));

/** Teams the user belongs to (the ones they can share a habit with). */
export const memberTeams = (user: Pick<User, 'teamIds' | 'teamNames'>): TeamOption[] =>
  toOptions(user.teamIds, user.teamNames);

/** Teams the user manages. */
export const managedTeams = (user: Pick<User, 'managedTeamIds' | 'teamNames'>): TeamOption[] =>
  toOptions(user.managedTeamIds, user.teamNames);

/** Every team the user is connected to, as member or manager. */
export const allMyTeams = (user: Pick<User, 'teamIds' | 'managedTeamIds' | 'teamNames'>): TeamOption[] =>
  toOptions([...user.teamIds, ...user.managedTeamIds], user.teamNames);
