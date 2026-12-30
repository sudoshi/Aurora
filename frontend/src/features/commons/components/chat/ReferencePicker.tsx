import { useCallback, useRef, useState } from "react";
import { Search } from "lucide-react";
import { humanize } from "@/lib/dates";
import { useDismiss } from "../../hooks/useDismiss";
import { useSearchObjects } from "../../api";
import type { ObjectSearchResult } from "../../types";

interface ReferencePickerProps {
  onSelect: (result: ObjectSearchResult) => void;
  onClose: () => void;
}

export function ReferencePicker({ onSelect, onClose }: ReferencePickerProps) {
  const [query, setQuery] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  const close = useCallback(() => onClose(), [onClose]);
  useDismiss(ref, true, close);
  const { data: results = [], isLoading, isError } = useSearchObjects(query.trim());
  const ready = query.trim().length >= 2;

  return (
    <div ref={ref} className="popover-above" role="dialog" aria-label="Link a case or patient">
      <div className="search-bar" style={{ margin: 4 }}>
        <Search size={15} aria-hidden="true" />
        <input autoFocus type="text" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search cases and patients" aria-label="Search cases and patients" />
      </div>
      {!ready && <p className="panel-empty" style={{ padding: 10 }}>Type at least two characters.</p>}
      {ready && isLoading && <p className="panel-empty" style={{ padding: 10 }}>Searching</p>}
      {ready && isError && <p role="alert" className="form-error" style={{ padding: 10 }}>The search failed. Try again.</p>}
      {ready && !isLoading && !isError && results.length === 0 && <p className="panel-empty" style={{ padding: 10 }}>No case or patient matches “{query.trim()}”.</p>}
      {results.map((result) => (
        <button key={`${result.type}-${result.id}`} type="button" className="menu-item" onClick={() => onSelect(result)}>
          <span className="row-main">
            <span className="row-title">{result.name}</span>
            <span className="row-meta clamp-3">{humanize(result.type)}{result.description ? `, ${result.description}` : ""}</span>
          </span>
        </button>
      ))}
    </div>
  );
}
