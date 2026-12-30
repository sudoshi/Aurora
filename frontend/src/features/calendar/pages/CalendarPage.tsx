import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { QueryErrorState } from "@/components/ui/QueryErrorState";
import { useDebounce } from "@/hooks/useDebounce";
import { humanize } from "@/lib/dates";
import { useCalendarEvents } from "../api";
import { EventForm } from "../components/EventForm";
import { EventRow } from "../components/EventRow";
import { EVENT_CATEGORIES, type CalendarEvent } from "../types";

export default function CalendarPage() {
  const [params, setParams] = useSearchParams();
  const [now] = useState(() => new Date().toISOString());
  const [text, setText] = useState("");
  const [editing, setEditing] = useState<CalendarEvent | null>(null);
  const search = useDebounce(text.trim(), 250);
  const past = params.get("when") === "past";
  const category = params.get("category") ?? "";
  const page = Number(params.get("page")) || 1;
  const events = useCalendarEvents({
    ...(past ? { end_date: now, order: "desc" as const } : { start_date: now, order: "asc" as const }),
    ...(category && { category }), ...(search && { search }), page,
  });
  const change = (updates: Record<string, string | null>) => setParams((current) => {
    const next = new URLSearchParams(current);
    for (const [key, value] of Object.entries({ page: null, ...updates })) { if (value) next.set(key, value); else next.delete(key); }
    return next;
  }, { replace: true });
  const rows = events.data?.data ?? [];
  const lastPage = events.data?.meta.last_page ?? 1;
  const adding = Boolean(params.get("new"));

  return (
    <div className="stack">
      <header className="page-header" style={{ marginBottom: 0 }}>
        <div>
          <h1 className="page-title">Calendar</h1>
          <p className="page-subtitle">Teaching, research and other dates the whole workspace shares. Board meetings are in <Link className="link" to="/sessions">Sessions</Link>.</p>
        </div>
        <div className="page-actions"><button type="button" className="btn btn-primary" onClick={() => change({ new: "1" })}>Add entry</button></div>
      </header>
      <div className="toolbar neo-surface filter-bar" role="group" aria-label="Filter the calendar">
        <button type="button" className="filter-chip" aria-pressed={!past} onClick={() => change({ when: null })}>Upcoming</button>
        <button type="button" className="filter-chip" aria-pressed={past} onClick={() => change({ when: "past" })}>Past</button>
        <input type="search" className="form-input" style={{ width: 240 }} aria-label="Search the calendar" placeholder="Title, details or location" value={text}
          onChange={(e) => { setText(e.target.value); if (page > 1) change({}); }} />
        <select className="form-input form-select" style={{ width: "auto" }} aria-label="Category" value={category} onChange={(e) => change({ category: e.target.value || null })}>
          <option value="">All categories</option>
          {[...new Set<string>([...EVENT_CATEGORIES, ...(category ? [category] : [])])].map((c) => <option key={c} value={c}>{humanize(c)}</option>)}
        </select>
      </div>
      {events.isLoading && <div role="status" className="skeleton" style={{ height: 200 }} aria-label="Loading the calendar" />}
      {events.isError && <QueryErrorState message="Unable to load the calendar. Please try again." onRetry={() => events.refetch()} isRetrying={events.isFetching} />}
      {events.data && rows.length === 0 && (
        <div className="empty-state">
          <h2 className="empty-title">{search || category ? "No entry matches" : past ? "Nothing has passed yet" : "Nothing is coming up"}</h2>
          <p className="empty-message">{search || category ? "Change the search or the category." : past ? "Entries move here after they start." : "Add a teaching session, a research meeting or another shared date."}</p>
        </div>
      )}
      {rows.length > 0 && <ul className="rows panel panel-flush" aria-label={past ? "Past entries" : "Upcoming entries"}>{rows.map((event) => <EventRow key={event.id} event={event} onEdit={setEditing} />)}</ul>}
      {lastPage > 1 && (
        <nav className="pagination" aria-label="Pages">
          <button type="button" className="btn btn-secondary btn-sm" disabled={page <= 1} onClick={() => change({ page: String(page - 1) })}>Previous</button>
          <span>Page {page} of {lastPage}</span>
          <button type="button" className="btn btn-secondary btn-sm" disabled={page >= lastPage} onClick={() => change({ page: String(page + 1) })}>Next</button>
        </nav>
      )}
      {adding && <EventForm onClose={() => change({ new: null })} />}
      {editing && <EventForm key={editing.id} event={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}
