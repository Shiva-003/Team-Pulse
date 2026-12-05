export type QueryValue = string | number | boolean | null | undefined;

/** Drops empty values so they are not sent as `activityType=`. */
export function cleanParams<T extends Record<string, QueryValue>>(
  params: T,
): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {};
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === '') continue;
    out[k] = v;
  }
  return out;
}

/** Case-insensitive substring match across the given text fields. */
export function matchesSearch(query: string, ...fields: Array<string | null | undefined>): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return fields.some((f) => f?.toLowerCase().includes(q));
}
