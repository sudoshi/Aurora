import type { BadgeVariant } from "@/components/ui/Badge";
import type { PatientCategory } from "@/features/workspace/api";

export const CATEGORY_LABELS: Record<PatientCategory, string> = {
  oncology: "Oncology",
  surgical: "Surgical",
  rare_disease: "Rare disease",
  complex_medical: "Complex medical",
};

/** Severity colours for the states that need attention; everything else stays neutral. */
const TONES: Record<string, BadgeVariant> = {
  emergent: "critical", urgent: "warning", critical: "critical", high: "warning", attention: "warning",
  live: "success", in_review: "info", under_review: "info", in_progress: "info", proposed: "info", presenting: "info",
  approved: "success", completed: "success", diagnosed: "success", discussed: "success", confirmed: "success",
  rejected: "critical", deferred: "warning", failed: "critical",
  closed: "inactive", archived: "inactive", cancelled: "inactive", skipped: "inactive", draft: "inactive",
};

export function toneOf(value: string | null | undefined): BadgeVariant {
  return (value && TONES[value]) || "default";
}

/** Sources record sex as "F" or "Female"; the interface shows one form. */
export function sexLabel(sex: string | null | undefined): string | null {
  if (!sex) return null;
  return { f: "Female", m: "Male" }[sex.toLowerCase()] ?? sex.charAt(0).toUpperCase() + sex.slice(1);
}
