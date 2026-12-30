import { useState, type FormEvent, type ReactNode } from "react";
import { Modal } from "@/components/ui/Modal";
import { toast } from "@/components/ui/Toast";
import { apiErrorMessage } from "@/lib/api-error";
import { useCreateMeasurement, useUpdateMeasurement } from "../hooks/useImaging";
import type { ImagingMeasurement } from "../types";
import { bodyPartName } from "../lib/labels";
import type { TemplateField } from "../lib/templates";

const BODY_SITES = ["CHEST", "LUNG", "ABDOMEN", "PELVIS", "HEAD", "BRAIN", "NECK", "LIVER", "KIDNEY", "SPINE", "EXTREMITY", "BREAST", "BONE", "COLON", "PANCREAS", "LYMPH_NODE", "WHOLEBODY"];
const SIDES = ["LEFT", "RIGHT", "BILATERAL"] as const;
const FORM_ID = "measurement-form";

interface MeasurementFormProps {
  studyId: number;
  context: ReactNode;
  /** A template field to start from, or a saved measurement to correct. */
  field?: TemplateField;
  measurement?: ImagingMeasurement;
  onClose: () => void;
}

export function MeasurementForm({ studyId, context, field, measurement, onClose }: MeasurementFormProps) {
  const create = useCreateMeasurement();
  const update = useUpdateMeasurement();
  const save = measurement ? update : create;
  const [form, setForm] = useState({
    type: measurement?.measurement_type ?? field?.type ?? "",
    name: measurement?.measurement_name ?? field?.name ?? "",
    value: measurement ? String(measurement.value_as_number) : "",
    unit: measurement?.unit ?? field?.unit ?? "",
    site: measurement?.body_site ?? "",
    side: measurement?.laterality ?? "",
    target: measurement?.is_target_lesion ?? field?.isTarget ?? false,
    lesion: measurement?.target_lesion_number ? String(measurement.target_lesion_number) : "",
  });
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const sites = form.site && !BODY_SITES.includes(form.site) ? [form.site, ...BODY_SITES] : BODY_SITES;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const value = Number(form.value);
    if (form.value.trim() === "" || !Number.isFinite(value)) return;
    const payload = {
      measurement_type: form.type.trim(),
      measurement_name: form.name.trim(),
      value_as_number: value,
      unit: form.unit.trim(),
      body_site: form.site || undefined,
      laterality: SIDES.find((s) => s === form.side),
      is_target_lesion: form.target,
      target_lesion_number: form.target && form.lesion ? Number(form.lesion) : undefined,
    };
    const onSuccess = () => { toast.success(measurement ? "Measurement corrected." : "Measurement added."); onClose(); };
    if (measurement) {
      // An emptied field must be sent as null, or the old value stays.
      update.mutate({ id: measurement.id, ...payload, body_site: payload.body_site ?? null, laterality: payload.laterality ?? null, target_lesion_number: payload.target_lesion_number ?? null }, { onSuccess });
    } else create.mutate({ studyId, ...payload }, { onSuccess });
  };

  return (
    <Modal open onClose={onClose} size="lg" title={measurement ? "Correct a measurement" : "Add a measurement"} footer={<>
      {context}
      <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
      <button type="submit" form={FORM_ID} className="btn btn-primary" aria-describedby="measurement-context" disabled={save.isPending}>{save.isPending ? "Saving" : "Save measurement"}</button>
    </>}>
      <form id={FORM_ID} onSubmit={submit}>
        <div className="form-group"><label className="form-label" htmlFor="mf-name">Name</label><input id="mf-name" required maxLength={255} className="form-input" placeholder="Target lesion 1" value={form.name} onChange={set("name")} /></div>
        <div className="form-grid">
          <div className="form-group"><label className="form-label" htmlFor="mf-value">Value</label><input id="mf-value" required type="number" step="any" className="form-input" value={form.value} onChange={set("value")} /></div>
          <div className="form-group"><label className="form-label" htmlFor="mf-unit">Unit</label><input id="mf-unit" required maxLength={30} className="form-input" placeholder="mm" value={form.unit} onChange={set("unit")} /></div>
        </div>
        <div className="form-group"><label className="form-label" htmlFor="mf-type">Type</label><input id="mf-type" required maxLength={50} className="form-input" placeholder="longest_diameter" value={form.type} onChange={set("type")} /><p className="form-helper">Response is calculated from target lesions of the type longest_diameter, in mm.</p></div>
        <div className="form-grid">
          <div className="form-group"><label className="form-label" htmlFor="mf-site">Body site</label><select id="mf-site" className="form-input form-select" value={form.site} onChange={set("site")}><option value="">Not stated</option>{sites.map((s) => <option key={s} value={s}>{bodyPartName(s)}</option>)}</select></div>
          <div className="form-group"><label className="form-label" htmlFor="mf-side">Side</label><select id="mf-side" className="form-input form-select" value={form.side} onChange={set("side")}><option value="">Not stated</option>{SIDES.map((s) => <option key={s} value={s}>{bodyPartName(s)}</option>)}</select></div>
        </div>
        <label className="form-check form-group"><input type="checkbox" checked={form.target} onChange={(e) => setForm((f) => ({ ...f, target: e.target.checked }))} />Target lesion</label>
        {form.target && <div className="form-group"><label className="form-label" htmlFor="mf-lesion">Lesion number</label><input id="mf-lesion" type="number" min="1" className="form-input" value={form.lesion} onChange={set("lesion")} /><p className="form-helper">Use the same number for this lesion in every study.</p></div>}
        {save.isError && <p role="alert" className="form-error">{apiErrorMessage(save.error, "Unable to save the measurement. Please try again.")}</p>}
      </form>
    </Modal>
  );
}
