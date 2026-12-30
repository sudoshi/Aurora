import { Activity, Dna, FileText, HeartPulse, Pill, ScanLine, Scissors, Stethoscope, TestTube, type LucideIcon } from "lucide-react";

/**
 * Record types, in the order the spectrum stacks them. The order keeps
 * neighbouring hues apart for colour-blind readers in both themes.
 */
export const RECORD_LANES = [
  "condition", "medication", "measurement", "visit", "note", "observation", "procedure", "genomic", "imaging",
] as const;

export type RecordLane = (typeof RECORD_LANES)[number];

export const LANE_META: Record<RecordLane, { label: string; icon: LucideIcon; color: string }> = {
  condition: { label: "Problems", icon: HeartPulse, color: "var(--domain-condition)" },
  medication: { label: "Medications", icon: Pill, color: "var(--domain-medication)" },
  procedure: { label: "Procedures", icon: Scissors, color: "var(--domain-procedure)" },
  measurement: { label: "Labs and vitals", icon: TestTube, color: "var(--domain-measurement)" },
  observation: { label: "Observations", icon: Activity, color: "var(--domain-observation)" },
  visit: { label: "Visits", icon: Stethoscope, color: "var(--domain-visit)" },
  note: { label: "Notes", icon: FileText, color: "var(--domain-note)" },
  imaging: { label: "Imaging", icon: ScanLine, color: "var(--domain-imaging)" },
  genomic: { label: "Variants", icon: Dna, color: "var(--domain-genomic)" },
};
