import { useState, type FormEvent } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";
import { Link } from "react-router-dom";
import { StateBadge } from "@/components/ui/StateBadge";
import { useCases } from "@/features/cases/hooks/useCases";
import { apiErrorMessage } from "@/lib/api-error";
import { humanize } from "@/lib/dates";
import { useAddSessionCase, useRemoveSessionCase, useReorderSessionCases, useUpdateSessionCase } from "../hooks/useSessions";
import { AGENDA_STATUSES } from "../options";
import type { Session, SessionCase, SessionCaseStatus, UpdateSessionCaseData } from "../types/session";

const titleOf = (item: SessionCase) => item.clinical_case?.title ?? `Case #${item.case_id}`;

function AddCase({ session }: { session: Session }) {
  const [caseId, setCaseId] = useState("");
  const [minutes, setMinutes] = useState("15");
  const cases = useCases({ per_page: 100 });
  const add = useAddSessionCase();
  const items = session.session_cases ?? [];
  const choices = (cases.data?.data ?? []).filter((c) => c.status !== "closed" && !items.some((i) => i.case_id === c.id));
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!caseId) return;
    const order = Math.max(0, ...items.map((i) => i.order)) + 1;
    add.mutate({ sessionId: session.id, data: { case_id: Number(caseId), order, time_allotted_minutes: Number(minutes) } }, { onSuccess: () => setCaseId("") });
  };
  return (
    <form className="agenda-add" onSubmit={submit}>
      <div className="grow">
        <label className="form-label" htmlFor="agenda-case">Add one of your cases</label>
        <select id="agenda-case" className="form-input form-select" aria-label="Select case to attach to agenda" value={caseId} onChange={(e) => setCaseId(e.target.value)}>
          <option value="">{cases.isError ? "Unable to load cases" : "Choose a case"}</option>
          {choices.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
        </select>
      </div>
      <div className="minutes">
        <label className="form-label" htmlFor="agenda-minutes">Minutes</label>
        <input id="agenda-minutes" aria-label="Minutes allotted" type="number" min={1} max={120} required className="form-input" value={minutes} onChange={(e) => setMinutes(e.target.value)} />
      </div>
      <button type="submit" className="btn btn-secondary" disabled={!caseId || add.isPending}>Add case</button>
      {add.isError && <p className="form-error" role="alert" style={{ flexBasis: "100%" }}>{apiErrorMessage(add.error, "Unable to add the case. Please try again.")}</p>}
    </form>
  );
}

