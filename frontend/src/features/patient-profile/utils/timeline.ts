import type { ClinicalDomain, ClinicalEvent } from "../types/profile";
import { dateMs, hasEnded } from "./events";

export interface TimelineMark {
  key: string;
  start: number;
  /** Null for an entry without a duration. */
  end: number | null;
  open: boolean;
  events: ClinicalEvent[];
}

export interface TimelineRow {
  key: string;
  label: string;
  marks: TimelineMark[];
}

export interface TimelineGroup {
  domain: ClinicalDomain;
  count: number;
  rows: TimelineRow[];
}

export const TIMELINE_DOMAINS: readonly ClinicalDomain[] = ["condition", "medication", "procedure", "visit", "measurement", "observation"];
const RUNNING: readonly ClinicalDomain[] = ["condition", "medication"];
const DAY = 86_400_000;

function named(events: ClinicalEvent[], domain: ClinicalDomain, now: number): TimelineRow[] {
  const rows = new Map<string, TimelineMark[]>();
  for (const event of events) {
    const start = dateMs(event.start_date);
    // Without an end date, an entry marked as ended is drawn on its start day only.
    const running = RUNNING.includes(domain) && !hasEnded(event);
    const end = event.end_date ? dateMs(event.end_date) : running ? Math.max(now, start) : null;
    const mark: TimelineMark = { key: `${domain}:${event.id}`, start, end: end !== null && end > start ? end : null, open: running && !event.end_date, events: [event] };
    rows.set(event.concept_name, [...(rows.get(event.concept_name) ?? []), mark]);
  }
  return [...rows.entries()].map(([label, marks]) => ({ key: `${domain}:${label}`, label, marks }))
    .sort((a, b) => Math.min(...a.marks.map((m) => m.start)) - Math.min(...b.marks.map((m) => m.start)));
}

/** Frequent entries share one row, with one mark for each day. */
function daily(events: ClinicalEvent[], domain: ClinicalDomain): TimelineRow[] {
  const days = new Map<number, ClinicalEvent[]>();
  for (const event of events) {
    const day = Math.floor(dateMs(event.start_date) / DAY);
    days.set(day, [...(days.get(day) ?? []), event]);
  }
  const marks = [...days.values()].map((list): TimelineMark => {
    const start = dateMs(list[0].start_date);
    const end = domain === "visit" ? Math.max(...list.map((e) => (e.end_date ? dateMs(e.end_date) : start))) : start;
    return { key: `${domain}:${list[0].id}`, start, end: end > start ? end : null, open: false, events: list };
  });
  return [{ key: domain, label: "", marks: marks.sort((a, b) => a.start - b.start) }];
}

export function buildTimeline(events: ClinicalEvent[], now: number = Date.now()): TimelineGroup[] {
  return TIMELINE_DOMAINS.flatMap((domain): TimelineGroup[] => {
    const own = events.filter((e) => e.domain === domain && e.start_date && !Number.isNaN(dateMs(e.start_date)));
    if (own.length === 0) return [];
    const byName = RUNNING.includes(domain) || domain === "procedure";
    return [{ domain, count: own.length, rows: byName ? named(own, domain, now) : daily(own, domain) }];
  });
}

export function timelineBounds(groups: TimelineGroup[], now: number = Date.now()): { min: number; max: number } {
  const marks = groups.flatMap((g) => g.rows.flatMap((r) => r.marks));
  // reduce, not Math.min(...): a long record can exceed the argument limit.
  const min = marks.reduce((v, m) => Math.min(v, m.start), now);
  const max = marks.reduce((v, m) => Math.max(v, m.end ?? m.start), now);
  return { min: Math.min(min, max - 30 * DAY), max };
}

/** Year starts, or month starts when the window is short. */
export function timelineTicks(from: number, to: number): { at: number; label: string }[] {
  const months = (to - from) / (30.44 * DAY);
  const step = [1, 2, 3, 6, 12, 24, 60, 120].find((s) => months / s <= 10) ?? 240;
  const first = new Date(from);
  const base = first.getFullYear() * 12 + first.getMonth();
  const ticks: { at: number; label: string }[] = [];
  for (let m = Math.ceil(base / step) * step; ; m += step) {
    const date = new Date(Math.floor(m / 12), m % 12, 1);
    // A label needs room to its right, so none starts in the last 4% of the axis.
    if (date.getTime() > to - (to - from) * 0.04) return ticks;
    if (date.getTime() < from) continue;
    ticks.push({ at: date.getTime(), label: step >= 12 ? String(date.getFullYear()) : date.toLocaleDateString("en-US", { month: "short", year: "numeric" }) });
  }
}
