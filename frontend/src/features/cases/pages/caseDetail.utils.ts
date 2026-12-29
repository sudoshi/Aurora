import type { ReactNode } from "react";
import {
  Clock, FileText, Gavel, Users,
  Activity, FlaskConical, Hospital, LayoutList, ScanLine, Dna, Brain, User,
} from "lucide-react";
import { createElement } from "react";

// ── Color maps ───────────────────────────────────────────────────────────────

export const STATUS_COLORS: Record<string, { bg: string; text: string }> = {
  draft:     { bg: "#2A2A6020", text: "#9AA3BA" },
  active:    { bg: "#2DD4BF15", text: "#2DD4BF" },
  in_review: { bg: "#60A5FA15", text: "#60A5FA" },
  closed:    { bg: "#4A506815", text: "#4A5068" },
  archived:  { bg: "#2A2A6015", text: "#4A5068" },
};

export const SPECIALTY_COLORS: Record<string, string> = {
  oncology:        "#F0607A",
  surgical:        "#60A5FA",
  rare_disease:    "#A78BFA",
  complex_medical: "#F59E0B",
};

export const URGENCY_COLORS: Record<string, string> = {
  routine:  "#2DD4BF",
  urgent:   "#F59E0B",
  emergent: "#F0607A",
};

// ── Tab definitions ──────────────────────────────────────────────────────────

export const TABS: { id: string; label: string; icon: ReactNode }[] = [
  { id: "overview",   label: "Overview",   icon: createElement(Clock, { size: 14 }) },
  { id: "decisions",  label: "Decisions",  icon: createElement(Gavel, { size: 14 }) },
  { id: "documents",  label: "Documents",  icon: createElement(FileText, { size: 14 }) },
  { id: "team",       label: "Team",       icon: createElement(Users, { size: 14 }) },
];

export type ViewMode =
  | "briefing" | "timeline" | "list" | "labs" | "visits"
  | "notes" | "imaging" | "genomics" | "similar";

export type DomainTab =
  | "all" | "condition" | "medication" | "procedure"
  | "measurement" | "observation" | "visit";

export const VIEW_BUTTONS: { mode: ViewMode; icon: ReactNode; label: string }[] = [
  { mode: "briefing", icon: createElement(User, { size: 12 }), label: "Briefing" },
  { mode: "timeline", icon: createElement(Activity, { size: 12 }), label: "Timeline" },
  { mode: "list", icon: createElement(LayoutList, { size: 12 }), label: "List" },
  { mode: "labs", icon: createElement(FlaskConical, { size: 12 }), label: "Labs" },
  { mode: "visits", icon: createElement(Hospital, { size: 12 }), label: "Visits" },
  { mode: "notes", icon: createElement(FileText, { size: 12 }), label: "Notes" },
  { mode: "imaging", icon: createElement(ScanLine, { size: 12 }), label: "Imaging" },
  { mode: "genomics", icon: createElement(Dna, { size: 12 }), label: "Genomics" },
  { mode: "similar", icon: createElement(Brain, { size: 12 }), label: "Similar Patients" },
];

export const DOMAIN_TABS: { key: DomainTab; label: string }[] = [
  { key: "all", label: "All" },
  { key: "condition", label: "Conditions" },
  { key: "medication", label: "Medications" },
  { key: "procedure", label: "Procedures" },
  { key: "measurement", label: "Measurements" },
  { key: "observation", label: "Observations" },
  { key: "visit", label: "Visits" },
];

export const DOC_TYPES = [
  "clinical_report",
  "imaging",
  "pathology_report",
  "lab_results",
  "consent_form",
  "referral_letter",
  "other",
];

export function formatDocumentSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
