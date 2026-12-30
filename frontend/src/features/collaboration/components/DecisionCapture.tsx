import { useDecisionProposal } from "../hooks/useDecisionProposal";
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
  const { trigger, proposing, proposed, start, onCancel, onProposed } = useDecisionProposal();
  return (
    <section className="stack" style={{ gap: 14 }} aria-labelledby="decisions-title">
      <div className="section-head" style={{ marginBottom: 0 }}>
        <h2 className="section-title" id="decisions-title">Decisions</h2>
        {!proposing && !observing && <button ref={trigger} type="button" className="btn btn-primary btn-sm" onClick={start}>Propose decision</button>}
      </div>
      {observing && <p className="section-note">You observe this case. Members of its team vote and decide.</p>}
      {proposed && <p className="section-note" role="status">Decision proposed</p>}
      {proposing && <ProposeDecisionForm caseId={caseId} agendaSessions={agendaSessions} templateSlug={templateSlug} onCancel={onCancel} onProposed={onProposed} />}
      {decisions.length === 0 && !proposing && <p className="section-note">{observing ? "No decision is recorded." : "No decision is recorded. Propose one so the team can vote."}</p>}
      {decisions.length > 0 && <div className="panel panel-flush">{decisions.map((d) => <DecisionCard key={d.id} decision={d} observing={observing} />)}</div>}
    </section>
  );
}
