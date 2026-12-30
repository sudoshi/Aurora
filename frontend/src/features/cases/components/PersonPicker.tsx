import { useId, useState, type KeyboardEvent } from "react";
import { apiErrorMessage } from "@/lib/api-error";

export interface Person { id: number; name: string }

interface PersonPickerProps {
  id: string;
  label: string;
  selected: Person | null;
  onSelect: (person: Person | null) => void;
  query: string;
  onQuery: (query: string) => void;
  results: { data?: Person[]; isFetching: boolean; isError: boolean; error: unknown; refetch: () => unknown };
}

/** Finds a colleague by name. The caller owns the query, so any search endpoint can serve it. */
export function PersonPicker({ id, label, selected, onSelect, query, onQuery, results }: PersonPickerProps) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const listId = useId();
  const people = results.data ?? [];
  const length = query.trim().length;
  const shown = open && length >= 2 && length <= 80;
  const index = active < people.length ? active : -1;

  const choose = (person: Person) => {
    onSelect(person);
    onQuery("");
    setOpen(false);
    setActive(-1);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape" && shown) {
      // The dialog also closes on Escape; the first press only closes the list.
      event.stopPropagation();
      setOpen(false);
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setOpen(true);
      if (people.length === 0) return;
      setActive(event.key === "ArrowDown" ? (index + 1) % people.length : (index <= 0 ? people.length : index) - 1);
    } else if (event.key === "Enter" && shown) {
      event.preventDefault();
      if (index >= 0) choose(people[index]);
    }
  };

  return (
    <div className="form-group">
      <label className="form-label" htmlFor={id}>{label}</label>
      {selected ? (
        <div className="picked" role="status">
          <span>{selected.name}</span>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => onSelect(null)} aria-label={`Clear ${selected.name}`}>Clear</button>
        </div>
      ) : (
        <div className="picker" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}>
          <input
            id={id} className="form-input" type="text" role="combobox" autoComplete="off" placeholder="Search by name"
            aria-expanded={shown} aria-autocomplete="list" aria-controls={listId}
            aria-activedescendant={shown && index >= 0 ? `${listId}-${index}` : undefined}
            value={query} onChange={(e) => { onQuery(e.target.value); setOpen(true); setActive(-1); }}
            onFocus={() => setOpen(true)} onKeyDown={onKeyDown}
          />
          {shown && (
            <div className="picker-list">
              {results.isFetching ? <p role="status">Searching</p>
                : results.isError ? (
                  <p role="alert">{apiErrorMessage(results.error, "Unable to search people. Please try again.")}{" "}
                    <button type="button" className="link" onClick={() => void results.refetch()}>Try again</button></p>
                ) : people.length === 0 ? <p role="status">No one matches.</p>
                  : (
                    <ul id={listId} role="listbox" aria-label="People">
                      {people.map((person, i) => (
                        <li key={person.id} id={`${listId}-${i}`} role="option" aria-selected={i === index}
                          onMouseDown={(e) => e.preventDefault()} onMouseEnter={() => setActive(i)} onClick={() => choose(person)}>{person.name}</li>
                      ))}
                    </ul>
                  )}
            </div>
          )}
        </div>
      )}
      {!selected && length === 1 && <p className="form-helper">Enter at least 2 characters.</p>}
      {length > 80 && <p className="form-error">Enter 80 characters or fewer.</p>}
    </div>
  );
}
