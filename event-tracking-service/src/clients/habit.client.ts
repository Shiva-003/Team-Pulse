import { config } from '../config';
import type { ActivityType } from '../types/domain';
import { ApiError } from '../utils/ApiError';

export interface HabitInfo {
  id: string;
  title: string;
  activityType: ActivityType;
  isActive: boolean;
}

export interface HabitClient {
  // uses the caller's token so habit-service decides who can see the habit
  get(habitId: string, authorization: string, requestId?: string): Promise<HabitInfo | null>;
}

export class HttpHabitClient implements HabitClient {
  constructor(private readonly fetchImpl: typeof fetch = fetch) {}

  async get(habitId: string, authorization: string, requestId?: string): Promise<HabitInfo | null> {
    if (!config.HABIT_SERVICE_URL) throw new ApiError(503, 'habit-service is not configured', 'UNAVAILABLE');
    let res: Response;
    try {
      res = await this.fetchImpl(`${config.HABIT_SERVICE_URL.replace(/\/$/, '')}/api/habits/${encodeURIComponent(habitId)}`, {
        headers: { authorization, ...(requestId ? { 'x-request-id': requestId } : {}) },
        signal: AbortSignal.timeout(3000),
      });
    } catch {
      throw new ApiError(502, 'habit-service is unreachable', 'UPSTREAM_UNAVAILABLE');
    }
    if (res.status === 404 || res.status === 403) return null;
    if (res.status === 401) throw ApiError.unauthorized();
    if (!res.ok) throw new ApiError(502, 'habit-service returned an error', 'UPSTREAM_ERROR');
    const body = (await res.json()) as { data?: HabitInfo };
    if (!body.data?.id) throw new ApiError(502, 'habit-service returned an invalid response', 'UPSTREAM_ERROR');
    return body.data;
  }
}
