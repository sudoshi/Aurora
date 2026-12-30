import { useCallback, useState, type FormEvent } from "react";
import { Modal } from "@/components/ui/Modal";
import { apiErrorMessage } from "@/lib/api-error";
import { formatDate, humanize } from "@/lib/dates";
import { useAddTeamMember, useRemoveTeamMember, useTeamCandidates } from "../hooks/useCases";
import type { CaseTeamMember, TeamMemberRole } from "../types/case";
import { CaseDestination, type CaseContext } from "./CaseDestination";
import { PersonPicker, type Person } from "./PersonPicker";

const ROLES: { value: TeamMemberRole; label: string }[] = [
  { value: "presenter", label: "Presenter" },
  { value: "reviewer", label: "Reviewer" },
  { value: "observer", label: "Observer" },
  { value: "coordinator", label: "Coordinator" },
];

function AddMemberDialog({ record, onAdded, onClose }: { record: CaseContext; onAdded: (name: string) => void; onClose: () => void }) {
  const caseId = record.id;
  const add = useAddTeamMember();
  const [query, setQuery] = useState("");
  const [person, setPerson] = useState<Person | null>(null);
  const [role, setRole] = useState<TeamMemberRole>("reviewer");
  const candidates = useTeamCandidates(caseId, query);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!person || add.isPending) return;
    add.mutate({ caseId, userId: person.id, role }, { onSuccess: () => { onAdded(person.name); onClose(); } });
  };

  return (
    <Modal open onClose={onClose} title="Add team member" footer={(
      <>
        <CaseDestination record={record} id="member-destination" />
        <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
        <button type="submit" form="add-member" className="btn btn-primary" aria-describedby="member-destination" disabled={!person || add.isPending}>Add member</button>
      </>
    )}>
      <form id="add-member" onSubmit={submit}>
        {add.isError && <p className="form-error" role="alert">{apiErrorMessage(add.error, "Unable to add this person. Please try again.")}</p>}
        <PersonPicker id="team-candidate-search" label="Teammate" selected={person} onSelect={setPerson} query={query} onQuery={setQuery} results={candidates} />
        <div className="form-group">
          <label className="form-label" htmlFor="member-role">Role</label>
          <select id="member-role" className="form-input form-select" value={role} onChange={(e) => setRole(e.target.value as TeamMemberRole)}>
            {ROLES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
          </select>
        </div>
      </form>
    </Modal>
  );
}

interface CaseTeamPanelProps { record: CaseContext; teamMembers: CaseTeamMember[]; canManage?: boolean }

export function CaseTeamPanel({ record, teamMembers, canManage = true }: CaseTeamPanelProps) {
  const { id: caseId, created_by: createdBy } = record;
  const [adding, setAdding] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const remove = useRemoveTeamMember();
  const close = useCallback(() => setAdding(false), []);

  const removeMember = (member: CaseTeamMember) => {
    const name = member.user?.name ?? `user ${member.user_id}`;
    setMessage(null);
    remove.mutate({ caseId, userId: member.user_id }, { onSuccess: () => setMessage(`Removed ${name} from the team.`) });
  };

  return (
    <section aria-labelledby="team-title">
      <div className="section-head">
        <h2 className="section-title" id="team-title">Care team</h2>
        <span className="section-note">Team members can open this case, comment and vote.</span>
        {canManage && <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setMessage(null); setAdding(true); }}>Add member</button>}
      </div>
      {message && <p className="section-note" role="status">{message}</p>}
      {remove.isError && <p className="form-error" role="alert">{apiErrorMessage(remove.error, "Unable to remove this person. Please try again.")}</p>}
      {teamMembers.length === 0 ? <p className="panel section-note">No one else is on this case yet.</p> : (
        <ul className="rows panel panel-flush">
          {teamMembers.map((member) => {
            const name = member.user?.name ?? `User ${member.user_id}`;
            return (
              <li key={member.id} className="row">
                <span className="row-main">
                  <span className="row-title">{name}</span>
                  <span className="row-meta">{humanize(member.role)}, added {formatDate(member.invited_at)}{member.user_id === createdBy ? ", opened this case" : ""}</span>
                </span>
                {canManage && member.user_id !== createdBy && (
                  <button type="button" className="btn btn-ghost btn-sm" aria-label={`Remove ${name}`} disabled={remove.isPending} onClick={() => removeMember(member)}>Remove</button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {adding && <AddMemberDialog record={record} onAdded={(name) => setMessage(`Added ${name} to the team.`)} onClose={close} />}
    </section>
  );
}
