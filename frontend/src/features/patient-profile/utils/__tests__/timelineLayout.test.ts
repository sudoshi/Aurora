import { describe, expect, it } from "vitest";
import { layoutTimelineMarks, spacedTimelineTicks } from "@/components/charts/timelineLayout";
import type { TimelineMark } from "../timeline";

function mark(start: number, end: number | null = null): TimelineMark {
  return { start, end, key: String(start), open: false, events: [] };
}

describe("timeline target layout", () => {
  it("leaves a gap between month labels at desktop zoom and reserves room at the right edge", () => {
    const ticks = [0, 16, 32, 48, 64, 80, 96].map(at => ({ at, label: "May 2026" }));
    expect(spacedTimelineTicks(ticks, 0, 100, 406).map(tick => tick.at)).toEqual([0, 32, 64]);
    expect(spacedTimelineTicks(ticks, 0, 100, 920).map(tick => tick.at)).toEqual([0, 16, 32, 48, 64, 80]);
    expect(spacedTimelineTicks(ticks.map(tick => ({ ...tick, label: "2026" })), 0, 100, 406)).toHaveLength(6);
  });

  it("stacks nearby targets without shifting an observation or stretching a duration", () => {
    const marks = [mark(2), mark(3, 4), mark(31), mark(99)];
    const { placed, levels } = layoutTimelineMarks(marks, 0, 100, 200);
    expect(levels).toBe(2);
    expect(placed.map((pt) => pt.left + pt.inset)).toEqual([4, 6, 62, 198]);
    expect(placed[1].length).toBe(2);
    expect(placed.map((pt) => pt.level)).toEqual([0, 1, 0, 0]);
    expect(placed.every((pt) => pt.left >= 0 && pt.left + pt.target <= 200 && pt.target >= 24)).toBe(true);
  });

  it("clips active periods to both edges and excludes out-of-range points", () => {
    const { placed } = layoutTimelineMarks([mark(-3), mark(-2, 1000), mark(102)], 0, 100, 240);
    expect(placed).toHaveLength(1);
    expect(placed[0]).toMatchObject({ left: 0, length: 240, target: 240 });
  });
});
