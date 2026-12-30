import { useState, useRef, useEffect } from "react";
import { Search, User, Loader2, X } from "lucide-react";
import { usePatientSearch } from "@/features/patient-profile/hooks/useProfiles";
import type { ClinicalPatient } from "@/features/patient-profile/types/profile";

export interface PatientAutocompleteProps {
  onSelect: (patientId: number, patient?: ClinicalPatient) => void;
  placeholder?: string;
  submitLabel?: string;
  id?: string;
  className?: string;
  /** Hide the separate submit button when embedded inside a form (select via click/Enter). */
  hideSubmitButton?: boolean;
  /** Allow submitting a raw numeric ID directly (default true for Copilot ergonomics). */
  allowNumericId?: boolean;
  /** Clear search input automatically after choosing a patient record. */
  clearOnSelect?: boolean;
  /** Optional aria-label when no external <label htmlFor={id}> is paired. */
  ariaLabel?: string;
}

/**
 * Searchable patient selector supporting name/MRN autocomplete (and optional
 * direct numeric patient ID submission when allowNumericId is true).
 */
export function PatientAutocomplete({
  onSelect,
  placeholder = "Search by name, MRN, or patient ID...",
  submitLabel = "Load Patient",
  id = "patient-search-input",
  className = "",
  hideSubmitButton = false,
  allowNumericId = true,
  clearOnSelect = false,
  ariaLabel,
}: PatientAutocompleteProps) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [highlightIndex, setHighlightIndex] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);

  const trimmed = query.trim();
  const isNumericId = allowNumericId && /^\d+$/.test(trimmed);
  const searchTerm = trimmed.length >= 2 && !isNumericId ? trimmed : "";
  const {
    data,
    isStale,
    isLoading,
    isFetching,
    isError,
    refetch,
  } = usePatientSearch(searchTerm);
  // Never offer or choose a patient found by an earlier search.
  const results = isStale || !data ? [] : data;

  const clampedHighlight =
    results.length > 0 ? Math.min(highlightIndex, results.length - 1) : -1;

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onOutside);
    return () => document.removeEventListener("mousedown", onOutside);
  }, []);

  const selectPatient = (patient: ClinicalPatient) => {
    const fullName = `${patient.first_name ?? ""} ${patient.last_name ?? ""}`.trim();
    setQuery(
      clearOnSelect
        ? ""
        : fullName
          ? `${fullName} (#${patient.id})`
          : `#${patient.id}`,
    );
    setOpen(false);
    setHighlightIndex(0);
    onSelect(patient.id, patient);
  };

  const handleSubmit = () => {
    if (isNumericId) {
      const parsed = Number(trimmed);
      if (parsed > 0) {
        setOpen(false);
        onSelect(parsed);
      }
      return;
    }
    if (results.length > 0) {
      selectPatient(results[clampedHighlight >= 0 ? clampedHighlight : 0]);
    }
  };

  const showDropdown = open && trimmed.length >= 2 && !isNumericId;
  const listboxId = `${id}-listbox`;
  const activeOptionId =
    showDropdown && !isError && clampedHighlight >= 0
      ? `${id}-option-${clampedHighlight}`
      : undefined;

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" && showDropdown && results.length > 0) {
      e.preventDefault();
      setHighlightIndex((i) => Math.min(i + 1, results.length - 1));
    } else if (e.key === "ArrowUp" && showDropdown && results.length > 0) {
      e.preventDefault();
      setHighlightIndex((i) => Math.max(i - 1, 0));
    } else if (e.key === "Home" && showDropdown && results.length > 0) {
      e.preventDefault();
      setHighlightIndex(0);
    } else if (e.key === "End" && showDropdown && results.length > 0) {
      e.preventDefault();
      setHighlightIndex(results.length - 1);
    } else if (e.key === "Enter") {
      if (showDropdown || isNumericId || !hideSubmitButton) {
        e.preventDefault();
        handleSubmit();
      }
    } else if (e.key === "Escape") {
      if (open) {
        e.preventDefault();
        setOpen(false);
      }
    }
  };

  const searching = isStale || isLoading || isFetching;

  return (
    <div
      ref={containerRef}
      className={`flex items-center gap-2 ${hideSubmitButton ? "w-full" : "flex-1 max-w-md"} ${className}`}
      onBlur={(e) => {
        if (!containerRef.current?.contains(e.relatedTarget as Node | null)) {
          setOpen(false);
        }
      }}
    >
      <div className="relative flex-1">
        <Search
          size={14}
          aria-hidden="true"
          className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-ghost)]"
        />
        <input
          id={id}
          type="text"
          role="combobox"
          aria-label={ariaLabel}
          aria-expanded={showDropdown}
          aria-autocomplete="list"
          aria-controls={listboxId}
          aria-activedescendant={activeOptionId}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setHighlightIndex(0);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          autoComplete="off"
          className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-overlay)] pl-9 pr-8 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-ghost)] focus:outline-none focus:border-[var(--primary)]"
        />
        {query && (
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              setQuery("");
              setOpen(false);
              setHighlightIndex(0);
            }}
            aria-label="Clear patient search"
            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
          >
            <X size={14} aria-hidden="true" />
          </button>
        )}

        {showDropdown && (
          <div
            id={listboxId}
            role="listbox"
            aria-label="Patient suggestions"
            className="absolute left-0 right-0 top-full z-40 mt-1 max-h-60 overflow-y-auto rounded-lg border border-[var(--border-default)] bg-[var(--surface-raised)] py-1 shadow-xl"
          >
            {searching ? (
              <div
                role="status"
                aria-live="polite"
                className="flex items-center justify-center gap-2 px-3 py-4 text-xs text-[var(--text-muted)]"
              >
                <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                Searching patients...
              </div>
            ) : isError ? (
              <div
                role="alert"
                className="flex items-center justify-between gap-2 px-3 py-3 text-xs text-[var(--critical)]"
              >
                <span>Unable to search patients right now.</span>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => void refetch()}
                  className="rounded border border-[var(--critical)]/40 px-2 py-0.5 text-xs font-medium hover:bg-[var(--critical)]/10"
                >
                  Retry
                </button>
              </div>
            ) : results.length === 0 ? (
              <div
                role="status"
                aria-live="polite"
                className="px-3 py-3 text-xs text-[var(--text-muted)]"
              >
                {allowNumericId
                  ? "No matching patients. You can also enter a numeric patient ID."
                  : "No matching patients found."}
              </div>
            ) : (
              results.map((p, idx) => (
                <button
                  key={p.id}
                  id={`${id}-option-${idx}`}
                  type="button"
                  role="option"
                  aria-selected={idx === clampedHighlight}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => selectPatient(p)}
                  onMouseEnter={() => setHighlightIndex(idx)}
                  className={`flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm transition-colors ${
                    idx === clampedHighlight
                      ? "bg-[var(--surface-overlay)] text-[var(--text-primary)]"
                      : "text-[var(--text-secondary)]"
                  }`}
                >
                  <User size={14} aria-hidden="true" className="shrink-0 text-[var(--primary)]" />
                  <span className="flex-1 truncate font-medium">
                    {p.last_name}, {p.first_name}
                  </span>
                  <span className="font-mono text-xs text-[var(--text-muted)]">
                    {p.mrn ? p.mrn : `#${p.id}`}
                  </span>
                </button>
              ))
            )}
          </div>
        )}
      </div>
      {!hideSubmitButton && (
        <button
          type="button"
          onClick={handleSubmit}
          disabled={!trimmed}
          className="btn btn-primary btn-sm"
        >
          {submitLabel}
        </button>
      )}
    </div>
  );
}
