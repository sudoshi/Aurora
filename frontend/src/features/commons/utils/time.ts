import { formatDate, formatDateTime } from "@/lib/dates";

/** "2:05 PM", for messages that already sit under a day heading. */
export function clockTime(value: string): string {
  return formatDateTime(value).split(", ").slice(-1)[0];
}

export function dayLabel(value: string, now: Date = new Date()): string {
  const day = new Date(value).toDateString();
  if (day === now.toDateString()) return "Today";
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (day === yesterday.toDateString()) return "Yesterday";
  return formatDate(value, { weekday: "long", month: "long", day: "numeric", year: "numeric" });
}

export function isSameDay(a: string, b: string): boolean {
  return new Date(a).toDateString() === new Date(b).toDateString();
}
