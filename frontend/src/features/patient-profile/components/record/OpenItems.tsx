import { useState } from "react";
import { Check } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { StateBadge } from "@/components/ui/StateBadge";
import { useUpdateFollowUpStatus } from "@/features/collaboration/hooks/useDecisions";
import { formatDate, humanize, relativeDay } from "@/lib/dates";
import { apiErrorMessage } from "@/lib/api-error";
import { useDeleteFlag, useDeleteTask, useUpdateFlag, useUpdateTask } from "../../hooks/useCollaboration";
import { viewForRef, type OpenView } from "../../hooks/useRecordView";
import { DeleteEntry } from "./DeleteEntry";
import type { FlagSeverity, FollowUp, PatientDecision, PatientFlag, PatientTask } from "../../types/collaboration";

const SEVERITY: Record<FlagSeverity, number> = { critical: 0, attention: 1, informational: 2 };

export function FlagList({ patientId, flags, onOpen }: { patientId: number; flags: PatientFlag[]; onOpen: OpenView }) {
  const update = useUpdateFlag(patientId);
  const remove = useDeleteFlag(patientId);
  if (flags.length === 0) return <p className="panel-empty">No open flags. Use the menu beside any record to flag it.</p>;
  return (
    <>
      <ul className="rows">
        {[...flags].sort((a, b) => SEVERITY[a.severity] - SEVERITY[b.severity]).map((flag) => (
          <li key={flag.id} className={`row row-top flag-row is-${flag.severity}`}>
            <span className="row-main">
              <button type="button" className="row-title link-quiet" onClick={() => onOpen(...viewForRef(flag.record_ref))}>{flag.title}</button>
              {flag.description && <span className="row-text">{flag.description}</span>}
              <span className="meta-line"><StateBadge value={flag.severity} /><span className="row-meta">{[flag.flagger?.name, formatDate(flag.created_at)].filter(Boolean).join(", ")}</span></span>
            </span>
            <button type="button" className="btn btn-ghost btn-sm" disabled={update.isPending} onClick={() => update.mutate({ flagId: flag.id, data: { resolve: true } })} aria-label={`Resolve ${flag.title}`}>Resolve</button>
            <DeleteEntry kind="flag" title={flag.title} ownerId={flag.flagged_by} remove={{ isPending: remove.isPending, error: remove.error, mutate: (options) => remove.mutate(flag.id, options) }} />
          </li>
        ))}
      </ul>
      {update.isError && <p className="form-error panel-empty" role="alert">{apiErrorMessage(update.error, "The flag was not resolved. Try again.")}</p>}
    </>
  );
}

export function WorkList({ patientId, tasks, followUps }: { patientId: number; tasks: PatientTask[]; followUps: FollowUp[] }) {
  const queryClient = useQueryClient();
  const updateTask = useUpdateTask(patientId);
  const removeTask = useDeleteTask(patientId);
  const updateFollowUp = useUpdateFollowUpStatus();
  const [failed, setFailed] = useState<string | null>(null);
  const onError = (error: unknown) => setFailed(apiErrorMessage(error, "The change was not saved. Try again."));

  const items = [
    ...tasks.map((t) => ({
      task: t as PatientTask | null,
      key: `t${t.id}`, title: t.title, due: t.due_date, note: t.assignee?.name ?? "Unassigned", priority: t.priority === "high" || t.priority === "urgent" ? t.priority : null,
      complete: () => updateTask.mutate({ taskId: t.id, data: { status: "completed" } }, { onError }),
    })),
    ...followUps.map((f) => ({
      task: null as PatientTask | null,
      key: `f${f.id}`, title: f.title, due: f.due_date, note: `Follow-up from a decision, ${f.assignee?.name ?? "unassigned"}`, priority: null,
      complete: () => updateFollowUp.mutate({ followUpId: f.id, status: "completed" }, {
        onError, onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["patient-collaboration", patientId] }),
      }),
    })),
  ].sort((a, b) => (a.due ?? "9999").localeCompare(b.due ?? "9999"));

  if (items.length === 0) return <p className="panel-empty">No open tasks or follow-up.</p>;
  return (
    <>
      <ul className="rows">
        {items.map((item) => {
          const due = relativeDay(item.due);
          return (
            <li key={item.key} className="row row-top">
              <button type="button" className="check-button" aria-label={`Complete ${item.title}`} title="Mark complete" disabled={updateTask.isPending || updateFollowUp.isPending} onClick={() => { setFailed(null); item.complete(); }}><Check size={13} aria-hidden="true" /></button>
              <span className="row-main"><span className="row-title">{item.title}</span><span className="row-meta">{item.note}</span></span>
              <StateBadge value={item.priority} />
              <span className={due.overdue ? "due is-overdue" : "due"}>{due.label}</span>
              {item.task && <DeleteEntry kind="task" title={item.title} ownerId={item.task.created_by} remove={{ isPending: removeTask.isPending, error: removeTask.error, mutate: (options) => removeTask.mutate(item.task!.id, options) }} />}
            </li>
          );
        })}
      </ul>
      {failed && <p className="form-error panel-empty" role="alert">{failed}</p>}
    </>
  );
}

function tally(decision: PatientDecision): string {
  const count = (vote: string) => (decision.votes ?? []).filter((v) => v.vote === vote).length;
  return [["agree", count("agree")], ["disagree", count("disagree")], ["abstain", count("abstain")]]
    .filter(([, n]) => Number(n) > 0).map(([label, n]) => `${n} ${label}`).join(", ") || "No votes";
}

export function DecisionList({ decisions }: { decisions: PatientDecision[] }) {
  if (decisions.length === 0) return <p className="panel-empty">No decisions are recorded. Propose one from the patient's case.</p>;
  return (
    <ul className="rows">
      {decisions.map((d) => (
        <li key={d.id}>
          <Link className="row row-top" to={`/cases/${d.case_id}?tab=decisions`}>
            <span className="row-main"><span className="row-title">{d.recommendation}</span>
              <span className="row-meta">{[humanize(d.decision_type), tally(d), formatDate(d.created_at)].join(", ")}</span></span>
            <StateBadge value={d.status} />
          </Link>
        </li>
      ))}
    </ul>
  );
}
