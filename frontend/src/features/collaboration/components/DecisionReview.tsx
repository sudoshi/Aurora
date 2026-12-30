import { Modal } from "@/components/ui/Modal";
import { PatientIdentity } from "@/components/ui/PatientIdentity";
import { QueryErrorState } from "@/components/ui/QueryErrorState";
import { StateBadge } from "@/components/ui/StateBadge";
import { useCase } from "@/features/cases/hooks/useCases";
import { useIsObserver } from "@/features/cases/hooks/useIsObserver";
import { formatDate, humanize } from "@/lib/dates";
import { useDecision } from "../hooks/useDecisions";
import type { Decision } from "../types/decision";
import { DecisionCard } from "./DecisionCard";

export type DecisionRow = Pick<Decision, "id" | "recommendation" | "decision_type" | "urgency" | "status" | "votes_summary"> & { created_at?: string; clinical_case?: { title: string } | null; follow_ups?: Decision["follow_ups"] };

export function DecisionDialog({ id, onClose }: { id: number; onClose: () => void }) {
  const decision = useDecision(id);
  // The decision itself does not name its case.
  const record = useCase(decision.data?.case_id ?? 0);
  const isObserver = useIsObserver(record.data);
  const hasCase = decision.data?.id === id && record.data?.id === decision.data.case_id &&
    (decision.data.patient_id === undefined || decision.data.patient_id === record.data.patient_id);
  return (
    <Modal open onClose={onClose} title="Decision" size="xl">
      {(decision.isLoading || record.isLoading) && <div role="status" aria-label="Loading decision and case" className="skeleton" style={{ height: 220 }} />}
      {decision.isError && <QueryErrorState message="Unable to open this decision. It may belong to a case you are not on." onRetry={() => decision.refetch()} isRetrying={decision.isFetching} />}
      {decision.data && !decision.isError && !record.isLoading && (record.isError || !hasCase) && (
        <QueryErrorState message="Unable to verify the linked case. Reload the case before reviewing this decision." onRetry={() => { void decision.refetch(); void record.refetch(); }} isRetrying={decision.isFetching || record.isFetching} />
      )}
      {decision.data && !decision.isError && !record.isError && hasCase && record.data && (
        <>
          {record.data.patient ? <PatientIdentity patient={record.data.patient} variant="confirmation" />
            : <p className="notice notice-warning">No patient is linked to this case.</p>}
          <DecisionCard
            decision={{ ...decision.data, clinical_case: { id: record.data.id, title: record.data.title } }}
            showCase alwaysOpen observing={isObserver}
          />
        </>
      )}
    </Modal>
  );
}

export function DecisionRows({ rows, onOpen }: { rows: DecisionRow[]; onOpen: (id: number) => void }) {
  return (
    <ul className="rows panel panel-flush decision-list">
      {rows.map((d) => {
        const v = d.votes_summary;
        const open = (d.follow_ups ?? []).filter((f) => f.status === "pending" || f.status === "in_progress").length;
        const facts = [d.clinical_case?.title, humanize(d.decision_type), d.created_at && formatDate(d.created_at),
          v && (v.agree + v.disagree + v.abstain ? `${v.agree} agree, ${v.disagree} disagree${v.abstain ? `, ${v.abstain} abstain` : ""}` : "no votes"), open > 0 && `${open} open follow-up`];
        return (
          <li key={d.id}>
            <button type="button" className="row" data-urgency={d.urgency} aria-haspopup="dialog" onClick={() => onOpen(d.id)}>
              <span className="row-main"><span className="row-title">{d.recommendation}</span><span className="row-meta">{facts.filter(Boolean).join(" · ")}</span></span>
              {d.urgency !== "routine" && <StateBadge value={d.urgency} />}<StateBadge value={d.status} />
            </button>
          </li>
        );
      })}
    </ul>
  );
}
