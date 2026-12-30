import { PatientRecord } from "@/features/patient-profile/components/PatientRecord";
import type { ClinicalCase } from "../../types/case";
import { CaseContextPanel } from "./CaseContextPanel";
import { CaseTemplatePanel } from "./CaseTemplatePanel";

export function CaseOverviewTab({ clinicalCase, onEdit }: { clinicalCase: ClinicalCase; onEdit: () => void }) {
  return (
    <div className="stack">
      <div className="case-overview">
          <section className="panel case-question" aria-labelledby="case-question">
            <h2 id="case-question" className="section-title">Clinical question</h2>
            {clinicalCase.clinical_question
              ? <p className="question">{clinicalCase.clinical_question}</p>
              : <p className="section-note">No clinical question is written yet.{clinicalCase.can_update && <> <button type="button" className="link" onClick={onEdit}>Add one</button></>}</p>}
            {clinicalCase.summary && <p className="prose neo-well">{clinicalCase.summary}</p>}
          </section>
        <CaseContextPanel clinicalCase={clinicalCase} />
      </div>
      <CaseTemplatePanel clinicalCase={clinicalCase} />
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
