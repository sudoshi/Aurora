import { parseClinicalDate } from "@/lib/dates";
import type { DrugExposure, TimelineStudy } from "../types";
import { modalityName, monthName } from "./labels";

const DAY = 86_400_000;
export const MAX_TREATMENTS = 10;

export interface CourseBar { drug: DrugExposure; left: number; width: number; earlier: boolean }
export interface CourseMark { study: TimelineStudy; at: number }
export interface Course {
  modalities: { name: string; marks: CourseMark[] }[];
  treatments: { name: string; bars: CourseBar[] }[];
  hiddenTreatments: number;
  ticks: { at: number; label: string }[];
}

const time = (value: string) => parseClinicalDate(value).getTime();

function axisTicks(start: number, end: number): Course["ticks"] {
  const span = end - start;
  const stepMonths = [3, 6, 12, 24, 60, 120].find((m) => span / (m * 30.44 * DAY) <= 7) ?? 240;
  const first = new Date(start);
  const ticks: Course["ticks"] = [];
  const base = new Date(first.getFullYear(), stepMonths >= 12 ? 0 : Math.floor(first.getMonth() / stepMonths) * stepMonths, 1);
  if (stepMonths > 12) base.setFullYear(Math.floor(base.getFullYear() / (stepMonths / 12)) * (stepMonths / 12));
  for (let i = 0; i < 40; i += 1) {
    const date = new Date(base.getFullYear(), base.getMonth() + i * stepMonths, 1);
    if (date.getTime() > end - span * 0.04) break;
    if (date.getTime() < start) continue;
    ticks.push({
      at: ((date.getTime() - start) / span) * 100,
      label: stepMonths >= 12 ? String(date.getFullYear()) : monthName(date.getTime()),
    });
  }
  return ticks;
}

/** Places studies and treatments on one axis that runs from just before the first study. */
export function buildCourse(studies: TimelineStudy[], drugs: DrugExposure[]): Course | null {
  const dated = studies.filter((s): s is TimelineStudy & { study_date: string } => Boolean(s.study_date));
  if (dated.length === 0) return null;
  const studyTimes = dated.map((s) => time(s.study_date));
  const firstStudy = Math.min(...studyTimes);
  const lastKnown = Math.max(...studyTimes, ...drugs.flatMap((d) => [d.end_date ?? d.start_date].filter(Boolean).map(time)));
  const margin = Math.max((lastKnown - firstStudy) * 0.05, 30 * DAY);
  const start = firstStudy - margin;
  const end = lastKnown + margin;
  const at = (value: number) => ((value - start) / (end - start)) * 100;

  const names = [...new Set(dated.map((s) => modalityName(s.modality)))];
  // A missing end is not evidence that treatment continued through the last scan.
  const shown = drugs.filter((d) => d.start_date && time(d.end_date || d.start_date) >= start);
  const drugNames = [...new Set([...shown].sort((a, b) => time(a.start_date) - time(b.start_date)).map((d) => d.drug_name))];
  // Too many lanes hide the course, so the most recent treatments stay and the table lists all.
  const kept = drugNames.slice(-MAX_TREATMENTS);

  return {
    modalities: names.map((name) => ({
      name,
      marks: dated.filter((s) => modalityName(s.modality) === name).map((study) => ({ study, at: at(time(study.study_date)) })),
    })),
    treatments: kept.map((name) => ({
      name,
      bars: shown.filter((d) => d.drug_name === name).map((drug) => {
        const from = Math.max(time(drug.start_date), start);
        const to = drug.end_date ? time(drug.end_date) : from;
        return { drug, left: at(from), width: Math.max(at(to) - at(from), 0), earlier: time(drug.start_date) < start };
      }),
    })),
    hiddenTreatments: drugs.length - shown.filter((d) => kept.includes(d.drug_name)).length,
    ticks: axisTicks(start, end),
  };
}
