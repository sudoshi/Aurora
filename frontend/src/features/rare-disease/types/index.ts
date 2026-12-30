export type OdysseyStatus =
  | "referral" | "phenotyping" | "testing" | "prioritization"
  | "mdt_review" | "matchmaking" | "diagnosed" | "reanalysis" | "closed";

export type ProgressStatus = "in_progress" | "solved" | "unsolved";

export const ODYSSEY_STATES: readonly OdysseyStatus[] = [
  "referral", "phenotyping", "testing", "prioritization",
  "mdt_review", "matchmaking", "diagnosed", "reanalysis", "closed",
];

export const ODYSSEY_LABELS: Record<OdysseyStatus, string> = {
  referral: "Referral",
  phenotyping: "Phenotyping",
  testing: "Testing",
  prioritization: "Prioritization",
  mdt_review: "MDT review",
  matchmaking: "Matchmaking",
  diagnosed: "Diagnosed",
  reanalysis: "Reanalysis",
  closed: "Closed",
};

export const PROGRESS_LABELS: Record<ProgressStatus, string> = { in_progress: "In progress", solved: "Solved", unsolved: "Unsolved" };

export interface OdysseyTransition {
  id: number;
  from_status: string | null;
  to_status: OdysseyStatus;
  actor_id: number;
  note: string | null;
  created_at: string;
  actor?: { id: number; name: string };
}

export interface PhenotypeFeature {
  id: number;
  odyssey_id: number;
  hpo_id: string;
  hpo_label: string;
  excluded: boolean;
  onset_hpo_id: string | null;
  severity_hpo_id: string | null;
  frequency_hpo_id: string | null;
  evidence: string | null;
  created_at: string;
}

export interface OdysseyPatient {
  id: number;
  first_name: string | null;
  last_name: string | null;
  mrn: string | null;
}

export interface DiagnosticOdyssey {
  id: number;
  patient_id: number;
  case_id: number | null;
  title: string;
  status: OdysseyStatus;
  progress_status: ProgressStatus;
  referral_reason: string | null;
  created_by: number;
  solved_at: string | null;
  created_at: string;
  updated_at: string;
  phenotype_features_count?: number;
  patient?: OdysseyPatient;
  transitions?: OdysseyTransition[];
  phenotype_features?: PhenotypeFeature[];
}

export interface OdysseyDetail {
  odyssey: DiagnosticOdyssey;
  allowed_transitions: OdysseyStatus[];
}

export interface HpoTerm {
  id: string;
  label: string;
  definition: string | null;
  synonyms: string[];
}

export interface PhenopacketImportResult {
  imported: number;
  skipped: number;
}

export interface CreateOdysseyInput {
  patient_id: number;
  title: string;
  referral_reason?: string;
}

export interface CreatePhenotypeInput {
  hpo_id: string;
  hpo_label: string;
  excluded?: boolean;
  severity_hpo_id?: string;
  onset_hpo_id?: string;
  frequency_hpo_id?: string;
  evidence?: string;
}

interface HpoChoice {
  id: string;
  label: string;
}

/** Terms of the HPO clinical modifier branches a phenotype can carry. */
export const HPO_SEVERITY: HpoChoice[] = [
  { id: "HP:0012827", label: "Borderline" }, { id: "HP:0012825", label: "Mild" }, { id: "HP:0012826", label: "Moderate" },
  { id: "HP:0012828", label: "Severe" }, { id: "HP:0012829", label: "Profound" },
];
export const HPO_ONSET: HpoChoice[] = [
  { id: "HP:0030674", label: "Antenatal" }, { id: "HP:0003577", label: "Congenital" }, { id: "HP:0003623", label: "Neonatal" },
  { id: "HP:0003593", label: "Infantile" }, { id: "HP:0011463", label: "Childhood" }, { id: "HP:0003621", label: "Juvenile" }, { id: "HP:0003581", label: "Adult" },
];
export const HPO_FREQUENCY: HpoChoice[] = [
  { id: "HP:0040280", label: "Always present" }, { id: "HP:0040281", label: "Very frequent" }, { id: "HP:0040282", label: "Frequent" },
  { id: "HP:0040283", label: "Occasional" }, { id: "HP:0040284", label: "Very rare" },
];

/** Display helper: "First Last" (falls back to MRN, then id). */
export function odysseyPatientName(p?: OdysseyPatient): string {
  if (!p) return "Unknown patient";
  const full = [p.first_name, p.last_name].filter(Boolean).join(" ").trim();
  return full || p.mrn || `#${p.id}`;
}
