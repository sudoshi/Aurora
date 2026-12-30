import { useState } from "react";
import { Pencil, Trash2 } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { apiErrorMessage } from "@/lib/api-error";
import { formatDate, formatDateTime, humanize } from "@/lib/dates";
import { useAuthStore } from "@/stores/authStore";
import { useDeleteEvent } from "../api";
import type { CalendarEvent } from "../types";

// Through toString, because formatDate reads midnight UTC as a date without a time.
const day = (at: string) => formatDate(new Date(at).toString(), { weekday: "short", month: "short", day: "numeric", year: "numeric" });

export function EventRow({ event, onEdit }: { event: CalendarEvent; onEdit: (event: CalendarEvent) => void }) {
  const [asking, setAsking] = useState(false);
  const remove = useDeleteEvent();
  const userId = useAuthStore((s) => s.user?.id);
  const isAdmin = useAuthStore((s) => s.isAdmin());
  const canChange = isAdmin || (userId !== undefined && event.created_by === userId);
  const facts = [event.category && humanize(event.category), event.duration && `${event.duration} min`, event.location].filter(Boolean).join(", ");
  const people = (event.team_members ?? []).map((p) => (p.pivot?.role ? `${p.name} (${humanize(p.pivot.role).toLowerCase()})` : p.name));
  const patients = (event.patients ?? []).map((p) => p.name);
  const close = () => setAsking(false);

  return (
    <li className="row session-row">
      <span className="session-date"><strong>{day(event.time)}</strong>{formatDateTime(event.time).split(", ").pop()}</span>
      <div className="row-main">
        <h3 className="row-title" style={{ fontWeight: 600 }}>{event.title}</h3>
        {event.description && <p className="row-meta">{event.description}</p>}
        <p className="row-meta">{facts}</p>
        {people.length > 0 && <p className="row-meta">People: {people.join(", ")}</p>}
        {patients.length > 0 && <p className="row-meta">Patients: {patients.join(", ")}</p>}
        {event.creator && <p className="row-meta">Added by {event.creator.name}</p>}
      </div>
      {canChange && (
        <span style={{ display: "flex", gap: 4 }}>
          <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={`Edit ${event.title}`} title="Edit entry" onClick={() => onEdit(event)}><Pencil size={14} aria-hidden="true" /></button>
          <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={`Delete ${event.title}`} title="Delete entry" onClick={() => setAsking(true)}><Trash2 size={14} aria-hidden="true" /></button>
        </span>
      )}
      {asking && (
        <Modal open onClose={close} title="Delete this entry?" size="sm" footer={(
          <>
            <button type="button" className="btn btn-ghost" onClick={close}>Cancel</button>
            <button type="button" className="btn btn-danger" disabled={remove.isPending} onClick={() => remove.mutate(event.id, { onSuccess: close })}>Delete</button>
          </>
        )}>
          <p>{event.title} leaves everyone's calendar. It cannot be restored.</p>
          {remove.isError && <p className="form-error" role="alert">{apiErrorMessage(remove.error, "The entry was not deleted. Try again.")}</p>}
        </Modal>
      )}
    </li>
  );
}
