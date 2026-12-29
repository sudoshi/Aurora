import { useState, type FormEvent } from "react";
import { User, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { PatientAutocomplete } from "@/components/ui/PatientAutocomplete";
import type { ClinicalPatient } from "@/features/patient-profile/types/profile";
import { useCaseTemplates } from "../hooks/useCaseTemplates";
import type {
  ClinicalCase,
  CaseSpecialty,
  CaseType,
  CaseUrgency,
  CaseTemplate,
  BoardTemplateField,
  CreateCaseData,
  UpdateCaseData,
} from "../types/case";

// ── Select options ───────────────────────────────────────────────────────────

const SPECIALTIES: { value: CaseSpecialty; label: string }[] = [
  { value: "oncology", label: "Oncology" },
  { value: "surgical", label: "Surgical" },
  { value: "rare_disease", label: "Rare Disease" },
  { value: "complex_medical", label: "Complex Medical" },
];

const CASE_TYPES: { value: CaseType; label: string }[] = [
  { value: "tumor_board", label: "Tumor Board" },
  { value: "surgical_review", label: "Surgical Review" },
  { value: "rare_disease", label: "Rare Disease" },
  { value: "medical_complex", label: "Medical Complex" },
];

const URGENCIES: { value: CaseUrgency; label: string }[] = [
  { value: "routine", label: "Routine" },
  { value: "urgent", label: "Urgent" },
  { value: "emergent", label: "Emergent" },
];

function toStringRecord(
  input: Record<string, unknown> | null | undefined,
): Record<string, string> {
  if (!input) return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(input)) {
    out[k] = v == null ? "" : String(v);
  }
  return out;
}

function isSelectField(field: BoardTemplateField): boolean {
  return (
    field.type === "select" ||
    (Array.isArray(field.options) && field.options.length > 0)
  );
}

// ── Component ────────────────────────────────────────────────────────────────

interface CaseFormProps {
  clinicalCase?: ClinicalCase | null;
  isPending?: boolean;
  onSubmit: (data: CreateCaseData | UpdateCaseData) => void;
  onClose: () => void;
}

