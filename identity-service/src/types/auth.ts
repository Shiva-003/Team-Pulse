export const ROLES = ['employee', 'manager', 'admin'] as const;
export type Role = (typeof ROLES)[number];

// Claims in the access token
export interface AccessTokenPayload {
  sub: string; // user id
  role: Role;
  name?: string;
  teamIds?: string[]; // teams the user is a member of
  managedTeamIds?: string[]; // teams the user manages (managers)
  teamNames?: Record<string, string>; // team id -> name
}

export interface AuthUser {
  id: string;
  role: Role;
  name: string;
  teamIds: string[];
  managedTeamIds: string[];
  teamNames: Record<string, string>;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
      requestId?: string;
    }
  }
}