function ItemControls({ session, item, canManage, move, onRemove, busy }: {
  session: Session; item: SessionCase; canManage: boolean; busy: boolean;
  move: { up?: () => void; down?: () => void }; onRemove?: () => void;
}) {
  const update = useUpdateSessionCase();
  const [minutes, setMinutes] = useState(String(item.time_allotted_minutes));
  const save = (data: UpdateSessionCaseData) => update.mutate({ sessionId: session.id, sessionCaseId: item.id, data });
  const people = (session.participants ?? []).filter((p) => !p.left_at && p.user);
  const outside = item.presenter && !people.some((p) => p.user_id === item.presenter_id) ? [item.presenter] : [];
  const name = titleOf(item);
  const saveMinutes = () => {
    const value = Number(minutes);
    if (Number.isInteger(value) && value >= 1 && value <= 120) { if (value !== item.time_allotted_minutes) save({ time_allotted_minutes: value }); }
    else setMinutes(String(item.time_allotted_minutes));
  };
  return (
    <div className="agenda-controls">
      {canManage && (
        <>
          <label>Status
            <select className="form-input form-select" aria-label={`Status of ${name}`} value={item.status} onChange={(e) => save({ status: e.target.value as SessionCaseStatus })}>
              {AGENDA_STATUSES.map((s) => <option key={s} value={s}>{humanize(s)}</option>)}
            </select>
          </label>
          <label>Presenter
            <select className="form-input form-select" aria-label={`Presenter of ${name}`} value={item.presenter_id ?? ""} onChange={(e) => save({ presenter_id: e.target.value ? Number(e.target.value) : null })}>
              <option value="">Not set</option>
              {people.map((p) => <option key={p.user_id} value={p.user_id}>{p.user?.name}</option>)}
              {outside.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
          <label>Minutes
            <input type="number" min={1} max={120} className="form-input" aria-label={`Minutes for ${name}`} value={minutes} onChange={(e) => setMinutes(e.target.value)} onBlur={saveMinutes} />
          </label>
          <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={`Move ${name} up`} disabled={!move.up || busy} onClick={move.up}><ArrowUp size={16} aria-hidden="true" /></button>
          <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={`Move ${name} down`} disabled={!move.down || busy} onClick={move.down}><ArrowDown size={16} aria-hidden="true" /></button>
        </>
      )}
      {onRemove && <button type="button" className="btn btn-ghost btn-sm" aria-label={`Remove ${name} from agenda`} disabled={busy} onClick={onRemove}>Remove</button>}
      {update.isError && <p className="form-error" role="alert" style={{ flexBasis: "100%" }}>{apiErrorMessage(update.error, "Unable to update the agenda. Please try again.")}</p>}
    </div>
  );
}

export function SessionAgenda({ session, canManage }: { session: Session; canManage: boolean }) {
  const reorder = useReorderSessionCases();
  const remove = useRemoveSessionCase();
  const items = [...(session.session_cases ?? [])].sort((a, b) => a.order - b.order || a.id - b.id);
  const isOpen = session.status === "scheduled" || session.status === "live";
  const allotted = items.reduce((sum, i) => sum + i.time_allotted_minutes, 0);
  const error = reorder.error ?? remove.error;

  const swap = (from: number, to: number) => {
    const ids = items.map((i) => i.case_id);
    [ids[from], ids[to]] = [ids[to], ids[from]];
    reorder.mutate({ sessionId: session.id, orderedCaseIds: ids });
  };

  return (
    <section className="panel panel-flush" aria-labelledby="agenda-title">
      <div className="section-head">
        <h2 className="section-title" id="agenda-title">Agenda</h2>
        {items.length > 0 && <span className="section-note">{allotted} of {session.duration_minutes} minutes allotted{allotted > session.duration_minutes ? ", more than the session holds" : ""}</span>}
      </div>
      {!isOpen && <p className="panel-empty" role="note">The agenda is locked because this session is {session.status}.</p>}
      {items.length === 0 && <p className="panel-empty">No case is on the agenda.</p>}
      <ol className="agenda">
        {items.map((item, i) => (
          <li key={item.id} className={item.status === "presenting" ? "agenda-item is-now" : "agenda-item"}>
            <span className="agenda-number">{i + 1}</span>
            <div>
              <Link className="row-title" style={{ fontWeight: 600 }} to={`/cases/${item.case_id}`}>{titleOf(item)}</Link>
              {item.clinical_case?.clinical_question && <span className="row-meta">{item.clinical_case.clinical_question}</span>}
              {!item.clinical_case && <span className="row-meta">Only the case team can read this case.</span>}
              <span className="row-meta">{item.time_allotted_minutes} min{item.presenter ? `, presented by ${item.presenter.name}` : ""}</span>
            </div>
            <span className="meta-line" style={{ alignSelf: "start" }}>
              {item.clinical_case && item.clinical_case.urgency !== "routine" && <StateBadge value={item.clinical_case.urgency} />}
              {(!canManage || !isOpen) && <StateBadge value={item.status} />}
            </span>
            {isOpen && (canManage || item.clinical_case) && (
              <ItemControls session={session} item={item} canManage={canManage} busy={reorder.isPending || remove.isPending}
                move={{ up: i > 0 ? () => swap(i, i - 1) : undefined, down: i < items.length - 1 ? () => swap(i, i + 1) : undefined }}
                onRemove={() => remove.mutate({ sessionId: session.id, caseId: item.id })} />
            )}
          </li>
        ))}
      </ol>
      {error && <p className="form-error" role="alert" style={{ padding: "0 16px 12px" }}>{apiErrorMessage(error, "Unable to change the agenda. Please try again.")}</p>}
      {isOpen && <AddCase session={session} />}
    </section>
  );
}
