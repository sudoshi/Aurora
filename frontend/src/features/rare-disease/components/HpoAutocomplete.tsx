import { useEffect, useId, useRef, useState } from "react";
import { X } from "lucide-react";
import { useHpoSearch } from "../hooks/useRareDisease";
import { isSyntheticBeta } from "@/lib/syntheticBeta";
import type { HpoTerm } from "../types";

interface HpoAutocompleteProps {
  onSelect: (term: HpoTerm) => void;
  placeholder?: string;
}

function findMatchingSynonym(term: HpoTerm, query: string): string | null {
  const q = query.trim().toLowerCase();
  if (!q || !Array.isArray(term.synonyms) || term.synonyms.length === 0) {
    return null;
  }
  if (term.label.toLowerCase().includes(q)) {
    return null;
  }
  return term.synonyms.find((syn) => syn.toLowerCase().includes(q)) ?? null;
}

export function HpoAutocomplete({
  onSelect,
  placeholder = "Search HPO terms…",
}: HpoAutocompleteProps) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const skipNextFocusOpenRef = useRef(false);

  const listboxId = useId();
  const hintId = useId();
  const syntheticBeta = isSyntheticBeta();

  const { data: terms, isFetching, isError, refetch } = useHpoSearch(query);
  const results = terms ?? [];
  const trimmedQuery = query.trim();
  const showDropdown = open && trimmedQuery.length >= 2;
  const clampedActiveIndex =
    activeIndex >= 0 && activeIndex < results.length ? activeIndex : -1;
  const activeOptionId =
    showDropdown && clampedActiveIndex >= 0
      ? `${listboxId}-option-${clampedActiveIndex}`
      : undefined;

  useEffect(() => {
    function handleOutsideMouseDown(e: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
        setActiveIndex(-1);
      }
    }
    document.addEventListener("mousedown", handleOutsideMouseDown);
    return () =>
      document.removeEventListener("mousedown", handleOutsideMouseDown);
  }, []);

  function closeDropdown() {
    setOpen(false);
    setActiveIndex(-1);
  }

  function choose(term: HpoTerm) {
    onSelect(term);
    setQuery("");
    closeDropdown();
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Escape") {
      if (open) {
        e.preventDefault();
        closeDropdown();
      }
      return;
    }

    if (trimmedQuery.length < 2) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!open) {
        setOpen(true);
        setActiveIndex(results.length > 0 ? 0 : -1);
      } else if (results.length > 0) {
        setActiveIndex((prev) =>
          prev < 0 || prev >= results.length - 1 ? 0 : prev + 1,
        );
      }
      return;
    }

    if (e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) {
        setOpen(true);
        setActiveIndex(results.length > 0 ? results.length - 1 : -1);
      } else if (results.length > 0) {
        setActiveIndex((prev) =>
          prev <= 0 ? results.length - 1 : prev - 1,
        );
      }
      return;
    }

    if (e.key === "Home" && open && results.length > 0) {
      e.preventDefault();
      setActiveIndex(0);
      return;
    }

    if (e.key === "End" && open && results.length > 0) {
      e.preventDefault();
      setActiveIndex(results.length - 1);
      return;
    }

    if (e.key === "Enter" && showDropdown && clampedActiveIndex >= 0) {
      e.preventDefault();
      choose(results[clampedActiveIndex]);
    }
  }

  return (
    <div
      ref={containerRef}
      className="relative"
      onBlur={(e) => {
        if (!containerRef.current?.contains(e.relatedTarget as Node | null)) {
          closeDropdown();
        }
      }}
    >
      <label htmlFor="hpo-autocomplete" className="sr-only">
        HPO term
      </label>
      <div className="relative flex items-center">
        <input
          ref={inputRef}
          id="hpo-autocomplete"
          type="text"
          role="combobox"
          aria-expanded={showDropdown}
          aria-controls={listboxId}
          aria-autocomplete="list"
          aria-activedescendant={activeOptionId}
          aria-describedby={syntheticBeta ? hintId : undefined}
          value={query}
          placeholder={placeholder}
          autoComplete="off"
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
            setActiveIndex(-1);
          }}
          onFocus={() => {
            if (skipNextFocusOpenRef.current) {
              skipNextFocusOpenRef.current = false;
              return;
            }
            setOpen(true);
          }}
          onKeyDown={handleKeyDown}
          className="w-full rounded-md border border-[var(--surface-elevated)] bg-[var(--surface-raised)] px-3 py-2 pr-8 text-[var(--text-primary)]"
        />
        {showDropdown && (
          <button
            type="button"
            aria-label="Close HPO suggestions"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              skipNextFocusOpenRef.current = true;
              closeDropdown();
              inputRef.current?.focus();
            }}
            className="absolute right-2 rounded p-1 text-[var(--text-muted)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text-primary)]"
          >
            <X size={14} aria-hidden="true" />
          </button>
        )}
      </div>

      {syntheticBeta && (
        <div id={hintId} className="mt-1 space-y-0.5 text-xs text-[var(--text-muted)]">
          <p>
            Synthetic beta uses a small offline example HPO set (try{" "}
            <span className="font-mono text-[var(--text-secondary)]">HP:0001250</span> or{" "}
            <span className="text-[var(--text-secondary)]">Seizure</span>).
          </p>
          <p>
            This service is using the Human Phenotype Ontology (release 2026-12-09). Find out more at{" "}
            <a
              href="http://www.human-phenotype-ontology.org"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[var(--teal)] underline hover:text-[var(--text-primary)]"
            >
              http://www.human-phenotype-ontology.org
            </a>
            .
          </p>
        </div>
      )}

      {showDropdown && (
        <div className="absolute z-10 mt-1 max-h-64 w-full overflow-auto rounded-md border border-[var(--surface-elevated)] bg-[var(--surface-raised)] shadow-lg">
          {isFetching && (
            <p
              role="status"
              aria-live="polite"
              className="px-3 py-2 text-sm text-[var(--text-muted)]"
            >
              Searching…
            </p>
          )}

          {!isFetching && isError && (
            <div
              role="alert"
              className="flex items-center justify-between gap-2 px-3 py-2 text-sm text-[var(--critical)]"
            >
              <span>Unable to search HPO terms right now.</span>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => void refetch()}
                className="rounded border border-[var(--critical)]/40 px-2 py-0.5 text-xs font-medium hover:bg-[var(--critical)]/10"
              >
                Retry
              </button>
            </div>
          )}

          {!isFetching && !isError && results.length === 0 && (
            <p
              role="status"
              aria-live="polite"
              className="px-3 py-2 text-sm text-[var(--text-muted)]"
            >
              {syntheticBeta
                ? "No matches in the offline example set (try HP:0001250 or Seizure)."
                : "No matches"}
            </p>
          )}

          {!isError && results.length > 0 && (
            <ul id={listboxId} role="listbox" aria-label="HPO term suggestions">
              {results.map((term, idx) => {
                const isActive = idx === clampedActiveIndex;
                const matchedSynonym = findMatchingSynonym(term, trimmedQuery);
                return (
                  <li
                    key={term.id}
                    id={`${listboxId}-option-${idx}`}
                    role="option"
                    aria-selected={isActive}
                    onMouseDown={(e) => e.preventDefault()}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => choose(term)}
                    className={
                      "cursor-pointer px-3 py-2 text-left text-sm text-[var(--text-primary)] " +
                      (isActive
                        ? "bg-[var(--surface-elevated)]"
                        : "hover:bg-[var(--surface-elevated)]")
                    }
                  >
                    <div>
                      <span className="font-medium">{term.label}</span>{" "}
                      <span className="font-mono text-xs text-[var(--text-muted)]">
                        {term.id}
                      </span>
                    </div>
                    {matchedSynonym && (
                      <div className="mt-0.5 text-xs text-[var(--text-muted)]">
                        Synonym: {matchedSynonym}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
