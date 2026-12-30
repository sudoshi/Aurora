import { useState } from "react";
import { QueryErrorState } from "@/components/ui/QueryErrorState";
import { formatDate, humanize } from "@/lib/dates";
import { usePatientNotes } from "../hooks/useProfiles";
import { InlineActionMenu } from "./InlineActionMenu";

/** A list of notes beside the open one. */
export function PatientNotesTab({ patientId }: { patientId: number }) {
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState<number | null>(null);
  const { data, isLoading, error, refetch, isFetching } = usePatientNotes(patientId, page);

  if (isLoading) return <div className="skeleton skeleton-card" role="status" aria-label="Loading notes" />;
  if (error) return <QueryErrorState message="The notes could not be loaded." onRetry={() => void refetch()} isRetrying={isFetching} />;
  if (!data || data.data.length === 0) return <p className="empty-state">No clinical notes are recorded.</p>;

  const note = data.data.find((n) => n.id === openId) ?? data.data[0];
  const lastPage = data.meta.last_page;
  return (
    <div className="notes-layout">
      <nav className="panel panel-flush notes-index" aria-label="Notes">
        <ul className="rows">
          {data.data.map((n) => (
            <li key={n.id}><button type="button" className="row" aria-current={n.id === note.id ? "true" : undefined} onClick={() => setOpenId(n.id)}>
              <span className="row-main"><span className="row-title">{n.title || humanize(n.note_type)}</span><span className="row-meta">{formatDate(n.authored_at)}, {humanize(n.note_type).toLowerCase()}</span></span>
            </button></li>
          ))}
        </ul>
        {lastPage > 1 && (
          <div className="pagination">
            <button type="button" className="btn btn-ghost btn-sm" disabled={page <= 1} onClick={() => { setPage(page - 1); setOpenId(null); }}>Newer</button>
            <span>Page {page} of {lastPage}</span>
            <button type="button" className="btn btn-ghost btn-sm" disabled={page >= lastPage} onClick={() => { setPage(page + 1); setOpenId(null); }}>Older</button>
          </div>
        )}
      </nav>
      <article className="panel note-body" aria-label={note.title ?? "Note"}>
        <div className="section-head"><h2 className="section-title">{note.title || humanize(note.note_type)}</h2>
          <span className="section-action"><InlineActionMenu recordRef={`general:${note.id}`} domain="general" patientId={patientId} label={note.title ?? "this note"} /></span></div>
        <p className="row-meta">{[humanize(note.note_type), formatDate(note.authored_at), note.author].filter(Boolean).join(", ")}</p>
        <div className="note-text neo-well">{note.content}</div>
      </article>
    </div>
  );
}
