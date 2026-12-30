import type { CaseSpecialty, CaseStatus, CaseType, CaseUrgency } from "./types/case";

export interface Option<T extends string> { value: T; label: string }

export const SPECIALTIES: Option<CaseSpecialty>[] = [
  { value: "oncology", label: "Oncology" },
  { value: "surgical", label: "Surgical" },
  { value: "rare_disease", label: "Rare disease" },
  { value: "complex_medical", label: "Complex medical" },
];

export const CASE_TYPES: Option<CaseType>[] = [
  { value: "tumor_board", label: "Tumor board" },
  { value: "surgical_review", label: "Surgical review" },
  { value: "rare_disease", label: "Rare disease" },
  { value: "medical_complex", label: "Complex medical" },
];

export const URGENCIES: Option<CaseUrgency>[] = [
  { value: "routine", label: "Routine" },
  { value: "urgent", label: "Urgent" },
  { value: "emergent", label: "Emergent" },
];

/** "archived" is absent: a case is archived and restored by its own actions, not by choosing a status. */
export const OPEN_STATUSES: Option<CaseStatus>[] = [
  { value: "draft", label: "Draft" },
  { value: "active", label: "Active" },
  { value: "in_review", label: "In review" },
  { value: "closed", label: "Closed" },
];

export const labelOf = (options: Option<string>[], value: string): string =>
  options.find((o) => o.value === value)?.label ?? value;
