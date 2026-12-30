import { useState } from "react";
import { Link } from "react-router-dom";
import { Plus } from "lucide-react";
import { RecordSpectrum } from "@/components/charts/RecordSpectrum";
import { CATEGORY_LABELS, sexLabel } from "@/config/clinical";
import { BUCKET_LABEL } from "@/features/reanalysis/types";
import { usePatientKbAlerts } from "@/features/reanalysis/hooks/useReanalysis";
import type { RosterPatient } from "@/features/workspace/api";
import { formatDate, humanize } from "@/lib/dates";
import { usePatientCollaboration } from "../../hooks/useCollaboration";
import { viewForLane, type OpenView } from "../../hooks/useRecordView";
import type { ClinicalEvent, ClinicalPatient, PatientProfile } from "../../types/profile";
import { eventDates, eventValue, isCurrent } from "../../utils/events";
import { InlineActionMenu } from "../InlineActionMenu";
import { EraTimeline } from "../EraTimeline";
import { DecisionList, FlagList, WorkList } from "./OpenItems";
import { TaskDialog } from "./RecordDialogs";

function EventSection({ title, lane, events, patientId, empty, all }: { title: string; lane: "condition" | "medication"; events: ClinicalEvent[]; patientId: number; empty: string; all: () => void }) {
  const current = events.filter((e) => isCurrent(e));
  const past = events.filter((e) => !isCurrent(e));
  const row = (e: ClinicalEvent) => (
    <li key={e.id} className="row"><span className="row-main"><span className="row-title">{e.concept_name}</span>
      <span className="row-meta">{[eventValue(e), isCurrent(e) ? `since ${eventDates({ start_date: e.start_date })}` : eventDates(e)].filter(Boolean).join(", ")}</span></span>
      {e.concept_code && <span className="mono row-meta">{e.concept_code}</span>}
      <InlineActionMenu recordRef={`${e.domain}:${e.id}`} domain={e.domain === "visit" ? "general" : e.domain} patientId={patientId} label={e.concept_name} /></li>
  );
  return (
    <section className="panel panel-flush">
      <div className="section-head"><h2 className={`section-title lane-title lane-${lane}`}>{title}</h2><span className="section-note">{current.length} current</span><button type="button" className="link" onClick={all}>All {events.length}</button></div>
      {current.length === 0 ? <p className="panel-empty">{empty}</p> : <ul className="rows">{current.map(row)}</ul>}
      {past.length > 0 && <details className="more-rows"><summary>Past ({past.length})</summary><ul className="rows">{past.map(row)}</ul></details>}
    </section>
  );
}

function Demographics({ patient }: { patient: ClinicalPatient }) {
  const rows: [string, string | null | undefined][] = [
    ["Born", patient.date_of_birth ? formatDate(patient.date_of_birth) : null], ["Died", patient.deceased_at ? formatDate(patient.deceased_at) : null],
    ["Sex", sexLabel(patient.sex)], ["Race", patient.race], ["Ethnicity", patient.ethnicity], ["Record number", patient.mrn],
    ["Service", patient.category ? CATEGORY_LABELS[patient.category] : null],
    // The record number is shown above; systems often list it again.
    ...(patient.identifiers ?? []).filter((i) => i.identifier_value !== patient.mrn).map((i): [string, string] => [humanize(i.identifier_type).replace("mrn", "record number").replace(/ id$/, " ID"), i.identifier_value]),
  ];
  return (
    <section className="panel"><div className="section-head"><h2 className="section-title">Person</h2></div>
      <dl className="definition">{rows.filter(([, v]) => v).map(([k, v]) => <div key={`${k}:${v}`} className="contents"><dt>{k}</dt><dd>{v}</dd></div>)}</dl></section>
  );
}

function VariantAlerts({ patientId }: { patientId: number }) {
  const { data } = usePatientKbAlerts(patientId, "new");
  if (!data || data.length === 0) return null;
  return (
    <section className="panel panel-flush"><div className="section-head"><h2 className="section-title">Variant evidence has changed</h2><Link className="link" to="/kb-alerts">All alerts</Link></div>
      <ul className="rows">{data.map((a) => (
        <li key={a.id} className="row"><span className="row-main"><span className="row-title">{a.evidence?.gene ?? a.source}</span>
          <span className="row-meta">{BUCKET_LABEL[a.from_bucket] ?? a.from_bucket} to {BUCKET_LABEL[a.to_bucket] ?? a.to_bucket}, {formatDate(a.created_at)}</span></span></li>
      ))}</ul></section>
  );
}

interface RecordSummaryProps {
  patientId: number;
  profile: PatientProfile;
  roster: RosterPatient | undefined;
  onOpen: OpenView;
}

export function RecordSummary({ patientId, profile, roster, onOpen }: RecordSummaryProps) {
  const { data } = usePatientCollaboration(patientId);
  const [adding, setAdding] = useState(false);
  const eras = (profile.condition_eras?.length ?? 0) + (profile.drug_eras?.length ?? 0);
  return (
    <div className="stack">
      {roster && <div className="panel"><RecordSpectrum title="The record at a glance" activity={roster.activity} counts={roster.counts} defaultRange="all" onLane={(lane) => onOpen(...viewForLane(lane))} /></div>}
      <div className="split">
        <div className="stack">
          <EventSection title="Problems" lane="condition" events={profile.conditions ?? []} patientId={patientId} empty="No current problem is recorded." all={() => onOpen("list", "condition")} />
          <EventSection title="Medications" lane="medication" events={profile.medications ?? []} patientId={patientId} empty="No current medication is recorded." all={() => onOpen("list", "medication")} />
          {eras > 0 && <section className="panel"><EraTimeline conditionEras={profile.condition_eras ?? []} drugEras={profile.drug_eras ?? []} /></section>}
        </div>
        <div className="stack">
          <section className="panel panel-flush"><div className="section-head"><h2 className="section-title">Flagged for review</h2></div>{data && <FlagList patientId={patientId} flags={data.flags ?? []} onOpen={onOpen} />}</section>
          <section className="panel panel-flush"><div className="section-head"><h2 className="section-title">Tasks and follow-up</h2><button type="button" className="btn btn-ghost btn-sm" onClick={() => setAdding(true)}><Plus size={14} aria-hidden="true" />Create task</button></div>
            {data && <WorkList patientId={patientId} tasks={data.tasks ?? []} followUps={data.follow_ups ?? []} />}</section>
          <section className="panel panel-flush"><div className="section-head"><h2 className="section-title">Decisions</h2></div>{data && <DecisionList decisions={data.decisions ?? []} />}</section>
          <VariantAlerts patientId={patientId} />
          <Demographics patient={profile.patient} />
        </div>
      </div>
      {adding && <TaskDialog patientId={patientId} onClose={() => setAdding(false)} />}
    </div>
  );
}
