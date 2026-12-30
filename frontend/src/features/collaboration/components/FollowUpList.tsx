import { useState, type FormEvent } from "react";
import { Check } from "lucide-react";
import { Link } from "react-router-dom";
import { StateBadge } from "@/components/ui/StateBadge";
import { useCase } from "@/features/cases/hooks/useCases";
import { apiErrorMessage } from "@/lib/api-error";
import { formatDate, humanize, relativeDay } from "@/lib/dates";
import { useCreateFollowUp, useUpdateFollowUp } from "../hooks/useDecisions";
import type { Decision, FollowUp } from "../types/decision";

type Report = (message: string | null, error?: string) => void;
const STATUSES = ["pending", "in_progress", "completed", "cancelled"];

function useAssignees(caseId: number): { id: number; name: string }[] {
  const members = useCase(caseId).data?.team_members ?? [];
  return members.flatMap((m) => (m.user ? [{ id: m.user_id, name: m.user.name }] : []));
}

function FollowUpForm({ decision, followUp, report, onDone }: { decision: Pick<Decision, "id" | "case_id">; followUp?: FollowUp; report: Report; onDone?: () => void }) {
  const create = useCreateFollowUp();
  const update = useUpdateFollowUp();
  const people = useAssignees(decision.case_id);
  const [title, setTitle] = useState(followUp?.title ?? "");
  const [details, setDetails] = useState(followUp?.description ?? "");
  const [assignee, setAssignee] = useState(followUp?.assigned_to ? String(followUp.assigned_to) : "");
  const [due, setDue] = useState(followUp?.due_date?.slice(0, 10) ?? "");
  const [status, setStatus] = useState(followUp?.status ?? "pending");
  const id = followUp ? `follow-up-${followUp.id}` : `new-follow-up-${decision.id}`;
  // A new task asks only for its title until one is typed.
  const detailed = Boolean(followUp || title.trim());
  const unlisted = followUp?.assignee && !people.some((p) => p.id === followUp.assigned_to) ? [followUp.assignee] : [];

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const onError = (error: unknown) => report(null, apiErrorMessage(error, "Unable to save the follow-up. Please try again."));
    if (followUp) {
      update.mutate({ followUpId: followUp.id, data: { title: title.trim(), description: details.trim() || null, assigned_to: assignee ? Number(assignee) : null, due_date: due || null, status } },
        { onSuccess: () => { report("Follow-up updated"); onDone?.(); }, onError });
      return;
    }
    create.mutate({ decisionId: decision.id, data: { title: title.trim(), ...(details.trim() && { description: details.trim() }), ...(assignee && { assigned_to: Number(assignee) }), ...(due && { due_date: due }) } },
      { onSuccess: () => { report("Follow-up task added"); setTitle(""); setDetails(""); setAssignee(""); setDue(""); onDone?.(); }, onError });
  };

  return (
    <form onSubmit={submit} style={{ marginTop: 8 }}>
      <div className="form-group">
        <label className="form-label" htmlFor={`${id}-title`}>Follow-up task title</label>
        <input id={`${id}-title`} className="form-input" maxLength={255} required value={title} onChange={(e) => setTitle(e.target.value)} />
      </div>
      {detailed && <><div className="form-grid">
        <div className="form-group">
          <label className="form-label" htmlFor={`${id}-assignee`}>Assigned to</label>
          <select id={`${id}-assignee`} className="form-input form-select" value={assignee} onChange={(e) => setAssignee(e.target.value)}>
            <option value="">No one yet</option>
            {[...people, ...unlisted].map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>
        <div className="form-group">
          <label className="form-label" htmlFor={`${id}-due`}>Due</label>
          <input id={`${id}-due`} type="date" className="form-input" value={due} onChange={(e) => setDue(e.target.value)} />
        </div>
        {followUp && (
          <div className="form-group">
            <label className="form-label" htmlFor={`${id}-status`}>Status</label>
            <select id={`${id}-status`} className="form-input form-select" value={status} onChange={(e) => setStatus(e.target.value)}>
              {STATUSES.map((s) => <option key={s} value={s}>{humanize(s)}</option>)}
            </select>
          </div>
        )}
      </div>
      <div className="form-group">
        <label className="form-label" htmlFor={`${id}-details`}>Details (optional)</label>
        <textarea id={`${id}-details`} className="form-input form-textarea" style={{ minHeight: 60 }} value={details} onChange={(e) => setDetails(e.target.value)} />
      </div></>}
      <div className="case-composer-actions">
        {onDone && <button type="button" className="btn btn-ghost btn-sm" onClick={onDone}>Cancel</button>}
        <button type="submit" className="btn btn-secondary btn-sm" disabled={!title.trim() || create.isPending || update.isPending}>{followUp ? "Save follow-up" : "Add follow-up"}</button>
      </div>
    </form>
  );
}

/** One follow-up with a box to complete it. `source` links back to its decision in mixed lists. */
export function FollowUpItem({ followUp, report, source, onEdit }: { followUp: FollowUp; report: Report; source?: { to: string; label: string }; onEdit?: () => void }) {
  const update = useUpdateFollowUp();
  const done = followUp.status === "completed";
  const closed = done || followUp.status === "cancelled";
  const due = relativeDay(followUp.due_date);
  const next = done ? "pending" : "completed";
  const toggle = () => update.mutate({ followUpId: followUp.id, data: { status: next } }, {
    onSuccess: () => report(done ? "Follow-up reopened" : "Follow-up completed"),
    onError: (error) => report(null, apiErrorMessage(error, "Unable to update the follow-up. Please try again.")),
  });
  const state = (
    <>
      {(followUp.status === "in_progress" || followUp.status === "cancelled") && <StateBadge value={followUp.status} />}
      {!closed && followUp.due_date && <span className={due.overdue ? "due is-overdue" : "due"}>{due.label}</span>}
    </>
  );
  return (
    <div className="check-row">
      <button type="button" role="checkbox" aria-checked={done} className="check-box" aria-label={`Mark "${followUp.title}" ${next}`} disabled={update.isPending} onClick={toggle}><Check size={14} strokeWidth={3} aria-hidden="true" /></button>
      <span className="row-main">
        <span className={done ? "row-title is-done" : "row-title"}>{followUp.title}</span>
        {followUp.description && !source && <span className="row-meta">{followUp.description}</span>}
        <span className="row-meta">{followUp.assignee?.name ?? "Not assigned"}{done && followUp.completed_at ? `, completed ${formatDate(followUp.completed_at)}` : ""}{source && <>, <Link className="link" to={source.to}>{source.label}</Link></>}</span>
        {!source && <span className="meta-line">{state}</span>}
      </span>
      {source && state}
      {onEdit && <button type="button" className="btn btn-ghost btn-sm" aria-label={`Edit "${followUp.title}"`} onClick={onEdit}>Edit</button>}
    </div>
  );
}

export function FollowUpList({ decision, report }: { decision: Decision; report: Report }) {
  const [editing, setEditing] = useState<number | null>(null);
  const items = decision.follow_ups ?? [];
  return (
    <section aria-label="Follow-up">
      <h4 className="case-subhead">Follow-up</h4>
      {items.length === 0 && <p className="section-note">No task has been set.</p>}
      <ul className="rows">
        {items.map((f) => (
          <li key={f.id}>{editing === f.id
            ? <FollowUpForm decision={decision} followUp={f} report={report} onDone={() => setEditing(null)} />
            : <FollowUpItem followUp={f} report={report} onEdit={() => setEditing(f.id)} />}</li>
        ))}
      </ul>
      {editing === null && <FollowUpForm decision={decision} report={report} />}
    </section>
  );
}
