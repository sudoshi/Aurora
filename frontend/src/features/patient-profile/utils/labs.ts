import type { ClinicalEvent } from "../types/profile";
import { dateMs, rangePosition, type RangePosition } from "./events";

export interface LabValue {
  id: number;
  date: string;
  value: number;
  position: RangePosition;
}

export interface LabSeries {
  key: string;
  name: string;
  unit: string;
  low: number | null;
  high: number | null;
  /** Oldest first. */
  values: LabValue[];
  latest: LabValue;
  /** Any value outside the range it was reported with. */
  everOutside: boolean;
}

export function isOutside(position: RangePosition): boolean {
  return position === "low" || position === "high";
}

/** Numeric results grouped by test and unit, so values in different units never share an axis. */
export function buildLabSeries(events: ClinicalEvent[]): LabSeries[] {
  const groups = new Map<string, ClinicalEvent[]>();
  for (const event of events) {
    if (event.domain !== "measurement" || event.value_numeric == null || Number.isNaN(Number(event.value_numeric))) continue;
    const key = `${event.concept_code ?? event.concept_name}|${event.unit ?? ""}`;
    groups.set(key, [...(groups.get(key) ?? []), event]);
  }
  return [...groups.entries()].map(([key, rows]): LabSeries => {
    const sorted = [...rows].sort((a, b) => dateMs(a.start_date) - dateMs(b.start_date) || a.id - b.id);
    const values = sorted.map((e): LabValue => ({
      id: e.id, date: e.start_date, value: Number(e.value_numeric),
      position: rangePosition(Number(e.value_numeric), e.reference_range_low, e.reference_range_high),
    }));
    const ranged = sorted.filter((e) => e.reference_range_low != null || e.reference_range_high != null).at(-1);
    return {
      key, name: sorted[sorted.length - 1].concept_name, unit: sorted[sorted.length - 1].unit ?? "",
      low: ranged?.reference_range_low ?? null, high: ranged?.reference_range_high ?? null,
      values, latest: values[values.length - 1], everOutside: values.some((v) => isOutside(v.position)),
    };
  }).sort((a, b) => a.name.localeCompare(b.name));
}

export function rangeText(low: number | null, high: number | null, unit: string): string {
  const suffix = unit ? ` ${unit}` : "";
  if (low != null && high != null) return `${low} to ${high}${suffix}`;
  if (low != null) return `${low}${suffix} or more`;
  if (high != null) return `${high}${suffix} or less`;
  return "No range reported";
}

export interface Scale { x: (ms: number) => number; y: (value: number) => number; min: number; max: number }

/** Percent positions; the y scale always contains the reference range. */
export function labScale({ values, low, high }: LabSeries): Scale {
  const bounds = [...values.map((v) => v.value), ...(low != null ? [low] : []), ...(high != null ? [high] : [])];
  const min = Math.min(...bounds);
  const max = Math.max(...bounds);
  const pad = (max - min || Math.abs(max) || 1) * 0.12;
  const start = dateMs(values[0].date);
  const span = dateMs(values[values.length - 1].date) - start;
  return {
    min, max,
    x: (ms) => (span === 0 ? 50 : 2 + ((ms - start) / span) * 96),
    y: (value) => 100 - ((value - (min - pad)) / (max - min + pad * 2)) * 100,
  };
}
