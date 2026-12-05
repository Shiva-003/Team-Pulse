import type { Role, User } from '$lib/types/user';

export const ROLE_LABEL: Record<Role, string> = {
  employee: 'Employee',
  manager: 'Manager',
  admin: 'Admin',
};

export const hasRole = (user: Pick<User, 'role'> | null | undefined, ...roles: Role[]): boolean =>
  !!user && roles.includes(user.role);

/** Admins only run the system, so they have no personal habits or scores. */
export const hasPersonalView = (user: Pick<User, 'role'> | null | undefined): boolean =>
  !!user && user.role !== 'admin';

export interface NavItem {
  href: string;
  label: string;
  /** Roles that see this item. Omitted = everyone signed in. */
  roles?: Role[];
}

/** `access.ts` uses this same list for route protection. */
export const NAV_ITEMS: NavItem[] = [
  { href: '/dashboard', label: 'Dashboard' },
  { href: '/habits', label: 'Habits' },
  { href: '/challenges', label: 'Challenges' },
  { href: '/analytics', label: 'Analytics' },
  { href: '/recommendations', label: 'Recommendations', roles: ['employee', 'manager'] },
  { href: '/notifications', label: 'Notifications' },
  { href: '/admin', label: 'Admin', roles: ['admin', 'manager'] },
  { href: '/profile', label: 'Profile' },
];

export const navFor = (user: Pick<User, 'role'> | null | undefined): NavItem[] =>
  NAV_ITEMS.filter((item) => !item.roles || hasRole(user, ...item.roles));
