import { useState } from "react";
import { QueryErrorState } from "@/components/ui/QueryErrorState";
import { useCase } from "@/features/cases/hooks/useCases";
import { useDecisions } from "../hooks/useDecisions";
import type { Session } from "../types/session";
import { DecisionCard } from "./DecisionCard";
import { ProposeDecisionForm } from "./ProposeDecisionForm";

function ProposeInSession({ session, onClose, onProposed }: { session: Session; onClose: () => void; onProposed: () => void }) {
  const cases = (session.session_cases ?? []).flatMap((i) => (i.clinical_case ? [i.clinical_case] : []));
  const current = session.session_cases?.find((i) => i.status === "presenting" && i.clinical_case)?.case_id;
  const [caseId, setCaseId] = useState(current ?? cases[0]?.id ?? 0);
  // The case decides which board fields the form offers.
  const record = useCase(caseId);
  return (
    <div style={{ padding: "4px 16px 16px" }}>
      <div className="form-group">
        <label className="form-label" htmlFor="log-case">Case</label>
        <select id="log-case" className="form-input form-select" value={caseId} onChange={(e) => setCaseId(Number(e.target.value))}>
          {cases.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
        </select>
      </div>
      <ProposeDecisionForm key={caseId} caseId={caseId} sessionId={session.id} templateSlug={record.data?.template?.slug} onCancel={onClose} onProposed={onProposed} />
    </div>
  );
}

/** Decisions recorded against this session, for the cases the reader may open. */
export function SessionDecisionLog({ session }: { session: Session }) {
  const decisions = useDecisions({ session_id: session.id, per_page: 100 });
  const [proposing, setProposing] = useState(false);
  const [proposed, setProposed] = useState(false);
  const canPropose = session.status !== "cancelled" && (session.session_cases ?? []).some((i) => i.clinical_case);
  const list = decisions.data?.data ?? [];
  return (
    <section className="panel panel-flush" aria-labelledby="log-title">
      <div className="section-head">
        <h2 className="section-title" id="log-title">Decisions</h2>
        {canPropose && !proposing && <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setProposed(false); setProposing(true); }}>Propose decision</button>}
      </div>
      {proposed && <p className="panel-empty" role="status">Decision proposed</p>}
      {proposing && <ProposeInSession session={session} onClose={() => setProposing(false)} onProposed={() => { setProposing(false); setProposed(true); }} />}
      {decisions.isLoading && <div className="skeleton" style={{ height: 80, margin: 16 }} />}
      {decisions.isError && <div style={{ padding: 16 }}><QueryErrorState message="Unable to load decisions. Please try again." onRetry={() => decisions.refetch()} isRetrying={decisions.isFetching} /></div>}
      {decisions.data && list.length === 0 && !proposing && <p className="panel-empty">No decision is recorded in this session{canPropose ? "" : " for a case you can open"}.</p>}
      {list.map((d) => <DecisionCard key={d.id} decision={d} showCase />)}
    </section>
  );
}
