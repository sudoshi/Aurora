import { useCallback, useMemo } from "react";
import { patientIdentifier, patientLabel, type PatientReference } from "@/lib/patientLabel";
import { useRoster } from "./api";

/** Use identifiers already present in the permitted roster. The record ID
 * stays explicitly labelled if an MRN is missing or the roster is unavailable. */
export function usePatientLabels(order: "family" | "given" = "given") {
  const { data, isError } = useRoster();
  const labels = useMemo(() => new Map((isError ? [] : data ?? []).map(patient => [patient.id, patientLabel(patient, order)])), [data, isError, order]);
  return useCallback((id: number | null | undefined, fallback?: Omit<PatientReference, "id">) => {
    if (id == null) return "Not linked";
    return labels.get(id) ?? (fallback ? patientLabel({ ...fallback, id }, order) : patientIdentifier({ id }));
  }, [labels, order]);
}
