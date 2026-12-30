import type { ClinicalEvent } from "../types/profile";

export interface VisitGroup {
  visit: ClinicalEvent;
  events: ClinicalEvent[];
}

interface ParsedVisit {
  visit: ClinicalEvent;
  startMs: number;
  endMs: number;
  origIdx: number;
}

interface IndexedVisit {
  startMs: number;
  endMs: number;
  groupIndex: number;
}

const DAY_MS = 86_400_000;

/** A visit that ends on a date, with no time, includes that whole day. */
function lastMoment(value: string | null | undefined): number {
  const ms = value ? Date.parse(value) : Number.NaN;
  return ms % DAY_MS === 0 ? ms + DAY_MS - 1 : ms;
}

/**
 * Group non-visit clinical events into visits sorted by start_date descending.
 *
 * Parses every date once and indexes visit intervals with a binary search over
 * start_date (descending) plus a max-segment tree over end_date, achieving
 * O((N + V) log V) worst-case time while preserving exact visit order,
 * overlapping-visit priority (first matching visit in descending start order),
 * and original relative event order within every group and unassociated list.
 *
 * Visits with missing/invalid start_date (e.g. null admission_date) are never
 * coerced to epoch 0 (1970) and therefore never capture unrelated earlier events.
 */
export function groupEventsByVisit(events: ClinicalEvent[]): {
  visitGroups: VisitGroup[];
  unassociated: ClinicalEvent[];
} {
  const parsedVisits: ParsedVisit[] = [];
  const nonVisitEvents: ClinicalEvent[] = [];

  for (let i = 0; i < events.length; i++) {
    const e = events[i];
    if (e.domain === "visit") {
      const startMs = e.start_date ? Date.parse(e.start_date) : Number.NaN;
      const endMs = lastMoment(e.end_date ?? e.start_date);
      parsedVisits.push({ visit: e, startMs, endMs, origIdx: i });
    } else {
      nonVisitEvents.push(e);
    }
  }

  parsedVisits.sort((a, b) => {
    const aValid = Number.isFinite(a.startMs);
    const bValid = Number.isFinite(b.startMs);
    if (aValid && bValid) {
      if (b.startMs !== a.startMs) return b.startMs - a.startMs;
      return a.origIdx - b.origIdx;
    }
    if (aValid !== bValid) return aValid ? -1 : 1;
    return a.origIdx - b.origIdx;
  });

  const groups: VisitGroup[] = parsedVisits.map((pv) => ({
    visit: pv.visit,
    events: [],
  }));

  const indexedVisits: IndexedVisit[] = [];
  for (let i = 0; i < parsedVisits.length; i++) {
    const pv = parsedVisits[i];
    if (
      Number.isFinite(pv.startMs) &&
      Number.isFinite(pv.endMs) &&
      pv.endMs >= pv.startMs
    ) {
      indexedVisits.push({
        startMs: pv.startMs,
        endMs: pv.endMs,
        groupIndex: i,
      });
    }
  }

  const visitCount = indexedVisits.length;
  if (visitCount === 0) {
    return { visitGroups: groups, unassociated: nonVisitEvents };
  }

  // Max-segment tree over indexedVisits[0..visitCount-1].endMs
  let treeSize = 1;
  while (treeSize < visitCount) treeSize <<= 1;
  const maxEndTree = new Float64Array(treeSize * 2);
  maxEndTree.fill(-Infinity);
  for (let i = 0; i < visitCount; i++) {
    maxEndTree[treeSize + i] = indexedVisits[i].endMs;
  }
  for (let p = treeSize - 1; p >= 1; p--) {
    const left = maxEndTree[p << 1];
    const right = maxEndTree[(p << 1) | 1];
    maxEndTree[p] = left >= right ? left : right;
  }

  const queryFirstAtLeast = (
    node: number,
    segStart: number,
    segEnd: number,
    minIdx: number,
    target: number,
  ): number => {
    if (segEnd < minIdx || maxEndTree[node] < target) return -1;
    if (segStart === segEnd) return segStart;
    const mid = (segStart + segEnd) >>> 1;
    const leftRes = queryFirstAtLeast(node << 1, segStart, mid, minIdx, target);
    if (leftRes !== -1) return leftRes;
    return queryFirstAtLeast((node << 1) | 1, mid + 1, segEnd, minIdx, target);
  };

  const unassociated: ClinicalEvent[] = [];
  for (let i = 0; i < nonVisitEvents.length; i++) {
    const e = nonVisitEvents[i];
    const eventMs = e.start_date ? Date.parse(e.start_date) : Number.NaN;
    if (!Number.isFinite(eventMs)) {
      unassociated.push(e);
      continue;
    }

    // Binary search for first index where indexedVisits[lo].startMs <= eventMs
    let lo = 0;
    let hi = visitCount;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (indexedVisits[mid].startMs <= eventMs) {
        hi = mid;
      } else {
        lo = mid + 1;
      }
    }

    if (lo >= visitCount) {
      unassociated.push(e);
      continue;
    }

    const matchIdx = queryFirstAtLeast(1, 0, treeSize - 1, lo, eventMs);
    if (matchIdx !== -1) {
      groups[indexedVisits[matchIdx].groupIndex].events.push(e);
    } else {
      unassociated.push(e);
    }
  }

  return { visitGroups: groups, unassociated };
}

/** Sort clinical events by start_date descending, parsing each date once. */
export function sortEventsByStartDateDesc(
  events: ClinicalEvent[],
): ClinicalEvent[] {
  return events
    .map((event, idx) => ({
      event,
      ts: event.start_date ? Date.parse(event.start_date) : Number.NaN,
      idx,
    }))
    .sort((a, b) => {
      const aValid = Number.isFinite(a.ts);
      const bValid = Number.isFinite(b.ts);
      if (aValid && bValid) {
        if (b.ts !== a.ts) return b.ts - a.ts;
        return a.idx - b.idx;
      }
      if (aValid !== bValid) return aValid ? -1 : 1;
      return a.idx - b.idx;
    })
    .map((item) => item.event);
}
