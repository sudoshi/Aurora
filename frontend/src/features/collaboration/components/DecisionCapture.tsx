import { useState } from "react";
import type { Decision } from "../types/decision";
import { DecisionCard } from "./DecisionCard";
import { ProposeDecisionForm } from "./ProposeDecisionForm";

interface Props {
  caseId: number;
  decisions: Decision[];
  agendaSessions?: { id: number; title: string; status: string }[];
  templateSlug?: string | null;
  /** The reader follows the case without taking part in its decisions. */
  observing?: boolean;
}

export function DecisionCapture({ caseId, decisions, agendaSessions, templateSlug, observing = false }: Props) {
  const [proposing, setProposing] = useState(false);
  const [proposed, setProposed] = useState(false);
  return (
    <section className="stack" style={{ gap: 14 }} aria-labelledby="decisions-title">
      <div className="section-head" style={{ marginBottom: 0 }}>
        <h2 className="section-title" id="decisions-title">Decisions</h2>
        {!proposing && !observing && <button type="button" className="btn btn-primary btn-sm" onClick={() => { setProposed(false); setProposing(true); }}>Propose decision</button>}
      </div>
      {observing && <p className="section-note">You observe this case. Members of its team vote and decide.</p>}
      {proposed && <p className="section-note" role="status">Decision proposed</p>}
      {proposing && <ProposeDecisionForm caseId={caseId} agendaSessions={agendaSessions} templateSlug={templateSlug} onCancel={() => setProposing(false)} onProposed={() => { setProposing(false); setProposed(true); }} />}
      {decisions.length === 0 && !proposing && <p className="section-note">{observing ? "No decision is recorded." : "No decision is recorded. Propose one so the team can vote."}</p>}
      {decisions.length > 0 && <div className="panel panel-flush">{decisions.map((d) => <DecisionCard key={d.id} decision={d} observing={observing} />)}</div>}
    </section>
  );
}
