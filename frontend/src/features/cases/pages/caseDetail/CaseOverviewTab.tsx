import { PatientRecord } from "@/features/patient-profile/components/PatientRecord";
import type { ClinicalCase } from "../../types/case";
import { CaseContextPanel } from "./CaseContextPanel";
import { CaseTemplatePanel } from "./CaseTemplatePanel";

export function CaseOverviewTab({ clinicalCase, onEdit }: { clinicalCase: ClinicalCase; onEdit: () => void }) {
  return (
    <div className="stack" style={{ gap: 32 }}>
      <div className="split">
        <div className="stack">
          <section aria-label="Clinical question">
            {clinicalCase.clinical_question
              ? <p className="question">{clinicalCase.clinical_question}</p>
              : <p className="section-note">No clinical question is written yet.{clinicalCase.can_update && <> <button type="button" className="link" onClick={onEdit}>Add one</button></>}</p>}
            {clinicalCase.summary && <p className="prose" style={{ marginTop: 14, maxWidth: "82ch" }}>{clinicalCase.summary}</p>}
          </section>
          <CaseTemplatePanel clinicalCase={clinicalCase} />
        </div>
        <CaseContextPanel clinicalCase={clinicalCase} />
      </div>
      {clinicalCase.patient_id ? (
        <section aria-label="Patient record"><PatientRecord patientId={clinicalCase.patient_id} caseId={clinicalCase.id} viewParam="record" /></section>
      ) : (
        <div className="empty-state">
          <h2 className="empty-title">No patient is linked</h2>
          <p className="empty-message">Link a patient to read the record beside the question.</p>
          {clinicalCase.can_update && <button type="button" className="btn btn-secondary btn-sm" onClick={onEdit}>Link a patient</button>}
        </div>
      )}
    </div>
  );
}
