import { ScrollableBody } from "@/components/ui/ScrollableBody";
import { patientIdentifier, patientLabel } from "@/lib/patientLabel";
import type { ClinicalCase } from "../types/case";

export type CaseContext = Pick<ClinicalCase, "id" | "title" | "patient_id" | "patient" | "created_by">;

/** Keep the receiving case visible beside the action while the form scrolls. */
export function CaseDestination({ record, id }: { record: CaseContext; id: string }) {
  const patient = record.patient_id === null ? "No linked patient"
    : record.patient?.id === record.patient_id ? patientLabel(record.patient)
    : patientIdentifier({ id: record.patient_id });
  return (
    <ScrollableBody className="dialog-patient" id={id}>
      <strong className="row-title">{patient}</strong>
      <span className="row-meta">Case {record.id} · {record.title}</span>
    </ScrollableBody>
  );
}
