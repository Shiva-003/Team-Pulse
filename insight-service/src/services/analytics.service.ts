import type { DayPoint, TeamAggregate, UserAggregate } from '../store/types';
import { ACTIVITY_TYPES, MIN_GROUP_SIZE, type ActivityType } from '../types/domain';
import { addDays, daysBetween } from '../utils/dates';

export type Granularity = 'day' | 'week' | 'month';

export interface Range {
  from: string;
  to: string;
}

export const DEFAULT_RANGE_DAYS = 30;
export const MAX_RANGE_DAYS = 366;

export function resolveRange(input: { from?: string; to?: string }, today: string): Range {
  const to = input.to ?? today;
  const from = input.from ?? addDays(to, -(DEFAULT_RANGE_DAYS - 1));
  return { from, to };
}

export const rangeDays = (r: Range) => daysBetween(r.from, r.to) + 1;

// Monday of the week that contains the date
function weekStart(date: string): string {
  const dow = new Date(`${date}T00:00:00Z`).getUTCDay(); // 0 = Sunday
  return addDays(date, -((dow + 6) % 7));
}

export function bucketKey(date: string, g: Granularity): string {
  if (g === 'week') return weekStart(date);
  if (g === 'month') return date.slice(0, 7);
  return date;
}

export function buildSeries(days: DayPoint[], g: Granularity): Array<{ period: string; completions: number }> {
  const buckets = new Map<string, number>();
  for (const d of days) {
    const k = bucketKey(d.date, g);
    buckets.set(k, (buckets.get(k) ?? 0) + d.completions);
  }
  return [...buckets.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([period, completions]) => ({ period, completions }));
}

export function totalsByType(days: DayPoint[]): Partial<Record<ActivityType, number>> {
  const out: Partial<Record<ActivityType, number>> = {};
  for (const d of days) {
    for (const t of ACTIVITY_TYPES) {
      const count = d.byType[t];
      if (count) out[t] = (out[t] ?? 0) + count;
    }
  }
  return out;
}

function sum(days: DayPoint[]): number {
  let total = 0;
  for (const d of days) total += d.completions;
  return total;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

// only ever built for the logged in user's own id
export function summarizeUser(agg: UserAggregate, range: Range, g: Granularity) {
  const total = sum(agg.days);
  const activeDays = agg.days.length;
  return {
    range,
    granularity: g,
    totalCompletions: total,
    activeDays,
    consistency: round2(activeDays / rangeDays(range)), // share of days with a completion
    byType: totalsByType(agg.days),
    series: buildSeries(agg.days, g),
  };
}

export interface SuppressedSummary {
  suppressed: true;
  reason: 'below_minimum_group_size';
  minGroupSize: number;
}

// Privacy rule: with fewer than MIN_GROUP_SIZE contributors we return no numbers at all
// (not even totals), so one person's activity cannot be guessed. Counts only, never identities.
export function summarizeTeam(teamId: string, agg: TeamAggregate, range: Range, g: Granularity) {
  if (agg.contributors < MIN_GROUP_SIZE) {
    const s: SuppressedSummary = { suppressed: true, reason: 'below_minimum_group_size', minGroupSize: MIN_GROUP_SIZE };
    return { teamId, range, ...s };
  }
  const total = sum(agg.days);
  return {
    teamId,
    range,
    suppressed: false as const,
    granularity: g,
    contributors: agg.contributors,
    totalCompletions: total,
    averageCompletionsPerContributor: round2(total / agg.contributors),
    byType: totalsByType(agg.days),
    series: buildSeries(agg.days, g),
  };
}
