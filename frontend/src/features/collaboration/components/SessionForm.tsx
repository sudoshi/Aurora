import { useState, type FormEvent } from "react";
import { Modal } from "@/components/ui/Modal";
import { toLocalInput } from "@/lib/dates";
import { SESSION_TYPES } from "../options";
import type { CreateSessionData, Session, SessionType } from "../types/session";

interface Props { session?: Session | null; isPending?: boolean; error?: string | null; onSubmit: (data: CreateSessionData) => void; onClose: () => void }

export function SessionForm({ session, isPending, error, onSubmit, onClose }: Props) {
  const [title, setTitle] = useState(session?.title ?? "");
  const [type, setType] = useState<SessionType>(session?.session_type ?? "tumor_board");
  const [at, setAt] = useState(session ? toLocalInput(session.scheduled_at) : "");
  const [minutes, setMinutes] = useState(String(session?.duration_minutes ?? 60));
  const [description, setDescription] = useState(session?.description ?? "");
  const [earliest] = useState(() => toLocalInput(new Date()));

  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSubmit({
      title: title.trim(), session_type: type, scheduled_at: new Date(at).toISOString(), duration_minutes: Number(minutes),
      ...(description.trim() ? { description: description.trim() } : session ? { description: null } : {}),
    });
  };

  return (
    <Modal open onClose={onClose} title={session ? "Edit session" : "Schedule session"} footer={(
      <>
        <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
        <button type="submit" form="session-form" className="btn btn-primary" disabled={!title.trim() || !at || isPending}>{session ? "Save session" : "Schedule session"}</button>
      </>
    )}>
      <form id="session-form" onSubmit={submit}>
        {error && <p className="notice notice-critical" role="alert" style={{ marginBottom: 14 }}>{error}</p>}
        <div className="form-group">
          <label className="form-label" htmlFor="session-title">Title</label>
          <input id="session-title" className="form-input" required maxLength={255} value={title} onChange={(e) => setTitle(e.target.value)} />
        </div>
        <div className="form-group">
          <label className="form-label" htmlFor="session-type">Type</label>
          <select id="session-type" className="form-input form-select" value={type} onChange={(e) => setType(e.target.value as SessionType)}>
            {SESSION_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
          </select>
        </div>
        <div className="form-grid">
          <div className="form-group">
            <label className="form-label" htmlFor="session-datetime">Date and time</label>
            <input id="session-datetime" type="datetime-local" className="form-input" required min={session ? undefined : earliest} value={at} onChange={(e) => setAt(e.target.value)} />
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="session-duration">Length in minutes</label>
            <input id="session-duration" type="number" min={5} max={480} className="form-input" required value={minutes} onChange={(e) => setMinutes(e.target.value)} />
          </div>
        </div>
        <div className="form-group">
          <label className="form-label" htmlFor="session-description">Purpose (optional)</label>
          <textarea id="session-description" className="form-input form-textarea" value={description} onChange={(e) => setDescription(e.target.value)} />
        </div>
      </form>
    </Modal>
  );
}
