import { useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { Modal } from "@/components/ui/Modal";
import { PatientAutocomplete } from "@/components/ui/PatientAutocomplete";
import { patientIdentifier, patientLabel } from "@/lib/patientLabel";
import { useCaseTemplates } from "../hooks/useCaseTemplates";
import { CASE_TYPES, SPECIALTIES, URGENCIES, type Option } from "../options";
import type { CaseSpecialty, CaseType, CaseUrgency, ClinicalCase, CreateCaseData, UpdateCaseData } from "../types/case";
import { BoardFields } from "./BoardFields";
import { toBoardValues, trimBoardValues, type BoardValues } from "./boardValues";

interface PatientName { first_name: string | null; last_name: string | null; mrn: string }

function describe(id: number, patient?: PatientName | null): string {
  return patient ? patientLabel({ ...patient, id }) : patientIdentifier({ id });
}

function Choice<T extends string>({ id, label, value, options, onChange }: { id: string; label: string; value: T; options: Option<T>[]; onChange: (value: T) => void }) {
  return (
    <div className="form-group">
      <label className="form-label" htmlFor={id}>{label}</label>
      <select id={id} className="form-input form-select" value={value} onChange={(e) => onChange(e.target.value as T)}>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </div>
  );
}

interface CaseFormProps {
  clinicalCase?: ClinicalCase | null;
  /** Preselects a board template for a new case. */
  templateSlug?: string | null;
  /** Preselects a patient for a new case. The name may arrive after the form opens. */
  presetPatient?: ({ id: number } & PatientName) | { id: number } | null;
  isPending?: boolean;
  error?: string | null;
  onSubmit: (data: CreateCaseData | UpdateCaseData) => void;
  onClose: () => void;
}

export function CaseForm({ clinicalCase, templateSlug: initialSlug, presetPatient, isPending, error, onSubmit, onClose }: CaseFormProps) {
  const isEdit = Boolean(clinicalCase);
  const { data: templates = [] } = useCaseTemplates();
  const [slug, setSlug] = useState(clinicalCase?.template?.slug ?? initialSlug ?? "");
  const template = templates.find((t) => t.slug === slug) ?? (clinicalCase?.template?.slug === slug ? clinicalCase.template : null);
  const [board, setBoard] = useState<BoardValues>(() => toBoardValues([], clinicalCase?.structured_data));
  const [title, setTitle] = useState(clinicalCase?.title ?? "");
  // Until the person chooses, a new case takes its specialty and type from the template.
  const [specialtyChoice, setSpecialty] = useState<CaseSpecialty | null>(clinicalCase?.specialty ?? null);
  const [typeChoice, setCaseType] = useState<CaseType | null>(clinicalCase?.case_type ?? null);
  const specialty = specialtyChoice ?? SPECIALTIES.find((s) => s.value === template?.specialty)?.value ?? "oncology";
  const caseType = typeChoice ?? CASE_TYPES.find((c) => c.value === template?.case_type)?.value ?? "tumor_board";
  const [urgency, setUrgency] = useState<CaseUrgency>(clinicalCase?.urgency ?? "routine");
  const [question, setQuestion] = useState(clinicalCase?.clinical_question ?? "");
  const [summary, setSummary] = useState(clinicalCase?.summary ?? "");
  const [original] = useState(clinicalCase);
  const [unresolved, setUnresolved] = useState(false);
  const [review, setReview] = useState<CreateCaseData | null>(null);
  const [patientChoice, setPatient] = useState<{ id: number; text: string } | null | undefined>(
    clinicalCase?.patient_id ? { id: clinicalCase.patient_id, text: describe(clinicalCase.patient_id, clinicalCase.patient) } : undefined,
  );
  // Undefined until the person picks or clears one.
  const preset = presetPatient ? { id: presetPatient.id, text: describe(presetPatient.id, "mrn" in presetPatient ? presetPatient : null) } : null;
  const patient = patientChoice === undefined ? preset : patientChoice;
  const patientField = useRef<HTMLDivElement>(null);
  const previousId = useRef(patient?.id);
  useLayoutEffect(() => {
    if (previousId.current !== patient?.id) {
      patientField.current?.querySelector<HTMLElement>(patient ? ".picked" : "input")?.focus();
      previousId.current = patient?.id;
    }
  }, [patient]);

  const contextChanged = original?.id !== clinicalCase?.id || original?.patient_id !== clinicalCase?.patient_id;
  const changingLink = Boolean(original && original.patient_id !== (patient?.id ?? null));
  const unverifiedPreset = patientChoice === undefined && presetPatient && !("mrn" in presetPatient);
  const problem = contextChanged && !isPending ? "The linked patient changed. Close this form and review the case again."
    : unverifiedPreset ? "Patient details unavailable. Wait for details or clear the selection and search again."
    : unresolved ? "Choose a matching patient or clear the search to continue." : null;
  const canSave = Boolean(title.trim()) && !isPending && !problem;

  const chooseTemplate = (next: string) => {
    setSlug(next);
    setBoard({});
    setSpecialty(null);
    setCaseType(null);
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!canSave || review) return;
    const inputs = trimBoardValues(toBoardValues(template?.data_schema ?? [], board));
    const data: CreateCaseData = {
      title: title.trim(),
      specialty,
      case_type: caseType,
      urgency,
      clinical_question: question.trim() || (isEdit ? null : undefined),
      summary: summary.trim() || (isEdit ? null : undefined),
      ...(patient ? { patient_id: patient.id } : clinicalCase?.patient_id ? { patient_id: null } : {}),
      ...(template && !isEdit ? { template_id: template.id } : {}),
      ...(template ? { structured_data: isEdit ? inputs : Object.fromEntries(Object.entries(inputs).filter(([, v]) => v !== null)) } : {}),
    };
    if (changingLink) setReview(data);
    else onSubmit(data);
  };

  return (
    <Modal open onClose={onClose} title={isEdit ? "Edit case" : "New case"} size="lg" footer={(
      <>
        {problem && <span id="case-patient-message" role="status" className="case-patient-message">{problem}</span>}
        <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
        <button type="submit" form="case-form" className="btn btn-primary" disabled={!canSave}
          aria-haspopup={changingLink ? "dialog" : undefined}>
          {changingLink ? "Review patient change" : isEdit ? "Update case" : "Create case"}
        </button>
      </>
    )}>
      <form id="case-form" onSubmit={submit}>
        {error && <p className="notice notice-critical" role="alert" style={{ marginBottom: 14 }}>{error}</p>}
        <div className="form-group">
          <label className="form-label" htmlFor="case-title">Title</label>
          <input id="case-title" className="form-input" required maxLength={255} value={title} onChange={(e) => setTitle(e.target.value)} />
        </div>
        <div className="form-group" ref={patientField}>
          <label className="form-label" htmlFor={patient ? undefined : "case-patient"}>Patient (optional)</label>
          {patient ? (
            <div className="picked" role="status" tabIndex={-1}>
              <span>{patient.text}</span>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPatient(null)}>Clear patient</button>
            </div>
          ) : (
            <PatientAutocomplete id="case-patient" placeholder="Name or MRN" hideSubmitButton allowNumericId={false} clearOnSelect
              onUnresolvedChange={setUnresolved} ariaDescribedBy={problem ? "case-patient-message" : undefined}
              onSelect={(id, record) => setPatient({ id, text: describe(id, record) })} />
          )}
        </div>
        {!isEdit && templates.length > 0 && (
          <div className="form-group">
            <label className="form-label" htmlFor="board-template">Board template</label>
            <select id="board-template" className="form-input form-select" value={slug} onChange={(e) => chooseTemplate(e.target.value)}>
              <option value="">No template</option>
              {templates.map((t) => <option key={t.slug} value={t.slug}>{t.name}</option>)}
            </select>
            {template?.description && <p className="form-helper">{template.description}</p>}
          </div>
        )}
        <div className="form-grid">
          <Choice id="case-specialty" label="Specialty" value={specialty} options={SPECIALTIES} onChange={setSpecialty} />
          <Choice id="case-type" label="Case type" value={caseType} options={CASE_TYPES} onChange={setCaseType} />
          <Choice id="case-urgency" label="Urgency" value={urgency} options={URGENCIES} onChange={setUrgency} />
        </div>
        <div className="form-group">
          <label className="form-label" htmlFor="case-question">Clinical question</label>
          <textarea id="case-question" className="form-input form-textarea" value={question} onChange={(e) => setQuestion(e.target.value)} />
          <p className="form-helper">{template?.clinical_question_prompt ? `For example: ${template.clinical_question_prompt}` : "What should the board decide?"}</p>
        </div>
        <div className="form-group">
          <label className="form-label" htmlFor="case-summary">Summary</label>
          <textarea id="case-summary" className="form-input form-textarea" value={summary} onChange={(e) => setSummary(e.target.value)} />
        </div>
        {template && (template.data_schema ?? []).length > 0 && (
          <fieldset>
            <legend className="case-subhead">Board inputs</legend>
            <BoardFields idPrefix="sd" schema={template.data_schema ?? []} values={board} onChange={setBoard} />
          </fieldset>
        )}
      </form>
      {review && original && (
        <Modal open onClose={() => setReview(null)} title={patient ? "Change the linked patient?" : "Remove the patient link?"}
          footer={(
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setReview(null)}>Cancel</button>
              <button type="button" className="btn btn-primary" disabled={!canSave}
                aria-describedby="case-link-title case-link-records case-link-consequence"
                onClick={() => { setReview(null); onSubmit(review); }}>
                {patient ? "Save and link patient" : "Save and remove link"}
              </button>
            </>
          )}>
          <div className="stack">
            <h3 className="section-title" id="case-link-title">{review.title}</h3>
            <dl className="definition neo-well case-link-records" id="case-link-records">
              <dt>Current patient</dt>
              <dd>{original.patient_id ? describe(original.patient_id, original.patient) : "Not linked"}</dd>
              <dt>After saving</dt>
              <dd>{patient?.text ?? "No linked patient"}</dd>
            </dl>
            {contextChanged && <p role="alert" className="notice notice-critical">{problem}</p>}
            <p id="case-link-consequence" className="notice notice-warning">
              This saves all edits. Existing discussions, documents and decisions stay with the case. Verify the patient link before saving.
            </p>
          </div>
        </Modal>
      )}
    </Modal>
  );
}
