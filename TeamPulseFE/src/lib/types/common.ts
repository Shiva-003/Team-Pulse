export const ACTIVITY_TYPES = [
  'exercise',
  'hydration',
  'sleep',
  'nutrition',
  'mindfulness',
  'steps',
  'other',
] as const;
export type ActivityType = (typeof ACTIVITY_TYPES)[number];

/** `YYYY-MM-DD`, always a calendar day (no time zone). */
export type DateString = string;

/** Backend success envelope. The API client unwraps `data`, so services never see this. */
export interface ApiSuccess<T> {
  success: true;
  data: T;
  message?: string;
}

export interface ApiFailure {
  success: false;
  error: { code: string; message: string; details?: unknown };
}

export interface Page<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
}
