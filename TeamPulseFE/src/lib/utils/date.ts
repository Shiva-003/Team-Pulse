// Days are `YYYY-MM-DD` strings like the API. Math is done in UTC so daylight saving never shifts a day.

const DAY_MS = 86_400_000;

/** Local calendar day of `d` as `YYYY-MM-DD`. */
export function toDay(d: Date = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

const parse = (day: string) => Date.parse(`${day}T00:00:00Z`);

export function addDays(day: string, n: number): string {
  return new Date(parse(day) + n * DAY_MS).toISOString().slice(0, 10);
}

/** Negative when `b` is earlier. */
export function daysBetween(a: string, b: string): number {
  return Math.round((parse(b) - parse(a)) / DAY_MS);
}

export const isValidDay = (s: string): boolean =>
  /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(parse(s)).toISOString().slice(0, 10) === s;

/** `2026-03-05` -> `5 Mar 2026` */
export function formatDay(day: string): string {
  if (!isValidDay(day)) return day;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const [y, m, d] = day.split('-').map(Number);
  return `${d} ${months[m! - 1]} ${y}`;
}

export function formatRange(from: string, to: string): string {
  return `${formatDay(from)} – ${formatDay(to)}`;
}

/** "just now", "5 minutes ago", "3 hours ago", "2 days ago", then the calendar date. */
export function timeAgo(iso: string, now: Date = new Date()): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return '';
  const secs = Math.max(0, Math.round((now.getTime() - t) / 1000));
  if (secs < 60) return 'just now';
  const mins = Math.floor(secs / 60);
  if (mins < 60) return `${mins} minute${mins === 1 ? '' : 's'} ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days} day${days === 1 ? '' : 's'} ago`;
  return formatDay(new Date(t).toISOString().slice(0, 10));
}
