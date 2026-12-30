import { formatDate, parseClinicalDate } from "@/lib/dates";
import type { ClinicalDomain, ClinicalEvent } from "../types/profile";

export function formatNumber(value: number): string {
  return value.toLocaleString("en-US", { maximumFractionDigits: 3 });
}

/** The recorded result with its unit, or null when the record carries none. */
export function eventValue(event: ClinicalEvent): string | null {
  if (event.value_numeric != null) {
    const text = event.value_as_string && event.value_as_string !== String(event.value_numeric) ? ` (${event.value_as_string})` : "";
    return `${formatNumber(Number(event.value_numeric))}${event.unit ? ` ${event.unit}` : ""}${text}`;
  }
  if (event.value_as_string) return event.value_as_string;
  if (event.dose_value != null) {
    return [`${event.dose_value}${event.dose_unit ? ` ${event.dose_unit}` : ""}`, event.route, event.frequency].filter(Boolean).join(", ");
  }
  return null;
}

export function eventDates(event: { start_date: string; end_date?: string | null }): string {
  const start = formatDate(event.start_date);
  return event.end_date && event.end_date !== event.start_date ? `${start} to ${formatDate(event.end_date)}` : start;
}

export type RangePosition = "low" | "high" | "in" | "unknown";

/** Position against the reference range; a range may have only one bound. */
export function rangePosition(value: number, low?: number | null, high?: number | null): RangePosition {
  if (low == null && high == null) return "unknown";
  if (low != null && value < low) return "low";
  if (high != null && value > high) return "high";
  return "in";
}

export function dateMs(value: string): number {
  return parseClinicalDate(value).getTime();
}

const ENDED = new Set(["resolved", "completed", "discontinued", "stopped", "inactive", "remission"]);

/** Recorded as ended, though the date may be missing. */
export function hasEnded(event: ClinicalEvent): boolean {
  return ENDED.has(event.type_name?.toLowerCase() ?? "");
}

/** Drugs and problems still running: not marked as ended, and no end date or one in the future. */
export function isCurrent(event: ClinicalEvent, now: number = Date.now()): boolean {
  if (hasEnded(event) && !event.end_date) return false;
  return !event.end_date || dateMs(event.end_date) >= now;
}

/** Visits have no record reference of their own, so they are flagged as general. */
export function refDomain(domain: ClinicalDomain) {
  return domain === "visit" ? "general" as const : domain;
}
