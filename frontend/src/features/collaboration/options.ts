import type { DecisionStatus, DecisionType, HeartTeamCandidacy } from "./types/decision";
import type { ParticipantRole, SessionCaseStatus, SessionType } from "./types/session";

export const DECISION_TYPES: DecisionType[] = ["treatment_recommendation", "diagnostic_workup", "referral", "monitoring_plan", "palliative", "other"];
export const DECISION_STATUSES: DecisionStatus[] = ["proposed", "under_review", "approved", "deferred", "rejected"];
export const DECISION_URGENCIES = ["routine", "urgent", "emergent"];
export const CANDIDACIES: HeartTeamCandidacy[] = ["undecided", "candidate", "deferred", "not_candidate"];
export const PARTICIPANT_ROLES: ParticipantRole[] = ["moderator", "presenter", "reviewer", "observer"];
export const AGENDA_STATUSES: SessionCaseStatus[] = ["pending", "presenting", "discussed", "skipped"];

export const SESSION_TYPES: { value: SessionType; label: string }[] = [
  { value: "tumor_board", label: "Tumor board" },
  { value: "mdc", label: "Multidisciplinary conference" },
  { value: "surgical_planning", label: "Surgical planning" },
  { value: "grand_rounds", label: "Grand rounds" },
  { value: "ad_hoc", label: "Ad hoc" },
];

export const sessionTypeLabel = (type: string): string => SESSION_TYPES.find((t) => t.value === type)?.label ?? type;

/** Approved and rejected are final; a deferred decision can be voted on again. */
export const isFinal = (status: DecisionStatus): boolean => status === "approved" || status === "rejected";
