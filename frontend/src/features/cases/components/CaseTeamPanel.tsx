import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import {
  Plus,
  X,
  UserPlus,
  Users,
  Shield,
  Eye,
  Presentation,
  Search,
  Loader2,
  User,
} from "lucide-react";

import {
  useAddTeamMember,
  useRemoveTeamMember,
  useTeamCandidates,
} from "../hooks/useCases";
import type {
  CaseTeamCandidate,
  CaseTeamMember,
  TeamMemberRole,
} from "../types/case";

// ── Role config ──────────────────────────────────────────────────────────────

const ROLE_CONFIG: Record<
  TeamMemberRole,
  { label: string; color: string; icon: typeof Shield }
> = {
  presenter:   { label: "Presenter", color: "#2DD4BF", icon: Presentation },
  reviewer:    { label: "Reviewer", color: "#60A5FA", icon: Shield },
  observer:    { label: "Observer", color: "#9AA3BA", icon: Eye },
  coordinator: { label: "Coordinator", color: "#F59E0B", icon: UserPlus },
};

const ROLES: TeamMemberRole[] = ["presenter", "reviewer", "observer", "coordinator"];

function extractTeamError(error: unknown, fallback: string): string {
  const err = error as {
    response?: { status?: number; data?: { message?: string } };
  };
  const status = err?.response?.status;
  const serverMsg = err?.response?.data?.message;
  if (
    typeof serverMsg === "string" &&
    serverMsg.trim().length > 0 &&
    (status === 403 || status === 409 || status === 422)
  ) {
    return serverMsg.trim();
  }
  if (status === 403) {
    return "You do not have permission to manage team members on this case.";
  }
  return fallback;
}

// ── Add member modal ─────────────────────────────────────────────────────────

