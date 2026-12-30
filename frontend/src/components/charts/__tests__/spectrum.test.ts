import { describe, expect, it } from "vitest";
import type { LaneActivity } from "@/features/workspace/api";
import { buildSpectrum, density, mergeActivity, monthIndex, monthLabel } from "../spectrum";

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

describe("months", () => {
  it("converts a month key to its label across a year boundary", () => {
    expect(monthLabel(monthIndex("2024-01"))).toBe("Jan 2024");
    expect(monthLabel(monthIndex("2024-01") - 1)).toBe("Dec 2023");
    expect(monthIndex("2025-01") - monthIndex("2024-12")).toBe(1);
  });
});

describe("mergeActivity", () => {
  it("adds the same month of several patients and leaves the originals alone", () => {
    const a: LaneActivity = { condition: { "2024-01": 2 }, visit: { "2024-03": 1 } };
    const b: LaneActivity = { condition: { "2024-01": 3, "2024-02": 1 } };
    expect(mergeActivity([a, b, {}])).toEqual({ condition: { "2024-01": 5, "2024-02": 1 }, visit: { "2024-03": 1 } });
    expect(a.condition).toEqual({ "2024-01": 2 });
    expect(b.condition).toEqual({ "2024-01": 3, "2024-02": 1 });
  });
});

describe("buildSpectrum", () => {
  it("has nothing to draw for a record without dates", () => {
    expect(buildSpectrum({})).toEqual({ bins: [], lanes: [], max: 0 });
    expect(buildSpectrum({ visit: {} }, { months: 36, allLanes: true }).bins).toEqual([]);
  });

  it("puts everything older than the window in one first bin", () => {
    const data = buildSpectrum({ visit: { "2010-05": 4, "2021-12": 2, "2022-01": 1, "2024-12": 7 } }, { months: 36 });
    expect(data.bins).toHaveLength(37);
    expect(data.bins[0].label).toBe("Before Jan 2022");
    expect(data.bins[1].label).toBe("Jan 2022");
    expect(data.bins[36].label).toBe("Dec 2024");
    expect(data.lanes[0].values[0]).toBe(6);
    expect(data.lanes[0].values[1]).toBe(1);
    expect(data.lanes[0].values[36]).toBe(7);
    expect(data.max).toBe(7);
  });

  it("adds no older bin when the record starts exactly at the window", () => {
    const data = buildSpectrum({ visit: { "2022-01": 1, "2024-12": 1 } }, { months: 36 });
    expect(data.bins).toHaveLength(36);
    expect(data.bins[0].label).toBe("Jan 2022");
  });

  it("ends every row at the shared last month so patients line up", () => {
    const end = monthIndex("2024-12");
    const early = buildSpectrum({ visit: { "2022-06": 1 } }, { months: 36, end });
    const late = buildSpectrum({ visit: { "2024-12": 1 } }, { months: 36, end });
    expect(early.bins.map((b) => b.start)).toEqual(late.bins.map((b) => b.start));
    expect(early.lanes[0].values.indexOf(1)).toBe(5);
    expect(late.lanes[0].values.indexOf(1)).toBe(35);
  });

  it.each([
    ["2020-01", "2025-12", 72, "Jan 2020"],
    ["2020-01", "2026-01", 37, "Jan 2020 to Feb 2020"],
    ["1960-03", "2025-11", 66, "Mar 1960 to Feb 1961"],
    ["1300-01", "2025-12", 73, "Jan 1300 to Dec 1309"],
  ])("covers %s to %s with %i bins and loses no record", (first, last, bins, label) => {
    const data = buildSpectrum({ measurement: { [first]: 3, "2020-02": 5, [last]: 11 } });
    expect(data.bins).toHaveLength(bins);
    expect(data.bins[0].label).toBe(label);
    expect(data.bins[data.bins.length - 1].end).toBe(monthIndex(last));
    expect(sum(data.lanes[0].values)).toBe(19);
    expect(data.lanes[0].total).toBe(19);
    data.bins.slice(1).forEach((bin, i) => expect(bin.start).toBe(data.bins[i].end + 1));
  });

  it("keeps empty lanes only when rows must compare", () => {
    const activity: LaneActivity = { imaging: { "2024-01": 1 }, condition: { "2024-01": 1 } };
    expect(buildSpectrum(activity).lanes.map((l) => l.lane)).toEqual(["condition", "imaging"]);
    const all = buildSpectrum(activity, { allLanes: true }).lanes;
    expect(all).toHaveLength(9);
    expect(all.find((l) => l.lane === "note")).toEqual({ lane: "note", total: 0, values: [0] });
  });
});

describe("density", () => {
  it("never gets lighter as the count grows, and shows a single record", () => {
    const steps = [0, 1, 2, 4, 5, 11, 12, 500].map(density);
    expect(steps[0]).toBe(0);
    expect(steps[1]).toBeGreaterThan(0.3);
    expect([...steps].sort((a, b) => a - b)).toEqual(steps);
    expect(new Set(steps).size).toBe(5);
    expect(steps[7]).toBe(1);
  });
});
