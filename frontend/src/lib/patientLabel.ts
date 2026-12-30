export type PatientReference = {
  id: number;
  first_name: string | null;
  last_name: string | null;
  mrn?: string | null;
};

/** A database ID must never look like an unlabelled medical record number. */
export function patientIdentifier({ id, mrn }: Pick<PatientReference, "id" | "mrn">) {
  return mrn?.trim() ? `MRN ${mrn.trim()}` : `Aurora ID ${id}`;
}

export function patientName(patient: PatientReference, order: "family" | "given" = "given") {
  const first = patient.first_name?.trim();
  const last = patient.last_name?.trim();
  const name = order === "family" ? [last, first].filter(Boolean).join(", ") : [first, last].filter(Boolean).join(" ");
  return name || "Name unavailable";
}

export function patientLabel(patient: PatientReference, order: "family" | "given" = "given") {
  return `${patientName(patient, order)} · ${patientIdentifier(patient)}`;
}