function AddMemberForm({
  caseId,
  onAdded,
  onClose,
}: {
  caseId: number;
  onAdded: (name: string) => void;
  onClose: () => void;
}) {
  const addMember = useAddTeamMember();
  const [query, setQuery] = useState("");
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [selectedCandidate, setSelectedCandidate] = useState<CaseTeamCandidate | null>(null);
  const [role, setRole] = useState<TeamMemberRole>("reviewer");
  const [submitError, setSubmitError] = useState<string | null>(null);

  const searchContainerRef = useRef<HTMLDivElement>(null);
  const listboxId = useId();
  const trimmedQuery = query.trim();
  const queryTooShort = trimmedQuery.length > 0 && trimmedQuery.length < 2;
  const queryTooLong = trimmedQuery.length > 80;
  const validQuery = trimmedQuery.length >= 2 && trimmedQuery.length <= 80;

  const {
    data: candidates = [],
    isLoading,
    isFetching,
    isError: searchError,
    error: searchErrorObj,
    refetch,
  } = useTeamCandidates(caseId, query);

  const showDropdown = dropdownOpen && validQuery;
  const clampedActiveIndex =
    activeIndex >= 0 && activeIndex < candidates.length ? activeIndex : -1;
  const activeOptionId =
    showDropdown && !searchError && clampedActiveIndex >= 0
      ? `${listboxId}-option-${clampedActiveIndex}`
      : undefined;

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (
        searchContainerRef.current &&
        !searchContainerRef.current.contains(e.target as Node)
      ) {
        setDropdownOpen(false);
        setActiveIndex(-1);
      }
    };
    document.addEventListener("mousedown", onOutside);
    return () => document.removeEventListener("mousedown", onOutside);
  }, []);

  const chooseCandidate = (candidate: CaseTeamCandidate) => {
    setSelectedCandidate(candidate);
    setQuery("");
    setDropdownOpen(false);
    setActiveIndex(-1);
    setSubmitError(null);
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") {
      e.preventDefault();
      if (dropdownOpen) {
        setDropdownOpen(false);
        setActiveIndex(-1);
      } else {
        onClose();
      }
      return;
    }

    if (!validQuery) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!dropdownOpen) {
        setDropdownOpen(true);
        setActiveIndex(candidates.length > 0 ? 0 : -1);
      } else if (candidates.length > 0) {
        setActiveIndex((prev) =>
          prev < 0 || prev >= candidates.length - 1 ? 0 : prev + 1,
        );
      }
      return;
    }

    if (e.key === "ArrowUp") {
      e.preventDefault();
      if (!dropdownOpen) {
        setDropdownOpen(true);
        setActiveIndex(candidates.length > 0 ? candidates.length - 1 : -1);
      } else if (candidates.length > 0) {
        setActiveIndex((prev) =>
          prev <= 0 ? candidates.length - 1 : prev - 1,
        );
      }
      return;
    }

    if (e.key === "Home" && showDropdown && candidates.length > 0) {
      e.preventDefault();
      setActiveIndex(0);
      return;
    }

    if (e.key === "End" && showDropdown && candidates.length > 0) {
      e.preventDefault();
      setActiveIndex(candidates.length - 1);
      return;
    }

    if (e.key === "Enter" && showDropdown && clampedActiveIndex >= 0) {
      e.preventDefault();
      chooseCandidate(candidates[clampedActiveIndex]);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!selectedCandidate) return;
    setSubmitError(null);

    addMember.mutate(
      { caseId, userId: selectedCandidate.id, role },
      {
        onSuccess: () => {
          onAdded(selectedCandidate.name);
          onClose();
        },
        onError: (err) => {
          setSubmitError(
            extractTeamError(err, "Unable to add team member. Please try again."),
          );
        },
      },
    );
  };

  const searching = isLoading || isFetching;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="absolute inset-0 bg-black/60 backdrop-blur-sm"
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-team-member-title"
        className="relative z-10 w-full max-w-sm rounded-xl border border-[#1C1C48] bg-[#16163A] shadow-xl"
      >
        <div className="flex items-center justify-between border-b border-[#1C1C48] px-5 py-4">
          <h2 id="add-team-member-title" className="text-base font-semibold text-[#E8ECF4]">
            Add Team Member
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close add team member modal"
            className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--text-muted)] transition-colors hover:bg-[#222256] hover:text-[#B4BAC8]"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 px-5 py-4">
          {submitError && (
            <div
              role="alert"
              className="rounded-lg border border-[#F0607A]/35 bg-[#F0607A]/10 px-3 py-2 text-xs text-[#F0607A]"
            >
              {submitError}
            </div>
          )}

          {/* Teammate name search */}
          <div className="form-group">
            <label htmlFor="team-candidate-search" className="form-label">
              Teammate
            </label>

            {selectedCandidate && (
              <div
                role="status"
                className="mb-2 flex items-center justify-between gap-2 rounded-lg border border-[#2DD4BF]/30 bg-[#2DD4BF]/10 px-3 py-2 text-xs text-[#E8ECF4]"
              >
                <span className="inline-flex items-center gap-2 min-w-0 truncate">
                  <User size={13} aria-hidden="true" className="shrink-0 text-[#2DD4BF]" />
                  <span className="truncate font-medium">{selectedCandidate.name}</span>
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedCandidate(null)}
                  aria-label="Clear selected teammate"
                  className="shrink-0 rounded border border-[#2DD4BF]/40 px-2 py-0.5 text-xs font-medium text-[#2DD4BF] hover:bg-[#2DD4BF]/15 transition-colors"
                >
                  Clear
                </button>
              </div>
            )}

            <div
              ref={searchContainerRef}
              className="relative"
              onBlur={(e) => {
                if (!searchContainerRef.current?.contains(e.relatedTarget as Node | null)) {
                  setDropdownOpen(false);
                  setActiveIndex(-1);
                }
              }}
            >
              <Search
                size={14}
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-ghost)]"
              />
              <input
                id="team-candidate-search"
                type="text"
                role="combobox"
                aria-expanded={showDropdown}
                aria-autocomplete="list"
                aria-controls={listboxId}
                aria-activedescendant={activeOptionId}
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setDropdownOpen(true);
                  setActiveIndex(-1);
                }}
                onFocus={() => setDropdownOpen(true)}
                onKeyDown={handleSearchKeyDown}
                placeholder="Search active teammates by name..."
                autoComplete="off"
                className="form-input pl-9 pr-8"
              />
              {query && (
                <button
                  type="button"
                  aria-label="Clear teammate search"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    setQuery("");
                    setDropdownOpen(false);
                    setActiveIndex(-1);
                  }}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[#E8ECF4]"
                >
                  <X size={14} aria-hidden="true" />
                </button>
              )}

              {showDropdown && (
                <div className="absolute left-0 right-0 top-full z-40 mt-1 max-h-56 overflow-y-auto rounded-lg border border-[#1C1C48] bg-[#10102A] py-1 shadow-xl">
                  {searching ? (
                    <div
                      role="status"
                      aria-live="polite"
                      className="flex items-center justify-center gap-2 px-3 py-3 text-xs text-[var(--text-muted)]"
                    >
                      <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                      Searching teammates...
                    </div>
                  ) : searchError ? (
                    <div
                      role="alert"
                      className="flex items-center justify-between gap-2 px-3 py-2.5 text-xs text-[#F0607A]"
                    >
                      <span>
                        {extractTeamError(
                          searchErrorObj,
                          "Unable to search teammates right now.",
                        )}
                      </span>
                      <button
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => void refetch()}
                        className="shrink-0 rounded border border-[#F0607A]/40 px-2 py-0.5 text-xs font-medium hover:bg-[#F0607A]/10"
                      >
                        Retry
                      </button>
                    </div>
                  ) : candidates.length === 0 ? (
                    <div
                      role="status"
                      aria-live="polite"
                      className="px-3 py-3 text-xs text-[var(--text-muted)]"
                    >
                      No matching teammates found.
                    </div>
                  ) : (
                    <ul id={listboxId} role="listbox" aria-label="Teammate suggestions">
                      {candidates.map((candidate, idx) => {
                        const isActive = idx === clampedActiveIndex;
                        return (
                          <li
                            key={candidate.id}
                            id={`${listboxId}-option-${idx}`}
                            role="option"
                            aria-selected={isActive}
                            onMouseDown={(e) => e.preventDefault()}
                            onMouseEnter={() => setActiveIndex(idx)}
                            onClick={() => chooseCandidate(candidate)}
                            className={`flex cursor-pointer items-center gap-2 px-3 py-2 text-sm transition-colors ${
                              isActive
                                ? "bg-[#1C1C48] text-[#E8ECF4]"
                                : "text-[#B4BAC8] hover:bg-[#1C1C48]"
                            }`}
                          >
                            <User size={14} aria-hidden="true" className="shrink-0 text-[#2DD4BF]" />
                            <span className="truncate font-medium">{candidate.name}</span>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              )}
            </div>

            {queryTooShort && (
              <p className="mt-1 text-xs text-[var(--text-muted)]">
                Enter at least 2 characters to search teammates.
              </p>
            )}
            {queryTooLong && (
              <p role="alert" className="mt-1 text-xs text-[#F0607A]">
                Search query must be 80 characters or fewer.
              </p>
            )}
          </div>

          <div className="form-group">
            <label htmlFor="member-role" className="form-label">
              Role
            </label>
            <select
              id="member-role"
              value={role}
              onChange={(e) => setRole(e.target.value as TeamMemberRole)}
              className="form-input"
            >
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {ROLE_CONFIG[r].label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex justify-end gap-3 border-t border-[#1C1C48] pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[#222256] bg-[#10102A] px-4 py-2 text-sm text-[#B4BAC8] transition-colors hover:border-[#2A2A60] hover:text-[#E8ECF4]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!selectedCandidate || addMember.isPending}
              className="rounded-lg bg-[#2DD4BF] px-4 py-2 text-sm font-semibold text-[#0A0A18] transition-colors hover:bg-[#25B8A5] disabled:opacity-50"
            >
              {addMember.isPending ? "Adding..." : "Add Member"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ── Main panel ───────────────────────────────────────────────────────────────

interface CaseTeamPanelProps {
  caseId: number;
  createdBy: number;
  teamMembers: CaseTeamMember[];
}

export function CaseTeamPanel({
  caseId,
  createdBy,
  teamMembers,
}: CaseTeamPanelProps) {
  const [showAddForm, setShowAddForm] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [removeError, setRemoveError] = useState<string | null>(null);
  const removeMember = useRemoveTeamMember();

  const handleRemove = (member: CaseTeamMember) => {
    setRemoveError(null);
    setStatusMessage(null);
    removeMember.mutate(
      { caseId, userId: member.user_id },
      {
        onSuccess: () => {
          setStatusMessage(
            `Removed ${member.user?.name ?? "team member"} from the case.`,
          );
        },
        onError: (err) => {
          setRemoveError(
            extractTeamError(err, "Unable to remove team member. Please try again."),
          );
        },
      },
    );
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-[#B4BAC8]">
          Team Members
          <span className="ml-2 font-['IBM_Plex_Mono',monospace] text-xs text-[#9AA3BA]">
            ({teamMembers.length})
          </span>
        </h3>
        <button
          type="button"
          onClick={() => {
            setStatusMessage(null);
            setRemoveError(null);
            setShowAddForm(true);
          }}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#2DD4BF] px-3 py-1.5 text-xs font-semibold text-[#0A0A18] transition-colors hover:bg-[#25B8A5]"
        >
          <Plus size={12} aria-hidden="true" />
          Add Member
        </button>
      </div>

      {statusMessage && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-lg border border-[#2DD4BF]/30 bg-[#2DD4BF]/10 px-3 py-2 text-xs text-[#2DD4BF]"
        >
          {statusMessage}
        </div>
      )}

      {removeError && (
        <div
          role="alert"
          className="rounded-lg border border-[#F0607A]/35 bg-[#F0607A]/10 px-3 py-2 text-xs text-[#F0607A]"
        >
          {removeError}
        </div>
      )}

      {/* Member list */}
      {teamMembers.length > 0 ? (
        <div className="space-y-2">
          {teamMembers.map((member) => {
            const config = ROLE_CONFIG[member.role];
            const Icon = config.icon;
            const displayName = member.user?.name ?? "Team Member";
            const initials = member.user?.name
              ? member.user.name
                  .split(" ")
                  .map((w) => w[0])
                  .join("")
                  .slice(0, 2)
                  .toUpperCase()
              : "TM";
            const isCreator = member.user_id === createdBy;

            return (
              <div
                key={member.id}
                className="flex items-center justify-between rounded-lg border border-[#1C1C48] bg-[#16163A] p-3"
              >
                <div className="flex items-center gap-3">
                  {member.user?.avatar ? (
                    <img
                      src={member.user.avatar}
                      alt={displayName}
                      className="h-8 w-8 rounded-full"
                    />
                  ) : (
                    <div
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold"
                      style={{ backgroundColor: `${config.color}15`, color: config.color }}
                    >
                      {initials}
                    </div>
                  )}
                  <div>
                    <p className="text-sm font-medium text-[#E8ECF4]">
                      {displayName}
                    </p>
                    <div className="flex items-center gap-1.5">
                      <Icon size={10} style={{ color: config.color }} aria-hidden="true" />
                      <span
                        className="text-xs font-medium"
                        style={{ color: config.color }}
                      >
                        {config.label}
                      </span>
                    </div>
                  </div>
                </div>

                {!isCreator && (
                  <button
                    type="button"
                    onClick={() => handleRemove(member)}
                    disabled={removeMember.isPending}
                    aria-label={`Remove ${displayName}`}
                    title={`Remove ${displayName}`}
                    className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--text-muted)] transition-colors hover:bg-[#00D68F15] hover:text-[#F0607A] disabled:opacity-50"
                  >
                    <X size={14} aria-hidden="true" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-[#2A2A60] bg-[#10102A] py-12">
          <Users size={24} className="mb-2 text-[var(--text-muted)]" aria-hidden="true" />
          <p className="text-sm text-[#9AA3BA]">No team members yet</p>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            Add members to collaborate on this case.
          </p>
        </div>
      )}

      {/* Add member modal */}
      {showAddForm && (
        <AddMemberForm
          caseId={caseId}
          onAdded={(name) => setStatusMessage(`Added ${name} to the team.`)}
          onClose={() => setShowAddForm(false)}
        />
      )}
    </div>
  );
}
