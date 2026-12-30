/** Reserve a month plus year (or a year alone) and a small reading gap.
 * Thin labels only. Event positions and time boundaries stay unchanged. */
export function spacedTimelineTicks<T extends { at: number; label: string }>(
  ticks: readonly T[], from: number, to: number, width: number,
) {
  const at = (tick: T) => (tick.at - from) / (to - from) * width;
  const spacing = ticks.some(tick => tick.label.length > 4) ? 80 : 48;
  let stride = 1;
  for (let i = 1; i < ticks.length; i++) {
    const gap = at(ticks[i]) - at(ticks[i - 1]);
    if (gap > 0) stride = Math.max(stride, Math.ceil(spacing / gap));
  }
  return ticks.filter((tick, i) => i % stride === 0 && at(tick) + spacing - 8 <= width);
}

/**
 * Keep dates on the same x-axis while giving each entry a non-overlapping
 * target. A short duration has a wider button than its visible bar.
 */
export function layoutTimelineMarks<T extends { start: number; end: number | null }>(marks: readonly T[], from: number, to: number, width: number) {
  const x = (time: number) => Math.max(0, Math.min(width, (time - from) / (to - from) * width));
  const ends: number[] = [];
  const placed = marks.filter((m) => (m.end ?? m.start) >= from && m.start <= to)
    .sort((a, b) => a.start - b.start)
    .map((mark) => {
      const start = x(mark.start);
      const length = mark.end === null ? 0 : x(mark.end) - start;
      const target = Math.max(26, length);
      const left = Math.max(0, Math.min(width - target, start - (target - length) / 2));
      const free = ends.findIndex((right) => right + 2 <= left);
      const level = free === -1 ? ends.length : free;
      ends[level] = left + target;
      return { mark, left, target, level, inset: start - left, length };
    });
  return { placed, levels: Math.max(1, ends.length) };
}
