import { useCallback } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { QueryErrorState } from "@/components/ui/QueryErrorState";
import { StateBadge } from "@/components/ui/StateBadge";
import { apiErrorMessage } from "@/lib/api-error";
import { formatDate, formatDateTime } from "@/lib/dates";
import { SessionForm } from "../components/SessionForm";
import { useCreateSession, useSessions } from "../hooks/useSessions";
import { SESSION_TYPES, sessionTypeLabel } from "../options";
import type { Session, SessionType } from "../types/session";

// formatDate reads midnight UTC as a date without a time, but a session can start at that instant.
const localDay = (at: string) => formatDate(new Date(at).toString(), { weekday: "short", month: "short", day: "numeric" });
const localTime = (at: string) => formatDateTime(at).split(", ").pop();
const isOpen = (s: Session) => s.status === "scheduled" || s.status === "live";
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function SessionRows({ title, note, sessions }: { title: string; note: string; sessions: Session[] }) {
  const id = `sessions-${title.toLowerCase()}`;
  return (
    <section aria-labelledby={id}>
      <div className="section-head"><h2 className="section-title" id={id}>{title}</h2>{sessions.length === 0 && <span className="section-note">{note}</span>}</div>
      {sessions.length > 0 && (
        <ul className="rows panel panel-flush">
          {sessions.map((s) => (
            <li key={s.id}>
              <Link className="row session-row" to={`/sessions/${s.id}`}>
                <span className="session-date"><strong>{localDay(s.scheduled_at)}</strong>{localTime(s.scheduled_at)}</span>
                <span className="row-main">
                  <span className="row-title" style={{ fontWeight: 600 }}>{s.title}</span>
                  {s.description && <span className="row-meta">{s.description}</span>}
                  <span className="row-meta">{sessionTypeLabel(s.session_type)}, {s.duration_minutes} min, {plural(s.session_cases_count ?? 0, "case", "cases")}, {plural(s.participants_count ?? 0, "participant", "participants")}</span>
                </span>
                {s.status !== "scheduled" && <StateBadge value={s.status} />}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default function SessionListPage() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const create = useCreateSession();
  const type = params.get("type") as SessionType | null;
  const page = Number(params.get("page")) || 1;
  const sessions = useSessions({ ...(type && { session_type: type }), page, per_page: 100 });
  const change = useCallback((updates: Record<string, string | null>) => setParams((current) => {
    const next = new URLSearchParams(current);
    for (const [key, value] of Object.entries(updates)) { if (value) next.set(key, value); else next.delete(key); }
    return next;
  }, { replace: true }), [setParams]);
  const { reset } = create;
  const closeForm = useCallback(() => { reset(); change({ new: null }); }, [reset, change]);
  const all = sessions.data?.data ?? [];
  const open = all.filter(isOpen);
  const past = all.filter((s) => !isOpen(s)).sort((a, b) => b.scheduled_at.localeCompare(a.scheduled_at));

  return (
    <div className="stack">
      <header className="page-header" style={{ marginBottom: 0 }}>
        <div>
          <h1 className="page-title">Sessions</h1>
          <p className="page-subtitle">Board meetings with an agenda of cases, the people invited, and the decisions they record.</p>
        </div>
        <div className="page-actions"><button type="button" className="btn btn-primary" onClick={() => change({ new: "1" })}>Schedule session</button></div>
      </header>
      <div className="toolbar neo-surface filter-bar" role="group" aria-label="Session type">
        <button type="button" className="filter-chip" aria-pressed={!type} onClick={() => change({ type: null, page: null })}>All types</button>
        {SESSION_TYPES.map((t) => <button key={t.value} type="button" className="filter-chip" aria-pressed={type === t.value} onClick={() => change({ type: t.value, page: null })}>{t.label}</button>)}
      </div>
      {sessions.isLoading && <div role="status" className="skeleton" style={{ height: 260 }} aria-label="Loading sessions" />}
      {sessions.isError && <QueryErrorState message="Unable to load sessions. Please try again." onRetry={() => sessions.refetch()} isRetrying={sessions.isFetching} />}
      {sessions.data && all.length === 0 && (
        <div className="empty-state">
          <h2 className="empty-title">{type ? `No ${sessionTypeLabel(type).toLowerCase()} session` : "No sessions yet"}</h2>
          <p className="empty-message">Schedule one, then add cases to its agenda.</p>
        </div>
      )}
      {all.length > 0 && <><SessionRows title="Upcoming" note="Nothing is scheduled." sessions={open} /><SessionRows title="Past" note="No session has ended." sessions={past} /></>}
      {sessions.data && sessions.data.last_page > 1 && (
        <nav className="pagination" aria-label="Pages">
          <button type="button" className="btn btn-secondary btn-sm" disabled={page <= 1} onClick={() => change({ page: String(page - 1) })}>Previous</button>
          <span>Page {page} of {sessions.data.last_page}</span>
          <button type="button" className="btn btn-secondary btn-sm" disabled={page >= sessions.data.last_page} onClick={() => change({ page: String(page + 1) })}>Next</button>
        </nav>
      )}
      {params.get("new") && (
        <SessionForm isPending={create.isPending} onClose={closeForm}
          error={create.isError ? apiErrorMessage(create.error, "Unable to schedule the session. Please try again.") : null}
          onSubmit={(data) => create.mutate(data, { onSuccess: (s) => navigate(`/sessions/${s.id}`) })} />
      )}
    </div>
  );
}
