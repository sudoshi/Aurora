import { useState, type FormEvent } from "react";
import { apiErrorMessage } from "@/lib/api-error";
import { useUpdateSession } from "../hooks/useSessions";
import type { Session } from "../types/session";

export function SessionNotes({ session, canManage }: { session: Session; canManage: boolean }) {
  const [draft, setDraft] = useState<string | null>(null);
  const update = useUpdateSession();
  const save = (event: FormEvent) => {
    event.preventDefault();
    update.mutate({ id: session.id, data: { notes: draft?.trim() || null } }, { onSuccess: () => setDraft(null) });
  };
  return (
    <section className="panel" aria-labelledby="notes-title">
      <div className="section-head">
        <h2 className="section-title" id="notes-title">Notes</h2>
        {canManage && draft === null && <button type="button" className="btn btn-secondary btn-sm" onClick={() => setDraft(session.notes ?? "")}>{session.notes ? "Edit notes" : "Write notes"}</button>}
      </div>
      {draft === null
        ? <p className={session.notes ? "case-message-body" : "section-note"}>{session.notes ?? "No notes are recorded."}</p>
        : (
          <form onSubmit={save}>
            <textarea className="form-input form-textarea" style={{ minHeight: 140 }} aria-label="Session notes" value={draft} onChange={(e) => setDraft(e.target.value)} />
            {update.isError && <p className="form-error" role="alert">{apiErrorMessage(update.error, "Unable to save the notes. Please try again.")}</p>}
            <div className="case-composer-actions">
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setDraft(null)}>Cancel</button>
              <button type="submit" className="btn btn-primary btn-sm" disabled={update.isPending}>Save notes</button>
            </div>
          </form>
        )}
    </section>
  );
}
