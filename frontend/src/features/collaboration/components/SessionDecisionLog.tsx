import { useState } from "react";
import { QueryErrorState } from "@/components/ui/QueryErrorState";
import { useCase } from "@/features/cases/hooks/useCases";
import { useDecisions } from "../hooks/useDecisions";
import { useDecisionProposal } from "../hooks/useDecisionProposal";
import type { Session } from "../types/session";
import { PatientIdentity } from "@/components/ui/PatientIdentity";
import { useIsObserver } from "@/features/cases/hooks/useIsObserver";
import { DecisionDialog, DecisionRows } from "./DecisionReview";
import { ProposeDecisionForm } from "./ProposeDecisionForm";

function ProposeInSession({ session, onClose, onProposed }: { session: Session; onClose: () => void; onProposed: () => void }) {
  const cases = (session.session_cases ?? []).flatMap((i) => (i.clinical_case ? [i.clinical_case] : []));
  const presenting = session.session_cases?.filter((i) => i.status === "presenting" && i.clinical_case) ?? [];
  const [caseId, setCaseId] = useState(presenting.length === 1 ? presenting[0].case_id : cases.length === 1 ? cases[0].id : 0);
  const [draftPatient, setDraftPatient] = useState<number | null>();
  const draftStarted = draftPatient !== undefined;
  // The case decides which board fields the form offers.
  const record = useCase(caseId);
  const observing = useIsObserver(record.data);
  const active = cases.some((entry) => entry.id === caseId);
  const changed = draftStarted && record.data && draftPatient !== record.data.patient_id;
  const ready = active && record.data && !record.isError && !changed;
  return (
    <div style={{ padding: "4px 16px 16px" }}>
      <div className="form-group">
        <label className="form-label" htmlFor="log-case">Case</label>
        <select id="log-case" autoFocus className="form-input form-select" value={caseId}
          disabled={draftStarted} aria-describedby="log-draft-lock"
          onChange={(e) => setCaseId(Number(e.target.value))}>
          {!active && <option value={caseId} disabled>{caseId ? "Case no longer available" : "Choose a case"}</option>}
          {cases.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
        </select>
        <p id="log-draft-lock" className="section-note">{draftStarted
          ? "This draft stays with the selected case. Cancel the draft before choosing another case."
          : "Verify the case and patient before typing. Editing will lock the case selection."}</p>
      </div>
      {record.isLoading && <p role="status">Loading case details…</p>}
      {caseId > 0 && !active && <p role="alert" className="notice notice-warning">This case is no longer on the agenda.</p>}
      {changed && <p role="alert" className="notice notice-warning">The patient linked to this case has changed. Cancel and verify the case again.</p>}
      {record.isError && <QueryErrorState message="The linked case could not be verified." onRetry={() => record.refetch()} isRetrying={record.isFetching} />}
      {ready && (record.data?.patient ? <PatientIdentity variant="confirmation" patient={record.data.patient} />
        : <p className="notice notice-warning">No patient is linked to this case.</p>)}
      {ready && observing && <p className="notice notice-warning">Observers cannot propose decisions for this case.</p>}
      {ready && !observing
        ? <ProposeDecisionForm key={`${caseId}-${record.data?.patient_id}`} caseId={caseId} sessionId={session.id}
            templateSlug={record.data?.template?.slug} onEdit={() => setDraftPatient(record.data?.patient_id)} onCancel={onClose} onProposed={onProposed} />
        : <button type="button" className="btn btn-secondary btn-sm" onClick={onClose}>Cancel</button>}
    </div>
  );
}

/** Decisions recorded against this session, for the cases the reader may open. */
export function SessionDecisionLog({ session }: { session: Session }) {
  const decisions = useDecisions({ session_id: session.id, per_page: 100 });
  const [review, setReview] = useState<number | null>(null);
  const { trigger, proposing, proposed, start, onCancel, onProposed } = useDecisionProposal();
  const canPropose = session.status !== "cancelled" && (session.session_cases ?? []).some((i) => i.clinical_case);
  const list = decisions.data?.data ?? [];
  return (
    <section className="panel panel-flush" aria-labelledby="log-title">
      <div className="section-head">
        <h2 className="section-title" id="log-title">Decisions</h2>
        {canPropose && !proposing && <button ref={trigger} type="button" className="btn btn-secondary btn-sm" onClick={start}>Propose decision</button>}
      </div>
      {proposed && <p className="panel-empty" role="status">Decision proposed</p>}
      {proposing && canPropose && <ProposeInSession session={session} onClose={onCancel} onProposed={onProposed} />}
      {decisions.isLoading && <div className="skeleton" style={{ height: 80, margin: 16 }} />}
      {decisions.isError && <div style={{ padding: 16 }}><QueryErrorState message="Unable to load decisions. Please try again." onRetry={() => decisions.refetch()} isRetrying={decisions.isFetching} /></div>}
      {decisions.data && list.length === 0 && !proposing && <p className="panel-empty">No decision is recorded in this session{canPropose ? "" : " for a case you can open"}.</p>}
      {list.length > 0 && <DecisionRows rows={list} onOpen={setReview} />}
      {review !== null && <DecisionDialog key={review} id={review} onClose={() => setReview(null)} />}
    </section>
  );
}
