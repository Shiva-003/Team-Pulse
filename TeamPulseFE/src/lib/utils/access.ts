import type { User } from '$lib/types/user';
import { NAV_ITEMS, hasRole } from './role';

export const LOGIN_PATH = '/login';
export const HOME_PATH = '/dashboard';

export type AccessDecision = { allow: true } | { allow: false; redirect: string };

const stripTrailingSlash = (p: string) => (p.length > 1 ? p.replace(/\/+$/, '') : p);

// Only same-site relative paths are allowed, to block open redirects like `//evil.example`.
export function safeNext(next: string | null | undefined): string {
  if (!next || !next.startsWith('/') || next.startsWith('//') || next.includes('\\')) return HOME_PATH;
  if (stripTrailingSlash(next.split('?')[0]!) === LOGIN_PATH) return HOME_PATH;
  return next;
}

// This only hides screens for convenience. The backend still enforces roles.
export function decideAccess(pathname: string, user: User | null): AccessDecision {
  const path = stripTrailingSlash(pathname);

  if (path === LOGIN_PATH) {
    return user ? { allow: false, redirect: HOME_PATH } : { allow: true };
  }
  if (!user) {
    const next = path === '/' ? '' : `?next=${encodeURIComponent(pathname)}`;
    return { allow: false, redirect: `${LOGIN_PATH}${next}` };
  }
  if (path === '/') return { allow: false, redirect: HOME_PATH };

  // `/challenge/[id]` is covered by the challenges entry.
  const item = NAV_ITEMS.find((i) => path === i.href || path.startsWith(`${i.href}/`));
  if (item?.roles && !hasRole(user, ...item.roles)) return { allow: false, redirect: HOME_PATH };
  return { allow: true };
}
