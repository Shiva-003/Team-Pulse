import type { ActivityType } from '$lib/types/common';

export const ACTIVITY_LABEL: Record<ActivityType, string> = {
  exercise: 'Exercise',
  hydration: 'Hydration',
  sleep: 'Sleep',
  nutrition: 'Nutrition',
  mindfulness: 'Mindfulness',
  steps: 'Steps',
  other: 'Other',
};

export const activityLabel = (t: ActivityType | null | undefined): string =>
  t ? ACTIVITY_LABEL[t] : 'Any activity';

export function pluralize(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** "07:00" -> "7:00 AM", "19:30" -> "7:30 PM" */
export function clockLabel(hhmm: string): string {
  const [h = 0, m = 0] = hhmm.split(':').map(Number);
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

/** 0.4286 -> "43%" */
export const formatPercent = (ratio: number): string => `${Math.round(ratio * 100)}%`;

export const formatNumber = (n: number): string => new Intl.NumberFormat('en-US').format(n);

export const initials = (fullName: string): string =>
  fullName
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');

/** Progress as 0..1. A zero target gives 0. */
export function ratio(value: number, target: number): number {
  if (!Number.isFinite(value) || !Number.isFinite(target) || target <= 0) return 0;
  return Math.min(1, Math.max(0, value / target));
}
