import { useMemo, useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { LANE_META } from "@/config/lanes";
import { humanize } from "@/lib/dates";
import type { ClinicalDomain, ClinicalEvent } from "../types/profile";
import { dateMs, eventDates, eventValue, refDomain } from "../utils/events";
import { groupEventsByVisit } from "../utils/visitGrouping";
import { InlineActionMenu } from "./InlineActionMenu";
import { RangeNote } from "./record/RecordList";

const ORDER: ClinicalDomain[] = ["condition", "procedure", "medication", "measurement", "observation"];

function stay(visit: ClinicalEvent): string | null {
  if (!visit.end_date) return null;
  const days = Math.round((dateMs(visit.end_date) - dateMs(visit.start_date)) / 86_400_000);
  return days > 0 ? `${days} ${days === 1 ? "day" : "days"}` : null;
}

function EventGroups({ events, patientId }: { events: ClinicalEvent[]; patientId: number }) {
  return (
    <div className="visit-groups neo-well">
      {ORDER.map((domain) => ({ domain, rows: events.filter((e) => e.domain === domain) })).filter((g) => g.rows.length > 0).map(({ domain, rows }) => (
        <section key={domain} aria-label={LANE_META[domain].label}>
          <h3 className={`lane-key lane-${domain}`}>{LANE_META[domain].label}</h3>
          <ul className="rows">{rows.map((e) => (
            <li key={e.id} className="row"><span className="row-main row-title">{e.concept_name}</span><span className="value-cell">{eventValue(e)}<RangeNote event={e} /></span>
              <InlineActionMenu recordRef={`${e.domain}:${e.id}`} domain={refDomain(e.domain)} patientId={patientId} label={e.concept_name} /></li>
          ))}</ul>
        </section>
      ))}
    </div>
  );
}

/** Each visit with the records dated within it. */
export function PatientVisitView({ events, patientId }: { events: ClinicalEvent[]; patientId: number }) {
  const { visitGroups, unassociated } = useMemo(() => groupEventsByVisit(events), [events]);
  const [open, setOpen] = useState<ReadonlySet<number>>(new Set());
  const toggle = (id: number) => setOpen((prev) => {
    const next = new Set(prev);
    if (!next.delete(id)) next.add(id);
    return next;
  });

  if (visitGroups.length === 0) return <p className="empty-state">No visits are recorded.</p>;

  return (
    <div className="stack">
      <div className="toolbar">
        <span className="section-note">{visitGroups.length} visits, newest first. A record belongs to a visit when its date falls within it.</span>
        <button type="button" className="btn btn-ghost btn-sm toolbar-end" onClick={() => setOpen(open.size ? new Set() : new Set(visitGroups.map((g) => g.visit.id)))}>{open.size ? "Collapse all" : "Expand all"}</button>
      </div>
      <ul className="rows panel panel-flush">
        {visitGroups.map(({ visit, events: inside }) => (
          <li key={visit.id}>
            <button type="button" className="row" aria-expanded={open.has(visit.id)} disabled={inside.length === 0} onClick={() => toggle(visit.id)}>
              {inside.length === 0 ? <span className="visit-spacer" /> : open.has(visit.id) ? <ChevronDown size={16} aria-hidden="true" /> : <ChevronRight size={16} aria-hidden="true" />}
              <span className="row-main"><span className="row-title"><strong>{humanize(visit.concept_name)}</strong></span>
                <span className="row-meta">{[eventDates(visit), stay(visit), visit.type_name && visit.type_name !== visit.concept_name ? humanize(visit.type_name) : null].filter(Boolean).join(", ")}</span></span>
              <span className="lane-legend">{ORDER.map((d) => ({ d, n: inside.filter((e) => e.domain === d).length })).filter((x) => x.n > 0).map(({ d, n }) => <span key={d} className={`lane-key lane-${d}`}>{n} {LANE_META[d].label.toLowerCase()}</span>)}
                {inside.length === 0 && <span className="row-meta">No records in this period</span>}</span>
            </button>
            {open.has(visit.id) && <EventGroups events={inside} patientId={patientId} />}
          </li>
        ))}
      </ul>
      {unassociated.length > 0 && (
        <details className="panel"><summary className="section-title">Outside any visit ({unassociated.length})</summary><EventGroups events={unassociated} patientId={patientId} /></details>
      )}
    </div>
  );
}
