import { useElementWidth } from "@/hooks/useElementWidth";
import { layoutTimelineMarks, spacedTimelineTicks } from "@/components/charts/timelineLayout";
import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import { LANE_META } from "@/config/lanes";
import type { ClinicalDomain, ClinicalEvent } from "../types/profile";
import { eventDates, eventValue } from "../utils/events";
import { buildTimeline, timelineBounds, timelineTicks, type TimelineMark } from "../utils/timeline";

const YEAR = 365.25 * 86_400_000;
const RANGES = [{ years: 1, label: "1 year" }, { years: 3, label: "3 years" }, { years: 10, label: "10 years" }, { years: null, label: "All" }] as const;

function describe(mark: TimelineMark): string {
  const [first, ...rest] = mark.events;
  return `${first.concept_name}, ${eventDates(first)}${mark.open ? " to now" : ""}${rest.length ? `, and ${rest.length} more that day` : ""}`;
}

/** Problems and drugs as bars, everything else as marks on the day it happened. */
export function PatientTimeline({ events }: { events: ClinicalEvent[] }) {
  const [hidden, setHidden] = useState<ReadonlySet<ClinicalDomain>>(new Set());
  const [years, setYears] = useState<number | null>(null);
  const [end, setEnd] = useState<number | null>(null);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState<string | null>(null);

  const { ref: axis, width } = useElementWidth(640);
  const groups = useMemo(() => buildTimeline(events), [events]);
  const bounds = useMemo(() => timelineBounds(groups), [groups]);

  if (groups.length === 0) return <p className="empty-state">No dated records to place on a timeline.</p>;

  const pad = (bounds.max - bounds.min) * 0.01;
  const span = years === null ? bounds.max - bounds.min + pad * 2 : years * YEAR;
  const to = years === null ? bounds.max + pad : (end ?? bounds.max + span * 0.02);
  const from = to - span;
  const at = (ms: number) => ((ms - from) / span) * 100;
  const pan = (direction: number) => { setActive(null); setEnd(Math.min(Math.max(to + direction * span * 0.5, bounds.min + span * 0.5), bounds.max + span * 0.02)); };
  const q = query.trim().toLowerCase();
  const matches = (mark: TimelineMark) => !q || mark.events.some((e) => e.concept_name.toLowerCase().includes(q));
  const ticks = timelineTicks(from, to);
  const now = Date.now();
  const selected = groups.filter((g) => !hidden.has(g.domain)).flatMap((g) => g.rows.flatMap((r) => r.marks)).find((m) => m.key === active);

  const toggle = (domain: ClinicalDomain) => setHidden((prev) => {
    const next = new Set(prev);
    if (!next.delete(domain)) next.add(domain);
    return next;
  });

  return (
    <div className="stack">
      <div className="toolbar">
        <label className="search-bar"><Search size={15} aria-hidden="true" /><input type="search" aria-label="Highlight records" placeholder="Highlight records" value={query} onChange={(e) => setQuery(e.target.value)} /></label>
        <div className="segmented" role="group" aria-label="Period">
          {RANGES.map((r) => <button key={r.label} type="button" aria-pressed={years === r.years} onClick={() => { setYears(r.years); setEnd(null); setActive(null); }}>{r.label}</button>)}
        </div>
        <button type="button" className="btn btn-secondary btn-icon btn-sm" aria-label="Earlier" disabled={years === null || from <= bounds.min} onClick={() => pan(-1)}><ChevronLeft size={16} aria-hidden="true" /></button>
        <button type="button" className="btn btn-secondary btn-icon btn-sm" aria-label="Later" disabled={years === null || to >= bounds.max} onClick={() => pan(1)}><ChevronRight size={16} aria-hidden="true" /></button>
        <div className="toolbar" role="group" aria-label="Record types">
          {groups.map((g) => (
            <button key={g.domain} type="button" className="filter-chip tl-chip" aria-pressed={!hidden.has(g.domain)} onClick={() => { if (selected?.events[0].domain === g.domain) setActive(null); toggle(g.domain); }}>
              <span className={`lane-key lane-${g.domain}`}>{LANE_META[g.domain].label} ({g.count.toLocaleString()})</span></button>
          ))}
        </div>
      </div>

      <div className="panel panel-flush"><div className="tl-scroll" tabIndex={0} role="region" aria-label="Timeline"><div className="tl">
        <div className="tl-row tl-axis" aria-hidden="true">
          <span className="tl-label" />
          <span ref={axis} className="tl-track">
            {spacedTimelineTicks(ticks, from, to, width).map((t) => <span key={t.at} className="tl-tick" style={{ left: `${at(t.at)}%` }}>{t.label}</span>)}
          </span>
        </div>
        {groups.filter((g) => !hidden.has(g.domain)).map((g) => (
          <section key={g.domain} className={`tl-group lane-${g.domain}`} aria-label={LANE_META[g.domain].label}>
            {g.rows.map((row, i) => {
              const { placed, levels } = layoutTimelineMarks(row.marks, from, to, width);
              return (
              <div key={row.key} className="tl-row" style={{ minHeight: levels * 28 }}>
                <span className="tl-label">{i === 0 && <span className="lane-key">{LANE_META[g.domain].label}</span>}{row.label && <span className="tl-name" title={row.label}>{row.label}</span>}</span>
                <span className="tl-track">
                  {ticks.map((t) => <span key={t.at} className="tl-grid" style={{ left: `${at(t.at)}%` }} />)}
                  {now >= from && now <= to && <span className="tl-now" style={{ left: `${at(now)}%` }} />}
                  {placed.map(({ mark, left, target, level, inset, length }) => (
                    <button key={mark.key} type="button" aria-label={describe(mark)} aria-pressed={active === mark.key}
                      title={describe(mark)} className={`tl-target${matches(mark) ? "" : " is-dim"}`}
                      style={{ left, width: target, top: level * 28 + 1 }}
                      onClick={() => setActive(active === mark.key ? null : mark.key)}>
                      <span className={`tl-mark${mark.end === null ? " is-point" : ""}${mark.open ? " is-open" : ""}`}
                        style={{ left: inset, width: mark.end === null ? undefined : length }} />
                    </button>
                  ))}
                </span>
              </div>
              );
            })}
          </section>
        ))}
      </div></div></div>

      {selected ? (
        <section className="panel panel-flush" aria-live="polite"><div className="section-head"><h2 className="section-title">{eventDates({ start_date: selected.events[0].start_date })}</h2><button type="button" className="link" onClick={() => setActive(null)}>Close</button></div>
          <ul className="rows">{selected.events.map((e) => (
            <li key={e.id} className="row"><span className="row-main"><span className="row-title">{e.concept_name}</span><span className="row-meta">{[eventValue(e), eventDates(e), e.concept_code].filter(Boolean).join(", ")}</span></span><span className={`lane-key lane-${e.domain}`}>{LANE_META[e.domain].label}</span></li>
          ))}</ul></section>
      ) : <p className="section-note">Select a mark to see what it records.</p>}
    </div>
  );
}
