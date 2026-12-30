import { useState, type FormEvent } from "react";
import { Modal } from "@/components/ui/Modal";
import { PersonPicker } from "@/features/cases/components/PersonPicker";
import { usePeopleSearch } from "@/features/collaboration/hooks/usePeopleSearch";
import { apiErrorMessage } from "@/lib/api-error";
import { humanize, toLocalInput } from "@/lib/dates";
import { useSaveEvent } from "../api";
import { EVENT_CATEGORIES, type CalendarEvent } from "../types";

export function EventForm({ event, onClose }: { event?: CalendarEvent; onClose: () => void }) {
  const [title, setTitle] = useState(event?.title ?? "");
  const [at, setAt] = useState(event ? toLocalInput(event.time) : "");
  const [minutes, setMinutes] = useState(String(event?.duration ?? 60));
  const [location, setLocation] = useState(event?.location ?? "");
  const [category, setCategory] = useState(event?.category ?? "clinical");
  const [description, setDescription] = useState(event?.description ?? "");
  const [people, setPeople] = useState((event?.team_members ?? []).map((p) => ({ id: p.id, name: p.name, role: p.pivot?.role ?? "" })));
  const [query, setQuery] = useState("");
  const search = usePeopleSearch(query);
  const save = useSaveEvent();
  const categories = [...new Set<string>([...EVENT_CATEGORIES, category])];

  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate({
      id: event?.id,
      input: {
        title: title.trim(), time: new Date(at).toISOString(), duration: Number(minutes), location: location.trim(), category,
        description: description.trim() || null, team_members: people.map((p) => ({ user_id: p.id, role: p.role.trim() || null })),
      },
    }, { onSuccess: onClose });
  };

  return (
    <Modal open onClose={onClose} title={event ? "Edit calendar entry" : "Add to calendar"} footer={(
      <>
        <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
        <button type="submit" form="event-form" className="btn btn-primary" disabled={!title.trim() || !at || !location.trim() || save.isPending}>{event ? "Save entry" : "Add entry"}</button>
      </>
    )}>
      <form id="event-form" onSubmit={submit}>
        <p className="form-helper" style={{ marginBottom: 14 }}>Everyone signed in to Aurora can read this. Leave out patient names and identifiers.</p>
        <div className="form-group">
          <label className="form-label" htmlFor="event-title">Title</label>
          <input id="event-title" className="form-input" required maxLength={255} value={title} onChange={(e) => setTitle(e.target.value)} />
        </div>
        <div className="form-grid">
          <div className="form-group">
            <label className="form-label" htmlFor="event-time">Date and time</label>
            <input id="event-time" type="datetime-local" className="form-input" required value={at} onChange={(e) => setAt(e.target.value)} />
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="event-duration">Length in minutes</label>
            <input id="event-duration" type="number" min={1} max={1440} className="form-input" required value={minutes} onChange={(e) => setMinutes(e.target.value)} />
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="event-location">Location</label>
            <input id="event-location" className="form-input" required maxLength={255} value={location} onChange={(e) => setLocation(e.target.value)} />
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="event-category">Category</label>
            <select id="event-category" className="form-input form-select" value={category} onChange={(e) => setCategory(e.target.value)}>
              {categories.map((c) => <option key={c} value={c}>{humanize(c)}</option>)}
            </select>
          </div>
        </div>
        <div className="form-group">
          <label className="form-label" htmlFor="event-description">Details (optional)</label>
          <textarea id="event-description" className="form-input form-textarea" maxLength={5000} value={description} onChange={(e) => setDescription(e.target.value)} />
        </div>
        <PersonPicker id="event-person" label="Add a person (optional)" selected={null} query={query} onQuery={setQuery} results={search}
          onSelect={(person) => { if (person && !people.some((p) => p.id === person.id)) setPeople([...people, { ...person, role: "" }]); }} />
        {people.length > 0 && (
          <ul className="rows" aria-label="People on this entry">
            {people.map((person) => (
              <li key={person.id} className="row">
                <span className="row-main row-title">{person.name}</span>
                <input className="form-input" style={{ width: 150 }} aria-label={`Role of ${person.name}`} placeholder="Role" maxLength={255} value={person.role}
                  onChange={(e) => setPeople(people.map((p) => (p.id === person.id ? { ...p, role: e.target.value } : p)))} />
                <button type="button" className="btn btn-ghost btn-sm" aria-label={`Remove ${person.name}`} onClick={() => setPeople(people.filter((p) => p.id !== person.id))}>Remove</button>
              </li>
            ))}
          </ul>
        )}
        {save.isError && <p className="form-error" role="alert">{apiErrorMessage(save.error, "The entry was not saved. Try again.")}</p>}
      </form>
    </Modal>
  );
}
