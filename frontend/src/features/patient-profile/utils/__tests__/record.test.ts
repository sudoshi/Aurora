import { describe, expect, it } from "vitest";
import type { ClinicalEvent } from "../../types/profile";
import { eventDates, eventValue, isCurrent, rangePosition } from "../events";
import { buildLabSeries, rangeText } from "../labs";
import { buildTimeline, timelineBounds, timelineTicks } from "../timeline";
import { viewForRef } from "../../hooks/useRecordView";

const lab = (id: number, date: string, value: number, extra: Partial<ClinicalEvent> = {}): ClinicalEvent => ({
  id, domain: "measurement", concept_name: "Creatinine", concept_code: "2160-0", start_date: date, end_date: null, value_numeric: value, unit: "mg/dL", ...extra,
});

describe("events", () => {
  it("describes results, doses and dates", () => {
    expect(eventValue(lab(1, "2024-01-01", 1234.5))).toBe("1,234.5 mg/dL");
    expect(eventValue({ ...lab(1, "2024-01-01", 0), value_numeric: null, dose_value: 80, dose_unit: "mg", route: "PO", frequency: "BID" })).toBe("80 mg, PO, BID");
    expect(eventValue({ ...lab(1, "2024-01-01", 0), value_numeric: null })).toBeNull();
    expect(eventDates({ start_date: "2024-01-01", end_date: "2024-01-03" })).toBe("Jan 1, 2024 to Jan 3, 2024");
  });

  it("reads a range with one bound and keeps zero as a value", () => {
    expect(rangePosition(0, 0, 5)).toBe("in");
    expect(rangePosition(52, 90, null)).toBe("low");
    expect(rangePosition(480, null, 100)).toBe("high");
    expect(rangePosition(3)).toBe("unknown");
  });

  it("treats a future end date as current", () => {
    const now = Date.parse("2024-06-01");
    expect(isCurrent(lab(1, "2024-01-01", 1, { end_date: "2024-12-01" }), now)).toBe(true);
    expect(isCurrent(lab(1, "2024-01-01", 1, { end_date: "2024-02-01" }), now)).toBe(false);
    expect(isCurrent(lab(1, "2024-01-01", 1, { type_name: "resolved" }), now)).toBe(false);
  });
});

describe("lab series", () => {
  it("orders by date and never mixes units", () => {
    const series = buildLabSeries([
      lab(2, "2024-03-01", 1.9, { reference_range_low: 0.6, reference_range_high: 1.2 }), lab(1, "2024-01-01", 1.0),
      lab(3, "2024-02-01", 97, { unit: "umol/L" }),
    ]);
    expect(series).toHaveLength(2);
    const mg = series.find((s) => s.unit === "mg/dL");
    expect(mg?.values.map((v) => v.id)).toEqual([1, 2]);
    expect(mg).toMatchObject({ low: 0.6, high: 1.2, everOutside: true, latest: { value: 1.9, position: "high" } });
  });

  it("writes ranges in words", () => {
    expect(rangeText(1, 2, "mg")).toBe("1 to 2 mg");
    expect(rangeText(90, null, "")).toBe("90 or more");
    expect(rangeText(null, 0, "")).toBe("0 or less");
    expect(rangeText(null, null, "")).toBe("No range reported");
  });
});

describe("timeline", () => {
  const now = new Date(2024, 5, 1).getTime();
  it("leaves out undated records and keeps the window at least a month wide", () => {
    const groups = buildTimeline([lab(1, "2024-05-31", 1), lab(2, "", 1)], now);
    expect(groups).toHaveLength(1);
    expect(groups[0].count).toBe(1);
    const { min, max } = timelineBounds(groups, now);
    expect(max - min).toBeGreaterThanOrEqual(30 * 86_400_000);
  });

  it("labels years for long windows and months for short ones", () => {
    expect(timelineTicks(new Date(2018, 0, 1).getTime(), now)[0].label).toBe("2018");
    expect(timelineTicks(new Date(2024, 0, 1).getTime(), now)[0].label).toBe("Jan 2024");
    expect(timelineTicks(new Date(1900, 0, 1).getTime(), now).length).toBeLessThanOrEqual(11);
  });
});

it("opens the view that holds a referenced record", () => {
  expect(viewForRef("genomic:4")).toEqual(["genomics"]);
  expect(viewForRef("condition:4")).toEqual(["list", "condition"]);
  expect(viewForRef("general:4")).toEqual(["notes"]);
  expect(viewForRef("nonsense")).toEqual(["summary"]);
});
