export interface SurvivalPoint {
  /** Days from the first recorded visit. */
  t: number;
  /** 1 for a recorded death, 0 for the last recorded visit. */
  e: number;
}

export interface SurvivalData {
  gene: string;
  hgvs?: string;
  mutated: SurvivalPoint[];
  wildtype: SurvivalPoint[];
  n_mutated: number;
  n_wildtype: number;
}

export interface SurvivalStep {
  t: number;
  s: number;
}

/** Kaplan-Meier estimate. On a shared day, deaths count before censoring. */
export function computeKM(events: SurvivalPoint[]): SurvivalStep[] {
  if (!events.length) return [];
  const days = [...new Set(events.map((p) => p.t))].sort((a, b) => a - b);
  let s = 1;
  const curve: SurvivalStep[] = [{ t: 0, s: 1 }];
  for (const day of days) {
    const deaths = events.filter((p) => p.t === day && p.e === 1).length;
    if (deaths === 0) continue;
    const risk = atRisk(events, day);
    s *= (risk - deaths) / risk;
    curve.push({ t: day, s: Math.max(0, s) });
  }
  return curve;
}

/** People still followed just before a day. */
export function atRisk(events: SurvivalPoint[], day: number): number {
  return events.filter((p) => p.t >= day).length;
}

export function survivalAt(curve: SurvivalStep[], day: number): number {
  return curve.reduce((s, step) => (step.t <= day ? step.s : s), 1);
}

export interface TimeAxis {
  unit: "Years" | "Months";
  daysPerUnit: number;
  ticks: number[];
  end: number;
}

/** About five whole-numbered ticks, in years for long follow-up and months otherwise. */
export function timeAxis(maxDays: number): TimeAxis {
  const years = maxDays > 1095;
  const daysPerUnit = years ? 365.25 : 30.44;
  const span = Math.max(maxDays / daysPerUnit, 1);
  const step = [1, 2, 3, 5, 6, 10, 12, 20].find((n) => span / n <= 7) ?? Math.ceil(span / 6);
  const count = Math.ceil(span / step);
  const ticks = Array.from({ length: count + 1 }, (_, i) => i * step);
  return { unit: years ? "Years" : "Months", daysPerUnit, ticks, end: count * step * daysPerUnit };
}
