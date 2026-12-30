import { useCallback, useState, type FormEvent } from "react";
import { Modal } from "@/components/ui/Modal";
import { PersonPicker, type Person } from "@/features/cases/components/PersonPicker";
import { apiErrorMessage } from "@/lib/api-error";
import { humanize } from "@/lib/dates";
import { usePeopleSearch } from "../hooks/usePeopleSearch";
import { useAddParticipant, useRemoveParticipant } from "../hooks/useSessions";
import { PARTICIPANT_ROLES } from "../options";
import type { ParticipantRole, Session, SessionParticipant } from "../types/session";

function InviteDialog({ session, onClose }: { session: Session; onClose: () => void }) {
  const [query, setQuery] = useState("");
  const [person, setPerson] = useState<Person | null>(null);
  const [role, setRole] = useState<ParticipantRole>("reviewer");
  const search = usePeopleSearch(query);
  const invite = useAddParticipant();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (person) invite.mutate({ sessionId: session.id, data: { user_id: person.id, role } }, { onSuccess: onClose });
  };
  return (
    <Modal open onClose={onClose} title="Invite participant" size="sm" footer={(
      <>
        <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
        <button type="submit" form="invite-participant" className="btn btn-primary" disabled={!person || invite.isPending}>Invite</button>
      </>
    )}>
      <form id="invite-participant" onSubmit={submit}>
        <PersonPicker id="invite-person" label="Person" selected={person} onSelect={setPerson} query={query} onQuery={setQuery} results={search} />
        <div className="form-group">
          <label className="form-label" htmlFor="invite-role">Role</label>
          <select id="invite-role" className="form-input form-select" value={role} onChange={(e) => setRole(e.target.value as ParticipantRole)}>
            {PARTICIPANT_ROLES.map((r) => <option key={r} value={r}>{humanize(r)}</option>)}
          </select>
        </div>
        {invite.isError && <p className="form-error" role="alert">{apiErrorMessage(invite.error, "Unable to invite this person. Please try again.")}</p>}
      </form>
    </Modal>
  );
}

const attendance = (p: SessionParticipant) => (p.left_at ? "left" : p.joined_at ? "joined" : "invited");

export function SessionParticipants({ session, canManage }: { session: Session; canManage: boolean }) {
  const [inviting, setInviting] = useState(false);
  const close = useCallback(() => setInviting(false), []);
  const remove = useRemoveParticipant();
  const isOpen = session.status === "scheduled" || session.status === "live";
  // While the session is open, people who left are no longer on the list; afterwards they are part of its record.
  const people = (session.participants ?? []).filter((p) => !isOpen || !p.left_at);
  return (
    <section className="panel panel-flush" aria-labelledby="participants-title">
      <div className="section-head">
        <h2 className="section-title" id="participants-title">Participants</h2>
        {canManage && isOpen && <button type="button" className="btn btn-secondary btn-sm" onClick={() => setInviting(true)}>Invite</button>}
      </div>
      {people.length === 0 && <p className="panel-empty">No one has joined or been invited.</p>}
      <ul className="rows">
        {people.map((p) => {
          const name = p.user?.name ?? `User ${p.user_id}`;
          return (
            <li key={p.id} className="row">
              <span className="row-main"><span className="row-title">{name}</span><span className="row-meta">{humanize(p.role)}, {attendance(p)}</span></span>
              {canManage && isOpen && <button type="button" className="btn btn-ghost btn-sm" aria-label={`Remove ${name}`} disabled={remove.isPending} onClick={() => remove.mutate({ sessionId: session.id, userId: p.user_id })}>Remove</button>}
            </li>
          );
        })}
      </ul>
      {remove.isError && <p className="form-error" role="alert" style={{ padding: "0 16px 12px" }}>{apiErrorMessage(remove.error, "Unable to remove this person. Please try again.")}</p>}
      {inviting && <InviteDialog session={session} onClose={close} />}
    </section>
  );
}
