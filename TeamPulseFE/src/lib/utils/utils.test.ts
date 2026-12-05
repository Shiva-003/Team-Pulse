import { describe, expect, it } from 'vitest';
import type { User } from '$lib/types/user';
import { challengeSchema } from '$lib/validation/challengeSchema';
import { goalSchema, habitSchema } from '$lib/validation/habitSchema';
import { loginSchema } from '$lib/validation/loginSchema';
import { profileSchema } from '$lib/validation/profileSchema';
import { decideAccess, safeNext } from './access';
import { addDays, daysBetween, formatDay, isValidDay, timeAgo, toDay } from './date';
import { cleanParams, matchesSearch } from './filters';
import { formatPercent, initials, pluralize, ratio } from './formatters';
import { validate } from './forms';
import { hasRole, navFor } from './role';

const mk = (role: User['role']): User => ({
  id: 'u',
  email: 'u@x.y',
  fullName: 'U',
  role,
  isActive: true,
  teamIds: [],
  managedTeamIds: [],
  teamNames: {},
});

describe('role-based navigation', () => {
  const labels = (role: User['role']) => navFor(mk(role)).map((i) => i.label);

  it('shows the admin screen to admins and managers only', () => {
    expect(labels('admin')).toContain('Admin');
    expect(labels('manager')).toContain('Admin');
    expect(labels('employee')).not.toContain('Admin');
  });

  it('gives every role the core screens', () => {
    for (const role of ['employee', 'manager', 'admin'] as const) {
      expect(labels(role)).toEqual(
        expect.arrayContaining([
          'Dashboard',
          'Habits',
          'Challenges',
          'Analytics',
          'Notifications',
          'Profile',
        ]),
      );
    }
  });

  it('shows Recommendations to employees and managers, not admins (they have no habits)', () => {
    expect(labels('employee')).toContain('Recommendations');
    expect(labels('manager')).toContain('Recommendations');
    expect(labels('admin')).not.toContain('Recommendations');
    expect(decideAccess('/recommendations', mk('admin'))).toEqual({ allow: false, redirect: '/dashboard' });
    expect(decideAccess('/recommendations', mk('employee'))).toEqual({ allow: true });
  });

  it('hasRole is false for signed-out users', () => {
    expect(hasRole(null, 'employee')).toBe(false);
    expect(hasRole(mk('manager'), 'admin', 'manager')).toBe(true);
  });
});

describe('route access', () => {
  it('sends signed-out users to login and remembers where they were going', () => {
    expect(decideAccess('/habits', null)).toEqual({ allow: false, redirect: '/login?next=%2Fhabits' });
    expect(decideAccess('/', null)).toEqual({ allow: false, redirect: '/login' });
    expect(decideAccess('/login', null)).toEqual({ allow: true });
  });

  it('keeps signed-in users away from the login page and the empty root', () => {
    expect(decideAccess('/login', mk('employee'))).toEqual({ allow: false, redirect: '/dashboard' });
    expect(decideAccess('/', mk('employee'))).toEqual({ allow: false, redirect: '/dashboard' });
  });

  it('blocks employees from /admin (and anything below it) but lets managers and admins in', () => {
    expect(decideAccess('/admin', mk('employee'))).toEqual({ allow: false, redirect: '/dashboard' });
    expect(decideAccess('/admin/users', mk('manager'))).toEqual({ allow: true });
    expect(decideAccess('/admin', mk('admin'))).toEqual({ allow: true });
    expect(decideAccess('/admin/', mk('admin'))).toEqual({ allow: true });
  });

  it('allows ordinary screens including a single challenge page', () => {
    expect(decideAccess('/habits', mk('employee'))).toEqual({ allow: true });
    expect(decideAccess('/challenge/0b0e8c0e-0000-4000-8000-000000000000', mk('employee'))).toEqual({
      allow: true,
    });
  });

  it('safeNext only accepts same-site relative paths (no open redirect)', () => {
    expect(safeNext('/habits')).toBe('/habits');
    expect(safeNext('/challenges?status=active')).toBe('/challenges?status=active');
    for (const bad of [
      'https://evil.example',
      '//evil.example',
      '/\\evil.example',
      'javascript:alert(1)',
      '',
      null,
      undefined,
    ]) {
      expect(safeNext(bad as string | null | undefined), String(bad)).toBe('/dashboard');
    }
    expect(safeNext('/login')).toBe('/dashboard');
  });
});

