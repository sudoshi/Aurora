import { describe, expect, it } from "vitest";
import type { DrugExposure, ImagingMeasurement, TimelineStudy } from "../../types";
import { buildCourse } from "../course";
import { changeSinceFirst, seriesFromMeasurements } from "../trends";

const study = (id: number, modality: string, date: string | null) =>
  ({ id, modality, study_date: date, measurement_count: 0 }) as TimelineStudy;
const drug = (name: string, start: string, end: string | null) =>
  ({ drug_name: name, start_date: start, end_date: end, total_days: 0 }) as DrugExposure;
const reading = (id: number, studyId: number, date: string, name: string, lesion: number | null, value: number) =>
  ({ id, study_id: studyId, measurement_name: name, measurement_type: name, unit: "mm", target_lesion_number: lesion, value_as_number: value, source: "clinician", measured_at: date }) as ImagingMeasurement;

describe("buildCourse", () => {
  it("puts one modality in one lane however the record spells it", () => {
    const course = buildCourse([study(1, "MR", "2025-01-10"), study(2, "MRI", "2025-06-10")], []);
    expect(course?.modalities).toHaveLength(1);
    expect(course?.modalities[0].marks).toHaveLength(2);
  });

  it("clips an earlier interval and plots only the recorded start if the end is unknown", () => {
    const course = buildCourse([study(1, "CT", "2025-01-10"), study(2, "CT", "2025-06-10")], [drug("Old", "2015-01-01", "2025-03-01"), drug("Open", "2025-02-01", null), drug("Ended", "2010-01-01", "2011-01-01")]);
    const bars = Object.fromEntries(course!.treatments.map((t) => [t.name, t.bars[0]]));
    expect(bars.Old).toMatchObject({ earlier: true, left: 0 });
    expect(bars.Open.left).toBeGreaterThan(0);
    expect(bars.Open.width).toBe(0);
    expect(bars.Ended).toBeUndefined();
    expect(course?.hiddenTreatments).toBe(1);
  });

  it("has nothing to draw without a dated study", () => {
    expect(buildCourse([study(1, "CT", null)], [])).toBeNull();
  });
});

describe("seriesFromMeasurements", () => {
  it("follows each lesion by its number, not by its shared name", () => {
    const series = seriesFromMeasurements([
      reading(1, 1, "2025-01-10", "RECIST", 1, 40), reading(2, 1, "2025-01-10", "RECIST", 2, 20),
      reading(3, 2, "2025-04-10", "RECIST", 1, 20), reading(4, 2, "2025-04-10", "RECIST", 2, 25),
    ]);
    expect(series.map((s) => s.points.map((p) => p.value))).toEqual([[40, 20], [20, 25]]);
    expect(changeSinceFirst(series[0].points)).toBe(-50);
  });

  it("keeps both values when two lesions share a name and a date", () => {
    const series = seriesFromMeasurements([reading(1, 1, "2025-01-10", "Node", null, 12), reading(2, 1, "2025-01-10", "Node", null, 9)]);
    expect(series.flatMap((s) => s.points.map((p) => p.value)).sort()).toEqual([12, 9]);
  });
});
