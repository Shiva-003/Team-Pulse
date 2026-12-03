import type { ActivityType } from '../types/domain';
import type { ActivityInput, AggregateStore, DayPoint, TeamAggregate, UserAggregate } from './types';

// in-memory store for tests, behaves like the DynamoDB one
export class InMemoryAggregateStore implements AggregateStore {
  private seen = new Set<string>();
  private records: ActivityInput[] = [];

  async recordActivity(a: ActivityInput): Promise<boolean> {
    if (this.seen.has(a.eventId)) return false;
    this.seen.add(a.eventId);
    this.records.push(a);
    return true;
  }

  private days(rows: ActivityInput[], from: string, to: string, type?: ActivityType): DayPoint[] {
    const byDate = new Map<string, DayPoint>();
    for (const r of rows) {
      if (r.completedOn < from || r.completedOn > to) continue;
      if (type && r.activityType !== type) continue;
      const d = byDate.get(r.completedOn) ?? { date: r.completedOn, completions: 0, byType: {} };
      d.completions += 1;
      d.byType[r.activityType] = (d.byType[r.activityType] ?? 0) + 1;
      byDate.set(r.completedOn, d);
    }
    return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
  }

  async getTeamAggregate(teamId: string, from: string, to: string, type?: ActivityType): Promise<TeamAggregate> {
    const rows = this.records.filter((r) => r.teamIds.includes(teamId));
    const inRange = rows.filter((r) => r.completedOn >= from && r.completedOn <= to && (!type || r.activityType === type));
    return { days: this.days(rows, from, to, type), contributors: new Set(inRange.map((r) => r.userId)).size };
  }

  async getUserAggregate(userId: string, from: string, to: string, type?: ActivityType): Promise<UserAggregate> {
    return { days: this.days(this.records.filter((r) => r.userId === userId), from, to, type) };
  }
}