describe('dates', () => {
  it('does calendar arithmetic without time-zone drift', () => {
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2024-02-28', 1)).toBe('2024-02-29');
    expect(daysBetween('2026-01-01', '2026-01-31')).toBe(30);
    expect(daysBetween('2026-01-31', '2026-01-01')).toBe(-30);
  });

  it('validates and formats calendar days', () => {
    expect(isValidDay('2026-02-30')).toBe(false);
    expect(isValidDay('2026-2-3')).toBe(false);
    expect(isValidDay('2026-02-28')).toBe(true);
    expect(formatDay('2026-03-05')).toBe('5 Mar 2026');
    expect(formatDay('nonsense')).toBe('nonsense');
    expect(toDay(new Date(2026, 0, 9))).toBe('2026-01-09');
  });

  it('describes elapsed time in plain words', () => {
    const now = new Date('2026-05-10T12:00:00Z');
    expect(timeAgo('2026-05-10T11:59:40Z', now)).toBe('just now');
    expect(timeAgo('2026-05-10T11:55:00Z', now)).toBe('5 minutes ago');
    expect(timeAgo('2026-05-10T11:00:00Z', now)).toBe('1 hour ago');
    expect(timeAgo('2026-05-08T12:00:00Z', now)).toBe('2 days ago');
    expect(timeAgo('2026-04-01T12:00:00Z', now)).toBe('1 Apr 2026');
    expect(timeAgo('garbage', now)).toBe('');
  });
});

describe('formatters and filters', () => {
  it('formats counts and ratios', () => {
    expect(pluralize(1, 'day')).toBe('1 day');
    expect(pluralize(3, 'day')).toBe('3 days');
    expect(formatPercent(0.4286)).toBe('43%');
    expect(initials('  Alpha  One Two ')).toBe('AO');
    expect(ratio(5, 10)).toBe(0.5);
    expect(ratio(15, 10)).toBe(1);
    expect(ratio(3, 0)).toBe(0);
    expect(ratio(-2, 10)).toBe(0);
  });

  it('cleans query params and searches case-insensitively', () => {
    expect(cleanParams({ a: 'x', b: '', c: null, d: undefined, e: 0, f: false })).toEqual({
      a: 'x',
      e: 0,
      f: false,
    });
    expect(matchesSearch('WALK', 'Morning walk', null)).toBe(true);
    expect(matchesSearch('  ', 'anything')).toBe(true);
    expect(matchesSearch('zzz', 'a', 'b')).toBe(false);
  });
});

describe('validation schemas (mirror the API rules)', () => {
  it('login', () => {
    expect(validate(loginSchema, { email: 'A@B.CO ', password: 'x' })).toEqual({
      ok: true,
      data: { email: 'a@b.co', password: 'x' },
    });
    const bad = validate(loginSchema, { email: 'nope', password: '' });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(Object.keys(bad.errors).sort()).toEqual(['email', 'password']);
  });

  it('habit: team habits need a team, private ones must not have one', () => {
    expect(validate(habitSchema, { title: 'Walk', activityType: 'steps' }).ok).toBe(true);
    expect(validate(habitSchema, { title: 'Walk', activityType: 'steps', scope: 'team' }).ok).toBe(false);
    expect(
      validate(habitSchema, {
        title: 'Walk',
        activityType: 'steps',
        scope: 'private',
        teamId: '11111111-1111-4111-8111-111111111111',
      }).ok,
    ).toBe(false);
    expect(validate(habitSchema, { title: '   ', activityType: 'steps' }).ok).toBe(false);
    expect(validate(habitSchema, { title: 'x', activityType: 'flying' }).ok).toBe(false);
  });

  it('goal: target and date rules', () => {
    const base = { title: 'g', targetCount: 5, startDate: '2026-01-10', endDate: '2026-01-20' };
    expect(validate(goalSchema, base).ok).toBe(true);
    expect(validate(goalSchema, { ...base, endDate: '2026-01-05' }).ok).toBe(false);
    expect(validate(goalSchema, { ...base, startDate: '2026-02-30' }).ok).toBe(false);
    expect(validate(goalSchema, { ...base, targetCount: 0 }).ok).toBe(false);
    expect(validate(goalSchema, { ...base, targetCount: 1.5 }).ok).toBe(false);
    expect(validate(goalSchema, { ...base, targetCount: Number.NaN }).ok).toBe(false);
  });

  it('challenge: dates, length, unique badge names', () => {
    const base = { title: 'Steps', startDate: '2026-01-01', endDate: '2026-01-31' };
    expect(validate(challengeSchema, base).ok).toBe(true);
    expect(validate(challengeSchema, { ...base, endDate: '2025-12-01' }).ok).toBe(false);
    expect(validate(challengeSchema, { ...base, endDate: '2028-01-01' }).ok).toBe(false);
    const rule = (name: string) => ({ name, metric: 'completions', threshold: 5 });
    expect(validate(challengeSchema, { ...base, badgeRules: [rule('Gold'), rule('gold')] }).ok).toBe(false);
    expect(validate(challengeSchema, { ...base, badgeRules: [rule('Gold'), rule('Silver')] }).ok).toBe(true);
  });

  it('profile: password change needs the current password and 10+ characters', () => {
    expect(validate(profileSchema, { fullName: 'New Name' }).ok).toBe(true);
    expect(validate(profileSchema, {}).ok).toBe(false);
    expect(validate(profileSchema, { newPassword: 'longenough1' }).ok).toBe(false);
    expect(validate(profileSchema, { currentPassword: 'old', newPassword: 'short' }).ok).toBe(false);
    expect(validate(profileSchema, { currentPassword: 'old', newPassword: 'longenough1' }).ok).toBe(true);
  });
});
