/**
 * Clinical dates have no time zone. The API sends them as "2025-04-10" or as
 * midnight UTC, so a local Date shows the day before west of Greenwich.
 */
const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})(?:$|[T ]00:00:00(?:\.0+)?(?:Z|\+00:00)?$)/;

export function parseClinicalDate(value: string): Date {
  const match = DATE_ONLY.exec(value);
  return match ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])) : new Date(value);
}

export function formatDate(value: string | null | undefined, options: Intl.DateTimeFormatOptions = { year: "numeric", month: "short", day: "numeric" }): string {
  if (!value) return "Undated";
  const date = parseClinicalDate(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString("en-US", options);
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return "Undated";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
}

export function ageAt(birth: string | null | undefined, at: Date = new Date()): number | null {
  if (!birth) return null;
  const born = parseClinicalDate(birth);
  if (Number.isNaN(born.getTime())) return null;
  const beforeBirthday = at.getMonth() < born.getMonth() || (at.getMonth() === born.getMonth() && at.getDate() < born.getDate());
  return at.getFullYear() - born.getFullYear() - (beforeBirthday ? 1 : 0);
}

/** "today", "in 3 days", "5 days overdue": for due dates. */
export function relativeDay(value: string | null | undefined, now: Date = new Date()): { label: string; overdue: boolean } {
  if (!value) return { label: "No due date", overdue: false };
  const day = parseClinicalDate(value);
  const start = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  const days = Math.round((start(day) - start(now)) / 86_400_000);
  if (days === 0) return { label: "Today", overdue: false };
  if (days === 1) return { label: "Tomorrow", overdue: false };
  if (days < 0) return { label: `${-days} ${days === -1 ? "day" : "days"} overdue`, overdue: true };
  return { label: days <= 14 ? `In ${days} days` : formatDate(value), overdue: false };
}

/** "treatment_recommendation" → "Treatment recommendation". */
export function humanize(value: string | null | undefined): string {
  if (!value) return "";
  const text = value.replace(/[_-]+/g, " ").trim();
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Value for a datetime-local input, in the reader's own time zone. */
export function toLocalInput(value: string | Date): string {
  const date = new Date(value);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
