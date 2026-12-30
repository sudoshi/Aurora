import { parseClinicalDate } from "@/lib/dates";
import type { ImagingMeasurement, MeasurementTrend } from "../types";
import { bodyPartName, measurementTypeName } from "./labels";

export interface TrendPoint { time: number; date: string; value: number; studyId: number }
export interface TrendSeries { key: string; name: string; unit: string; computed: boolean; points: TrendPoint[] }

interface Reading extends Omit<TrendPoint, "time"> { name: string; unit: string; computed: boolean }

function group(readings: Reading[]): TrendSeries[] {
  const series = new Map<string, TrendSeries>();
  for (const { name, unit, computed, ...point } of [...readings].sort((a, b) => a.date.localeCompare(b.date))) {
    // Two values with one name on one date are different lesions: neither may hide the other.
    let copy = 1;
    let key = `${name}|${unit}`;
    while (series.get(key)?.points.some((p) => p.date === point.date)) key = `${name}|${unit}|${(copy += 1)}`;
    const current = series.get(key) ?? { key, name: copy > 1 ? `${name} (${copy})` : name, unit, computed: false, points: [] };
    series.set(key, {
      ...current,
      computed: current.computed || computed,
      points: [...current.points, { ...point, time: parseClinicalDate(point.date).getTime() }],
    });
  }
  return [...series.values()].sort((a, b) => b.points.length - a.points.length || a.name.localeCompare(b.name, "en", { numeric: true }));
}

/** Without a lesion number, only the body site tells one lesion from another. */
function seriesName(name: string, lesion: number | null | undefined, site: string | null | undefined): string {
  if (lesion) return `${measurementTypeName(name)} ${lesion}`;
  return site ? `${measurementTypeName(name)}, ${bodyPartName(site).toLowerCase()}` : measurementTypeName(name);
}

export function seriesFromMeasurements(measurements: ImagingMeasurement[]): TrendSeries[] {
  return group(measurements.flatMap((m) => {
    const date = m.study?.study_date ?? m.measured_at;
    return date ? [{ name: seriesName(m.measurement_name, m.target_lesion_number, m.body_site), unit: m.unit, computed: m.source === "computed", date: date.slice(0, 10), value: m.value_as_number, studyId: m.study_id }] : [];
  }));
}

/** The trend response leaves out lesion numbers and sites, so they come from the measurement list. */
export function seriesFromTrend(trend: MeasurementTrend[], measurements: ImagingMeasurement[]): TrendSeries[] {
  const byId = new Map(measurements.map((m) => [m.id, m]));
  return group(trend.flatMap((t) => {
    const source = byId.get(t.measurement_id);
    return t.date ? [{ name: seriesName(t.measurement_name, source?.target_lesion_number, source?.body_site), unit: t.unit, computed: source?.source === "computed", date: t.date, value: t.value, studyId: t.study_id }] : [];
  }));
}

export function changeSinceFirst(points: TrendPoint[]): number | null {
  const first = points[0]?.value;
  const last = points[points.length - 1]?.value;
  return points.length > 1 && first ? ((last - first) / first) * 100 : null;
}