export function CaseForm({ clinicalCase, isPending, onSubmit, onClose }: CaseFormProps) {
  const isEdit = !!clinicalCase;

  const { data: templates = [] } = useCaseTemplates();

  const [templateSlug, setTemplateSlug] = useState<string>(
    clinicalCase?.template?.slug ?? "",
  );
  const [structured, setStructured] = useState<Record<string, string>>(() =>
    toStringRecord(clinicalCase?.structured_data),
  );

  const selected: CaseTemplate | null =
    templates.find((t) => t.slug === templateSlug) ??
    (isEdit && clinicalCase?.template && clinicalCase.template.slug === templateSlug
      ? clinicalCase.template
      : null);

  const [title, setTitle] = useState(clinicalCase?.title ?? "");
  const [specialty, setSpecialty] = useState<CaseSpecialty>(
    clinicalCase?.specialty ?? "oncology",
  );
  const [caseType, setCaseType] = useState<CaseType>(
    clinicalCase?.case_type ?? "tumor_board",
  );
  const [urgency, setUrgency] = useState<CaseUrgency>(
    clinicalCase?.urgency ?? "routine",
  );
  const [clinicalQuestion, setClinicalQuestion] = useState(
    clinicalCase?.clinical_question ?? "",
  );
  const [summary, setSummary] = useState(clinicalCase?.summary ?? "");
  const [selectedPatientId, setSelectedPatientId] = useState<number | null>(
    clinicalCase?.patient_id ?? null,
  );
  const [selectedPatientSummary, setSelectedPatientSummary] = useState<string | null>(
    clinicalCase?.patient_id != null
      ? `Linked patient #${clinicalCase.patient_id}`
      : null,
  );
  const [patientExplicitlyCleared, setPatientExplicitlyCleared] = useState(false);

  const handleSelectPatient = (id: number, patient?: ClinicalPatient) => {
    setSelectedPatientId(id);
    setPatientExplicitlyCleared(false);
    if (patient) {
      const fullName = `${patient.first_name ?? ""} ${patient.last_name ?? ""}`.trim();
      setSelectedPatientSummary(
        fullName
          ? `${fullName}${patient.mrn ? ` · MRN ${patient.mrn}` : ""}`
          : patient.mrn
            ? `MRN ${patient.mrn}`
            : `Linked patient #${id}`,
      );
    } else {
      setSelectedPatientSummary(`Linked patient #${id}`);
    }
  };

  const handleClearPatient = () => {
    setSelectedPatientId(null);
    setSelectedPatientSummary(null);
    if (isEdit) {
      setPatientExplicitlyCleared(true);
    }
  };

  const handleTemplateChange = (slug: string) => {
    setTemplateSlug(slug);
    setStructured({});
    const tpl = templates.find((t) => t.slug === slug);
    if (tpl) {
      if (SPECIALTIES.some((s) => s.value === tpl.specialty)) {
        setSpecialty(tpl.specialty as CaseSpecialty);
      }
      if (CASE_TYPES.some((c) => c.value === tpl.case_type)) {
        setCaseType(tpl.case_type as CaseType);
      }
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();

    let structuredPayload: Record<string, string | null> | undefined;
    if (selected) {
      structuredPayload = {};
      for (const field of selected.data_schema) {
        const raw = (structured[field.key] ?? "").trim();
        if (isEdit) {
          structuredPayload[field.key] = raw === "" ? null : raw;
        } else if (raw !== "") {
          structuredPayload[field.key] = raw;
        }
      }
      for (const [key, val] of Object.entries(structured)) {
        if (key in structuredPayload) continue;
        const trimmed = val.trim();
        if (isEdit) {
          structuredPayload[key] = trimmed === "" ? null : trimmed;
        } else if (trimmed !== "") {
          structuredPayload[key] = trimmed;
        }
      }
    }

    const patientPayload =
      selectedPatientId != null
        ? { patient_id: selectedPatientId }
        : isEdit && patientExplicitlyCleared
          ? { patient_id: null }
          : {};

    const data: CreateCaseData | UpdateCaseData = {
      title: title.trim(),
      specialty,
      case_type: caseType,
      urgency,
      clinical_question: clinicalQuestion.trim() || undefined,
      summary: summary.trim() || undefined,
      ...patientPayload,
      template_id: selected?.id,
      ...(structuredPayload ? { structured_data: structuredPayload } : {}),
    };
    onSubmit(data);
  };

  const isValid = title.trim().length > 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/60 backdrop-blur-sm"
        onClick={onClose}
      />

      {/* Panel — bounded to viewport height so forms with many board fields scroll cleanly */}
      <div
        role="dialog"
        aria-modal="true"
        aria-label={isEdit ? "Edit Case" : "New Case"}
        className="relative z-10 flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-xl border border-[#1C1C48] bg-[#16163A] shadow-xl"
      >
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between border-b border-[#1C1C48] px-5 py-4">
          <h2 className="text-base font-semibold text-[#E8ECF4]">
            {isEdit ? "Edit Case" : "New Case"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close case form"
            className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--text-muted)] transition-colors hover:bg-[#222256] hover:text-[#B4BAC8]"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
            {/* Title */}
            <div className="form-group">
              <label htmlFor="case-title" className="form-label">
                Title
              </label>
              <input
                id="case-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Pancreatic mass MDT review"
                className="form-input"
                required
              />
            </div>

            {/* Board Template — rendered once templates are loaded so the
                selectable options exist before any change can be applied */}
            {!isEdit && templates.length > 0 && (
              <div className="form-group">
                <label htmlFor="board-template" className="form-label">
                  Board Template
                </label>
                <select
                  id="board-template"
                  value={templateSlug}
                  onChange={(e) => handleTemplateChange(e.target.value)}
                  className="form-input"
                >
                  <option value="">Select a board template…</option>
                  {templates.map((t) => (
                    <option key={t.slug} value={t.slug}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Template-driven structured-data fields (respect number, select/options, required; send strings) */}
            {selected && selected.data_schema.length > 0 && (
              <div className="space-y-3 rounded-lg border border-[#1C1C48] bg-[#10102A] p-3.5">
                <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  {selected.name} Inputs
                </p>
                {selected.data_schema.map((field) => {
                  const value = structured[field.key] ?? "";
                  const selectField = isSelectField(field);
                  const options = field.options ?? [];

                  return (
                    <div className="form-group" key={field.key}>
                      <label htmlFor={`sd-${field.key}`} className="form-label">
                        {field.label}
                        {field.required && (
                          <span className="ml-1 text-[#F0607A]" aria-hidden="true">
                            *
                          </span>
                        )}
                      </label>
                      {selectField ? (
                        <select
                          id={`sd-${field.key}`}
                          value={value}
                          required={field.required}
                          onChange={(e) =>
                            setStructured((s) => ({
                              ...s,
                              [field.key]: e.target.value,
                            }))
                          }
                          className="form-input"
                        >
                          <option value="">Select…</option>
                          {value && !options.includes(value) && (
                            <option value={value}>{value} (current)</option>
                          )}
                          {options.map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                      ) : field.type === "number" ? (
                        <input
                          id={`sd-${field.key}`}
                          type="number"
                          step="any"
                          inputMode="decimal"
                          value={value}
                          required={field.required}
                          onChange={(e) =>
                            setStructured((s) => ({
                              ...s,
                              [field.key]: e.target.value,
                            }))
                          }
                          className="form-input"
                        />
                      ) : (
                        <input
                          id={`sd-${field.key}`}
                          type="text"
                          value={value}
                          required={field.required}
                          onChange={(e) =>
                            setStructured((s) => ({
                              ...s,
                              [field.key]: e.target.value,
                            }))
                          }
                          className="form-input"
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Specialty + Case Type row */}
            <div className="grid grid-cols-2 gap-3">
              <div className="form-group">
                <label htmlFor="case-specialty" className="form-label">
                  Specialty
                </label>
                <select
                  id="case-specialty"
                  value={specialty}
                  onChange={(e) => setSpecialty(e.target.value as CaseSpecialty)}
                  className="form-input"
                >
                  {SPECIALTIES.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-group">
                <label htmlFor="case-type" className="form-label">
                  Case Type
                </label>
                <select
                  id="case-type"
                  value={caseType}
                  onChange={(e) => setCaseType(e.target.value as CaseType)}
                  className="form-input"
                >
                  {CASE_TYPES.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Urgency */}
            <div className="form-group">
              <label className="form-label">Urgency</label>
              <div className="flex gap-2">
                {URGENCIES.map((u) => (
                  <button
                    key={u.value}
                    type="button"
                    onClick={() => setUrgency(u.value)}
                    className={cn(
                      "rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors",
                      urgency === u.value
                        ? "border-[#2DD4BF] bg-[#2DD4BF]/10 text-[#2DD4BF]"
                        : "border-[#1C1C48] bg-[#10102A] text-[#7A8298] hover:border-[#2A2A60]",
                    )}
                  >
                    {u.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Clinical question */}
            <div className="form-group">
              <label htmlFor="case-question" className="form-label">
                Clinical Question
              </label>
              <textarea
                id="case-question"
                value={clinicalQuestion}
                onChange={(e) => setClinicalQuestion(e.target.value)}
                placeholder="What clinical question should this case address?"
                rows={3}
                className="form-input resize-none"
              />
            </div>

            {/* Summary */}
            <div className="form-group">
              <label htmlFor="case-summary" className="form-label">
                Summary
              </label>
              <textarea
                id="case-summary"
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                placeholder="Brief case summary..."
                rows={3}
                className="form-input resize-none"
              />
            </div>

            {/* Patient selection */}
            <div className="form-group">
              <label htmlFor="case-patient-search" className="form-label">
                Patient (optional)
              </label>
              {selectedPatientId != null && (
                <div
                  role="status"
                  className="mb-2 flex items-center justify-between gap-2 rounded-lg border border-[#2DD4BF]/30 bg-[#2DD4BF]/10 px-3 py-2 text-xs text-[#E8ECF4]"
                >
                  <span className="inline-flex items-center gap-2 min-w-0 truncate">
                    <User size={13} aria-hidden="true" className="shrink-0 text-[#2DD4BF]" />
                    <span className="truncate font-medium">
                      {selectedPatientSummary ?? `Linked patient #${selectedPatientId}`}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={handleClearPatient}
                    aria-label="Clear patient"
                    className="shrink-0 rounded border border-[#2DD4BF]/40 px-2 py-0.5 text-xs font-medium text-[#2DD4BF] hover:bg-[#2DD4BF]/15 transition-colors"
                  >
                    Clear patient
                  </button>
                </div>
              )}
              <PatientAutocomplete
                id="case-patient-search"
                placeholder="Search patient by name or MRN..."
                hideSubmitButton
                allowNumericId={false}
                clearOnSelect
                onSelect={handleSelectPatient}
              />
            </div>
          </div>

          {/* Sticky footer */}
          <div className="flex shrink-0 justify-end gap-3 border-t border-[#1C1C48] bg-[#16163A] px-5 py-3.5">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[#222256] bg-[#10102A] px-4 py-2 text-sm text-[#B4BAC8] transition-colors hover:border-[#2A2A60] hover:text-[#E8ECF4]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!isValid || isPending}
              className="rounded-lg bg-[#2DD4BF] px-4 py-2 text-sm font-semibold text-[#0A0A18] transition-colors hover:bg-[#25B8A5] disabled:opacity-50"
            >
              {isPending
                ? "Saving..."
                : isEdit
                  ? "Update Case"
                  : "Create Case"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
