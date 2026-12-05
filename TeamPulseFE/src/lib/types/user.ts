export const ROLES = ['employee', 'manager', 'admin'] as const;
export type Role = (typeof ROLES)[number];

/** The signed-in user as returned by `/auth/login`, `/auth/refresh` and `/auth/me`. */
export interface User {
  id: string;
  email: string;
  fullName: string;
  role: Role;
  isActive: boolean;
  teamIds: string[];
  managedTeamIds: string[];
  /** team id -> team name */
  teamNames: Record<string, string>;
}

/** A row in the admin user list. */
export interface UserSummary {
  id: string;
  email: string;
  fullName: string;
  role: Role;
  isActive: boolean;
  createdAt: string;
}

export interface Team {
  id: string;
  name: string;
  managerId: string | null;
  memberCount: number;
  createdAt: string;
}

export interface TeamMember {
  id: string;
  fullName: string;
  email: string;
  role: Role;
}
