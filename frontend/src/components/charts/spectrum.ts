import { RECORD_LANES, type RecordLane } from "@/config/lanes";
import type { LaneActivity } from "@/features/workspace/api";

export interface SpectrumBin {
  /** First month in the bin, as a month index (year * 12 + month). */
  start: number;
  /** Last month in the bin. */
  end: number;
  label: string;
}

export interface SpectrumData {
  bins: SpectrumBin[];
  /** Records per bin for each lane that has any. */
  lanes: { lane: RecordLane; total: number; values: number[] }[];
  max: number;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function monthIndex(key: string): number {
  const [year, month] = key.split("-").map(Number);
  return year * 12 + month - 1;
}

export function monthLabel(index: number): string {
  return `${MONTHS[((index % 12) + 12) % 12]} ${Math.floor(index / 12)}`;
}

function binLabel(start: number, end: number): string {
  return start === end ? monthLabel(start) : `${monthLabel(start)} to ${monthLabel(end)}`;
}

/** Adds the activity of several patients together. */
export function mergeActivity(items: readonly LaneActivity[]): LaneActivity {
  const merged: LaneActivity = {};
  for (const item of items) {
    for (const lane of RECORD_LANES) {
      const months = item[lane];
      if (!months) continue;
      const target: Record<string, number> = { ...merged[lane] };
      for (const [month, count] of Object.entries(months)) target[month] = (target[month] ?? 0) + count;
      merged[lane] = target;
    }
  }
  return merged;
}

/**
 * Bins activity by month. With `months`, shows that many months up to `end` and
 * puts everything older in one first bin; otherwise covers the whole record,
 * widening the bins until at most 72 fit.
 */
export function buildSpectrum(
  activity: LaneActivity,
  options: { months?: number; end?: number; allLanes?: boolean } = {},
): SpectrumData {
  const seen = RECORD_LANES.flatMap((lane) => Object.keys(activity[lane] ?? {}).map(monthIndex)).filter(Number.isFinite);
  if (seen.length === 0) return { bins: [], lanes: [], max: 0 };

  const first = Math.min(...seen);
  const last = Math.max(options.end ?? -Infinity, Math.max(...seen));
  const bins: SpectrumBin[] = [];

  if (options.months && first < last - options.months + 1) {
    const from = last - options.months + 1;
    bins.push({ start: first, end: from - 1, label: `Before ${monthLabel(from)}` });
    for (let m = from; m <= last; m += 1) bins.push({ start: m, end: m, label: monthLabel(m) });
  } else {
    const start = options.months ? last - options.months + 1 : first;
    const span = last - start + 1;
    const width = [1, 2, 3, 6, 12, 24, 60].find((w) => span / w <= 72) ?? 120;
    for (let m = start; m <= last; m += width) {
      const end = Math.min(m + width - 1, last);
      bins.push({ start: m, end, label: binLabel(m, end) });
    }
  }

  const lanes = RECORD_LANES.flatMap((lane) => {
    const entries = Object.entries(activity[lane] ?? {}).map(([k, v]) => [monthIndex(k), v] as const);
    if (entries.length === 0 && !options.allLanes) return [];
    const values = bins.map((bin) => entries.reduce((sum, [m, v]) => (m >= bin.start && m <= bin.end ? sum + v : sum), 0));
    return [{ lane, total: entries.reduce((sum, [, v]) => sum + v, 0), values }];
  });

  return { bins, lanes, max: Math.max(0, ...lanes.flatMap((l) => l.values)) };
}

/** Four steps of ink, so one record still shows beside a month with fifty. */
export function density(count: number): number {
  if (count <= 0) return 0;
  if (count === 1) return 0.42;
  if (count <= 4) return 0.62;
  return count <= 11 ? 0.82 : 1;
}
