import { useState } from "react";
import { Link } from "react-router-dom";
import { StateBadge } from "@/components/ui/StateBadge";
import { useAddSessionCase, useSessions } from "@/features/collaboration/hooks/useSessions";
import { apiErrorMessage } from "@/lib/api-error";
import { formatDate, formatDateTime } from "@/lib/dates";
import { SpecialtyWorkflow } from "../../components/SpecialtyWorkflow";
import { CASE_TYPES, labelOf, URGENCIES } from "../../options";
import type { ClinicalCase } from "../../types/case";

function CaseSessions({ clinicalCase }: { clinicalCase: ClinicalCase }) {
  const linked = clinicalCase.agenda_sessions ?? [];
  const scheduled = useSessions({ status: "scheduled", per_page: 100 });
  const [choice, setChoice] = useState("");
  const add = useAddSessionCase();
  const open = (scheduled.data?.data ?? []).filter((s) => !linked.some((l) => l.id === s.id));
  const chosen = open.find((s) => String(s.id) === choice);
  const submit = () => add.mutate({ sessionId: Number(choice), data: { case_id: clinicalCase.id, order: (chosen?.session_cases_count ?? 0) + 1, time_allotted_minutes: 15 } }, { onSuccess: () => setChoice("") });
  return (
    <section className="panel" aria-labelledby="case-sessions">
      <h2 className="section-title" id="case-sessions" style={{ marginBottom: 6 }}>Sessions</h2>
      {linked.length === 0 && <p className="section-note">Not on an agenda yet.</p>}
      <ul className="rows">
        {linked.map((s) => <li key={s.id}><Link className="row" to={`/sessions/${s.id}`}><span className="row-main row-title">{s.title}</span><StateBadge value={s.status} /></Link></li>)}
      </ul>
      {clinicalCase.can_update && open.length > 0 && (
        <div className="toolbar" style={{ marginTop: 10, flexWrap: "nowrap" }}>
          <select className="form-input form-select" style={{ minWidth: 0, flex: 1 }} aria-label="Session to add this case to" value={choice} onChange={(e) => setChoice(e.target.value)}>
            <option value="">Choose a session</option>
            {open.map((s) => <option key={s.id} value={s.id}>{s.title}, {formatDateTime(s.scheduled_at)}</option>)}
          </select>
          <button type="button" className="btn btn-secondary" disabled={!choice || add.isPending} onClick={submit}>Add</button>
        </div>
      )}
      {add.isError && <p className="form-error" role="alert">{apiErrorMessage(add.error, "Unable to add the case to this session. Please try again.")}</p>}
    </section>
  );
}

export function CaseContextPanel({ clinicalCase }: { clinicalCase: ClinicalCase }) {
  return (
    <aside className="stack" aria-label="About this case">
      <section className="panel" aria-labelledby="case-details">
        <h2 className="section-title" id="case-details" style={{ marginBottom: 10 }}>Details</h2>
        <dl className="definition">
          <dt>Case type</dt><dd>{labelOf(CASE_TYPES, clinicalCase.case_type)}</dd>
          <dt>Urgency</dt><dd>{labelOf(URGENCIES, clinicalCase.urgency)}</dd>
          {clinicalCase.patient && <><dt>MRN</dt><dd className="mono">{clinicalCase.patient.mrn}</dd></>}
          {clinicalCase.scheduled_at && <><dt>Review date</dt><dd>{formatDateTime(clinicalCase.scheduled_at)}</dd></>}
          <dt>Opened</dt><dd>{formatDate(clinicalCase.created_at)}{clinicalCase.creator ? ` by ${clinicalCase.creator.name}` : ""}</dd>
          {clinicalCase.closed_at && <><dt>Closed</dt><dd>{formatDate(clinicalCase.closed_at)}</dd></>}
        </dl>
      </section>
      <CaseSessions clinicalCase={clinicalCase} />
      <SpecialtyWorkflow templateSlug={clinicalCase.template?.slug} caseType={clinicalCase.case_type} />
    </aside>
  );
}
