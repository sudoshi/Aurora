import { useState, type FormEvent } from "react";
import { Modal } from "@/components/ui/Modal";
import { toast } from "@/components/ui/Toast";
import { apiErrorMessage } from "@/lib/api-error";
import { formatDate } from "@/lib/dates";
import { usePatientLabels } from "@/features/workspace/usePatientLabels";
import { useCreateResponseAssessment } from "../hooks/useImaging";
import type { TimelineStudy } from "../types";
import { CRITERIA_NAMES, RESPONSE_NAMES, modalityName, studyTitle } from "../lib/labels";

const FORM_ID = "record-response-form";

/** A clinician's own reading of response, under any of the supported criteria. */
export function RecordResponseDialog({ personId, studies, onClose }: { personId: number; studies: TimelineStudy[]; onClose: () => void }) {
  const create = useCreateResponseAssessment();
  const nameOf = usePatientLabels();
  const [form, setForm] = useState({
    criteria_type: "recist",
    response_category: "",
    baseline_study_id: String(studies[0]?.id ?? ""),
    current_study_id: String(studies[studies.length - 1]?.id ?? ""),
    assessment_date: studies[studies.length - 1]?.study_date ?? "",
    baseline_value: "", nadir_value: "", current_value: "", rationale: "", is_confirmed: false,
  });
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const number = (value: string) => (value.trim() === "" ? undefined : Number(value));
  const change = (from: string) => (Number(from) > 0 && form.current_value !== "" ? Math.round(((Number(form.current_value) - Number(from)) / Number(from)) * 10_000) / 100 : undefined);
  const same = form.baseline_study_id === form.current_study_id;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (same) return;
    create.mutate({
      personId,
      criteria_type: form.criteria_type,
      response_category: form.response_category,
      assessment_date: form.assessment_date,
      baseline_study_id: Number(form.baseline_study_id),
      current_study_id: Number(form.current_study_id),
      baseline_value: number(form.baseline_value),
      nadir_value: number(form.nadir_value),
      current_value: number(form.current_value),
      percent_change_from_baseline: change(form.baseline_value),
      percent_change_from_nadir: change(form.nadir_value),
      rationale: form.rationale.trim() || undefined,
      is_confirmed: form.is_confirmed,
    }, { onSuccess: () => { toast.success("Response assessment recorded."); onClose(); } });
  };

  const studyOptions = studies.map((s) => <option key={s.id} value={s.id}>{formatDate(s.study_date)} · Study {s.id} · {modalityName(s.modality)} · {studyTitle(s)}</option>);

  return (
    <Modal open onClose={onClose} title="Record a response assessment" size="lg" footer={<>
      <strong className="imaging-commit-context" id="response-context">{nameOf(personId)}</strong>
      <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
      <button type="submit" form={FORM_ID} className="btn btn-primary" aria-describedby="response-context" disabled={create.isPending || same}>{create.isPending ? "Saving" : "Save assessment"}</button>
    </>}>
      <form id={FORM_ID} onSubmit={submit}>
        <div className="form-grid">
          <div className="form-group"><label className="form-label" htmlFor="rr-category">Response</label>
            <select id="rr-category" required className="form-input form-select" value={form.response_category} onChange={set("response_category")}>
              <option value="">Choose a response</option>
              {Object.entries(RESPONSE_NAMES).map(([code, name]) => <option key={code} value={code}>{name} ({code})</option>)}
            </select></div>
          <div className="form-group"><label className="form-label" htmlFor="rr-criteria">Response criteria</label>
            <select id="rr-criteria" className="form-input form-select" value={form.criteria_type} onChange={set("criteria_type")}>
              {Object.entries(CRITERIA_NAMES).map(([code, name]) => <option key={code} value={code}>{name}</option>)}
            </select></div>
          <div className="form-group"><label className="form-label" htmlFor="rr-date">Assessment date</label>
            <input id="rr-date" type="date" required className="form-input" value={form.assessment_date} onChange={set("assessment_date")} /></div>
        </div>
        <div className="form-grid">
          <div className="form-group"><label className="form-label" htmlFor="rr-baseline">Baseline study</label><select id="rr-baseline" className="form-input form-select" value={form.baseline_study_id} onChange={set("baseline_study_id")}>{studyOptions}</select></div>
          <div className="form-group"><label className="form-label" htmlFor="rr-current">Follow-up study</label><select id="rr-current" className="form-input form-select" value={form.current_study_id} onChange={set("current_study_id")}>{studyOptions}</select>
            {same && <p className="form-error">Choose two different studies.</p>}</div>
        </div>
        <div className="form-grid">
          {([["baseline_value", "Baseline sum (mm)"], ["nadir_value", "Smallest sum (mm)"], ["current_value", "Current sum (mm)"]] as const).map(([key, label]) => (
            <div key={key} className="form-group"><label className="form-label" htmlFor={`rr-${key}`}>{label}</label><input id={`rr-${key}`} type="number" min="0" step="any" className="form-input" value={form[key]} onChange={set(key)} /></div>
          ))}
        </div>
        <div className="form-group"><label className="form-label" htmlFor="rr-rationale">Rationale</label><textarea id="rr-rationale" maxLength={2000} className="form-input form-textarea" value={form.rationale} onChange={set("rationale")} /></div>
        <label className="form-check"><input type="checkbox" checked={form.is_confirmed} onChange={(e) => setForm((f) => ({ ...f, is_confirmed: e.target.checked }))} />I confirm this assessment as the reviewing clinician</label>
        {create.isError && <p role="alert" className="form-error">{apiErrorMessage(create.error, "Unable to save the assessment. Please try again.")}</p>}
      </form>
    </Modal>
  );
}
